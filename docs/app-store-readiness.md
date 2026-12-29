# App Store readiness: Celestial Orrery (iOS)

Checked 26 December 2026 on branch `ios-app`, base commit `dd424d5`. Target: submit by 4 January, 7 January at the latest.

Status key: **pass** = already fine. **fixed** = changed in this check, since committed. **Root's step** = needs you (account, device, App Store Connect or a decision).

## Do these first

1. Review the two privacy-related fixes (usage strings and the Privacy link). CLAUDE.md requires your review.
2. On a real device, try Voice, Tools > Privacy, and the hand checks in section 9.
3. When the Apple account is approved, do section 3.

## 1. Privacy

| Item | Status | Detail |
|---|---|---|
| Privacy manifest, app | pass | No `PrivacyInfo.xcprivacy` in the app target, and none added. `AppDelegate.swift` and `SceneDelegate.swift` use no required-reason API, and the app collects and tracks nothing. `localStorage` is not one of those APIs. |
| Privacy manifest, Capacitor plugins | pass | Capacitor and Cordova ship their own manifests (no tracking, no collected data, no accessed APIs). A search of the six plugins' Swift sources found no required-reason API. If Apple's upload email reports a missing reason (ITMS-91053), add an app manifest then. |
| Microphone usage string | fixed | Added `NSMicrophoneUsageDescription`. The Voice button calls `webkitSpeechRecognition`, and iOS kills an app that reaches the microphone without this. |
| Speech recognition usage string | fixed | Added `NSSpeechRecognitionUsageDescription`, for the same reason. |
| Add-to-Photos usage string | fixed | Added `NSPhotoLibraryAddUsageDescription`. The app shows images with no long-press suppression, so "Save to Photos" can be offered and would crash without it. |
| Camera, location, motion strings | pass | Not needed: no file or camera input and no location or motion calls found in `src/`. |
| Voice works in the app | Root's step | The strings stop the crash. WKWebView may still refuse speech recognition, so test on a device. If it fails, hide the Voice button in the app. |
| In-app Privacy item | fixed | It pointed at `capacitor://localhost/privacy.html` with `target="_blank"`, which Capacitor hands to iOS and iOS cannot open. It now opens the public page in the in-app Safari view (`src/native/nativeBridge.ts`). Unit-tested, not tapped on a device. |
| Privacy policy page `/privacy` | pass | `public/privacy.html` exists. https://celestial-orrery.pages.dev/privacy returned 200. |
| App Store Connect privacy answers | Root's step | The policy and code support "Data Not Collected". Enter the URL above as the Privacy Policy URL. |
| Export compliance | Root's step | `ITSAppUsesNonExemptEncryption` is not set, so App Store Connect asks on each upload. The app's networking is HTTPS; answer it, or add the key as `false` if you agree it applies. |

## 2. Xcode "Update to recommended settings"

Status: **Root's step**. Nothing applied.

This list is **predicted** from `project.pbxproj` (`LastUpgradeCheck = 0920`, Xcode 27.3 installed). I did not open the Xcode dialog, so compare it with what Xcode actually shows.

| Likely change | Safe? |
|---|---|
| Bump `LastUpgradeCheck` | Yes, bookkeeping only. |
| `ENABLE_USER_SCRIPT_SANDBOXING = YES` | Yes, the project has no script build phases. |
| `ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS = YES` | Yes, adds generated symbols only. |
| `DEAD_CODE_STRIPPING = YES` | Yes, rebuild and launch once afterwards. |
| String Catalog / `SWIFT_EMIT_LOC_STRINGS` settings | Yes, the app has no native localised strings. |
| Extra compiler warnings | Yes, warnings only. |
| Newer C++ language standard | Probably, the target has no C++ of its own. Rebuild to confirm. |
| Remove `CODE_SIGN_IDENTITY = "iPhone Developer"` | Safe with automatic signing, but it is a signing change: leave it until the paid team is set up. |

None of these is needed to submit. Applying them close to the deadline adds risk for no gain.

## 3. Signing

| Item | Status | Detail |
|---|---|---|
| Bundle ID | pass | `PRODUCT_BUNDLE_IDENTIFIER = com.sba311paw.celestialorrery;` in Debug and Release, both at `dd424d5` and in the working copy. No `.test` ID is present. Matches `capacitor.config.ts`. |
| Development team | pass | `DEVELOPMENT_TEAM = 234LL79423;` in Debug and Release, **uncommitted only**. `dd424d5` has none. Leave `project.pbxproj` out of the commit. |
| After the paid account is approved | Root's step | See below. |

