import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export const LIGHTING_PRESETS = {
  golden: {
    label: 'Altın Saat',
    elevation: 9.0,
    azimuth: 186,
    turbidity: 4.8,
    rayleigh: 2.35,
    mieCoefficient: 0.0048,
    mieDirectionalG: 0.85,
    sunIntensity: 3.6,
    sunColor: 0xffce8a,
    hemiSky: 0x7cb8e8,
    hemiGround: 0x0b2538,
    hemiIntensity: 0.88,
    exposure: 0.50,
    waterDeepColor: 0x02172c,
    waterShallowColor: 0x095a73,
    subsurfaceColor: 0x12d4b4,
    horizonColor: 0xdcb48e,
    skyZenithColor: 0x1a4f8c,
    fogDensity: 0.00068,
    cloudLightColor: 0xffd59e,
    cloudShadowColor: 0x4b6282,
    lanternIntensity: 2.8,
  },
  noon: {
    label: 'Akdeniz Öğle',
    elevation: 44.0,
    azimuth: 184,
    turbidity: 1.6,
    rayleigh: 2.25,
    mieCoefficient: 0.0022,
    mieDirectionalG: 0.76,
    sunIntensity: 4.0,
    sunColor: 0xfff8ec,
    hemiSky: 0x72bef8,
    hemiGround: 0x094e66,
    hemiIntensity: 0.98,
    exposure: 0.45,
    waterDeepColor: 0x022346,
    waterShallowColor: 0x097f96,
    subsurfaceColor: 0x16e6cc,
    horizonColor: 0x8ec2eb,
    skyZenithColor: 0x1256a6,
    fogDensity: 0.00050,
    cloudLightColor: 0xffffff,
    cloudShadowColor: 0x5c86b5,
    lanternIntensity: 0.5,
  },
  morning: {
    label: 'Sabah Esintisi',
    elevation: 20.0,
    azimuth: 122,
    turbidity: 3.8,
    rayleigh: 1.75,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.80,
    sunIntensity: 3.4,
    sunColor: 0xffe4be,
    hemiSky: 0x96c4e5,
    hemiGround: 0x102f40,
    hemiIntensity: 0.88,
    exposure: 0.48,
    waterDeepColor: 0x03192e,
    waterShallowColor: 0x0c5970,
    subsurfaceColor: 0x14c2aa,
    horizonColor: 0xb7d1e4,
    skyZenithColor: 0x245d96,
    fogDensity: 0.00078,
    cloudLightColor: 0xfff0d8,
    cloudShadowColor: 0x5c7694,
    lanternIntensity: 1.1,
  },
  sunset: {
    label: 'Kızıl Gün Batımı',
    elevation: 3.2,
    azimuth: 170,
    turbidity: 8.5,
    rayleigh: 3.1,
    mieCoefficient: 0.0075,
    mieDirectionalG: 0.89,
    sunIntensity: 3.0,
    sunColor: 0xff8247,
    hemiSky: 0x6f6294,
    hemiGround: 0x0f1724,
    hemiIntensity: 0.65,
    exposure: 0.56,
    waterDeepColor: 0x040e1d,
    waterShallowColor: 0x103247,
    subsurfaceColor: 0x1f9e95,
    horizonColor: 0xc26e55,
    skyZenithColor: 0x19254d,
    fogDensity: 0.00086,
    cloudLightColor: 0xff9a66,
    cloudShadowColor: 0x353252,
    lanternIntensity: 5.5,
  },
};

const CLOUD_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uCloudLight;
uniform vec3 uCloudShadow;

