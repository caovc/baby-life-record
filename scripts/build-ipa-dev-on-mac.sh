#!/usr/bin/env bash
# Build a development-signed .ipa on macOS for installing on a registered iPhone.
#
# Needs a real Apple Development (测试/开发) certificate and a development
# provisioning profile that includes the device UDID. This does not invent
# or fake a signature.
#
# Local:
#   PROVISIONING_PROFILE=/path/to/app.mobileprovision \
#   CODESIGN_IDENTITY="Apple Development: Your Name (TEAMID)" \
#   ./scripts/build-ipa-dev-on-mac.sh
#
# Or import a .p12 first:
#   IOS_P12_PATH=/path/to/dev.p12 IOS_CERTIFICATE_PASSWORD='...' \
#   PROVISIONING_PROFILE=/path/to/app.mobileprovision \
#   ./scripts/build-ipa-dev-on-mac.sh
#
# Output: dist-packages/baby-life-record-${VERSION}.ipa
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: This script must run on macOS with Xcode. Current OS: $(uname -s)"
  exit 1
fi

command -v xcrun >/dev/null || { echo "xcrun missing — install full Xcode"; exit 1; }
command -v wails3 >/dev/null || {
  echo "Installing wails3..."
  go install github.com/wailsapp/wails/v3/cmd/wails3@v3.1.0
  export PATH="$PATH:$(go env GOPATH)/bin"
}

APP_NAME="${APP_NAME:-baby-life-record}"
BUNDLE_ID="${BUNDLE_ID:-com.babylife.record}"
BIN_DIR="${BIN_DIR:-bin}"
OUT_DIR="${OUT_DIR:-dist-packages}"
VERSION="${VERSION:-}"
if [[ -z "$VERSION" ]]; then
  VERSION="$(sed -n 's/.*versionName *= *"\([^"]*\)".*/\1/p' build/android/app/build.gradle | head -1)"
  VERSION="${VERSION:-dev}"
fi
PROFILE="${PROVISIONING_PROFILE:-}"
IDENTITY="${CODESIGN_IDENTITY:-}"
P12_PATH="${IOS_P12_PATH:-}"
P12_PASSWORD="${IOS_CERTIFICATE_PASSWORD:-}"
ENTITLEMENTS="${ENTITLEMENTS_FILE:-}"

if [[ -z "$PROFILE" || ! -f "$PROFILE" ]]; then
  echo "ERROR: Set PROVISIONING_PROFILE to a .mobileprovision that includes your iPhone."
  exit 1
fi

cleanup() {
  if [[ -n "${TMP_DIR:-}" && -d "${TMP_DIR:-}" ]]; then
    rm -rf "$TMP_DIR"
  fi
  if [[ -n "${CREATED_KEYCHAIN:-}" && -f "$CREATED_KEYCHAIN" ]]; then
    security delete-keychain "$CREATED_KEYCHAIN" >/dev/null 2>&1 || true
  fi
}
TMP_DIR="$(mktemp -d)"
trap cleanup EXIT

# Import .p12 into a temporary keychain when a path is provided (CI or local).
if [[ -n "$P12_PATH" ]]; then
  [[ -f "$P12_PATH" ]] || { echo "ERROR: IOS_P12_PATH not found: $P12_PATH"; exit 1; }
  if [[ -z "${IOS_SKIP_P12_IMPORT:-}" ]]; then
    KEYCHAIN="$TMP_DIR/dev-signing.keychain-db"
    KEYCHAIN_PASSWORD="$(openssl rand -base64 24)"
    security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
    CREATED_KEYCHAIN="$KEYCHAIN"
    security set-keychain-settings -lut 21600 "$KEYCHAIN"
    security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
    security import "$P12_PATH" -k "$KEYCHAIN" -P "$P12_PASSWORD" \
      -T /usr/bin/codesign -T /usr/bin/security -T /usr/bin/productsign
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s \
      -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null
    security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | sed 's/"//g')
  fi
fi

if [[ -z "$IDENTITY" ]]; then
  IDENTITY="$(security find-identity -v -p codesigning | awk -F'\"' '/Apple Development:/{print $2; exit}')"
fi
if [[ -z "$IDENTITY" ]]; then
  echo "ERROR: No 'Apple Development' identity found. Export your development certificate as a .p12 and set IOS_P12_PATH, or pass CODESIGN_IDENTITY."
  security find-identity -v -p codesigning || true
  exit 1
fi
echo "==> Signing identity: $IDENTITY"

# Decode the profile and use its entitlements so they match the certificate.
security cms -D -i "$PROFILE" > "$TMP_DIR/profile.plist"
if [[ -z "$ENTITLEMENTS" ]]; then
  ENTITLEMENTS="$TMP_DIR/entitlements.plist"
  /usr/libexec/PlistBuddy -x -c 'Print :Entitlements' "$TMP_DIR/profile.plist" > "$ENTITLEMENTS"
fi
PROFILE_APP_ID="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:application-identifier' "$TMP_DIR/profile.plist" 2>/dev/null || true)"
if [[ "$PROFILE_APP_ID" == *.* ]]; then
  PROFILE_BUNDLE="${PROFILE_APP_ID#*.}"
  if [[ "$PROFILE_BUNDLE" != "*" && "$PROFILE_BUNDLE" != "$BUNDLE_ID" ]]; then
    echo "WARN: Provisioning profile bundle id is $PROFILE_BUNDLE, overriding BUNDLE_ID=$BUNDLE_ID"
    BUNDLE_ID="$PROFILE_BUNDLE"
  fi
fi

mkdir -p "$BIN_DIR" "$OUT_DIR"
export PATH="$PATH:$(go env GOPATH)/bin"

echo "==> wails3 task ios:package:ipa (device, development cert)"
wails3 task ios:package:ipa \
  IOS_PLATFORM=device \
  BUNDLE_ID="$BUNDLE_ID" \
  CODESIGN_IDENTITY="$IDENTITY" \
  PROVISIONING_PROFILE="$PROFILE" \
  ENTITLEMENTS_FILE="$ENTITLEMENTS" \
  APP_NAME="$APP_NAME" \
  BIN_DIR="$BIN_DIR" \
  PRODUCTION=true

IPA_SRC="$BIN_DIR/${APP_NAME}.ipa"
if [[ ! -f "$IPA_SRC" ]]; then
  IPA_SRC="$(find "$BIN_DIR" -maxdepth 1 -name '*.ipa' | head -1 || true)"
fi
[[ -f "$IPA_SRC" ]] || { echo "ERROR: .ipa not created under $BIN_DIR"; ls -la "$BIN_DIR"; exit 1; }

IPA_DEST="$OUT_DIR/${APP_NAME}-${VERSION}.ipa"
cp -f "$IPA_SRC" "$IPA_DEST"
echo ""
echo "Created: $ROOT/$IPA_DEST"
ls -lah "$ROOT/$IPA_DEST"
echo ""
echo "Install on your iPhone: Mac 上用 Finder / Apple Configurator / Xcode 装；或用 Sideloadly / ideviceinstaller。"
echo "第一次安装后到 设置 → 通用 → VPN 与设备管理，信任这张开发者证书。"
echo "描述文件必须包含这台 iPhone 的 UDID，否则无法安装。"
