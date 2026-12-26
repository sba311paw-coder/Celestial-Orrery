# Celestial Orrery for iPhone and iPad

A Capacitor 8 app that ships the built web app (`dist/`) inside it, so it opens without a connection.

## Requirements

- macOS with Xcode (built with Xcode 27.3) and an iOS Simulator runtime
- Node 22 or newer, then `npm install`
- No Apple account is needed for the Simulator

## Build

```sh
npm run ios:build
```

This builds the web app with `VITE_API_BASE=https://celestial-orrery.pages.dev` and copies it into `ios/`.
Run it again after any web change. `npm run build` (the website) is unchanged.

## Open in Xcode

```sh
npx cap open ios
```

Pick a Simulator in the toolbar and press Run. To run on a real device you have to choose your own
signing team under **App > Signing & Capabilities**; none is set in the project.

## Run in the Simulator from the terminal

```sh
npx cap run ios --target-name "iPhone 17"
npx cap run ios --target-name "iPad Pro 11-inch (M5)"
```

`npx cap run ios` copies whatever is in `dist/` into the app. If you have run `npm run build` since your last
`npm run ios:build`, run `npm run ios:build` again first, or the app's API calls will fail.

`npx cap run ios --list` shows the other Simulators. The first load can take up to a minute in the Simulator.

## API access

The live API only answers origins listed in `ALLOWED_ORIGINS` in the Cloudflare project.
`capacitor://localhost`, the app's origin, was added to Production on 25 December 2026.

## What differs from the website

All of it is in `src/native/nativeBridge.ts`, loaded only inside the app.

- No service worker
- Light status bar text; splash screen hidden once the first frame is drawn
- Light haptic tap when a planet or spacecraft is selected
- **Share** button in the top bar for the current view (shares a website link)
- Copy/share controls and **Share QR** build website links
- VR Mode (dock button and a **Tools > VR Mode** item) and external links open in the in-app Safari view
- The XR setup guide reads "iOS app" and offers **Open in Safari for VR**
- Offline message with **Retry** when a download fails with no connection (Retry reloads the current view)

To test the offline message, turn off the Mac's Wi-Fi: the Simulator uses the Mac's network.

## Known limits

- **Fixed:** file downloads (screenshots, PDF and JSON exports) open the iOS share sheet. Unit-tested, not yet tried on a device.
- **Fixed:** the app icon is now 1024×1024 art.
- **Done:** `capacitor://localhost` is in `ALLOWED_ORIGINS` (Production, 25 December 2026).
