package cloudbackup

import (
	"net/http"
	"strings"
	"testing"
)

func TestMapHTTPErrorKeepsLeadAndBody(t *testing.T) {
	err := mapHTTPError(&http.Response{StatusCode: 401}, "upstream said bad token")
	msg := err.Error()
	if !strings.Contains(msg, "认证失败") || !strings.Contains(msg, "第三方应用密码") {
		t.Fatalf("lost chinese lead: %s", msg)
	}
	if !strings.Contains(msg, "bad token") {
		t.Fatalf("dropped body: %s", msg)
	}

	long := strings.Repeat("错", 250)
	err = mapHTTPError(&http.Response{StatusCode: 404}, long)
	msg = err.Error()
	if !strings.Contains(msg, "云端文件不存在") {
		t.Fatalf("lost 404 lead: %s", msg)
	}
	if !strings.Contains(msg, "…") {
		t.Fatalf("body was not capped: %s", msg)
	}
	if strings.Count(msg, "错") > 200 {
		t.Fatalf("snippet longer than 200 runes: %d", strings.Count(msg, "错"))
	}

	err = mapHTTPError(&http.Response{StatusCode: 403}, "   ")
	if strings.Contains(err.Error(), "：") && strings.HasSuffix(err.Error(), "：") {
		t.Fatalf("empty body should not add a dangling colon: %s", err.Error())
	}
	if !strings.Contains(err.Error(), "认证失败（403）") {
		t.Fatalf("403 lead: %s", err.Error())
	}
}