1. In Xcode, App > Signing & Capabilities, pick the paid team. `DEVELOPMENT_TEAM` changes to its ID; decide then whether to commit it.
2. Register `com.sba311paw.celestialorrery` as an App ID (automatic signing can do this).
3. Create the App Store Connect record with that bundle ID. The bundle ID cannot be changed after a build is uploaded.
4. Run `npm run ios:build`, then Product > Archive in Xcode, then Distribute App > App Store Connect.

## 4. App basics

| Item | Status | Detail |
|---|---|---|
| Version and build | pass | `MARKETING_VERSION = 1.0`, `CURRENT_PROJECT_VERSION = 1`. Raise the build number for each re-upload. |
| App icon | pass | 1024 x 1024, no alpha (checked with `sips`). |
| Launch screen | pass | `LaunchScreen.storyboard` with the `Splash` image, 2732 x 2732. |
| Home screen name | pass | `CFBundleDisplayName` = `Orrery`. |
| App Store name | Root's step | Enter "Celestial Orrery" in App Store Connect. Availability is only known then. |
| Debug or test text on screen | pass | Source search found none shown in normal use. The fit-debug overlay needs `?fitdebug=1`; crash breadcrumbs go to the console; the "Install app" item is hidden in the app. This was a code search, not a walk through every screen. |

Since that check (prompts 62-71): minimum iOS is 16.4, and the app has a crash-loop guard, a Reload view button and a Help & Support row. Other changes are listed in [the iOS docs](ios/README.md). None of these was re-checked on a device here.

## 5. Guideline 4.2: native features

Status: **pass** (features exist; Apple still judges 4.2).

| Feature | File |
|---|---|
| Share sheet (link plus a picture of the view; every download and export) | `src/native/nativeBridge.ts` |
| Haptic tap on selecting a planet or spacecraft | `src/native/nativeBridge.ts` |
| Crash recovery (reopens the last view) | `src/native/crashRecovery.ts`, `src/main.tsx` |
| Crash breadcrumbs | `src/native/crashBreadcrumbs.ts` |
| Offline message with Retry | `src/native/nativeBridge.ts` |
| In-app Safari view for links and VR | `src/native/nativeBridge.ts`, `src/native/NativeVrMenuItem.tsx` |
| Rendering pauses behind the Safari view | `src/native/renderPause.ts` |
| Splash held until the first frame | `src/native/nativeBridge.ts`, `capacitor.config.ts` |
| Status bar style | `src/native/nativeBridge.ts` |
| Phone-specific layout | `src/native/appPhone.ts` |
| Ships its web assets, so it opens offline | `capacitor.config.ts` (`webDir: 'dist'`) |

