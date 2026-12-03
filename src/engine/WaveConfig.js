import * as THREE from 'three';

/**
 * Shared 6-component Gerstner wave spectrum used identically on GPU (ocean shader)
 * and CPU (ship buoyancy, floating buoys, wave normal queries).
 *
 * Each wave: [dirX, dirZ, steepness, wavelength]
 * Direction vectors are normalized at initialization.
 */
const RAW_WAVES = [
  { dir: [0.88, 0.47], steepness: 0.14, wavelength: 48.0, speedScale: 1.02 },
  { dir: [0.34, 0.94], steepness: 0.12, wavelength: 31.0, speedScale: 1.12 },
  { dir: [-0.52, 0.85], steepness: 0.10, wavelength: 19.5, speedScale: 1.22 },
  { dir: [0.95, -0.31], steepness: 0.085, wavelength: 11.8, speedScale: 1.32 },
  { dir: [0.61, -0.79], steepness: 0.065, wavelength: 7.4, speedScale: 1.44 },
  { dir: [-0.82, -0.57], steepness: 0.05, wavelength: 4.5, speedScale: 1.56 },
];

export const GRAVITY = 9.81;

export const WAVE_SPECTRUM = RAW_WAVES.map((w) => {
  const len = Math.hypot(w.dir[0], w.dir[1]) || 1;
  return {
    dx: w.dir[0] / len,
    dz: w.dir[1] / len,
    steepness: w.steepness,
    wavelength: w.wavelength,
    speedScale: w.speedScale,
  };
});

export function createWaveUniformVectors() {
  return WAVE_SPECTRUM.map(
    (w) => new THREE.Vector4(w.dx, w.dz, w.steepness, w.wavelength),
  );
}

export function createWaveSpeedUniforms() {
  return WAVE_SPECTRUM.map((w) => w.speedScale);
}

function evaluateGerstnerOffset(x, z, time, intensity) {
  let ox = 0;
  let oy = 0;
  let oz = 0;

  let tx = 1;
  let ty = 0;
  let tz = 0;

  let bx = 0;
  let by = 0;
  let bz = 1;

  for (let i = 0; i < WAVE_SPECTRUM.length; i++) {
    const w = WAVE_SPECTRUM[i];
    const k = (2 * Math.PI) / w.wavelength;
    const c = Math.sqrt(GRAVITY / k) * w.speedScale;
    const f = k * (w.dx * x + w.dz * z - c * time);
    const steep = w.steepness * intensity;
    const a = steep / k;

    const cosF = Math.cos(f);
    const sinF = Math.sin(f);

    ox += w.dx * (a * cosF);
    oy += a * sinF;
    oz += w.dz * (a * cosF);

    tx += -w.dx * w.dx * (steep * sinF);
    ty += w.dx * (steep * cosF);
    tz += -w.dx * w.dz * (steep * sinF);

    bx += -w.dx * w.dz * (steep * sinF);
    by += w.dz * (steep * cosF);
    bz += -w.dz * w.dz * (steep * sinF);
  }

  // Normal = normalize(cross(binormal, tangent))
  const nx = by * tz - bz * ty;
  const ny = bz * tx - bx * tz;
  const nz = bx * ty - by * tx;
  const nLen = Math.hypot(nx, ny, nz) || 1;

  return {
    ox,
    oy,
    oz,
    nx: nx / nLen,
    ny: ny / nLen,
    nz: nz / nLen,
  };
}

/**
 * Samples ocean height and analytical surface normal at exact world (x, z).
 * Performs a 1-step inverse Gerstner horizontal correction for sub-centimeter buoyancy accuracy.
 */
export function sampleOceanSurface(x, z, time, intensity = 1.0, outNormal = null) {
  const first = evaluateGerstnerOffset(x, z, time, intensity);
  const refined = evaluateGerstnerOffset(
    x - first.ox,
    z - first.oz,
    time,
    intensity,
  );

  if (outNormal) {
    outNormal.set(refined.nx, refined.ny, refined.nz);
  }

  return refined.oy;
}
