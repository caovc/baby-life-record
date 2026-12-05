package cloudbackup

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/scrypt"
)

const (
	magic      = "BLR1"
	saltLen    = 16
	nonceLen   = 12
	keyLen     = 32
	scryptN    = 32768
	scryptR    = 8
	scryptP    = 1
)

var ErrBadPassword = errors.New("备份口令不正确或文件已损坏")
var ErrBadFormat = errors.New("不是有效的加密备份文件")

// Encrypt plaintext with passphrase (scrypt + AES-256-GCM).
func Encrypt(plain []byte, passphrase string) ([]byte, error) {
	if passphrase == "" {
		return nil, errors.New("备份口令不能为空")
	}
	salt := make([]byte, saltLen)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return nil, err
	}
	key, err := scrypt.Key([]byte(passphrase), salt, scryptN, scryptR, scryptP, keyLen)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, nonceLen)
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	out := make([]byte, 0, 4+4+saltLen+nonceLen+len(plain)+gcm.Overhead())
	out = append(out, magic...)
	var nbuf [4]byte
	binary.BigEndian.PutUint32(nbuf[:], uint32(scryptN))
	out = append(out, nbuf[:]...)
	out = append(out, salt...)
	out = append(out, nonce...)
	out = append(out, gcm.Seal(nil, nonce, plain, nil)...)
	return out, nil
}

func Decrypt(blob []byte, passphrase string) ([]byte, error) {
	if len(blob) < 4+4+saltLen+nonceLen+16 {
		return nil, ErrBadFormat
	}
	if string(blob[:4]) != magic {
		return nil, ErrBadFormat
	}
	n := binary.BigEndian.Uint32(blob[4:8])
	if n < 16384 || n > 1<<20 {
		return nil, ErrBadFormat
	}
	off := 8
	salt := blob[off : off+saltLen]
	off += saltLen
	nonce := blob[off : off+nonceLen]
	off += nonceLen
	ct := blob[off:]
	key, err := scrypt.Key([]byte(passphrase), salt, int(n), scryptR, scryptP, keyLen)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	plain, err := gcm.Open(nil, nonce, ct, nil)
	if err != nil {
		return nil, fmt.Errorf("%w", ErrBadPassword)
	}
	return plain, nil
}
