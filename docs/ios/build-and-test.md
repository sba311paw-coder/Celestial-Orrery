# Build and test the iOS app

[Back to the iOS docs](README.md)

You need a Mac with Xcode. The full list is in [the iOS app notes](../../IOS-APP.md#requirements).

## Build and run

1. Switch to the `ios-app` branch.
2. The first time only, run `npm install`.
3. Run `npm run ios:build`. This builds the web app and copies it into the iOS project.
4. Run `npx cap open ios`. Xcode opens.
5. Pick a Simulator or your iPhone in the toolbar at the top.
6. Press **Cmd+R** to run.

After any change to the web code, do steps 3 and 6 again.

## Install on a real iPhone (free Personal Team)

You do not need a paid developer account for this. The app stops opening after **7 days**. Run it from Xcode again to get another 7 days.

1. Connect the iPhone to the Mac with a cable. Tap **Trust** if the phone asks.
2. In Xcode, select **App**, then **Signing & Capabilities**.
3. Under **Team**, pick your own name (it says "Personal Team").
4. If the phone asks for Developer Mode, turn it on in **Settings > Privacy & Security > Developer Mode** and restart the phone.
5. Pick your iPhone in the toolbar and press **Cmd+R**.
6. If the phone says the developer is not trusted, open **Settings > General > VPN & Device Management**, tap your developer profile, then tap **Trust**. Open the app again.

## Never commit the team line

Picking a team adds a `DEVELOPMENT_TEAM` line to `ios/App/App.xcodeproj/project.pbxproj`. That line is personal. **Never commit it.**

Before each commit, run `git status`. Leave `project.pbxproj` out if the team line is its only change.

## What the Simulator cannot show well

- **3D is slow.** The first load can take up to a minute. Judge speed on a real iPhone.
- **Search and the keyboard.** The Simulator uses your Mac's keyboard, so the on-screen keyboard may not appear. To test search as on a phone, turn off **I/O > Keyboard > Connect Hardware Keyboard** in the Simulator menu.

## Crash breadcrumbs

The app keeps a short log of its recent steps. If the last run was cut off, it prints that log on the next start.

1. Run the app from Xcode.
2. Type `[breadcrumb]` in the filter box of the Xcode log. If there was a crash, you will see the line "previous run was cut off" and, under it, the last steps before the crash. Each of these lines starts with `[breadcrumb]`.
3. Opening the phone Menu writes `menu-open` (number of rows, list height and visible height). Closing it writes `menu-close`.

The code is in [crashBreadcrumbs.ts](../../src/native/crashBreadcrumbs.ts).

## Automated tests

Run `npm test`.

## Hand checks

- [iPhone hand checks](../app-store-readiness.md#9-iphone-hand-checks)
- [iPad hand checks](../app-store-readiness.md#10-ipad-hand-checks)
- [Phone sheet hand check](../phone-sheet-rules.md#iphone-hand-check-10-minutes-one-pass)

## Store screenshots

The screenshots are in `~/orrery-app-store-shots/`, which is outside the repo. The `README.md` in that folder lists each picture.

To retake them, see [the screenshot steps](../app-store-readiness.md#how-to-take-them-again).
