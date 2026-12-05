package cloudbackup

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	BaseURL  string
	Username string
	Password string
	HTTP     *http.Client
}

func NewClient(baseURL, user, pass string) *Client {
	return &Client{
		BaseURL:  strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		Username: user,
		Password: pass,
		HTTP:     &http.Client{Timeout: 90 * time.Second},
	}
}

func (c *Client) urlJoin(parts ...string) (string, error) {
	u, err := url.Parse(c.BaseURL + "/")
	if err != nil {
		return "", err
	}
	path := u.Path
	for _, p := range parts {
		p = strings.Trim(p, "/")
		if p == "" {
			continue
		}
		if !strings.HasSuffix(path, "/") {
			path += "/"
		}
		path += p
	}
	u.Path = path
	return u.String(), nil
}

func (c *Client) do(method, rawURL string, body io.Reader, contentType string) (*http.Response, error) {
	req, err := http.NewRequest(method, rawURL, body)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(c.Username, c.Password)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	return c.HTTP.Do(req)
}

func mapHTTPError(resp *http.Response, body string) error {
	snip := bodySnippet(body)
	switch resp.StatusCode {
	case 401, 403:
		return fmt.Errorf("认证失败（%d）。请确认坚果云账号与「第三方应用密码」正确，不是登录密码%s", resp.StatusCode, snip)
	case 404:
		return fmt.Errorf("云端文件不存在（404）。请先备份，或检查目录名%s", snip)
	case 507:
		return fmt.Errorf("云盘空间不足（507）。坚果云免费额度有限，请清理空间后重试%s", snip)
	case 413:
		return fmt.Errorf("上传文件过大（413）%s", snip)
	default:
		if snip == "" {
			return fmt.Errorf("WebDAV 错误 HTTP %d", resp.StatusCode)
		}
		return fmt.Errorf("WebDAV 错误 HTTP %d%s", resp.StatusCode, snip)
	}
}

func bodySnippet(body string) string {
	body = strings.TrimSpace(body)
	if body == "" {
		return ""
	}
	r := []rune(body)
	if len(r) > 200 {
		body = string(r[:200]) + "…"
	}
	return "：" + body
}

func (c *Client) EnsureDir(remoteDir string) error {
	u, err := c.urlJoin(remoteDir)
	if err != nil {
		return err
	}
	if !strings.HasSuffix(u, "/") {
		u += "/"
	}
	resp, err := c.do("MKCOL", u, nil, "")
	if err != nil {
		return fmt.Errorf("网络错误：%w", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	switch resp.StatusCode {
	case 201, 200, 204, 405, 409, 301, 302:
		return nil
	}
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return nil
	}
	return mapHTTPError(resp, string(b))
}

func (c *Client) Put(remoteDir, filename string, data []byte) error {
	if err := c.EnsureDir(remoteDir); err != nil {
		return err
	}
	u, err := c.urlJoin(remoteDir, filename)
	if err != nil {
		return err
	}
	resp, err := c.do("PUT", u, bytes.NewReader(data), "application/octet-stream")
	if err != nil {
		return fmt.Errorf("网络错误：%w", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode == 200 || resp.StatusCode == 201 || resp.StatusCode == 204 {
		return nil
	}
	return mapHTTPError(resp, string(b))
}

func (c *Client) Get(remoteDir, filename string) ([]byte, error) {
	u, err := c.urlJoin(remoteDir, filename)
	if err != nil {
		return nil, err
	}
	resp, err := c.do("GET", u, nil, "")
	if err != nil {
		return nil, fmt.Errorf("网络错误：%w", err)
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		return nil, mapHTTPError(resp, string(b))
	}
	return b, nil
}

// List returns href file names (last path segment) under remoteDir.
func (c *Client) List(remoteDir string) ([]string, error) {
	u, err := c.urlJoin(remoteDir)
	if err != nil {
		return nil, err
	}
	if !strings.HasSuffix(u, "/") {
		u += "/"
	}
	body := `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:displayname/></d:prop></d:propfind>`
	req, err := http.NewRequest("PROPFIND", u, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(c.Username, c.Password)
	req.Header.Set("Depth", "1")
	req.Header.Set("Content-Type", "application/xml")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("网络错误：%w", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode != 207 && resp.StatusCode != 200 {
		return nil, mapHTTPError(resp, string(b))
	}
	// crude href scrape
	var names []string
	raw := string(b)
	for {
		i := strings.Index(strings.ToLower(raw), "<d:href>")
		if i < 0 {
			i = strings.Index(strings.ToLower(raw), "<href>")
			if i < 0 {
				break
			}
			raw = raw[i+6:]
		} else {
			raw = raw[i+8:]
		}
		j := strings.Index(strings.ToLower(raw), "</d:href>")
		closeLen := 9
		if j < 0 {
			j = strings.Index(strings.ToLower(raw), "</href>")
			closeLen = 7
		}
		if j < 0 {
			break
		}
		href := raw[:j]
		raw = raw[j+closeLen:]
		href, _ = url.PathUnescape(href)
		href = strings.TrimSuffix(href, "/")
		parts := strings.Split(href, "/")
		name := parts[len(parts)-1]
		if name == "" || name == strings.Trim(remoteDir, "/") {
			continue
		}
		names = append(names, name)
	}
	return names, nil
}