In the review notes, name Share, haptics, offline use and landings (Root's step).

## 6. CLAUDE.md

Status: **pass**. The "Working rules" block is present and already committed. Nothing added.

## 7. Screenshots

Status: **done** (26 December 2026). iPhone shots from commit `55b65e3`; iPad shots retaken from that commit plus the two iPad layout fixes, since committed in `074fee6`.

Five iPhone 6.9-inch (1320 x 2868) and five iPad 13-inch (2064 x 2752) PNGs without alpha are in `~/orrery-app-store-shots/`, listed in its `README.md`. **This is the final set to upload.**

| Item | Status | Detail |
|---|---|---|
| iPhone shots | done | Opening view, Jupiter with moons, Voyager 1, Mars surface, Events sheet. |
| iPad shots | done | Same five; shot 5 is the Alerts panel, as iPad has no Events sheet. Taken with the simulator set to full-screen apps, so there is no resize corner. |
| iPad top toolbar under the status bar | fixed | `sm:py-2` replaced the safe-area top padding from 640 px wide up. `src/App.tsx`, tested in `prompt50IpadLayout.test.ts`. |
| iPad "Retrograde" badge over the download button | fixed | Six 44 pt buttons left the badge no room. The buttons now drop to their own line when needed (`src/components/TelemetryCard.tsx`). |

### How to take them again

| # | Shot | How to get there |
|---|---|---|
| 1 | Opening view | Launch and wait for the first frame. |
| 2 | A planet with moons | Tap Jupiter. |
| 3 | Voyager | Menu > Voyager 1 & 2. |
| 4 | A landing | Tap Mars > Land on Mars. |
| 5 | Events | Events button. |

6.9-inch iPhone (iPhone 18 Pro Max, installed; expect 1320 x 2868):

```sh
mkdir -p ~/Desktop/orrery-shots
npm run ios:build
xcrun simctl boot "iPhone 18 Pro Max"
open -a Simulator
npx cap run ios --target-name "iPhone 18 Pro Max"
xcrun simctl status_bar "iPhone 18 Pro Max" override --time "9:41" --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
# set up each view in the Simulator, then run the matching line
xcrun simctl io "iPhone 18 Pro Max" screenshot ~/Desktop/orrery-shots/iphone-1-opening.png
xcrun simctl io "iPhone 18 Pro Max" screenshot ~/Desktop/orrery-shots/iphone-2-moons.png
xcrun simctl io "iPhone 18 Pro Max" screenshot ~/Desktop/orrery-shots/iphone-3-voyager.png
xcrun simctl io "iPhone 18 Pro Max" screenshot ~/Desktop/orrery-shots/iphone-4-landing.png
xcrun simctl io "iPhone 18 Pro Max" screenshot ~/Desktop/orrery-shots/iphone-5-events.png
```

13-inch iPad (expect 2064 x 2752):

```sh
xcrun simctl boot "iPad Pro 13-inch (M5)"
npx cap run ios --target-name "iPad Pro 13-inch (M5)"
xcrun simctl status_bar "iPad Pro 13-inch (M5)" override --time "9:41" --batteryState charged --batteryLevel 100 --wifiBars 3
xcrun simctl io "iPad Pro 13-inch (M5)" screenshot ~/Desktop/orrery-shots/ipad-1-opening.png
xcrun simctl io "iPad Pro 13-inch (M5)" screenshot ~/Desktop/orrery-shots/ipad-2-moons.png
xcrun simctl io "iPad Pro 13-inch (M5)" screenshot ~/Desktop/orrery-shots/ipad-3-voyager.png
xcrun simctl io "iPad Pro 13-inch (M5)" screenshot ~/Desktop/orrery-shots/ipad-4-landing.png
xcrun simctl io "iPad Pro 13-inch (M5)" screenshot ~/Desktop/orrery-shots/ipad-5-events.png
```

Check sizes with `sips -g pixelWidth -g pixelHeight ~/Desktop/orrery-shots/*.png`.

## 8. Other risks found

| Item | Status | Detail |
|---|---|---|
| Download / Export buttons (image, JSON, CSV, PDF, Markdown, QR, USDZ) | fixed | In the app they open the iOS share sheet with the file (Save to Files; Save Image for pictures) and no longer say "Saved". A large file may first show "… is ready. Save or share". The website downloads as before. It uses the web share API in the app's web view, so no new plugin. Unit-tested, not tapped on a device. |
| Share | fixed | Sends a PNG of the current view with the link; the link alone if iOS refuses the picture. Not tapped on a device. |
| Other platforms named (Android XR, Quest, PC VR) | fixed | The app hides the platform rows in the AR panel, lists only Apple Vision Pro in the setup guide (iPad), and its "not available" messages name no platform. Website unchanged. |
| AR on iPhone | fixed | AR Mode and AR Spatial are gone from the View menu, and the AR toggle does nothing, so the "No WebXR AR device" banner cannot appear. |
| Export Orbital Data sheet on phone | fixed | Buttons in two columns; title, JD line and file name wrap; Sync Epoch moved from the near-empty top row to the buttons; borderless X. Checked in a browser at 393 x 759. |
| Long label line, upright opening view | fixed | Upright lines are at most 89 px. A name with no spot that close stays hidden; all nine show at every size and date the tests cover. |
| `UIRequiredDeviceCapabilities` = `armv7` | Root's step | Old template value. Not changed; consider `arm64` if the upload check objects. |
| `IOS-APP.md` "Known limits" | done | Downloads, app icon and `ALLOWED_ORIGINS` marked as fixed or done. |
| Support URL | Root's step | `public/support.html`. Support URL = https://celestial-orrery.pages.dev/support (the page is on `main` since `fa590be`; check it shows the Help page before submitting). Marketing URL unchanged. |
| Other listing fields | Root's step | Description, keywords, category, age rating, price. |

## 9. iPhone hand checks

1. Menu > Export Orbital Data > **Download .pdf**: the share sheet opens; choose Save to Files and open the file in Files. Repeat with **Download .json**.
2. Tap **Share** (upright: Menu > Share): the sheet offers **Save Image**; the picture in Photos matches the screen.
3. Open **More > View**: no AR items, no AR banner, no Android or Quest wording.
4. Close and reopen the app, upright: every planet name, Neptune's too, sits near its planet with a short line.

## Verification

| Command | Status |
|---|---|
| `npm test` | pass: 1916 passed, 3 skipped, 207 files (rerun after prompts 62-71) |
| `npm run build` | pass |
| `npx cap sync ios` | pass |
| `npm run ios:build` | pass |

No Xcode compile or device run was part of this check.

## 10. iPad hand checks

1. On an iPad, upright then sideways: "Celestial Orrery" and the toolbar buttons sit fully below the clock and date.
2. Tap Jupiter (or any planet whose card shows Retrograde or Stationary): the badge is on its own line and the download button opens the export panel.
