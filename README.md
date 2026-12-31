# Ski Downrush

**Ski Downrush** is a 3D Downhill Daily Skiing Time-Trial web game inspired by [Downrush.net](https://downrush.net/), built with plain HTML, CSS, and Three.js ES modules loaded directly via CDN (`unpkg`) with **zero build configuration** for instant static hosting on Cloudflare Pages.

## Key Features

- **Zero-Build Static Architecture**: Pure HTML5, CSS3, and native browser ES modules (`importmap` + pinned `three@0.172.0` from `unpkg.com`). No Node bundlers or build steps required.
- **Daily Seeded Alpine Mountain (`YYYY-MM-DD`)**: Layered fractional Brownian motion (fBM) noise seeded deterministically by today's UTC date (`YYYY-MM-DD`) so every player skis the exact same winding downhill mountain course each day.
- **Custom Snow & Cliff Shader**:
  - Slope-based material blending: gentle terrain renders as crisp textured snow with view-dependent sun-glint specular micro-sparkles; faces steeper than **32°** transition into layered dark alpine granite/slate rock.
  - Cool glacier-blue ambient shadow tinting paired with warm low-angle sunlight highlights.
- **Atmospheric Lighting & Reflections**:
  - Low-angle warm `DirectionalLight` (`#fff4e0`) with `PCFSoftShadowMap` shadows.
  - Icy-blue `HemisphereLight` (`#a8c7ff` sky / `#5d6f8f` ground bounce).
  - Procedural `Sky` shader fed into `PMREMGenerator` for realistic alpine environment lighting.
  - Pale icy-blue `FogExp2` (`#c6d8eb`) for distant ridge depth and `ACESFilmicToneMapping` (`exposure = 1.05`).
- **Mobile & iPad Ready**: Pixel ratio capped at `Math.min(window.devicePixelRatio, 2)` and `touch-action: none` for responsive touch controls.
- **Smooth Slope Inspection Glide**: Built-in camera glide tracks smoothly down the winding daily course with HUD controls to pause/resume, adjust glide speed, switch inspection vantage points, or reset to the summit.

## Project Structure

```text
ski-downrush/
├── index.html               # Full-viewport canvas, importmap, and minimal HUD
├── style.css                # Full-screen iPad-friendly styling & HUD overlay
├── scene.js                 # Three.js renderer, lighting, Sky PMREM, and fog
├── terrain.js               # Daily-seeded fBM terrain, snow/rock shader, height/normal API, and glide camera
├── main.js                  # Application loop, HUD telemetry, and controls
├── _headers                 # Cloudflare Pages security headers
├── .gitignore               # Strict ignore rules for env files, keys, and local artifacts
├── .env.example             # Placeholder-only reference template (no real values)
├── scripts/
│   └── scan-secrets.mjs     # Zero-dependency pre-commit secret scanner
└── README.md
```

## Terrain Module API (`terrain.js`)

- `getDailySeed()`: Returns today's deterministic UTC date string (`YYYY-MM-DD`) and numeric seed.
- `getTerrainHeight(x, z)`: Exact procedural elevation at world `(x, z)` for grounding skiers, gates, and trees.
- `getTerrainNormal(x, z)`: Exact unit surface normal (`THREE.Vector3`) at world `(x, z)` for slope alignment and carving physics.
- `getCourseCenterX(z)`: Returns the winding downhill centerline X coordinate at distance `z`.

## Running Locally

Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Deploying on Cloudflare Pages (Zero Build)

- **Framework preset**: None
- **Build command**: *(leave empty)*
- **Build output directory**: `/` (repository root)

## Security Hygiene

- Never commit `.env`, `.env.local`, `serviceAccountKey.json`, `firebase-config.json`, private keys (`*.pem`, `*.key`), or personal tokens.
- Run the included secret scanner before commits:

```bash
node scripts/scan-secrets.mjs
```
