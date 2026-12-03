import * as THREE from 'three';

function pseudoNoise(x, y, z, seed = 1) {
  return (
    Math.sin(x * 1.13 + seed) * Math.cos(z * 1.07 - seed * 0.5) * 0.5 +
    Math.sin(y * 1.71 + x * 0.63) * Math.cos(z * 1.49 + seed) * 0.32 +
    Math.sin((x + z) * 2.41 - y * 1.37) * 0.18
  );
}

/**
 * Generates a craggy coastal sea-stack / rocky islet with vertex-colored wet waterline,
 * weathered basalt cliff faces, and sunlit coastal moss cap.
 */
function createSeaStackMesh(radius, height, seed) {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const wetColor = new THREE.Color(0x1b232a);
  const rockColor = new THREE.Color(0x4b4a47);
  const cliffLight = new THREE.Color(0x756d63);
  const mossColor = new THREE.Color(0x3f5e39);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    const n = pseudoNoise(vx * 2.2, vy * 2.2, vz * 2.2, seed);
    const ridge = Math.abs(pseudoNoise(vx * 4.2, vy * 1.8, vz * 4.2, seed + 13));
    const strata = Math.sin(vy * 14.0 + n * 3.0) * 0.045;

    // Flatten bottom underwater skirt, sculpt rugged cliff terraces above water
    const hNorm = (vy + 1) * 0.5;
    const radialScale = radius * (1.22 - hNorm * 0.58) * (1.0 + n * 0.30 + ridge * 0.18 + strata);
    const yWorld = vy < 0 ? vy * 5.0 : Math.pow(vy, 0.82) * height * (1.0 + n * 0.24);

    vx *= radialScale;
    vz *= radialScale;
    pos.setXYZ(i, vx, yWorld, vz);

    // Height-based vertex coloring for realism
    if (yWorld < 1.15) {
      tmpColor.copy(wetColor).lerp(rockColor, THREE.MathUtils.clamp((yWorld + 0.5) / 1.65, 0, 1));
    } else if (yWorld > height * 0.62 && vy > 0.55) {
      tmpColor.copy(rockColor).lerp(mossColor, THREE.MathUtils.clamp((vy - 0.55) * 2.4, 0, 0.85));
    } else {
      tmpColor.copy(rockColor).lerp(cliffLight, THREE.MathUtils.clamp(ridge * 0.9, 0, 1));
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Populates the engine sandbox with coastal sea-stacks, a scenic lighthouse islet,
 * and floating Gerstner-buoyant navigation buoys to showcase reflections, shadows,
 * shoreline surf foam, and real-time collision deflection.
 */
export class WorldEnvironment {
  constructor(scene, ocean, collisionSystem) {
    this.scene = scene;
    this.ocean = ocean;
    this.collisionSystem = collisionSystem;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.buoys = [];
    this.lighthouseBeam = null;
    this._buoyNormal = new THREE.Vector3();

    this._buildArchipelago();
    this._buildBuoys();
  }

  _buildArchipelago() {
    const islands = [
      { id: 'island_lighthouse', x: -34, z: -48, radius: 13.5, height: 14.5, seed: 2.1, lighthouse: true },
      { id: 'seastack_east', x: 38, z: -36, radius: 9.5, height: 18.0, seed: 5.7 },
      { id: 'seastack_north', x: 12, z: -98, radius: 16.0, height: 22.0, seed: 9.4 },
      { id: 'seastack_west', x: -64, z: 8, radius: 11.5, height: 15.0, seed: 13.2 },
      { id: 'seastack_far_ne', x: 82, z: -85, radius: 19.0, height: 26.0, seed: 17.8 },
      { id: 'reef_rock_1', x: -16, z: -22, radius: 4.8, height: 5.6, seed: 23.1 },
    ];
    this.islands = islands;

    const foamObstacles = [];

    for (const isl of islands) {
      const rock = createSeaStackMesh(isl.radius, isl.height, isl.seed);
      rock.position.set(isl.x, -0.4, isl.z);
      this.group.add(rock);

      if (isl.lighthouse) {
        this._addLighthouse(isl.x, isl.height * 0.72, isl.z);
      }

      this.collisionSystem.addCollider({
        id: isl.id,
        type: 'static',
        x: isl.x,
        z: isl.z,
        radius: isl.radius * 0.96,
        restitution: 0.38,
        tag: 'island',
      });

      foamObstacles.push({
        x: isl.x,
        z: isl.z,
        radius: isl.radius * 0.95,
        foamExtent: Math.max(5.5, isl.radius * 0.52),
      });
    }

    this.ocean.setFoamObstacles(foamObstacles);
  }

  _addLighthouse(x, baseY, z) {
    const lh = new THREE.Group();
    lh.position.set(x, baseY, z);

    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      roughness: 0.72,
    });
    const redBandMat = new THREE.MeshStandardMaterial({
      color: 0xa62626,
      roughness: 0.68,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.4,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc864,
      emissiveIntensity: 5.0,
    });

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 6.2, 16), towerMat);
    lower.position.y = 3.1;
    lower.castShadow = true;
    lower.receiveShadow = true;
    lh.add(lower);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.42, 2.6, 16), redBandMat);
    band.position.y = 7.4;
    band.castShadow = true;
    lh.add(band);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.24, 2.4, 16), towerMat);
    upper.position.y = 9.8;
    upper.castShadow = true;
    lh.add(upper);

    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.35, 0.35, 16), roofMat);
    gallery.position.y = 11.1;
    lh.add(gallery);

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 1.45, 12), beaconMat);
    lantern.position.y = 12.0;
    lh.add(lantern);

    const dome = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.5, 16), roofMat);
    dome.position.y = 13.45;
    lh.add(dome);

    const light = new THREE.PointLight(0xffcf70, 8.0, 55, 1.5);
    light.position.y = 12.1;
    lh.add(light);

    this.lighthouseBeam = light;
    this.group.add(lh);
  }

  _buildBuoys() {
    const specs = [
      { id: 'buoy_port_1', x: -11, z: -8, color: 0xdc2626, beacon: 0xff4d4d, phase: 0.0 },
      { id: 'buoy_stbd_1', x: 14, z: -18, color: 0x059669, beacon: 0x34d399, phase: 1.7 },
      { id: 'buoy_channel', x: 20, z: -56, color: 0xd97706, beacon: 0xfbbf24, phase: 3.1 },
    ];

    for (const s of specs) {
      const buoyGroup = new THREE.Group();
      buoyGroup.position.set(s.x, 0, s.z);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: s.color,
        roughness: 0.45,
        metalness: 0.25,
      });
      const metalMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.4,
        metalness: 0.75,
      });
      const beaconMat = new THREE.MeshStandardMaterial({
        color: s.beacon,
        emissive: s.beacon,
        emissiveIntensity: 3.0,
      });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.9, 1.1, 14), bodyMat);
      base.position.y = 0.2;
      base.castShadow = true;
      base.receiveShadow = true;
      buoyGroup.add(base);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.45, 2.3, 10), metalMat);
      mast.position.y = 1.85;
      mast.castShadow = true;
      buoyGroup.add(mast);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
      beacon.position.y = 3.15;
      buoyGroup.add(beacon);

      this.group.add(buoyGroup);

      this.collisionSystem.addCollider({
        id: s.id,
        type: 'static',
        x: s.x,
        z: s.z,
        radius: 1.45,
        restitution: 0.5,
        tag: 'buoy',
      });

      this.buoys.push({
        mesh: buoyGroup,
        beaconMat,
        x: s.x,
        z: s.z,
        phase: s.phase,
      });
    }
  }

  update(time) {
    // Float buoys dynamically on the exact Gerstner wave surface & align with wave normal
    for (let i = 0; i < this.buoys.length; i++) {
      const b = this.buoys[i];
      const wy = this.ocean.getWaveHeightAndNormal(b.x, b.z, this._buoyNormal, time);
      b.mesh.position.y = wy - 0.15;
      b.mesh.rotation.z = -this._buoyNormal.x * 0.75;
      b.mesh.rotation.x = this._buoyNormal.z * 0.75;

      // Navigation beacon pulse
      const pulse = Math.sin(time * 3.4 + b.phase) > 0.25 ? 4.2 : 0.35;
      b.beaconMat.emissiveIntensity = pulse;
    }
  }
}
