import * as THREE from 'three';
import { OceanSystem } from './OceanSystem.js';
import { SkyLightingSystem } from './SkyLightingSystem.js';
import { PostProcessingPipeline } from './PostProcessing.js';
import { CollisionSystem } from './CollisionSystem.js';
import { ShipController } from './ShipController.js';
import { WorldEnvironment } from './WorldEnvironment.js';
import { CameraRig } from './CameraRig.js';
import { EngineHUD } from './EngineHUD.js';

/**
 * MaritimeEngine — Modular Three.js Ocean & Ship Sailing Engine Core.
 *
 * Provides photorealistic Gerstner + planar-reflection water, dynamic atmospheric sky,
 * PCFSoftShadowMap sunlight, FXAA + HDR Bloom post-processing, 4-point wave buoyancy,
 * and an extensible collision & update-hook architecture for building full sailing games.
 */
export class MaritimeEngine {
  constructor({ canvas, hudRoot }) {
    this.canvas = canvas;
    this.hudRoot = hudRoot;
    this._running = false;
    this._rafId = 0;
    this._lastTime = 0;
    this._fps = 60;
    this._hudAccum = 0;
    this._updateHooks = new Set();

    // 1. WebGLRenderer (HDR linear workflow; ACESFilmicToneMapping applied in OutputPass)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // Handled cleanly in post-processing by FXAA pass
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.52;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 2. Scene & Perspective Camera (large far clip accommodates atmospheric Sky & Cloud domes)
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.4,
      16000,
    );

    // 3. Core Engine Subsystems
    this.collision = new CollisionSystem();
    this.lighting = new SkyLightingSystem(this.renderer, this.scene);
    this.ocean = new OceanSystem(this.renderer, this.scene, {
      reflectionResolution: 768,
    });
    this.ocean.applyLightingState(this.lighting.state);

    this.environment = new WorldEnvironment(this.scene, this.ocean, this.collision);
    this.ship = new ShipController(this.scene, this.ocean, this.collision);
    this.ship.setLanternIntensity(this.lighting.state.lanternIntensity);

    this.cameraRig = new CameraRig(this.camera, this.canvas);
    this.post = new PostProcessingPipeline(this.renderer, this.scene, this.camera);
    this.hud = hudRoot ? new EngineHUD(hudRoot, this) : null;

    // Surface collision events on HUD
    this.collision.onCollision((evt) => {
      if (this.hud && evt.other?.tag) {
        this.hud.flashCollision(evt.other.tag);
      }
    });

    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
  }

  // --- Extensible Public Game Engine API ---

  onUpdate(callback) {
    this._updateHooks.add(callback);
    return () => this._updateHooks.delete(callback);
  }

  onCollision(callback) {
    return this.collision.onCollision(callback);
  }

  addCollider(collider) {
    return this.collision.addCollider(collider);
  }

  setLightingPreset(presetKey) {
    const state = this.lighting.applyPreset(presetKey);
    this.ocean.applyLightingState(state);
    this.ship.setLanternIntensity(state.lanternIntensity);
  }

  setSunElevation(deg, rebuildIBL = true) {
    const state = this.lighting.setSunAngles(deg, this.lighting.azimuth, rebuildIBL);
    this.ocean.applyLightingState(state);
    this.ship.setLanternIntensity(state.lanternIntensity);
  }

  setWaveIntensity(val) {
    this.ocean.setWaveIntensity(val);
  }

  setFXAA(enabled) {
    this.post.setFXAAEnabled(enabled);
  }

  setBloom(enabled) {
    this.post.setBloomEnabled(enabled);
  }

  // --- Core Loop ---

  start() {
    if (this._running) return;
    this._running = true;
    this._lastTime = null;
    const tick = (now) => {
      if (!this._running) return;
      this._rafId = requestAnimationFrame(tick);

      if (this._lastTime === null) {
        this._lastTime = now;
        this._step(1 / 60);
        return;
      }

      const rawDt = (now - this._lastTime) / 1000;
      this._lastTime = now;
      const dt = THREE.MathUtils.clamp(rawDt, 0.001, 0.05);
      if (rawDt > 0.001) {
        this._fps = THREE.MathUtils.lerp(this._fps, 1 / rawDt, 0.08);
      }

      this._step(dt);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _step(dt) {
    // 1. Advance ocean wave clock & ship physics (synchronized CPU/GPU Gerstner)
    const shipState = this.ship.update(dt, this.ocean.time + dt);
    this.ocean.update(dt, shipState);
    this.environment.update(this.ocean.time);

    // 2. Track sun shadow frustum & sky domes to vessel
    this.lighting.update(dt, shipState.position);

    // 3. Smooth chase / orbit camera update
    this.cameraRig.update(dt, shipState, this.ocean);

    // 4. Invoke any external gameplay hooks registered on the engine
    for (const hook of this._updateHooks) {
      hook(dt, {
        time: this.ocean.time,
        ship: shipState,
        ocean: this.ocean,
        collision: this.collision,
        scene: this.scene,
      });
    }

    // 5. Render real-time planar mirror reflection pass
    this.ocean.renderReflection(this.camera);

    // 6. Render HDR main scene -> Bloom -> ACES ToneMap -> FXAA
    this.post.render();

    // 7. Throttled HUD telemetry update (~15 Hz)
    this._hudAccum += dt;
    if (this.hud && this._hudAccum >= 0.065) {
      this.hud.update(this._hudAccum, { fps: this._fps, shipState });
      this._hudAccum = 0;
    }
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.post.resize(w, h);
  }

  dispose() {
    this._running = false;
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.ship.dispose();
    this.cameraRig.dispose();
    this.ocean.dispose();
    this.lighting.dispose();
    this.post.dispose();
    if (this.hud) this.hud.dispose();
    this.renderer.dispose();
  }
}
