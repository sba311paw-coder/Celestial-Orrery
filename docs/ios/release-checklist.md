# Release checklist

[Back to the iOS docs](README.md)

## Done

- [x] Phone polish
- [x] Privacy page live on `main` (26 December 2026)
- [x] Fonts bundled inside the app
- [x] Store screenshots
- [x] Listing text (see [App Store listing](app-store-listing.md); paste in the full description)
- [x] Final iPhone walk-through

## After Apple approves the developer account

Do these in order.

- [ ] In Xcode, switch signing to the paid team (see [signing](../app-store-readiness.md#3-signing)). Do not commit the `DEVELOPMENT_TEAM` line.
- [ ] Review Xcode's [recommended settings](../app-store-readiness.md#2-xcode-update-to-recommended-settings). None is needed to submit.
- [ ] Run `npm run ios:build`.
- [ ] In Xcode, choose **Product > Archive**, then upload to App Store Connect.
- [ ] Answer **App Privacy**: "Data Not Collected".
- [ ] Set the age rating to **4+**.
- [ ] Paste in the [listing](app-store-listing.md) and add the screenshots.
- [ ] Submit for review.

## Then update the website and Android

- [ ] Merge `ios-app` into `main`, so the website and Android get the fixes. Review it first: a merge is hard to undo.
