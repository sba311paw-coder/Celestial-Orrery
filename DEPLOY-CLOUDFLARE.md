# Deploying Celestial Orrery on Cloudflare Pages ($0 Free Plan)

This guide walks you through hosting **Celestial Orrery** on **Cloudflare Pages** so it can serve a large public audience for **$0/month** with no risk of surprise charges.

---

## Why Cloudflare Pages Free Plan?

- **Unlimited static traffic:** The entire 3D app (`index.html`, JavaScript, CSS, icons, offline page, and service worker) is served as static files with **no bandwidth limit and no request limit**.
- **~100,000 free API calls per day:** The small server side (`/api/*` live NASA/JPL/SIMBAD/ESO proxies and `/.well-known/assetlinks.json`) runs as **Cloudflare Pages Functions** with built-in edge caching (7 days for images, 24 hours for NASA image searches).
- **Safe if you ever hit the daily API limit:** If a viral day ever uses all 100,000 free Function calls, live-data API calls simply stop until **midnight UTC** — the 3D Solar System, Galaxy Explorer, interiors, and black hole close-up still open normally and fall back to their built-in datasets and starfield.
- **Cannot create a bill:** Cloudflare Pages' free plan does **not** require a credit card and will never auto-charge you.
- **AI briefing stays off:** On Cloudflare, `/api/astronomy/briefing` always returns a quiet disabled response (`503`) and the Gemini SDK is never bundled or called.

---

## Step-by-Step Setup (About 5 Minutes)

### 1. Push this repository to GitHub
Make sure your latest `Celestial-Orrery` code (including the `functions/` folder and `public/_headers`) is pushed to your GitHub repository.

### 2. Create a Cloudflare Pages project
1. Sign in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) (create a free account — no payment card needed).
2. In the left sidebar, go to **Workers & Pages**.
3. Click **Create** → choose the **Pages** tab → click **Connect to Git**.
4. Authorize GitHub if asked, then select your **`Celestial-Orrery`** repository and click **Begin setup**.

### 3. Enter the build settings
Fill in these exact values:

| Setting | Value |
| :--- | :--- |
| **Production branch** | `main` (or your default branch) |
| **Framework preset** | **None** |
| **Build command** | `npm install && npm run build` |
| **Build output directory** | `dist` |

Cloudflare automatically detects the `functions/` folder in the repository root and deploys:
- `functions/api/[[path]].ts` for all `/api/*` routes
- `functions/.well-known/assetlinks.json.ts` for Android Trusted Web Activity verification

### 4. Add environment variables
Expand **Environment variables (advanced)** and add:

| Variable | Value | Required? |
| :--- | :--- | :--- |
| `NODE_VERSION` | `22` | **Yes** |
| `ANDROID_SHA256_FINGERPRINTS` | Your existing comma-separated SHA-256 signing fingerprint(s) from PWABuilder / Google Play App Signing | Only if using the Android TWA app |
| `ANDROID_PACKAGE_NAME` | Leave unset to use `com.sba311paw.celestialorrery`, or set a custom Android ID | Optional |
| `ALLOWED_ORIGINS` | Comma-separated extra origins allowed to call `/api/*` (for example `capacitor://localhost,https://localhost`) | Optional (same-origin is always allowed automatically) |

> **Do not add** any Gemini API keys or `AI_BRIEFING_ENABLED` on Cloudflare — the AI briefing is intentionally disabled on Cloudflare to guarantee $0 operation.

### 5. Deploy
1. Click **Save and Deploy**.
2. Wait ~1–2 minutes for Cloudflare to install dependencies, build `dist/`, and publish your site to `https://<your-project>.pages.dev`.
3. Every future `git push` to your main branch automatically rebuilds and redeploys.

---

## Quick Verification After First Deploy

Open your new `https://<your-project>.pages.dev` URL and check:
1. `GET /api/health` returns `{"ok":true,"groundingConfigured":false,"briefingEnabled":false}`.
2. `GET /api/exoplanets/count` returns a live confirmed exoplanet count.
3. `GET /api/space-images/search?q=Andromeda%20galaxy` returns up to 6 NASA images.
4. `GET /.well-known/assetlinks.json` returns your Android TWA JSON (or `404` if `ANDROID_SHA256_FINGERPRINTS` is not set).
5. The 3D Solar System loads with the real ESO Milky Way sky backdrop, NASA planetary maps, and offline PWA support.

---

## Updating Your Android App (PWABuilder)

When you move from your previous host to Cloudflare Pages (or a custom domain connected to Cloudflare Pages):
1. Keep the **exact same `ANDROID_SHA256_FINGERPRINTS`** value in Cloudflare Pages → **Settings → Environment variables**.
2. In [PWABuilder](https://www.pwabuilder.com/), enter your new Cloudflare Pages URL and rebuild the Android Trusted Web Activity using your **same existing signing key** so Google Play accepts it as an update with no browser address bar.

---

## Adding a Custom Domain (Optional)
In your Cloudflare Pages project, open **Custom domains → Set up a custom domain** to attach your own domain with free automatic HTTPS. Because Celestial Orrery uses relative `/api/...` paths and automatic same-origin CORS, no code changes or rebuilds are needed when changing domains.
