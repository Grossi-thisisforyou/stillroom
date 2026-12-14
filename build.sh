#!/bin/zsh
# Builds Stillroom.app next to this script.
set -euo pipefail
cd "$(dirname "$0")"

APP=Stillroom.app
BUILD=.build
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$BUILD"

echo "→ compiling"
swiftc -O -module-cache-path "$BUILD/cache" Sources/main.swift \
  -o "$APP/Contents/MacOS/Stillroom" -framework Cocoa -framework WebKit

echo "→ icon"
swiftc -O -module-cache-path "$BUILD/cache" Sources/icon.swift -o "$BUILD/icon"
rm -rf "$BUILD/Stillroom.iconset"
"$BUILD/icon" "$BUILD/Stillroom.iconset"
iconutil -c icns "$BUILD/Stillroom.iconset" -o "$APP/Contents/Resources/Stillroom.icns"

echo "→ resources"
cp -R web "$APP/Contents/Resources/web"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Stillroom</string>
  <key>CFBundleDisplayName</key><string>Stillroom</string>
  <key>CFBundleIdentifier</key><string>app.stillroom.Stillroom</string>
  <key>CFBundleExecutable</key><string>Stillroom</string>
  <key>CFBundleIconFile</key><string>Stillroom</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Generative ambient piano, after Nils Frahm and Hania Rani.</string>
</dict>
</plist>
PLIST

codesign --force --deep -s - "$APP" >/dev/null 2>&1 || true
echo "✓ built $APP"
