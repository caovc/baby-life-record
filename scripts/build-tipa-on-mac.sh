#!/usr/bin/env bash
# Build a TrollStore-ready .tipa on macOS (NO Apple Developer account required).
#
# Prerequisites (macOS):
#   - Full Xcode (not just CLT) so `xcrun` can find iphoneos SDK
#   - Go 1.26+, npm, wails3
#   - ldid (brew install ldid) for ad-hoc / fake sign
#
# Usage:
#   ./scripts/build-tipa-on-mac.sh
#   BUNDLE_ID=com.babylife.record ./scripts/build-tipa-on-mac.sh
#
# Output:
#   dist-packages/baby-life-record-0.1.0.tipa
#
# Install on device:
#   AirDrop / Files / Safari download the .tipa → open with TrollStore → Install
#   Or TrollStoreRemoteHelper: curl DEVICE_IP:1222/install/baby-life-record.tipa -T path.tipa
#
# TrollStore support (as of public docs): iOS 14.0b2–16.6.1, 16.7 RC (20H18), 17.0.
# NOT supported: 16.7.x (except that RC) and 17.0.1+.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: This script must run on macOS with Xcode. Current OS: $(uname -s)"
  echo "Wails iOS builds need xcrun + iphoneos SDK; Linux cannot produce a real tipa binary."
  exit 1
fi

command -v xcrun >/dev/null || { echo "xcrun missing — install full Xcode"; exit 1; }
command -v ldid >/dev/null || { echo "ldid missing — install with: brew install ldid"; exit 1; }
command -v wails3 >/dev/null || {
  echo "Installing wails3..."
  go install github.com/wailsapp/wails/v3/cmd/wails3@latest
  export PATH="$PATH:$(go env GOPATH)/bin"
}

APP_NAME="${APP_NAME:-baby-life-record}"
BUNDLE_ID="${BUNDLE_ID:-com.babylife.record}"
BIN_DIR="${BIN_DIR:-bin}"
OUT_DIR="${OUT_DIR:-dist-packages}"
VERSION="${VERSION:-0.1.0}"
ENTITLEMENTS="${ENTITLEMENTS:-build/ios/entitlements-trollstore.plist}"
TIPA_PATH="$OUT_DIR/${APP_NAME}-${VERSION}.tipa"

mkdir -p "$BIN_DIR" "$OUT_DIR"
export PATH="$PATH:$(go env GOPATH)/bin"

echo "==> wails3 doctor"
wails3 doctor || true

echo "==> Build device .app (unsigned / ad-hoc via Wails; no Apple Developer cert)"
# Device arm64; CODESIGN_IDENTITY=- is ad-hoc (Apple codesign). We re-sign with ldid for TrollStore.
wails3 task ios:package \
  IOS_PLATFORM=device \
  BUNDLE_ID="$BUNDLE_ID" \
  CODESIGN_IDENTITY="-" \
  APP_NAME="$APP_NAME" \
  BIN_DIR="$BIN_DIR"

APP_BUNDLE="$BIN_DIR/${APP_NAME}.app"
if [[ ! -d "$APP_BUNDLE" ]]; then
  # Wails may lower-case the binary name; locate .app
  APP_BUNDLE="$(find "$BIN_DIR" -maxdepth 1 -name '*.app' | head -1)"
fi
[[ -d "$APP_BUNDLE" ]] || { echo "ERROR: .app bundle not found under $BIN_DIR"; exit 1; }

echo "==> Strip Apple code signature / provisioning (TrollStore will re-sign)"
codesign --remove-signature "$APP_BUNDLE" 2>/dev/null || true
rm -rf "$APP_BUNDLE/_CodeSignature" "$APP_BUNDLE/embedded.mobileprovision"

# Find main executable from Info.plist
EXEC_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP_BUNDLE/Info.plist" 2>/dev/null || true)"
if [[ -z "$EXEC_NAME" ]]; then
  EXEC_NAME="$(basename "$APP_BUNDLE" .app)"
fi
EXEC_PATH="$APP_BUNDLE/$EXEC_NAME"
[[ -f "$EXEC_PATH" ]] || { echo "ERROR: executable not found: $EXEC_PATH"; ls -la "$APP_BUNDLE"; exit 1; }

# TrollStore matches the bundle id, not a development certificate. ldid does not
# mint a new signing identity per machine, so later tipa builds install over this one.
echo "==> ldid ad-hoc sign with entitlements: $ENTITLEMENTS"
ldid "-S${ENTITLEMENTS}" "$EXEC_PATH"
# Also sign any nested Mach-Os if present
find "$APP_BUNDLE" -type f -perm -111 | while read -r f; do
  if file "$f" | grep -q 'Mach-O'; then
    ldid "-S${ENTITLEMENTS}" "$f" || true
  fi
done

echo "==> Pack Payload → .tipa"
STAGE="$(mktemp -d)"
mkdir -p "$STAGE/Payload"
cp -R "$APP_BUNDLE" "$STAGE/Payload/"
rm -f "$TIPA_PATH"
(
  cd "$STAGE"
  zip -qry "$ROOT/$TIPA_PATH" Payload
)
rm -rf "$STAGE"

echo ""
echo "Created: $ROOT/$TIPA_PATH"
ls -lah "$ROOT/$TIPA_PATH"
echo ""
echo "Install with TrollStore: share the .tipa to the device and open in TrollStore."
