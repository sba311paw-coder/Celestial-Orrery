# Solar System Scope 2K Planet & Sky Textures (Optional Local Drop-in)

- **Source:** https://www.solarsystemscope.com/textures
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/
- **Required Credit Line:** `Textures: Solar System Scope, CC BY 4.0`

## Status in Automated Build

Direct automated downloads from `solarsystemscope.com` returned an HTTP `202` HTML bot-challenge page in the build environment, so these textures were not committed automatically. Celestial Orrery automatically falls back to its built-in procedural surfaces, clouds, night-lights, and Saturn ring textures when these files are absent.

## Optional Manual Drop-In Filenames

To enable the Solar System Scope 2K textures locally or in your deployment, download the 2K files from `https://www.solarsystemscope.com/textures` and save them in this folder (`public/textures/ssc/`) with these exact filenames:

1. `2k_sun.jpg` — Sun photosphere map
2. `2k_mercury.jpg` — Mercury surface albedo map
3. `2k_uranus.jpg` — Uranus cloud-band map
4. `2k_saturn_ring_alpha.png` — Saturn ring color & alpha map
5. `2k_venus_atmosphere.jpg` — Venus sulfuric-acid atmosphere cloud deck
6. `2k_earth_nightmap.jpg` — Earth night-side city lights map
7. `2k_earth_clouds.jpg` — Earth global cloud cover map

Once present in `public/textures/ssc/`, the app detects and applies them automatically on demand while preserving the CC BY 4.0 attribution in Credits.
