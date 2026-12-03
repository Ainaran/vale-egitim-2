import * as THREE from 'three';
import {
  createSoftParticleTexture,
  createWoodPlankTexture,
} from './ProceduralTextures.js';

/**
 * Procedurally crafted sailing vessel with:
 * - Curved mahogany/oak hull, planked teak deck, helm wheel, rudder, warm brass lanterns
 * - Vertex-animated billowing main & jib cloth sails + fluttering masthead pennant
 * - 4-point real-time Gerstner buoyancy (heave, pitch, roll)
 * - Wind-aware sailing & rudder physics + 3D bow spray particle emitter
 */
export class ShipController {
  constructor(scene, ocean, collisionSystem) {
    this.scene = scene;
    this.ocean = ocean;
    this.collisionSystem = collisionSystem;

    // Physical navigation state
    this.position = new THREE.Vector3(0, 0, 12);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.heading = 0; // radians; 0 points along -Z
    this.angularVelocity = 0;
    this.rudderAngle = 0;
    this.sailThrottle = 0.45; // Start gently cruising for immediate visual spectacle!
    this.speed = 4.2;
    this.heelAngle = 0;
    this.pitchAngle = 0;
    this.rollAngle = 0;
    this.heaveY = 0;
    this.impactShake = 0;
    this.boostFactor = 0; // 0..1 active wind surge boost
    this.controlsEnabled = false; // autopilot gentle cruise on title screen until game starts

    // Wind vector (blowing gently from NE toward SW)
    this.windDirection = new THREE.Vector2(-0.72, 0.69).normalize();
    this.windSpeed = 11.5; // knots equivalent

    this.forward = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);

