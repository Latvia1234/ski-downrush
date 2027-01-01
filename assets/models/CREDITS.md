# 3D Model Assets (`assets/models/`)

All `.glb` models in this folder have been verified in **Three.js 0.172.0** using standard `GLTFLoader` with **zero WASM decoders** (fully compatible with the strict Cloudflare Pages CSP in `_headers`).

## Asset Manifest

| File | Category | Size | Triangles | Rig / Structure | Source & License |
| --- | --- | ---: | ---: | --- | --- |
| `alpine_fir.glb` | Tree (Douglas Fir) | ~1.0 MB | 4,326 | 2 meshes (`Trunk_Bark`, `Foliage_Needles`), 12.0 m tall, base at `y = 0` | SeedThree (MIT) |
| `alpine_pine.glb` | Tree (Ponderosa Pine) | ~1.9 MB | 11,971 | 2 meshes (`Trunk_Bark`, `Foliage_Needles`), 12.0 m tall, base at `y = 0` | SeedThree (MIT) |
| `skier_human_red.glb` | Rigged Human (Red Jacket) | ~1.0 MB | 6,732 | 80-bone 3ds Max Biped rig (`Bip01`), 1.8 m tall, feet at `y = 0` | Microsoft Rocketbox via `rocketbox-threejs` (MIT) |
| `skier_human_blue.glb` | Rigged Human (Blue/White Jacket) | ~0.9 MB | 7,084 | 80-bone 3ds Max Biped rig (`Bip01`), 1.8 m tall, feet at `y = 0` | Microsoft Rocketbox via `rocketbox-threejs` (MIT) |
| `skis_carving.glb` | Skis (Black/Silver Carving) | ~1.6 MB | 19,974 | 1 mesh, PBR textures, bindings included | Mint.gg (`skis`, CC0 1.0) |
| `skis_racing.glb` | Skis (White/Blue Racing) | ~1.6 MB | 19,952 | 1 mesh, PBR textures, bindings included | Mint.gg (`cross-country-skis`, CC0 1.0) |
| `ski_poles.glb` | Ski Poles | ~1.3 MB | 19,746 | 1 mesh, grips, straps & baskets | Mint.gg (`ski-poles`, CC0 1.0) |
| `ski_boots.glb` | Ski Boot (4-Buckle Alpine) | ~1.6 MB | 19,546 | 1 mesh, PBR textures | Mint.gg (`ski-boots`, CC0 1.0) |
| `ski_helmet_white.glb` | Ski Helmet (White) | ~1.5 MB | 18,430 | 1 mesh, vents, ear pads & chin strap | Mint.gg (`ski-helmet`, CC0 1.0) |
| `ski_helmet_orange.glb` | Ski Helmet (Orange Racing) | ~1.3 MB | 18,838 | 1 mesh, vents, ear pads & chin strap | Mint.gg (`orange-ski-helmet`, CC0 1.0) |
| `ski_goggles.glb` | Ski Goggles (Amber Mirror) | ~1.1 MB | 19,648 | 1 mesh, matte black frame & amber reflective lens | Mint.gg (`black-ski-goggles`, CC0 1.0) |
| `boulder_granite_a.glb` | Boulder (Photogrammetry A) | ~2.1 MB | 14,844 | 1 mesh, 1K PBR albedo/normal/ARM | Poly Haven (`rock_07`, CC0 1.0) |
| `boulder_granite_b.glb` | Boulder (Photogrammetry B) | ~1.9 MB | 12,416 | 1 mesh, 1K PBR albedo/normal/ARM | Poly Haven (`rock_09`, CC0 1.0) |

## Licenses & Attributions

### Microsoft Rocketbox Avatars (`skier_human_red.glb`, `skier_human_blue.glb`)
- **Upstream:** [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (`Male_Adult_10`, `Male_Adult_17`), converted via [ch-bas/rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) (`v0.3.1`), then decompressed from meshopt to plain glTF 2.0 (unused facial morph targets pruned).
- **License:** MIT License, Copyright (c) 2020 Microsoft.

### SeedThree Conifers (`alpine_fir.glb`, `alpine_pine.glb`)
- **Upstream:** [SkyeShark/SeedThree](https://github.com/SkyeShark/SeedThree) (`douglasFir` and `pine` species with PBR bark and conifer needle spray atlases).
- **License:** MIT License, Copyright (c) 2026 SkyeShark.

### Mint.gg Ski Equipment (`skis_*.glb`, `ski_*.glb`)
- **Upstream:** [Mint.gg Free 3D Models](https://mint.gg/free-3d-ski-models) (`skis`, `cross-country-skis`, `ski-poles`, `ski-boots`, `ski-helmet`, `orange-ski-helmet`, `black-ski-goggles`).
- **License:** CC0 1.0 Universal (Public Domain Dedication).

### Poly Haven Rocks (`boulder_granite_a.glb`, `boulder_granite_b.glb`)
- **Upstream:** [Poly Haven](https://polyhaven.com/) (`rock_07`, `rock_09`, 1K glTF packed to binary `.glb`).
- **License:** CC0 1.0 Universal (Public Domain Dedication).
