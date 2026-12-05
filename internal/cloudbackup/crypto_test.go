package cloudbackup

import "testing"

func TestEncryptDecrypt(t *testing.T) {
	plain := []byte(`{"records":[],"vaccines":[],"growth":{},"toggles":{}}`)
	enc, err := Encrypt(plain, "test-passphrase-123")
	if err != nil {
		t.Fatal(err)
	}
	got, err := Decrypt(enc, "test-passphrase-123")
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(plain) {
		t.Fatal("mismatch")
	}
	if _, err := Decrypt(enc, "wrong"); err == nil {
		t.Fatal("expected bad password")
	}
}