    // Input state
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      brake: false,
    };

    // Dynamic collider handle
    this.collider = {
      id: 'player_ship',
      type: 'dynamic',
      radius: 3.1,
      restitution: 0.32,
      tag: 'ship',
    };

    this.root = new THREE.Group();
    this.hullPivot = new THREE.Group();
    this.root.add(this.hullPivot);
    this.scene.add(this.root);

    this._buildShipMesh();
    this._buildBowSpray();
    this._bindKeyboard();

    // Seed initial forward motion so the wake and ocean immediately come alive
    this.velocity.set(0, 0, -4.2);
  }

  _buildShipMesh() {
    const deckTex = createWoodPlankTexture('#8c5b34', '#382010');
    deckTex.repeat.set(2, 4);
    const hullTex = createWoodPlankTexture('#4a2614', '#1d0d05');
    hullTex.repeat.set(3, 2);

    const hullMat = new THREE.MeshStandardMaterial({
      map: hullTex,
      roughness: 0.58,
      metalness: 0.06,
    });
    const darkKeelMat = new THREE.MeshStandardMaterial({
      color: 0x1c1410,
      roughness: 0.72,
      metalness: 0.05,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.62,
      metalness: 0.04,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.25,
      metalness: 0.88,
    });
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0x5c381f,
      roughness: 0.65,
      metalness: 0.05,
    });
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xf6efe2,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const pennantMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });

    // --- 1. Sculpted Tapered Hull (bow along -Z, stern along +Z) ---
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, -5.8); // sharp bow
    hullShape.bezierCurveTo(1.65, -4.2, 2.05, -1.2, 1.92, 1.6);
    hullShape.bezierCurveTo(1.8, 3.3, 1.38, 4.4, 1.15, 4.7);
    hullShape.lineTo(-1.15, 4.7);
    hullShape.bezierCurveTo(-1.38, 4.4, -1.8, 3.3, -1.92, 1.6);
    hullShape.bezierCurveTo(-2.05, -1.2, -1.65, -4.2, 0, -5.8);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.55,
      bevelEnabled: true,
      bevelThickness: 0.38,
      bevelSize: 0.24,
      bevelSegments: 4,
      curveSegments: 22,
    });
    hullGeo.rotateX(Math.PI / 2);

    // Taper bottom of the hull inward into a genuine maritime V-keel
    const hPos = hullGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const y = hPos.getY(i); // ranges ~ [-1.93, +0.38]
      const z = hPos.getZ(i);
      const t = THREE.MathUtils.clamp((0.38 - y) / 2.31, 0, 1); // 0 at top rail, 1 at keel bottom
      const xScale = 1.0 - t * t * 0.56;
      const bowLift = z < -1.5 ? Math.pow((-1.5 - z) / 4.3, 1.7) * 0.52 : 0;
      const sternLift = z > 2.0 ? Math.pow((z - 2.0) / 2.7, 1.6) * 0.35 : 0;
      hPos.setXYZ(i, hPos.getX(i) * xScale, y + bowLift + sternLift, z);
    }
    hullGeo.computeVertexNormals();

    const hullMesh = new THREE.Mesh(hullGeo, hullMat);
    hullMesh.position.y = 0.78;
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.hullPivot.add(hullMesh);

    // Underwater keel fin
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.1, 7.6), darkKeelMat);
    keel.position.set(0, -1.15, 0.2);
    this.hullPivot.add(keel);

    // Main Deck surface
    const deckGeo = new THREE.ShapeGeometry(hullShape, 20);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.y = 1.04;
    deckMesh.scale.set(0.92, 1, 0.94);
    deckMesh.receiveShadow = true;
    this.hullPivot.add(deckMesh);

    // Raised stern quarterdeck & aft cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.92, 2.55), hullMat);
    cabin.position.set(0, 1.48, 2.95);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    this.hullPivot.add(cabin);

    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.14, 2.75), deckMat);
    cabinRoof.position.set(0, 1.98, 2.95);
    cabinRoof.castShadow = true;
    cabinRoof.receiveShadow = true;
    this.hullPivot.add(cabinRoof);

    // Gold trim strips along port and starboard rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 6.4), brassMat);
      rail.position.set(side * 1.85, 1.32, 0.0);
      rail.castShadow = true;
      this.hullPivot.add(rail);
    }

    // Bowsprit spar
    const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 4.4, 10), mastMat);
    bowsprit.rotation.x = Math.PI / 2 - 0.26;
    bowsprit.position.set(0, 1.85, -6.5);
    bowsprit.castShadow = true;
    this.hullPivot.add(bowsprit);

    // Animated Rudder at stern
    this.rudderPivot = new THREE.Group();
    this.rudderPivot.position.set(0, -0.35, 4.65);
    const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.95), darkKeelMat);
    rudderBlade.position.set(0, 0, 0.42);
    rudderBlade.castShadow = true;
    this.rudderPivot.add(rudderBlade);
    this.hullPivot.add(this.rudderPivot);

    // Turning Ship Helm Wheel on quarterdeck
    const helmPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.95, 10), mastMat);
    helmPost.position.set(0, 2.42, 2.05);
    this.hullPivot.add(helmPost);

    this.helmWheel = new THREE.Group();
    this.helmWheel.position.set(0, 2.78, 1.95);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 20), brassMat);
    this.helmWheel.add(rim);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.05, 6), mastMat);
      spoke.rotation.z = (i * Math.PI) / 3;
      this.helmWheel.add(spoke);
    }
    this.hullPivot.add(this.helmWheel);

    // --- 2. Warm Glowing Brass Stern Lanterns ---
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffd280,
      emissive: 0xff9a33,
      emissiveIntensity: 3.2,
      roughness: 0.2,
    });
    this.lanternMaterials = [lanternGlassMat];
    for (const side of [-0.95, 0.95]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 8), brassMat);
      post.position.set(side, 2.28, 4.25);
      this.hullPivot.add(post);

      const glass = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), lanternGlassMat);
      glass.position.set(side, 2.6, 4.25);
      this.hullPivot.add(glass);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 6), brassMat);
      cap.position.set(side, 2.78, 4.25);
      this.hullPivot.add(cap);
    }

    this.lanternLight = new THREE.PointLight(0xffa042, 2.2, 16, 1.6);
    this.lanternLight.position.set(0, 2.9, 4.15);
    this.hullPivot.add(this.lanternLight);

    // --- 3. Main Mast, Boom & Vertex-Animated Billowing Sails ---
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 11.4, 14), mastMat);
    mast.position.set(0, 6.45, -0.55);
    mast.castShadow = true;
    mast.receiveShadow = true;
    this.hullPivot.add(mast);

    // Crow's nest ring
    const crowsNest = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 0.42, 12), mastMat);
    crowsNest.position.set(0, 10.6, -0.55);
    crowsNest.castShadow = true;
    this.hullPivot.add(crowsNest);

    // Main Sail Boom Assembly (swings dynamically with wind/turn)
    this.mainSailPivot = new THREE.Group();
    this.mainSailPivot.position.set(0, 2.55, -0.55);

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 5.2, 10), mastMat);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 0, 2.6);
    boom.castShadow = true;
    this.mainSailPivot.add(boom);

    // Triangular / Gaff-cut Main Sail Mesh (16x16 grid for smooth cloth billow)
    const mainSailGeo = new THREE.PlaneGeometry(4.9, 7.6, 14, 16);
    const mPos = mainSailGeo.attributes.position;
    this._mainSailBase = new Float32Array(mPos.array.length);
    for (let i = 0; i < mPos.count; i++) {
      // Shift u from [-W/2, W/2] to [0, W] along +Z and taper width toward top (v -> +H/2)
      const u = (mPos.getX(i) + 2.45) / 4.9; // 0 at mast, 1 at trailing leech
      const v = (mPos.getY(i) + 3.8) / 7.6;  // 0 at boom, 1 at mast peak
      const widthAtV = 4.9 * (1.0 - v * 0.72);
      const z = u * widthAtV;
      const y = v * 7.6;
      mPos.setXYZ(i, 0, y, z);
    }
    this._mainSailBase.set(mPos.array);
    mainSailGeo.computeVertexNormals();

    this.mainSailMesh = new THREE.Mesh(mainSailGeo, sailMat);
    this.mainSailMesh.position.set(0, 0.12, 0.12);
    this.mainSailMesh.castShadow = true;
    this.mainSailMesh.receiveShadow = true;
    this.mainSailPivot.add(this.mainSailMesh);
    this.hullPivot.add(this.mainSailPivot);

    // Fore Jib Sail
    this.jibSailPivot = new THREE.Group();
    this.jibSailPivot.position.set(0, 2.35, -0.75);
    const jibGeo = new THREE.PlaneGeometry(4.2, 6.8, 12, 14);
    const jPos = jibGeo.attributes.position;
    this._jibSailBase = new Float32Array(jPos.array.length);
    for (let i = 0; i < jPos.count; i++) {
      const u = (jPos.getX(i) + 2.1) / 4.2; // 0 near mast, 1 toward bowsprit
      const v = (jPos.getY(i) + 3.4) / 6.8; // 0 at foot, 1 at top stay
      const reach = 5.4 * (1.0 - v * 0.94);
      const z = -u * reach;
      const y = v * 6.8;
      jPos.setXYZ(i, 0, y, z);
    }
    this._jibSailBase.set(jPos.array);
    jibGeo.computeVertexNormals();

    this.jibSailMesh = new THREE.Mesh(jibGeo, sailMat);
    this.jibSailMesh.castShadow = true;
    this.jibSailMesh.receiveShadow = true;
    this.jibSailPivot.add(this.jibSailMesh);
    this.hullPivot.add(this.jibSailPivot);

    // Fluttering Masthead Pennant
    const penGeo = new THREE.PlaneGeometry(2.1, 0.36, 10, 2);
    const pPos = penGeo.attributes.position;
    this._pennantBase = new Float32Array(pPos.array.length);
    for (let i = 0; i < pPos.count; i++) {
      const u = (pPos.getX(i) + 1.05) / 2.1; // 0 at mast, 1 at tail
      const y = pPos.getY(i) * (1.0 - u * 0.85);
      pPos.setXYZ(i, 0, y, u * 2.1);
    }
    this._pennantBase.set(pPos.array);
    this.pennantMesh = new THREE.Mesh(penGeo, pennantMat);
    this.pennantMesh.position.set(0, 12.0, -0.55);
    this.hullPivot.add(this.pennantMesh);
  }

  _buildBowSpray() {
    const count = 90;
    this._sprayParticles = [];
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this._sprayParticles.push({
        active: false,
        life: 0,
        maxLife: 1,
        pos: new THREE.Vector3(0, -50, 0),
        vel: new THREE.Vector3(),
      });
      positions[i * 3 + 1] = -50;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: createSoftParticleTexture(64),
      color: 0xf0f9ff,
      size: 1.55,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.sprayPoints = new THREE.Points(geo, mat);
    this.sprayPoints.frustumCulled = false;
    this.scene.add(this.sprayPoints);
    this._spraySpawnCursor = 0;
  }

  _bindKeyboard() {
    const onKey = (down) => (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.keys.forward = down;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.keys.backward = down;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.keys.left = down;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.keys.right = down;
          break;
        case 'Space':
          this.keys.brake = down;
          break;
      }
    };
    this._onKeyDown = onKey(true);
    this._onKeyUp = onKey(false);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  setLanternIntensity(intensity) {
    this.lanternLight.intensity = intensity;
    const emissiveBoost = Math.max(0.4, intensity * 0.95);
    for (const mat of this.lanternMaterials) {
      mat.emissiveIntensity = emissiveBoost;
    }
  }

  setControlsEnabled(enabled) {
    this.controlsEnabled = Boolean(enabled);
    if (!enabled) {
      this.keys.forward = false;
      this.keys.backward = false;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.brake = false;
    }
  }

  setBoostFactor(val) {
    this.boostFactor = THREE.MathUtils.clamp(val, 0, 1);
  }

  resetTransform(x = 0, z = 14, heading = 0, throttle = 0.55) {
    this.position.set(x, 0, z);
    this.heading = heading;
    this.angularVelocity = 0;
    this.rudderAngle = 0;
    this.sailThrottle = throttle;
    this.boostFactor = 0;
    this.impactShake = 0;
    this.forward.set(-Math.sin(heading), 0, -Math.cos(heading));
    this.right.set(Math.cos(heading), 0, -Math.sin(heading));
    this.velocity.set(this.forward.x * 5.2, 0, this.forward.z * 5.2);
    this.speed = 5.2;
  }

  triggerImpactFeedback(strength) {
    this.impactShake = Math.min(1.0, this.impactShake + strength * 0.25);
  }

  _animateCloth(mesh, baseArray, time, billowStrength, flutterFreq) {
    const pos = mesh.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < pos.count; i++) {
      const idx = i * 3;
      const by = baseArray[idx + 1];
      const bz = baseArray[idx + 2];

      // Zero displacement pinned along mast edge (z ~ 0)
      const edgeFactor = Math.sin(THREE.MathUtils.clamp(Math.abs(bz) / 4.8, 0, 1) * Math.PI);
      const heightFactor = Math.sin(THREE.MathUtils.clamp(by / 7.5, 0, 1) * Math.PI);
      const belly = edgeFactor * (0.35 + 0.65 * heightFactor) * billowStrength;
      const ripple =
        Math.sin(time * flutterFreq + by * 0.9 - bz * 1.1) * 0.075 * edgeFactor;

      arr[idx] = belly + ripple;
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }

  _updateSpray(dt, time) {
    const posAttr = this.sprayPoints.geometry.attributes.position;
    const arr = posAttr.array;

    const absSpeed = Math.abs(this.speed);
    const spawnCount = absSpeed > 2.2 ? Math.min(4, Math.floor(absSpeed * 0.38)) : 0;

    for (let s = 0; s < spawnCount; s++) {
      const p = this._sprayParticles[this._spraySpawnCursor];
      this._spraySpawnCursor = (this._spraySpawnCursor + 1) % this._sprayParticles.length;
      const side = Math.random() < 0.5 ? -1 : 1;

      const bowX = this.position.x + this.forward.x * 5.2 + this.right.x * side * 0.55;
      const bowZ = this.position.z + this.forward.z * 5.2 + this.right.z * side * 0.55;
      const waterY = this.ocean.getWaveHeight(bowX, bowZ, time);

      p.active = true;
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.45;
      p.pos.set(bowX, waterY + 0.35, bowZ);
      p.vel.set(
        this.right.x * side * (1.8 + Math.random() * 2.2) - this.forward.x * (absSpeed * 0.2),
        1.6 + Math.random() * 1.8 + absSpeed * 0.14,
        this.right.z * side * (1.8 + Math.random() * 2.2) - this.forward.z * (absSpeed * 0.2),
      );
    }

    for (let i = 0; i < this._sprayParticles.length; i++) {
      const p = this._sprayParticles[i];
      if (!p.active) {
        arr[i * 3 + 1] = -50;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        arr[i * 3 + 1] = -50;
        continue;
      }
      p.vel.y -= 7.8 * dt;
      p.pos.addScaledVector(p.vel, dt);
      arr[i * 3] = p.pos.x;
      arr[i * 3 + 1] = p.pos.y;
      arr[i * 3 + 2] = p.pos.z;
    }
    posAttr.needsUpdate = true;
  }

  update(dt, time) {
    // 1. Controls -> Sail Throttle & Rudder (or gentle cinematic autopilot on title screen)
    let steerInput = 0;
    if (this.controlsEnabled) {
      if (this.keys.forward) {
        this.sailThrottle = Math.min(1.0, this.sailThrottle + dt * 0.7);
      }
      if (this.keys.backward) {
        this.sailThrottle = Math.max(-0.28, this.sailThrottle - dt * 0.7);
      }
      if (this.keys.brake) {
        this.sailThrottle = THREE.MathUtils.lerp(this.sailThrottle, 0, dt * 2.8);
      }
      steerInput = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
    } else {
      // Gentle scenic figure-eight cruise before player starts
      this.sailThrottle = THREE.MathUtils.lerp(this.sailThrottle, 0.42, dt * 1.2);
      steerInput = Math.sin(time * 0.16) * 0.28;
    }
    const targetRudder = steerInput * 0.68;
    this.rudderAngle = THREE.MathUtils.lerp(this.rudderAngle, targetRudder, dt * 4.8);

    // Heading vectors
    this.forward.set(-Math.sin(this.heading), 0, -Math.cos(this.heading));
    this.right.set(Math.cos(this.heading), 0, -Math.sin(this.heading));

    // Wind efficiency: broad reach & beam reach give extra sailing surge!
    const windAlign = this.forward.x * this.windDirection.x + this.forward.z * this.windDirection.y;
    const windBoost = 0.75 + 0.42 * (1.0 - Math.abs(windAlign + 0.25) * 0.52);

    const surgeMultiplier = 1.0 + this.boostFactor * 0.62;
    const maxSpeed = 14.2 * windBoost * surgeMultiplier;
    const effectiveThrottle = Math.max(this.sailThrottle, this.boostFactor > 0.05 ? 0.95 : -1);
    const targetForwardThrust = effectiveThrottle * maxSpeed;

    // Smooth maritime acceleration & hydrodynamic water drag
    const forwardVel = this.velocity.x * this.forward.x + this.velocity.z * this.forward.z;
    const lateralVel = this.velocity.x * this.right.x + this.velocity.z * this.right.z;

    const newForwardVel = THREE.MathUtils.lerp(forwardVel, targetForwardThrust, dt * 0.95);
    const newLateralVel = lateralVel * Math.exp(-dt * 4.2); // strong keel lateral resistance

    this.velocity.x = this.forward.x * newForwardVel + this.right.x * newLateralVel;
    this.velocity.z = this.forward.z * newForwardVel + this.right.z * newLateralVel;

    // Turning torque proportional to water flow across rudder (plus gentle bow thruster at rest)
    const turnAuthority = 0.42 + Math.min(1.0, Math.abs(newForwardVel) / 6.0) * 0.85;
    const targetAngVel = this.rudderAngle * turnAuthority * (newForwardVel >= -0.2 ? 1 : -1);
    this.angularVelocity = THREE.MathUtils.lerp(this.angularVelocity, targetAngVel, dt * 3.8);
    this.heading += this.angularVelocity * dt;

    // Integrate XZ position
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // Resolve maritime collisions against islands/rocks/buoys
    const hits = this.collisionSystem.resolveDynamicBody(
      this.collider,
      this.position,
      this.velocity,
    );
    if (hits.length > 0) {
      const maxImpact = Math.max(...hits.map((h) => h.impactSpeed));
      if (maxImpact > 0.6) {
        this.triggerImpactFeedback(maxImpact);
      }
    }

    this.speed = this.velocity.x * this.forward.x + this.velocity.z * this.forward.z;

    // 2. 4-Point Real-Time Gerstner Wave Buoyancy (Bow, Stern, Port, Starboard)
    const bowX = this.position.x + this.forward.x * 4.6;
    const bowZ = this.position.z + this.forward.z * 4.6;
    const sternX = this.position.x - this.forward.x * 4.2;
    const sternZ = this.position.z - this.forward.z * 4.2;
    const portX = this.position.x - this.right.x * 1.9;
    const portZ = this.position.z - this.right.z * 1.9;
    const stbdX = this.position.x + this.right.x * 1.9;
    const stbdZ = this.position.z + this.right.z * 1.9;

    const hBow = this.ocean.getWaveHeight(bowX, bowZ, time);
    const hStern = this.ocean.getWaveHeight(sternX, sternZ, time);
    const hPort = this.ocean.getWaveHeight(portX, portZ, time);
    const hStbd = this.ocean.getWaveHeight(stbdX, stbdZ, time);

    const avgWaterY = (hBow + hStern + hPort + hStbd) * 0.25;
    const wavePitch = Math.atan2(hBow - hStern, 8.8);
    const waveRoll = Math.atan2(hPort - hStbd, 3.8);

    // Wind & turning heel
    const crossWind = this.right.x * this.windDirection.x + this.right.z * this.windDirection.y;
    const targetHeel =
      -this.angularVelocity * 0.14 + crossWind * Math.max(0.15, this.sailThrottle) * 0.085;
    this.heelAngle = THREE.MathUtils.lerp(this.heelAngle, targetHeel, dt * 2.4);

    // Spring-damped hull immersion & attitude
    this.heaveY = THREE.MathUtils.lerp(this.heaveY, avgWaterY - 0.06, dt * 5.2);
    this.pitchAngle = THREE.MathUtils.lerp(
      this.pitchAngle,
      wavePitch + Math.max(0, this.speed) * 0.0045,
      dt * 4.2,
    );
    this.rollAngle = THREE.MathUtils.lerp(this.rollAngle, waveRoll + this.heelAngle, dt * 4.2);

    this.impactShake = Math.max(0, this.impactShake - dt * 2.5);
    const shakeRoll = Math.sin(time * 42) * this.impactShake * 0.06;

    // Apply transforms to scene hierarchy
    this.root.position.set(this.position.x, this.heaveY, this.position.z);
    this.root.rotation.set(0, this.heading, 0);
    this.hullPivot.rotation.set(this.pitchAngle, 0, this.rollAngle + shakeRoll);

    // 3. Animate Rudder, Helm Wheel, Sail Trim & Cloth Billow
    this.rudderPivot.rotation.y = -this.rudderAngle * 0.85;
    this.helmWheel.rotation.z = this.rudderAngle * 2.8;

    const desiredBoomAngle = THREE.MathUtils.clamp(crossWind * 0.42 - this.rudderAngle * 0.25, -0.6, 0.6);
    this.mainSailPivot.rotation.y = THREE.MathUtils.lerp(
      this.mainSailPivot.rotation.y,
      desiredBoomAngle,
      dt * 2.5,
    );
    this.jibSailPivot.rotation.y = this.mainSailPivot.rotation.y * 0.65;

    const billow = (0.45 + Math.max(0, this.sailThrottle) * 0.65) * (crossWind >= 0 ? 1 : -1);
    this._animateCloth(this.mainSailMesh, this._mainSailBase, time, billow * 0.85, 3.8);
    this._animateCloth(this.jibSailMesh, this._jibSailBase, time, billow * 0.65, 4.4);

    // Pennant flutter along apparent wind
    const pPos = this.pennantMesh.geometry.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const bz = this._pennantBase[i * 3 + 2];
      pPos.array[i * 3] = Math.sin(time * 9.5 - bz * 3.4) * 0.14 * (bz / 2.1);
    }
    pPos.needsUpdate = true;

    this._updateSpray(dt, time);

    return {
      position: this.position,
      forward: this.forward,
      right: this.right,
      speed: this.speed,
      heading: this.heading,
      sailThrottle: this.sailThrottle,
      windDirection: this.windDirection,
      windSpeed: this.windSpeed,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }
}
