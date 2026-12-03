import * as THREE from 'three';

function hash2D(ix, iy, seed = 1337) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

/**
 * Generates a 100% seamlessly tileable tangent-space water micro-ripple normal map
 * using periodic multi-octave directional Fourier wavelets (zero tile seams).
 */
export function createProceduralWaterNormalMap(size = 512) {
  const wavelets = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Multi-scale integer wavevectors ensure mathematical periodicity on [0, 1)^2
  const bands = [
    { count: 10, minF: 2, maxF: 5, amp: 0.42 },
    { count: 14, minF: 6, maxF: 13, amp: 0.22 },
    { count: 18, minF: 14, maxF: 28, amp: 0.09 },
  ];

  for (const band of bands) {
    for (let i = 0; i < band.count; i++) {
      const angle = rand() * Math.PI * 2;
      const freq = band.minF + rand() * (band.maxF - band.minF);
      const kx = Math.round(Math.cos(angle) * freq);
      const ky = Math.round(Math.sin(angle) * freq);
      if (kx === 0 && ky === 0) continue;
      wavelets.push({
        kx,
        ky,
        amp: band.amp * (0.65 + rand() * 0.7) / Math.hypot(kx, ky),
        phase: rand() * Math.PI * 2,
      });
    }
  }

  const data = new Uint8Array(size * size * 4);
  const twoPi = Math.PI * 2;
  const strength = 2.6;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let dhdu = 0;
      let dhdv = 0;

      for (let i = 0; i < wavelets.length; i++) {
        const w = wavelets[i];
        const arg = twoPi * (w.kx * u + w.ky * v) + w.phase;
        const c = Math.cos(arg) * w.amp;
        dhdu += c * w.kx;
        dhdv += c * w.ky;
      }

      let nx = -dhdu * strength;
      let ny = -dhdv * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a tileable organic lacy sea-foam noise texture (value-noise + Worley cellular webbing).
 */
export function createProceduralFoamTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);

  const periodicValueNoise = (u, v, freq, seed) => {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const x0 = ((ix % freq) + freq) % freq;
    const x1 = (x0 + 1) % freq;
    const y0 = ((iy % freq) + freq) % freq;
    const y1 = (y0 + 1) % freq;

    const v00 = hash2D(x0, y0, seed);
    const v10 = hash2D(x1, y0, seed);
    const v01 = hash2D(x0, y1, seed);
    const v11 = hash2D(x1, y1, seed);

    const a = v00 + (v10 - v00) * sx;
    const b = v01 + (v11 - v01) * sx;
    return a + (b - a) * sy;
  };

  const periodicWorley = (u, v, cells, seed) => {
    const x = u * cells;
    const y = v * cells;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let minD = 9.0;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = (((ix + dx) % cells) + cells) % cells;
        const cy = (((iy + dy) % cells) + cells) % cells;
        const px = ix + dx + hash2D(cx, cy, seed);
        const py = iy + dy + hash2D(cx, cy, seed + 79);
        const dist = Math.hypot(x - px, y - py);
        if (dist < minD) minD = dist;
      }
    }
    return Math.min(minD, 1.0);
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const fbm =
        periodicValueNoise(u, v, 8, 11) * 0.5 +
        periodicValueNoise(u, v, 16, 29) * 0.3 +
        periodicValueNoise(u, v, 32, 53) * 0.2;

      const cellsA = periodicWorley(u, v, 10, 91);
      const cellsB = periodicWorley(u, v, 20, 137);
      const web = Math.pow(cellsA * 0.65 + cellsB * 0.35, 1.35);

      const foam = Math.max(0, Math.min(1, web * 0.72 + fbm * 0.45));
      const val = Math.round(foam * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a warm varnished wooden deck/hull plank texture via offscreen canvas.
 */
export function createWoodPlankTexture(baseColor = '#6b4226', lineColor = '#2b170b') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  const plankCount = 12;
  const plankH = 512 / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const shade = (Math.sin(i * 4.3) * 0.5 + 0.5) * 18 - 9;
    ctx.fillStyle = `rgba(${shade > 0 ? 255 : 0}, ${shade > 0 ? 220 : 0}, ${shade > 0 ? 180 : 0}, ${Math.abs(shade) / 255})`;
    ctx.fillRect(0, y, 512, plankH);

    // Subtle wood grain fibers
    for (let g = 0; g < 18; g++) {
      const gy = y + Math.random() * plankH;
      ctx.strokeStyle = `rgba(30, 15, 5, ${0.06 + Math.random() * 0.08})`;
      ctx.lineWidth = 1 + Math.random() * 1.2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (Math.random() - 0.5) * 5, 340, gy + (Math.random() - 0.5) * 5, 512, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = lineColor;
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a soft circular sprite for bow spray / mist particles.
 */
export function createSoftParticleTexture(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(235, 248, 255, 0.6)');
  grad.addColorStop(0.7, 'rgba(205, 235, 250, 0.16)');
  grad.addColorStop(1.0, 'rgba(205, 235, 250, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
