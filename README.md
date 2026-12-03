# vale-egitim-2 — Vale Maritime Engine (Three.js Core)

Modular Three.js ocean & ship sailing game engine built as the technical foundation for live workshop gameplay development.

## Engine Architecture
- **`src/engine/OceanSystem.js` + `src/shaders/OceanShaders.js`** — 6-component 3D Gerstner wave spectrum, real-time planar mirror reflections with oblique near-plane clipping, Schlick Fresnel, Beer-Lambert depth absorption, sunlit Subsurface Scattering (SSS), dual-lobe solar specular sparkles, shoreline surf foam, and dynamic Kelvin ship wake.
- **`src/engine/WaveConfig.js`** — Shared GPU/CPU Gerstner spectrum with inverse horizontal correction for sub-centimeter buoyancy accuracy.
- **`src/engine/SkyLightingSystem.js`** — Physical atmospheric `Sky` shader, sunlit procedural cloud dome, real-time PMREM IBL environment maps, `2048x2048` `PCFSoftShadowMap` directional sunlight tracking the vessel, and 4 instant lighting presets (`1`–`4`).
- **`src/engine/PostProcessing.js`** — HalfFloat HDR `EffectComposer` pipeline with `RenderPass`, subtle `UnrealBloomPass`, `OutputPass` (ACES Filmic Tone Mapping), and live-toggleable `FXAAShader` anti-aliasing.
- **`src/engine/ShipController.js`** — Procedural sailing vessel with 4-point Gerstner buoyancy, wind-aware sailing & rudder physics, cloth-animated billowing sails, and 3D bow spray particles.
- **`src/engine/CollisionSystem.js`** — Extensible maritime collider registry with sliding deflection and collision event hooks (`engine.onCollision(...)`).
- **`src/engine/WorldEnvironment.js`** — Coastal sea-stacks, lighthouse islet, and wave-buoyant navigation buoys for testing reflections, shadows, surf foam, and collisions.

## Controls
- `W` / `S` — Sail throttle
- `A` / `D` — Rudder steering
- `Space` — Furl sails / slow down
- `Mouse Drag` / `Scroll` — Orbit & zoom camera
- `C` — Reset chase camera
- `1`–`4` — Lighting presets (Golden Hour, Med Noon, Crisp Morning, Crimson Dusk)
- `H` — Toggle telemetry HUD

## Run Locally
```bash
npm install
npm run dev
npm run build
```