varying vec3 vWorldDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot * p * 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  if (dir.y < 0.02) discard;

  // Project onto an atmospheric cloud plane above the sea
  vec2 uv = dir.xz / (dir.y + 0.14) * 1.45;
  vec2 drift = vec2(uTime * 0.0085, uTime * 0.0045);

  float n1 = fbm(uv + drift);
  float n2 = fbm(uv * 2.15 - drift * 1.3 + vec2(n1 * 0.85));
  float density = smoothstep(0.49, 0.84, n1 * 0.65 + n2 * 0.45);

  // Softly fade clouds near the horizon
  float horizonMask = smoothstep(0.03, 0.26, dir.y);
  float alpha = density * horizonMask * 0.68;
  if (alpha < 0.01) discard;

  // Sunlit silver-lining & forward scattering
  vec3 sunDir = normalize(uSunDirection);
  float sunDot = max(dot(dir, sunDir), 0.0);
  float silverLining = pow(sunDot, 7.0) * 0.75 + pow(sunDot, 2.0) * 0.25;

  vec3 col = mix(uCloudShadow, uCloudLight, clamp(n2 * 0.75 + silverLining * 0.65, 0.0, 1.0));
  col += uCloudLight * pow(sunDot, 16.0) * (1.0 - density * 0.5) * 0.6;

  gl_FragColor = vec4(col, alpha);
}
`;

export class SkyLightingSystem {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.envRenderTarget = null;

    this.currentPreset = 'golden';
    this.elevation = LIGHTING_PRESETS.golden.elevation;
    this.azimuth = LIGHTING_PRESETS.golden.azimuth;
    this.sunDirection = new THREE.Vector3();

    // Physical Nishita/Preetham atmospheric Sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(8500);
    this.scene.add(this.sky);

    // Subtle procedural sunlit cloud dome (reflected in the ocean!)
    this.cloudUniforms = {
      uTime: { value: 0 },
      uSunDirection: { value: this.sunDirection },
      uCloudLight: { value: new THREE.Color(0xffe2ba) },
      uCloudShadow: { value: new THREE.Color(0x5c6f89) },
    };
    const cloudGeom = new THREE.SphereGeometry(6200, 32, 20);
    const cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms: this.cloudUniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    this.cloudDome = new THREE.Mesh(cloudGeom, cloudMat);
    this.cloudDome.frustumCulled = false;
    this.scene.add(this.cloudDome);

    // Primary Sun Directional Light with crisp 2048x2048 PCF soft shadows
    this.sunLight = new THREE.DirectionalLight(0xffd296, 3.4);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.032;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Hemisphere Sky + Ocean-bounce ambient fill
    this.hemiLight = new THREE.HemisphereLight(0x8cc2eb, 0x102a3b, 0.72);
    this.scene.add(this.hemiLight);

    // Subtle back-rim fill light to sculpt sails & hulls
    this.rimLight = new THREE.DirectionalLight(0x6bb4e8, 0.45);
    this.scene.add(this.rimLight);

    this._skyOnlyScene = new THREE.Scene();
    this._envSky = new Sky();
    this._envSky.scale.setScalar(100);
    this._skyOnlyScene.add(this._envSky);

    this.state = {
      preset: 'golden',
      sunDirection: this.sunDirection,
      sunColor: new THREE.Color(),
      waterDeepColor: new THREE.Color(),
      waterShallowColor: new THREE.Color(),
      subsurfaceColor: new THREE.Color(),
      horizonColor: new THREE.Color(),
      skyZenithColor: new THREE.Color(),
      fogDensity: 0.00095,
      lanternIntensity: 2.2,
    };

    this.applyPreset('golden');
  }

  applyPreset(presetKey) {
    const p = LIGHTING_PRESETS[presetKey] || LIGHTING_PRESETS.golden;
    this.currentPreset = presetKey;
    this.elevation = p.elevation;
    this.azimuth = p.azimuth;

    const skyU = this.sky.material.uniforms;
    const envU = this._envSky.material.uniforms;
    for (const u of [skyU, envU]) {
      u.turbidity.value = p.turbidity;
      u.rayleigh.value = p.rayleigh;
      u.mieCoefficient.value = p.mieCoefficient;
      u.mieDirectionalG.value = p.mieDirectionalG;
    }

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.renderer.toneMappingExposure = p.exposure;

    this.cloudUniforms.uCloudLight.value.setHex(p.cloudLightColor);
    this.cloudUniforms.uCloudShadow.value.setHex(p.cloudShadowColor);

    this.state.preset = presetKey;
    this.state.sunColor.setHex(p.sunColor);
    this.state.waterDeepColor.setHex(p.waterDeepColor);
    this.state.waterShallowColor.setHex(p.waterShallowColor);
    this.state.subsurfaceColor.setHex(p.subsurfaceColor);
    this.state.horizonColor.setHex(p.horizonColor);
    this.state.skyZenithColor.setHex(p.skyZenithColor);
    this.state.fogDensity = p.fogDensity;
    this.state.lanternIntensity = p.lanternIntensity;

    this._updateSunPosition(true);
    return this.state;
  }

  setSunAngles(elevationDeg, azimuthDeg = this.azimuth, rebuildIBL = true) {
    this.elevation = THREE.MathUtils.clamp(elevationDeg, 1.5, 78.0);
    this.azimuth = azimuthDeg;

    // Dynamically warm sunlight and horizon color as sun nears the horizon
    const lowSun = 1.0 - THREE.MathUtils.smoothstep(this.elevation, 3.0, 28.0);
    const warmColor = new THREE.Color(0xfff7ea).lerp(new THREE.Color(0xff9a5a), lowSun);
    this.sunLight.color.copy(warmColor);
    this.state.sunColor.copy(warmColor);
    this.sunLight.intensity = THREE.MathUtils.lerp(3.55, 2.65, lowSun);
    this.state.lanternIntensity = THREE.MathUtils.lerp(0.35, 4.6, lowSun);

    const horizonDay = new THREE.Color(0xbcd8ee);
    const horizonGold = new THREE.Color(0xdc9a76);
    this.state.horizonColor.copy(horizonDay).lerp(horizonGold, lowSun);
    this.cloudUniforms.uCloudLight.value.copy(warmColor);

    this._updateSunPosition(rebuildIBL);
    return this.state;
  }

  _updateSunPosition(rebuildIBL) {
    const phi = THREE.MathUtils.degToRad(90 - this.elevation);
    const theta = THREE.MathUtils.degToRad(this.azimuth);
    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();

    this.sky.material.uniforms.sunPosition.value.copy(this.sunDirection);
    this._envSky.material.uniforms.sunPosition.value.copy(this.sunDirection);
    this.rimLight.position.copy(this.sunDirection).multiplyScalar(-80);
    this.rimLight.position.y = 35;

    if (rebuildIBL) {
      if (this.envRenderTarget) this.envRenderTarget.dispose();
      this.envRenderTarget = this.pmremGenerator.fromScene(this._skyOnlyScene, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
    }
  }

  update(dt, focusPosition) {
    this.cloudUniforms.uTime.value += dt;

    if (focusPosition) {
      // Keep sky & cloud domes centered on viewer/ship
      this.sky.position.set(focusPosition.x, 0, focusPosition.z);
      this.cloudDome.position.set(focusPosition.x, 0, focusPosition.z);

      // Snap directional shadow camera target to 1m increments to prevent shadow swimming
      const tx = Math.round(focusPosition.x);
      const tz = Math.round(focusPosition.z);
      this.sunLight.target.position.set(tx, 0, tz);
      this.sunLight.position
        .copy(this.sunDirection)
        .multiplyScalar(155)
        .add(this.sunLight.target.position);
    }
  }

  dispose() {
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.cloudDome.geometry.dispose();
    this.cloudDome.material.dispose();
  }
}
