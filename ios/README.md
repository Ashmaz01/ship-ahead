# Ship Ahead for iOS

A small native app that bundles the same web build as Android (`dist/`) and shows it in a WKWebView. Pages load from `shipahead://shipahead.ashmaz.app/`; `GameSchemeHandler` serves the bundled files and forwards `/api/` requests to the live rooms server, so pass-and-play works offline and online rooms need no server change.

The Xcode project is generated, not committed. The `Ship Ahead iOS` workflow on GitHub Actions (`macos-26`, Xcode 26):

1. builds the web game and copies it to `ios/build/game`,
2. runs `xcodegen` to create `ShipAhead.xcodeproj`,
3. builds for the iPhone simulator, launches it and saves a screenshot artifact,
4. on pushes (not pull requests), when the secrets below exist, archives a signed Release build and uploads it to App Store Connect. Build numbers are `run_number.run_attempt`; the version is `MARKETING_VERSION` in `project.yml`.

## One-time setup

1. In Certificates, Identifiers & Profiles, register the App ID `com.ashmaz.shipahead.volcanicmath`.
2. In App Store Connect, create the app (iOS) with that bundle ID.
3. In App Store Connect, Users and Access, Integrations, App Store Connect API, create a Team key with the **Admin** role (cloud signing needs it) and download the `.p8`.
4. Add these repository Actions secrets:
   - `ASC_KEY_ID`: the key ID
   - `ASC_ISSUER_ID`: the issuer ID shown above the keys list
   - `ASC_KEY_P8`: the `.p8` file as base64 (`base64 -i AuthKey_XXXX.p8 | pbcopy` on a Mac, or `base64 -w0` on Linux)
   - `APPLE_TEAM_ID`: the 10-character Team ID from the Membership page

The workflow only uploads. Submitting a build for review stays a manual step in App Store Connect.

## Building locally (Mac)

```sh
npm ci && npm run build
mkdir -p ios/build/game && rsync -a --delete --exclude server --exclude .openai dist/ ios/build/game/
cd ios && brew install xcodegen && xcodegen generate && open ShipAhead.xcodeproj
```
