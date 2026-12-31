# Ski Downrush

**Ski Downrush** is a 3D Downhill Daily Skiing Time-Trial web game inspired by [Downrush.net](https://downrush.net/), built with plain HTML, CSS, Three.js ES modules (`unpkg`), and Firebase v10 Modular SDK (`gstatic`) with **zero build configuration** for instant static hosting on Cloudflare Pages.

## Features

- **Daily Seeded 3,000 m Alpine Mountain (`YYYY-MM-DD`)**: Layered fractional Brownian motion (fBM) terrain seeded deterministically by today's UTC date so every player skis the exact same winding downhill mountain course each day (`z = 0` start gate to `z = -3000 m` finish banner).
- **Custom Snow & Cliff Shader + Alpine Atmosphere**:
  - Slope-based snow-to-granite blending (>32° cliffs reveal dark stratified alpine rock; gentle snow renders wind ripples and view-dependent sun-glint micro-sparkles).
  - Low-angle warm `DirectionalLight` (`#fff4e0`) with `PCFSoftShadowMap`, icy-blue `HemisphereLight`, procedural `Sky` shader baked into `PMREMGenerator`, `ACESFilmicToneMapping`, and icy-blue `FogExp2`.
- **Instanced Multi-Tier Snow-Dusted Pine Forest**: 3,600 daily-seeded pines rendered via 3 `THREE.InstancedMesh` draw calls with 7 nested whorls of drooping boughs, upper snow caps, and vertex-shader wind sway.
- **Articulated Procedural Skier, Physics & Carving Juice**:
  - Dynamic rig (skis, bindings, boots, bent knees, thighs, torso, helmet, goggles, poles) that pumps over bumps, crouches into a speed tuck, leans hard into carving turns, and extends in mid-air.
  - Slope-driven gravity acceleration, friction, turning drag, braking, crest launching, landing impact absorption, persistent dual ski carve tracks, dynamic snow spray particles, and a speed-widening FOV chase camera.
- **Daily Time-Trial Loop, Ghost Replay & Top 10 Leaderboard**:
  - Red-and-blue slalom flags, 3 timing checkpoints (`-750m`, `-1500m`, `-2250m`), and a checkered `FINISH` banner (`-3000m`).
  - Records position, speed, and lean angle at ~15 Hz, saves personal best runs in `localStorage`, and races a live semi-transparent cyan **Ghost Skier** from your personal best or today's Firestore Top 10 leaderboard (with **"Race this Ghost"** on every entry).

## Controls

- **Desktop**: `A`/`D` (or Arrow keys) steer • `S` (or Down) brake • `Space` jump • `R` quick restart • `P`/`Esc` pause
- **iPad / Touch**: Left half drags/touches to steer • Right half taps to jump • Right half swipes/holds down to brake

## Project Structure

```text
ski-downrush/
├── index.html               # Full-viewport canvas, importmap, HUD & leaderboard modal
├── style.css                # Full-screen iPad-friendly styles, HUD & modal UI
├── scene.js                 # WebGLRenderer, lighting, Sky PMREM, fog & module wiring
├── terrain.js               # Daily-seeded fBM terrain, snow/rock shader, height/normal API
├── trees.js                 # Instanced multi-tier snow-dusted pines & wind sway shader
├── skier.js                 # Articulated skier rig, slope physics, carve tracks, spray & chase cam
├── controls.js              # iPad multi-touch & desktop keyboard controls
├── game.js                  # 3000m slalom course, 15 Hz ghost replay, cyan Ghost Skier & daily loop
├── firebase.js              # Firebase v10 Modular SDK CDN setup, submitRun & getLeaderboard
├── main.js                  # Animation loop & HUD binding
├── _headers                 # Cloudflare Pages strict CSP & security headers
├── favicon.svg              # Alpine SVG icon
├── .gitignore               # Strict ignore rules for secrets, env files, and keys
├── .env.example             # Placeholder-only reference template (no real values)
└── scripts/
    └── scan-secrets.mjs     # Zero-dependency pre-commit secret scanner
```

## Enabling Global Firestore Leaderboards

1. Open `firebase.js` and paste your Firebase Web App config into `firebaseConfig` (public client identifiers only — never paste Admin SDK keys).
2. Configure strict Firestore Security Rules on `leaderboards/{date}/runs` allowing public reads and validated run submissions.
3. Without Firebase configured, the game automatically uses a local daily leaderboard fallback so ghost racing works out of the box.

## Deploying on Cloudflare Pages (Zero Build)

- **Framework preset**: None
- **Build command**: *(leave empty)*
- **Build output directory**: `/` (repository root)
