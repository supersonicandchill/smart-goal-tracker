#!/usr/bin/env bash
# Archives the iOS app and uploads it to App Store Connect. Run on your Mac, from the repo root,
# AFTER `npm install`, `npx cap add ios`, and `npm run ios:sync`.
# Requires Xcode signed in to your Apple ID (Xcode > Settings > Accounts) for team 7PXATQ599P.
set -euo pipefail

TEAM_ID="7PXATQ599P"
cd "$(dirname "$0")/../ios/App"

# Capacitor projects use either App.xcworkspace (CocoaPods) or App.xcodeproj (Swift Package Manager).
if [ -d App.xcworkspace ]; then CONTAINER=(-workspace App.xcworkspace); else CONTAINER=(-project App.xcodeproj); fi

SDK_VERSION="$(xcrun --sdk iphoneos --show-sdk-version)"
echo "==> Building against iOS SDK $SDK_VERSION ($(xcodebuild -version | head -1))"
case "$SDK_VERSION" in
  27.1*|27.[2-9]*|2[89].*|[3-9][0-9].*) ;;
  *) echo "STOP: iOS SDK $SDK_VERSION is older than 27.1. Install/select the newer Xcode first:"
     echo "      sudo xcode-select -s /Applications/Xcode.app   (or the newer Xcode's path)"; exit 1 ;;
esac

rm -rf build
echo "==> Archiving (Release build)"
xcodebuild "${CONTAINER[@]}" -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/SMRTGoals.xcarchive \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM_ID" CODE_SIGN_STYLE=Automatic archive

echo "==> Exporting and uploading to App Store Connect"
xcodebuild -exportArchive -archivePath build/SMRTGoals.xcarchive \
  -exportOptionsPlist ../../scripts/ExportOptions.plist -exportPath build/export \
  -allowProvisioningUpdates

echo "==> Done. The build appears in App Store Connect > TestFlight after Apple finishes processing (about 5-15 min)."
