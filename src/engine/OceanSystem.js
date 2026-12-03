import * as THREE from 'three';
import {
  createWaveSpeedUniforms,
  createWaveUniformVectors,
  sampleOceanSurface,
} from './WaveConfig.js';
import {
  createProceduralFoamTexture,
  createProceduralWaterNormalMap,
} from './ProceduralTextures.js';
import {
  OCEAN_FRAGMENT_SHADER,
  OCEAN_VERTEX_SHADER,
} from '../shaders/OceanShaders.js';

const MAX_OBSTACLES = 12;
const WAKE_POINTS = 20;

/**
 * Builds a high-density radial-concentrated ocean mesh:
 * sub-meter triangle resolution around the ship, stretching smoothly to 1600m horizon.
 */
function createConcentratedOceanGeometry(segments = 216, maxRadius = 1550) {
  const geom = new THREE.PlaneGeometry(2, 2, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // [-1, 1]
    const uz = pos.getZ(i); // [-1, 1]

    // Non-linear radial distribution: dense near center, vast near horizon
    const ax = Math.abs(ux);
    const az = Math.abs(uz);
    const sx = Math.sign(ux) * Math.pow(ax, 2.35) * maxRadius;
    const sz = Math.sign(uz) * Math.pow(az, 2.35) * maxRadius;

    pos.setXYZ(i, sx, 0, sz);
  }

  pos.needsUpdate = true;
  geom.computeBoundingSphere();
  return geom;
}

export class OceanSystem {
  constructor(renderer, scene, { reflectionResolution = 768 } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.time = 0;
    this.waveIntensity = 1.0;

    // Planar reflection render target (UnsignedByteType avoids HalfFloat Inf/NaN overflow on Sky sun disc!)
    this.reflectionTarget = new THREE.WebGLRenderTarget(
      reflectionResolution,
      reflectionResolution,
      {
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      },
    );

    this.mirrorCamera = new THREE.PerspectiveCamera();
    this.textureMatrix = new THREE.Matrix4();

    // Scratch math objects for zero-GC per-frame reflection calculation
    this._mirrorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._normal = new THREE.Vector3(0, 1, 0);
    this._mirrorWorldPos = new THREE.Vector3(0, 0, 0);
    this._cameraWorldPos = new THREE.Vector3();
    this._rotationMatrix = new THREE.Matrix4();
    this._lookAtPos = new THREE.Vector3();
    this._clipPlane = new THREE.Vector4();
    this._view = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._q = new THREE.Vector4();

    // Procedural tileable water textures (100% self-contained)
    this.normalMap = createProceduralWaterNormalMap(512);
    this.foamMap = createProceduralFoamTexture(256);

    // Wake trail ring buffer
    this.wakeTrail = Array.from({ length: WAKE_POINTS }, () => new THREE.Vector4(0, 0, 1, 0));
    this._wakeTimer = 0;

    // Obstacle shoreline foam array
    this.obstacleUniforms = Array.from(
      { length: MAX_OBSTACLES },
      () => new THREE.Vector4(0, 0, 0, 0),
    );

    this.uniforms = {
      uTime: { value: 0 },
      uWaveIntensity: { value: this.waveIntensity },
      uWaves: { value: createWaveUniformVectors() },
      uWaveSpeeds: { value: createWaveSpeedUniforms() },
      uTextureMatrix: { value: this.textureMatrix },
      uMirrorSampler: { value: this.reflectionTarget.texture },
      uNormalMap: { value: this.normalMap },
      uFoamMap: { value: this.foamMap },
      uSunDirection: { value: new THREE.Vector3(0.6, 0.25, -0.75).normalize() },
      uSunColor: { value: new THREE.Color(0xffdfa8) },
      uDeepColor: { value: new THREE.Color(0x031829) },
      uShallowColor: { value: new THREE.Color(0x0c596e) },
      uSubsurfaceColor: { value: new THREE.Color(0x14b8a6) },
      uHorizonColor: { value: new THREE.Color(0xcbdce8) },
      uSkyZenithColor: { value: new THREE.Color(0x1f5588) },
      uFogDensity: { value: 0.00115 },
      uDistortionScale: { value: 0.085 },
      uShipPos: { value: new THREE.Vector3(0, 0, 0) },
      uShipForward: { value: new THREE.Vector2(0, -1) },
      uShipSpeed: { value: 0 },
      uWakeTrail: { value: this.wakeTrail },
      uObstacleCount: { value: 0 },
      uObstacles: { value: this.obstacleUniforms },
    };

    const geometry = createConcentratedOceanGeometry(216, 1550);
    this.material = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.scene.add(this.mesh);
  }

  /**
   * Registers circular shoreline foam obstacles (islands / sea-stacks).
   */
  setFoamObstacles(obstacles) {
    const count = Math.min(obstacles.length, MAX_OBSTACLES);
    this.uniforms.uObstacleCount.value = count;
    for (let i = 0; i < count; i++) {
      const o = obstacles[i];
      this.obstacleUniforms[i].set(o.x, o.z, o.radius, o.foamExtent ?? 6.5);
    }
  }

  setWaveIntensity(value) {
    this.waveIntensity = THREE.MathUtils.clamp(value, 0.15, 2.2);
    this.uniforms.uWaveIntensity.value = this.waveIntensity;
  }

  applyLightingState(state) {
    this.uniforms.uSunDirection.value.copy(state.sunDirection);
    this.uniforms.uSunColor.value.copy(state.sunColor);
    this.uniforms.uDeepColor.value.copy(state.waterDeepColor);
    this.uniforms.uShallowColor.value.copy(state.waterShallowColor);
    this.uniforms.uSubsurfaceColor.value.copy(state.subsurfaceColor);
    this.uniforms.uHorizonColor.value.copy(state.horizonColor);
    this.uniforms.uSkyZenithColor.value.copy(state.skyZenithColor);
    this.uniforms.uFogDensity.value = state.fogDensity;
  }

