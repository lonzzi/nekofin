#!/usr/bin/env bash
set -euo pipefail

mode=${1:-run}
case "$mode" in
  run|--verify|--logs|--debug|--telemetry|--dmg) ;;
  *) echo "Usage: $0 [run|--verify|--logs|--debug|--telemetry|--dmg]" >&2; exit 2 ;;
esac

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
base="${NEKOFIN_MAC_BUILD_ROOT:-$HOME/workspace/Codex/nekofin-macos}"
work="$base/work"
app="$base/nekofin.app"
binary="$app/Contents/MacOS/nekofin"
mkdir -p "$work/src" "$work/tmp"
export TMPDIR="$work/tmp/" CP_CACHE_DIR="$work/PodsCache" BUN_INSTALL_CACHE_DIR="$work/bun"
export APP_VARIANT=macos EXPO_USE_PRECOMPILED_MODULES=0 COCOAPODS_DISABLE_STATS=true

# Prebuild, Pods and the Catalyst-only dependencies stay out of the mobile checkout.
cd "$root"
if [[ "$mode" == --dmg ]]; then
  version="${NEKOFIN_DESKTOP_VERSION:-$(node -p "require('./package.json').version")}"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.-]+)?$ ]] || exit 2
  export NEKOFIN_RELEASE_TAG="v$version"
fi
rsync -a --delete --exclude=node_modules --exclude=build --exclude=.gradle \
  app assets components config constants hooks lib modules patches plugins services types updates \
  app.config.ts bun.lock fingerprint.config.js metro.config.js package.json tsconfig.json "$work/src/"
# Xcode bundles from the staged project. Forward just the public playback
# setting, replacing any value left by an earlier build of this checkout.
(
  umask 077
  bun -e 'const url = process.env.EXPO_PUBLIC_DANDANPLAY_API_URL
    if (url) console.log("EXPO_PUBLIC_DANDANPLAY_API_URL=" + JSON.stringify(url))' > "$work/src/.env.local"
)
cd "$work/src"
HUSKY=0 bun install --frozen-lockfile
# Apply carousel opacity and transform updates directly to native views.
# Only the staged Catalyst project uses this Reanimated build flag.
bun -e 'const pkg = await Bun.file("package.json").json()
  pkg.reanimated.staticFeatureFlags.IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS = true
  await Bun.write("package.json", JSON.stringify(pkg, null, 2) + "\n")'
export NODE_ENV=production
node_modules/.bin/expo prebuild --platform ios --no-install --no-clean

# MPVKit's Catalyst FFmpeg does not use Libuavs3d, which lacks a Catalyst slice.
avs=node_modules/expo-mpv/ios/Frameworks/Libuavs3d.xcframework
if [[ -d "$avs" && ! -d "$avs/ios-arm64_x86_64-maccatalyst" ]]; then
  mv "$avs" "$avs.disabled"
fi

# MoltenVK sets EDR on the video thread while the main thread may be reading
# MPV progress. Waiting synchronously for the main queue deadlocks both.
mpv=node_modules/expo-mpv/ios/ExpoMpvView.swift
if grep -qF 'DispatchQueue.main.sync {' "$mpv"; then
  sed -i '' '/override var wantsExtendedDynamicRangeContent:/,$s/DispatchQueue.main.sync {/DispatchQueue.main.async {/' "$mpv"
fi
(cd ios && pod install)

# Foundation and DGSwiftUtilities both define NSObject.className on Catalyst.
menu=ios/Pods/ContextMenuAuxiliaryPreview/Sources/AuxiliaryPreviewMenuManager/AuxiliaryPreviewMenuManager.swift
if [[ -f "$menu" ]] && grep -qF '$0.element.className' "$menu"; then
  sed -i '' 's/\$0.element.className/String(describing: type(of: $0.element))/' "$menu"
fi

echo "Building NekoFin for Mac Catalyst ($work/xcodebuild.log)"
xcodebuild -workspace ios/nekofin.xcworkspace -scheme nekofin -configuration Release \
  -destination "platform=macOS,variant=Mac Catalyst,arch=$(uname -m)" \
  -derivedDataPath "$work/DerivedData" -hideShellScriptEnvironment -quiet \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual ONLY_ACTIVE_ARCH=YES \
  ENABLE_HARDENED_RUNTIME=NO CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO \
  COMPILER_INDEX_STORE_ENABLE=NO IPHONEOS_DEPLOYMENT_TARGET=16.4 \
  APP_VARIANT=macos build > "$work/xcodebuild.log" 2>&1 || {
    tail -60 "$work/xcodebuild.log" >&2
    exit 1
  }

built="$work/DerivedData/Build/Products/Release-maccatalyst/nekofin.app"
if [[ "$mode" == --dmg ]]; then
  # Package the build without launching or replacing a running copy.
  out="${NEKOFIN_DIST_DIR:-$base/dist}"
  mkdir -p "$out"
  stage=$(mktemp -d "$work/tmp/dmg.XXXXXXXX")
  trap 'rm -rf "$stage"' EXIT
  ditto "$built" "$stage/NekoFin.app"
  ln -s /Applications "$stage/Applications"
  codesign --verify --deep --strict "$stage/NekoFin.app"
  test -s "$stage/NekoFin.app/Contents/Resources/main.jsbundle"
  test "$(plutil -extract UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes raw "$stage/NekoFin.app/Contents/Info.plist")" = true
  dmg="$out/NekoFin-$version-macOS-$(uname -m).dmg"
  hdiutil create -ov -volname NekoFin -fs HFS+ -format UDZO -srcfolder "$stage" "$dmg"
  hdiutil verify "$dmg"
  exit 0
fi

# Only relaunch this copy, leaving any simulator or other checkout running.
app_pid() {
  local pid
  for pid in $(pgrep -x nekofin || true); do
    if [[ $(ps -p "$pid" -o comm=) == "$binary" ]]; then echo "$pid"; return 0; fi
  done
  return 1
}
if pid=$(app_pid); then kill "$pid"; fi
rsync -a --delete "$built/" "$app/"
echo "$app"
if [[ "$mode" == --debug ]]; then exec lldb -- "$binary"; fi
open -n "$app"
case "$mode" in
  --verify)
    codesign --verify --deep --strict \
      -R='entitlement["com.apple.security.app-sandbox"] exists and
          entitlement["com.apple.security.network.client"] exists and
          entitlement["com.apple.security.network.server"] exists' "$app"
    sleep 4
    app_pid || { echo "NekoFin exited during startup." >&2; exit 1; }
    ;;
  --logs) exec /usr/bin/log stream --info --style compact --predicate 'process == "nekofin"' ;;
  --telemetry) exec /usr/bin/log stream --info --style compact --predicate 'subsystem == "com.lonzzi.nekofin.mac"' ;;
esac
