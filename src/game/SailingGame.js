import * as THREE from 'three';
import { createSoftParticleTexture } from '../engine/ProceduralTextures.js';
import { SoundEngine } from './SoundEngine.js';

/**
 * Scenic 8-Gate Regatta Course weaving safely around the Lighthouse Island,
 * coastal sea-stacks, and open Gerstner swells.
 */
const REGATTA_GATES = [
  { x: 2, z: -15, rotY: 0.15, name: 'Liman Çıkışı' },
  { x: 20, z: -46, rotY: -0.45, name: 'Doğu Geçidi' },
  { x: 54, z: -64, rotY: -0.2, name: 'Kayalık Boğazı' },
  { x: 44, z: -108, rotY: 1.15, name: 'Kuzey Burnu' },
  { x: -12, z: -116, rotY: 1.55, name: 'Açık Deniz Dalgası' },
  { x: -56, z: -76, rotY: 2.5, name: 'Fener Eteği' },
  { x: -46, z: -18, rotY: 2.85, name: 'Batı Koyu' },
  { x: -4, z: 6, rotY: -1.1, name: 'Bitiş Çizgisi' },
];

const RELIC_POSITIONS = [
  { x: 10, z: -30 },
  { x: 36, z: -55 },
  { x: 52, z: -86 },
  { x: 18, z: -114 },
  { x: -34, z: -102 },
  { x: -55, z: -48 },
  { x: -28, z: -4 },
  { x: 18, z: -6 },
  { x: 64, z: -34 },
  { x: -24, z: -78 },
];

const BEST_SCORE_KEY = 'mavi_ufuk_best_score_v1';

export class SailingGame {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.ocean = engine.ocean;
    this.ship = engine.ship;
    this.sound = new SoundEngine();

    // Game State
    this.mode = 'menu'; // 'menu' | 'regatta' | 'free' | 'finished'
    this.score = 0;
    this.bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
    this.combo = 1;
    this.comboTimer = 0;
    this.currentGateIdx = 0;
    this.gatesCleared = 0;
    this.relicsCollected = 0;
    this.timeRemaining = 95;
    this.elapsedRunTime = 0;
    this.maxSpeedKnots = 0;
    this.victory = false;

    // Wind Boost system
    this.boostEnergy = 100; // 0..100
    this.boostActiveTimer = 0;

    // 3D Gameplay entities
    this.gameGroup = new THREE.Group();
    this.scene.add(this.gameGroup);

    this.gates = [];
    this.relics = [];
    this.seagulls = [];
    this._burstParticles = [];
    this._tmpNormal = new THREE.Vector3();
    this._listeners = new Set();

    this._buildGates();
    this._buildRelics();
    this._buildSeagulls();
    this._buildBurstParticles();
    this._bindEvents();

