# Orrery iOS app: documentation

This folder is the starting point for the iOS app. The work is on the `ios-app` branch.

## What the app is

The iOS app is the Celestial Orrery web app wrapped with [Capacitor](https://capacitorjs.com/). The built web files ship inside the app.

It is one app for iPhone, iPad and Apple Vision Pro. The Xcode project targets iPhone and iPad, and Vision Pro runs it as an iPad app.

| | |
|---|---|
| Bundle ID | `com.sba311paw.celestialorrery` |
| Name on the home screen | Orrery |
| Name in the App Store | Celestial Orrery |

## Decisions from prompts 62–71 (December 2026)

- **Opening state:** today's local date, at 1 day/s.
- **Layout:** one width rule. Foldables count as phones; iPad layout starts above 743 px.
- **In the app:** no keyboard hints. After an outside page closes, the 3D view resumes.
- **Stability:** a crash-loop guard and a Reload view button. The Menu scroll and safe areas are fixed.
- **Minimum iOS:** 16.4. `scripts/pin-ios-version.mjs` restores it after Capacitor updates.
- **Support:** the `/support` page, opened from the Help & Support row.
- **Content:** updated moon counts, Titan facts, BH4, BH21, STORM 58, Voyager 1 light-day wording, Gaia wording on M31, M33 and the LMC, Gaia DR4 credits, the Euclid line on Abell 3128, and the Roman first images gallery with "Seen by Roman" buttons.
- **Real size:** Cassini and Parker fixes, then placement and lines for all spacecraft.

## All iOS docs

In this folder:

- [Build and test](build-and-test.md): run it in the Simulator or on your iPhone.
- [Release checklist](release-checklist.md): what is done and what is left before launch.
- [App Store listing](app-store-listing.md): the text to paste into App Store Connect.

Elsewhere in the repo:

- [App Store readiness check](../app-store-readiness.md): privacy, signing, screenshots and hand checks.
- [Phone sheet rules](../phone-sheet-rules.md): how sheets and cards behave on a phone, with a 10-minute hand check.
- [iOS app notes](../../IOS-APP.md): requirements, terminal commands and how the app differs from the website. Some of it is out of date.
- [Privacy page](../../public/privacy.html): the source of the live privacy policy.

## Settings files

- [capacitor.config.ts](../../capacitor.config.ts): app ID, app name and splash screen.
- [Info.plist](../../ios/App/App/Info.plist): home screen name, permission messages and screen orientations.
- [package.json](../../package.json): the `ios:build` script.