  getWaveHeight(x, z, time = this.time) {
    return sampleOceanSurface(x, z, time, this.waveIntensity);
  }

  getWaveHeightAndNormal(x, z, outNormal, time = this.time) {
    return sampleOceanSurface(x, z, time, this.waveIntensity, outNormal);
  }

  update(dt, shipState) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;

    if (shipState) {
      // Keep the dense center of the radial ocean mesh centered beneath the vessel
      const snap = 2.0;
      this.mesh.position.x = Math.round(shipState.position.x / snap) * snap;
      this.mesh.position.z = Math.round(shipState.position.z / snap) * snap;

      this.uniforms.uShipPos.value.copy(shipState.position);
      this.uniforms.uShipForward.value.set(shipState.forward.x, shipState.forward.z);
      this.uniforms.uShipSpeed.value = Math.abs(shipState.speed);

      // Update stern wake ring buffer
      for (let i = 0; i < WAKE_POINTS; i++) {
        const wp = this.wakeTrail[i];
        if (wp.w > 0.01) {
          wp.z = Math.min(1.0, wp.z + dt * 0.14);
          wp.w += dt * 0.55;
        }
      }

      this._wakeTimer += dt;
      if (this._wakeTimer >= 0.16 && Math.abs(shipState.speed) > 1.0) {
        this._wakeTimer = 0;
        for (let i = WAKE_POINTS - 1; i > 0; i--) {
          this.wakeTrail[i].copy(this.wakeTrail[i - 1]);
        }
        const sternX = shipState.position.x - shipState.forward.x * 4.4;
        const sternZ = shipState.position.z - shipState.forward.z * 4.4;
        const initWidth = 1.2 + Math.min(1.4, Math.abs(shipState.speed) * 0.12);
        this.wakeTrail[0].set(sternX, sternZ, 0.0, initWidth);
      }
    }
  }

  /**
   * Renders the real-time planar mirror reflection pass from a virtual mirrored camera
   * with oblique near-plane clipping at y = 0.
   */
  renderReflection(camera) {
    this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
    this._rotationMatrix.extractRotation(camera.matrixWorld);
    this._normal.set(0, 1, 0);

    // Only render reflection when camera is above sea level
    if (this._cameraWorldPos.y <= 0.05) return;

    this._view.subVectors(this._mirrorWorldPos, this._cameraWorldPos);
    this._view.reflect(this._normal).negate();
    this._view.add(this._mirrorWorldPos);

    this._lookAtPos.set(0, 0, -1);
    this._lookAtPos.applyMatrix4(this._rotationMatrix);
    this._lookAtPos.add(this._cameraWorldPos);

    this._target.subVectors(this._mirrorWorldPos, this._lookAtPos);
    this._target.reflect(this._normal).negate();
    this._target.add(this._mirrorWorldPos);

    this.mirrorCamera.position.copy(this._view);
    this.mirrorCamera.up.set(0, 1, 0);
    this.mirrorCamera.up.applyMatrix4(this._rotationMatrix);
    this.mirrorCamera.up.reflect(this._normal);
    this.mirrorCamera.lookAt(this._target);

    this.mirrorCamera.far = camera.far;
    this.mirrorCamera.near = camera.near;
    this.mirrorCamera.fov = camera.fov;
    this.mirrorCamera.aspect = camera.aspect;
    this.mirrorCamera.updateMatrixWorld();
    this.mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Projective texture matrix (world -> reflection texture UV)
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.textureMatrix.multiply(this.mirrorCamera.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.matrixWorldInverse);

    // Apply oblique near-plane clipping so underwater geometry never leaks into reflections
    this._mirrorPlane.setFromNormalAndCoplanarPoint(this._normal, this._mirrorWorldPos);
    this._mirrorPlane.applyMatrix4(this.mirrorCamera.matrixWorldInverse);

    this._clipPlane.set(
      this._mirrorPlane.normal.x,
      this._mirrorPlane.normal.y,
      this._mirrorPlane.normal.z,
      this._mirrorPlane.constant,
    );

    const proj = this.mirrorCamera.projectionMatrix;
    this._q.x = (Math.sign(this._clipPlane.x) + proj.elements[8]) / proj.elements[0];
    this._q.y = (Math.sign(this._clipPlane.y) + proj.elements[9]) / proj.elements[5];
    this._q.z = -1.0;
    this._q.w = (1.0 + proj.elements[10]) / proj.elements[14];

    this._clipPlane.multiplyScalar(2.0 / this._clipPlane.dot(this._q));
    proj.elements[2] = this._clipPlane.x;
    proj.elements[6] = this._clipPlane.y;
    proj.elements[10] = this._clipPlane.z + 1.0;
    proj.elements[14] = this._clipPlane.w;

    // Hide ocean mesh during reflection pass
    const prevTarget = this.renderer.getRenderTarget();
    const prevXr = this.renderer.xr.enabled;
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;

    this.mesh.visible = false;
    this.renderer.xr.enabled = false;
    this.renderer.shadowMap.autoUpdate = false;

    this.renderer.setRenderTarget(this.reflectionTarget);
    this.renderer.state.buffers.depth.setMask(true);
    if (this.renderer.autoClear === false) this.renderer.clear();
    this.renderer.render(this.scene, this.mirrorCamera);

    this.mesh.visible = true;
    this.renderer.xr.enabled = prevXr;
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.reflectionTarget.dispose();
    this.normalMap.dispose();
    this.foamMap.dispose();
  }
}