    // Hook into MaritimeEngine loop & collisions
    this._unsubUpdate = this.engine.onUpdate((dt, ctx) => this._update(dt, ctx));
    this._unsubCollision = this.engine.onCollision((evt) => this._onCollision(evt));
  }

  onStateChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit(eventType, payload = {}) {
    for (const fn of this._listeners) {
      fn(eventType, payload);
    }
  }

  _buildGates() {
    const pillarGeo = new THREE.CylinderGeometry(0.45, 0.72, 6.2, 12);
    const archGeo = new THREE.TorusGeometry(6.8, 0.24, 10, 40, Math.PI);
    const beamGeo = new THREE.CylinderGeometry(0.9, 2.2, 58, 14, 1, true);

    REGATTA_GATES.forEach((cfg, idx) => {
      const group = new THREE.Group();
      group.position.set(cfg.x, 0, cfg.z);
      group.rotation.y = cfg.rotY;

      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 1.8,
        roughness: 0.35,
        metalness: 0.4,
      });

      const archMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfbbf24,
        emissiveIntensity: 3.2,
        roughness: 0.25,
        metalness: 0.2,
      });

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
      leftPillar.position.set(-6.8, 2.6, 0);
      leftPillar.castShadow = true;
      group.add(leftPillar);

      const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
      rightPillar.position.set(6.8, 2.6, 0);
      rightPillar.castShadow = true;
      group.add(rightPillar);

      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(0, 5.2, 0);
      group.add(arch);

      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 30, 0);
      group.add(beam);

      this.gameGroup.add(group);
      this.gates.push({
        idx,
        cfg,
        group,
        pillarMat,
        archMat,
        beam,
        beamMat,
        cleared: false,
      });
    });

    this._refreshGateVisuals();
  }

  _buildRelics() {
    const coreGeo = new THREE.OctahedronGeometry(1.05, 0);
    const ringGeo = new THREE.TorusGeometry(1.55, 0.11, 8, 28);

    RELIC_POSITIONS.forEach((pos, idx) => {
      const group = new THREE.Group();
      group.position.set(pos.x, 1.5, pos.z);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 3.4,
        roughness: 0.15,
        metalness: 0.75,
      });

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.2,
        roughness: 0.3,
        metalness: 0.6,
      });

      const core = new THREE.Mesh(coreGeo, coreMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI * 0.42;
      group.add(core);
      group.add(ring);

      this.gameGroup.add(group);
      this.relics.push({
        idx,
        x: pos.x,
        z: pos.z,
        group,
        core,
        ring,
        collected: false,
        respawnTimer: 0,
        phase: idx * 1.15,
      });
    });
  }

  _buildSeagulls() {
    const wingGeo = new THREE.BoxGeometry(1.05, 0.06, 0.34);
    const bodyGeo = new THREE.ConeGeometry(0.16, 0.85, 6);
    bodyGeo.rotateX(Math.PI / 2);

    const gullMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.65,
    });

    for (let i = 0; i < 8; i++) {
      const bird = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, gullMat);
      bird.add(body);

      const leftWingPivot = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, gullMat);
      leftWing.position.x = -0.52;
      leftWingPivot.add(leftWing);
      bird.add(leftWingPivot);

      const rightWingPivot = new THREE.Group();
      const rightWing = new THREE.Mesh(wingGeo, gullMat);
      rightWing.position.x = 0.52;
      rightWingPivot.add(rightWing);
      bird.add(rightWingPivot);

      this.gameGroup.add(bird);
      this.seagulls.push({
        group: bird,
        leftWingPivot,
        rightWingPivot,
        centerX: i < 4 ? -34 : 20,
        centerZ: i < 4 ? -48 : -64,
        radius: 18 + (i % 4) * 9,
        altitude: 16 + (i % 3) * 5.5,
        speed: 0.24 + (i % 4) * 0.05,
        phase: i * 1.37,
      });
    }
  }

  _buildBurstParticles() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    positions.fill(-100);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: createSoftParticleTexture(),
      color: 0xfde047,
      size: 1.5,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.burstPoints = new THREE.Points(geo, mat);
    this.burstPoints.frustumCulled = false;
    this.gameGroup.add(this.burstPoints);

    for (let i = 0; i < count; i++) {
      this._burstParticles.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.0,
      });
    }
    this._burstCursor = 0;
  }

  _spawnBurst(x, y, z, colorHex = 0xfde047, count = 28) {
    this.burstPoints.material.color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this._burstParticles[this._burstCursor];
      this._burstCursor = (this._burstCursor + 1) % this._burstParticles.length;
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 9;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.75 + Math.random() * 0.65;
      p.pos.set(x, y + 1.4, z);
      p.vel.set(Math.cos(angle) * speed, 4 + Math.random() * 7.5, Math.sin(angle) * speed);
    }
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.activateBoost();
      } else if (e.code === 'KeyM') {
        this.sound.unlock();
        const muted = this.sound.toggleMute();
        this._emit('mute', { muted });
      } else if (e.code === 'KeyR' && (this.mode === 'regatta' || this.mode === 'finished')) {
        this.startRegatta();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  startRegatta() {
    this.sound.unlock();
    this.mode = 'regatta';
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.currentGateIdx = 0;
    this.gatesCleared = 0;
    this.relicsCollected = 0;
    this.timeRemaining = 95;
    this.elapsedRunTime = 0;
    this.maxSpeedKnots = 0;
    this.victory = false;
    this.boostEnergy = 100;
    this.boostActiveTimer = 0;

    this.gates.forEach((g) => {
      g.cleared = false;
    });
    this.relics.forEach((r) => {
      r.collected = false;
      r.respawnTimer = 0;
      r.group.visible = true;
    });

    this.ship.resetTransform(0, 12, 0, 0.65);
    this.ship.setControlsEnabled(true);
    this.engine.cameraRig.reset();
    this._refreshGateVisuals();
    this._emit('mode', { mode: 'regatta' });
  }

  startFreeSail() {
    this.sound.unlock();
    this.mode = 'free';
    this.score = 0;
    this.combo = 1;
    this.boostEnergy = 100;
    this.boostActiveTimer = 0;

    this.relics.forEach((r) => {
      r.collected = false;
      r.respawnTimer = 0;
      r.group.visible = true;
    });

    this.ship.setControlsEnabled(true);
    this._refreshGateVisuals();
    this._emit('mode', { mode: 'free' });
  }

  activateBoost() {
    if (this.mode !== 'regatta' && this.mode !== 'free') return;
    if (this.boostActiveTimer > 0 || this.boostEnergy < 30) return;

    this.sound.unlock();
    this.boostActiveTimer = 2.6;
    this.boostEnergy = Math.max(0, this.boostEnergy - 45);
    this.sound.playBoost();
    this._emit('toast', { text: 'RÜZGAR DESTEĞİ AKTİF!', tone: 'cyan' });
  }

  _refreshGateVisuals() {
    const showGates = this.mode === 'regatta' || this.mode === 'menu';
    this.gates.forEach((g, idx) => {
      g.group.visible = showGates;
      if (!showGates) return;

      if (g.cleared) {
        g.pillarMat.color.setHex(0x10b981);
        g.pillarMat.emissive.setHex(0x059669);
        g.pillarMat.emissiveIntensity = 0.7;
        g.archMat.color.setHex(0x6ee7b7);
        g.archMat.emissive.setHex(0x10b981);
        g.archMat.emissiveIntensity = 0.8;
        g.beam.visible = false;
      } else if (idx === this.currentGateIdx) {
        g.pillarMat.color.setHex(0xf59e0b);
        g.pillarMat.emissive.setHex(0xf59e0b);
        g.pillarMat.emissiveIntensity = 2.6;
        g.archMat.color.setHex(0xfef08a);
        g.archMat.emissive.setHex(0xfbbf24);
        g.archMat.emissiveIntensity = 4.2;
        g.beam.visible = true;
        g.beamMat.color.setHex(0xfbbf24);
        g.beamMat.opacity = 0.2;
      } else if (idx === this.currentGateIdx + 1) {
        g.pillarMat.color.setHex(0x0ea5e9);
        g.pillarMat.emissive.setHex(0x0284c7);
        g.pillarMat.emissiveIntensity = 1.2;
        g.archMat.color.setHex(0x7dd3fc);
        g.archMat.emissive.setHex(0x38bdf8);
        g.archMat.emissiveIntensity = 1.6;
        g.beam.visible = true;
        g.beamMat.color.setHex(0x38bdf8);
        g.beamMat.opacity = 0.08;
      } else {
        g.pillarMat.color.setHex(0x475569);
        g.pillarMat.emissive.setHex(0x1e293b);
        g.pillarMat.emissiveIntensity = 0.4;
        g.archMat.color.setHex(0x64748b);
        g.archMat.emissive.setHex(0x334155);
        g.archMat.emissiveIntensity = 0.4;
        g.beam.visible = false;
      }
    });
  }

  _onCollision(evt) {
    if (this.mode !== 'regatta' && this.mode !== 'free') return;
    if (evt.impactSpeed > 0.7) {
      this.sound.playCollision();
      if (this.combo > 1) {
        this.combo = 1;
        this._emit('toast', { text: 'KAYAYA ÇARPMA! KOMBO SIFIRLANDI', tone: 'rose' });
      }
    }
  }

  _finishRegatta(victory) {
    this.mode = 'finished';
    this.victory = victory;
    this.ship.setControlsEnabled(false);
    this.ship.setBoostFactor(0);

    if (victory) {
      const timeBonus = Math.round(this.timeRemaining * 15);
      this.score += timeBonus;
      this.sound.playVictory();
    }

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
    }

    this._emit('finished', {
      victory,
      score: this.score,
      bestScore: this.bestScore,
      gatesCleared: this.gatesCleared,
      totalGates: this.gates.length,
      relicsCollected: this.relicsCollected,
      timeRemaining: Math.max(0, this.timeRemaining),
      maxSpeedKnots: this.maxSpeedKnots,
    });
  }

  _update(dt, { time, ship }) {
    const knots = Math.abs(ship.speed) * 1.94384;
    if (this.mode === 'regatta' && knots > this.maxSpeedKnots) {
      this.maxSpeedKnots = knots;
    }

    // 1. Update Wind Boost
    if (this.boostActiveTimer > 0) {
      this.boostActiveTimer = Math.max(0, this.boostActiveTimer - dt);
      this.ship.setBoostFactor(Math.min(1, this.boostActiveTimer / 0.5));
      this.engine.camera.fov = THREE.MathUtils.lerp(this.engine.camera.fov, 62, dt * 4);
      this.engine.camera.updateProjectionMatrix();
    } else {
      this.ship.setBoostFactor(0);
      if (Math.abs(this.engine.camera.fov - 55) > 0.05) {
        this.engine.camera.fov = THREE.MathUtils.lerp(this.engine.camera.fov, 55, dt * 3);
        this.engine.camera.updateProjectionMatrix();
      }
      // Passive recharge proportional to sailing speed
      this.boostEnergy = Math.min(100, this.boostEnergy + dt * (5.5 + Math.min(8, knots * 0.28)));
    }

    // 2. Ambient maritime soundscape
    this.sound.updateAmbient(time, knots, this.boostActiveTimer > 0);

    // 3. Combo decay timer
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    // 4. Regatta countdown & gate checks
    if (this.mode === 'regatta') {
      this.elapsedRunTime += dt;
      this.timeRemaining -= dt;
      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0;
        this._finishRegatta(false);
      }

      const activeGate = this.gates[this.currentGateIdx];
      if (activeGate) {
        const dx = ship.position.x - activeGate.cfg.x;
        const dz = ship.position.z - activeGate.cfg.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 8.4) {
          activeGate.cleared = true;
          this.gatesCleared += 1;
          const pts = 150 * this.combo;
          this.score += pts;
          this.timeRemaining = Math.min(120, this.timeRemaining + 8);
          this.boostEnergy = Math.min(100, this.boostEnergy + 22);
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 14;

          this.sound.playGatePass(this.combo);
          this._spawnBurst(activeGate.cfg.x, 3.0, activeGate.cfg.z, 0xfde047, 36);
          this._emit('toast', {
            text: `${activeGate.cfg.name.toUpperCase()} GEÇİLDİ! +${pts} PUAN (+8 sn)`,
            tone: 'gold',
          });

          this.currentGateIdx += 1;
          this._refreshGateVisuals();

          if (this.currentGateIdx >= this.gates.length) {
            this._finishRegatta(true);
          }
        }
      }
    }

    // 5. Float gates gently on Gerstner waves
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (!g.group.visible) continue;
      const wy = this.ocean.getWaveHeight(g.cfg.x, g.cfg.z, time);
      g.group.position.y = wy - 0.25;
      if (i === this.currentGateIdx && !g.cleared) {
        g.archMat.emissiveIntensity = 3.6 + Math.sin(time * 5.0) * 1.1;
      }
    }

    // 6. Animate & check Golden Compass Relics
    for (let i = 0; i < this.relics.length; i++) {
      const r = this.relics[i];
      if (r.collected) {
        if (this.mode === 'free') {
          r.respawnTimer -= dt;
          if (r.respawnTimer <= 0) {
            r.collected = false;
            r.group.visible = true;
          }
        }
        continue;
      }

      const wy = this.ocean.getWaveHeight(r.x, r.z, time);
      r.group.position.y = wy + 1.85 + Math.sin(time * 2.8 + r.phase) * 0.45;
      r.core.rotation.y = time * 1.8 + r.phase;
      r.ring.rotation.z = -time * 1.4;

      if (this.mode === 'regatta' || this.mode === 'free') {
        const dist = Math.hypot(ship.position.x - r.x, ship.position.z - r.z);
        if (dist < 5.6) {
          r.collected = true;
          r.group.visible = false;
          r.respawnTimer = 25;
          this.relicsCollected += 1;
          const pts = 75 * this.combo;
          this.score += pts;
          this.boostEnergy = Math.min(100, this.boostEnergy + 30);
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 14;

          this.sound.playRelicPickup();
          this._spawnBurst(r.x, r.group.position.y, r.z, 0x38bdf8, 22);
          this._emit('toast', {
            text: `DENİZ KRİSTALİ! +${pts} PUAN • RÜZGAR +%30`,
            tone: 'cyan',
          });
        }
      }
    }

    // 7. Animate circling seagulls
    for (let i = 0; i < this.seagulls.length; i++) {
      const b = this.seagulls[i];
      const angle = time * b.speed + b.phase;
      const x = b.centerX + Math.cos(angle) * b.radius;
      const z = b.centerZ + Math.sin(angle) * b.radius;
      const y = b.altitude + Math.sin(time * 1.2 + b.phase) * 1.8;
      b.group.position.set(x, y, z);
      b.group.rotation.y = -angle;

      const flap = Math.sin(time * 6.5 + b.phase * 2.1) * 0.48;
      b.leftWingPivot.rotation.z = flap;
      b.rightWingPivot.rotation.z = -flap;
    }

    // 8. Update celebration burst particles
    const posAttr = this.burstPoints.geometry.attributes.position;
    const arr = posAttr.array;
    let dirty = false;
    for (let i = 0; i < this._burstParticles.length; i++) {
      const p = this._burstParticles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        arr[i * 3 + 1] = -100;
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
      arr[i * 3] = p.pos.x;
      arr[i * 3 + 1] = p.pos.y;
      arr[i * 3 + 2] = p.pos.z;
    }
    if (dirty) {
      posAttr.needsUpdate = true;
    }
  }

  getTelemetry() {
    const activeGate = this.gates[this.currentGateIdx] || null;
    let nextGateDist = null;
    let nextGateBearingDeg = null;
    let nextGateName = null;

    if (activeGate && !activeGate.cleared) {
      const dx = activeGate.cfg.x - this.ship.position.x;
      const dz = activeGate.cfg.z - this.ship.position.z;
      nextGateDist = Math.hypot(dx, dz);
      nextGateName = activeGate.cfg.name;
      // Relative bearing to ship forward
      const forwardDot = dx * this.ship.forward.x + dz * this.ship.forward.z;
      const rightDot = dx * this.ship.right.x + dz * this.ship.right.z;
      nextGateBearingDeg = (Math.atan2(rightDot, forwardDot) * 180) / Math.PI;
    }

    return {
      mode: this.mode,
      score: this.score,
      bestScore: this.bestScore,
      combo: this.combo,
      gatesCleared: this.gatesCleared,
      totalGates: this.gates.length,
      timeRemaining: this.timeRemaining,
      boostEnergy: this.boostEnergy,
      boostActive: this.boostActiveTimer > 0,
      nextGateDist,
      nextGateBearingDeg,
      nextGateName,
      gates: this.gates,
      currentGateIdx: this.currentGateIdx,
      relics: this.relics,
      islands: this.engine.environment.islands || [],
      muted: this.sound.muted,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    if (this._unsubUpdate) this._unsubUpdate();
    if (this._unsubCollision) this._unsubCollision();
  }
}
