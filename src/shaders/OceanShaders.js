export const OCEAN_VERTEX_SHADER = /* glsl */ `
precision highp float;

#define WAVE_COUNT 6

uniform float uTime;
uniform float uWaveIntensity;
uniform vec4 uWaves[WAVE_COUNT];      // (dirX, dirZ, steepness, wavelength)
uniform float uWaveSpeeds[WAVE_COUNT];
uniform mat4 uTextureMatrix;

varying vec3 vWorldPos;
varying vec3 vGerstnerNormal;
varying vec4 vMirrorCoord;
varying float vWaveHeight;
varying float vCrestFactor;

const float PI = 3.14159265359;
const float GRAVITY = 9.81;

void main() {
  // Position in world space before Gerstner displacement
  vec4 baseWorld = modelMatrix * vec4(position, 1.0);
  vec2 xz = baseWorld.xz;

  // Attenuate vertical displacement smoothly near the far horizon so horizon line stays crisp
  float distFromOrigin = length(xz - cameraPosition.xz);
  float horizonFade = 1.0 - smoothstep(420.0, 1250.0, distFromOrigin);
  float activeIntensity = uWaveIntensity * horizonFade;

  vec3 displacement = vec3(0.0);
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);
  float crestAccum = 0.0;

  for (int i = 0; i < WAVE_COUNT; i++) {
    vec2 dir = uWaves[i].xy;
    float steep = uWaves[i].z * activeIntensity;
    float wavelength = uWaves[i].w;
    float k = (2.0 * PI) / wavelength;
    float c = sqrt(GRAVITY / k) * uWaveSpeeds[i];
    float f = k * (dot(dir, xz) - c * uTime);
    float a = steep / k;

    float cosF = cos(f);
    float sinF = sin(f);

    displacement.x += dir.x * (a * cosF);
    displacement.y += a * sinF;
    displacement.z += dir.y * (a * cosF);

    tangent += vec3(
      -dir.x * dir.x * (steep * sinF),
      dir.x * (steep * cosF),
      -dir.x * dir.y * (steep * sinF)
    );

    binormal += vec3(
      -dir.x * dir.y * (steep * sinF),
      dir.y * (steep * cosF),
      -dir.y * dir.y * (steep * sinF)
    );

    crestAccum += max(0.0, sinF) * steep;
  }

  vec3 displacedWorld = baseWorld.xyz + displacement;
  vWorldPos = displacedWorld;
  vGerstnerNormal = normalize(cross(binormal, tangent));
  vWaveHeight = displacement.y;
  vCrestFactor = crestAccum;

  // Planar reflection coordinates projected onto mean sea level plane
  vMirrorCoord = uTextureMatrix * vec4(displacedWorld.x, 0.0, displacedWorld.z, 1.0);

  gl_Position = projectionMatrix * viewMatrix * vec4(displacedWorld, 1.0);
}
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

#define MAX_OBSTACLES 12
#define WAKE_POINTS 20

uniform float uTime;
uniform float uWaveIntensity;
uniform sampler2D uMirrorSampler;
uniform sampler2D uNormalMap;
uniform sampler2D uFoamMap;

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uSubsurfaceColor;
uniform vec3 uHorizonColor;
uniform vec3 uSkyZenithColor;
uniform float uFogDensity;
uniform float uDistortionScale;

// Dynamic ship contact shadow & Kelvin wake
uniform vec3 uShipPos;
uniform vec2 uShipForward;
uniform float uShipSpeed;
uniform vec4 uWakeTrail[WAKE_POINTS]; // (x, z, age01, width)

// Registered islands / sea-stacks for shoreline surf foam + soft shadow
uniform int uObstacleCount;
uniform vec4 uObstacles[MAX_OBSTACLES]; // (x, z, radius, foamExtent)

varying vec3 vWorldPos;
varying vec3 vGerstnerNormal;
varying vec4 vMirrorCoord;
varying float vWaveHeight;
varying float vCrestFactor;

// Sample multi-scale scrolling capillary wave normals for crisp liquid micro-detail
vec3 sampleDetailNormal(vec2 worldXZ, float distFade) {
  vec2 uv1 = worldXZ * 0.042 + vec2(uTime * 0.028, uTime * 0.019);
  vec2 uv2 = worldXZ * 0.095 + vec2(-uTime * 0.036, uTime * 0.044);
  vec2 uv3 = worldXZ * 0.21  + vec2(uTime * 0.052, -uTime * 0.031);

  vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
  vec3 n3 = texture2D(uNormalMap, uv3).rgb * 2.0 - 1.0;

  // Blend detail normals and fade micro-frequency at distance to eliminate aliasing shimmer
  vec3 detail = vec3(
    n1.x * 0.55 + n2.x * 0.45 + n3.x * 0.28 * distFade,
    n1.y * 0.55 + n2.y * 0.45 + n3.y * 0.28 * distFade,
    1.0
  );
  // Convert tangent-space (X, Y, Z=up) to world-space perturbation (X, Z=up->Y, Y->Z)
  return normalize(vec3(detail.x, detail.z, detail.y));
}

float computeShipWake(vec2 worldXZ, float foamNoise) {
  float wake = 0.0;

  // Local ship bow/hull wash
  vec2 rel = worldXZ - uShipPos.xz;
  vec2 fwd = normalize(uShipForward + vec2(1e-5, 0.0));
  vec2 right = vec2(-fwd.y, fwd.x);
  float along = dot(rel, fwd);
  float across = dot(rel, right);

  // Subtle ambient hull waterline foam even at low speed
  float hullDist = length(vec2(along * 0.32, across * 1.05));
  float waterline = smoothstep(2.6, 1.35, hullDist) * (0.25 + 0.45 * clamp(uShipSpeed / 8.0, 0.0, 1.0));
  wake = max(wake, waterline * smoothstep(0.28, 0.72, foamNoise));

  // Kelvin V-wake arms behind the bow
  float speedFactor = clamp(uShipSpeed / 9.5, 0.0, 1.0);
  if (along < 4.5 && along > -36.0 && speedFactor > 0.05) {
    float backDist = max(0.0, 4.2 - along);
    float vHalfWidth = 1.15 + backDist * 0.27;
    float edgeDist = abs(abs(across) - vHalfWidth);
    float vArm = exp(-edgeDist * edgeDist / (0.65 + backDist * 0.085));
    float centerWash = exp(-across * across / (1.5 + backDist * 0.14)) * 0.55;
    float lengthFade = smoothstep(36.0, 3.0, backDist) * smoothstep(0.0, 2.0, backDist);
    float pattern = smoothstep(0.25, 0.78, foamNoise + 0.15 * vArm);
    wake = max(wake, (vArm * 0.95 + centerWash) * lengthFade * speedFactor * pattern);
  }

  // Persistent curved stern wake ribbon
  for (int i = 0; i < WAKE_POINTS; i++) {
    vec4 wp = uWakeTrail[i];
    if (wp.w <= 0.01) continue;
    float d = length(worldXZ - wp.xy);
    float fade = (1.0 - wp.z);
    float blob = exp(-(d * d) / max(0.35, wp.w * wp.w)) * fade * fade;
    wake = max(wake, blob * 0.72 * smoothstep(0.25, 0.75, foamNoise));
  }

  return clamp(wake, 0.0, 1.0);
}

void main() {
  vec3 toCamera = cameraPosition - vWorldPos;
  float viewDist = length(toCamera);
  vec3 viewDir = toCamera / max(viewDist, 0.0001);

  float nearDetailFade = 1.0 - smoothstep(45.0, 260.0, viewDist);
  float midDetailFade = 1.0 - smoothstep(140.0, 720.0, viewDist);

  // Combine analytical 3D Gerstner normal + multi-scale micro-ripple detail normal
  vec3 detailN = sampleDetailNormal(vWorldPos.xz, nearDetailFade);
  float rippleWeight = (0.25 + 0.17 * clamp(uWaveIntensity, 0.3, 1.6)) * (0.25 + 0.75 * midDetailFade);
  vec3 normal = normalize(vec3(
    vGerstnerNormal.x + detailN.x * rippleWeight,
    vGerstnerNormal.y,
    vGerstnerNormal.z + detailN.z * rippleWeight
  ));

  vec3 sunDir = normalize(uSunDirection);
  float sunElevation = clamp(sunDir.y, 0.02, 1.0);

  // 1. Planar Mirror Reflection with wave-normal distortion
  vec2 mirrorUV = vMirrorCoord.xy / max(vMirrorCoord.w, 0.0001);
  float distScale = uDistortionScale * (0.45 + 0.55 * midDetailFade);
  vec2 distortion = normal.xz * distScale * (1.0 / (1.0 + viewDist * 0.006));
  vec2 sampleUV = clamp(mirrorUV + distortion, vec2(0.003), vec2(0.997));
  vec3 planarReflection = clamp(texture2D(uMirrorSampler, sampleUV).rgb, vec3(0.0), vec3(2.2));

  // Fallback sky reflection gradient for steep grazing angles / far horizon stability
  vec3 reflDir = reflect(-viewDir, normal);
  float skyGrad = clamp(reflDir.y * 0.85 + 0.15, 0.001, 1.0);
  vec3 fallbackSky = mix(uHorizonColor, uSkyZenithColor, pow(skyGrad, 0.65));
  float reflBlend = smoothstep(0.0, 0.06, sampleUV.x) * smoothstep(1.0, 0.94, sampleUV.x) *
                    smoothstep(0.0, 0.06, sampleUV.y) * smoothstep(1.0, 0.94, sampleUV.y);
  // Balance crisp planar mirror reflection with rich atmospheric zenith tint
  vec3 reflectionColor = mix(fallbackSky, planarReflection * 0.82 + fallbackSky * 0.24, reflBlend * 0.88);

  // 2. Physically-based Schlick Fresnel (F0 = 0.02 for seawater, NaN-safe)
  float NoV = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - NoV, 0.0001), 5.0);
  fresnel = clamp(fresnel * 0.96, 0.03, 0.88);

  // 3. Water Body Absorption (Beer-Lambert inspired deep cobalt to coastal turquoise)
  float depthMix = clamp(vWaveHeight * 0.45 + 0.45, 0.0, 1.0);
  float sunLit = max(dot(normal, sunDir), 0.0);
  vec3 waterBody = mix(uDeepColor, uShallowColor, depthMix * (0.38 + 0.62 * NoV));
  waterBody *= (0.45 + 0.72 * sunLit) * (0.58 + 0.42 * sunElevation);

  // 4. Subsurface Scattering (emerald sea-glass glow through sunlit wave crests)
  vec3 sssHalf = normalize(sunDir + normal * 0.52);
  float backLight = pow(max(dot(viewDir, -sssHalf), 0.0001), 3.4);
  float crestThinness = smoothstep(-0.08, 0.82, vWaveHeight + vCrestFactor * 0.62);
  float sssForward = pow(max(dot(normal, sunDir) * 0.5 + 0.5, 0.0001), 2.0);
  vec3 sss = uSubsurfaceColor * (backLight * 1.45 + sssForward * 0.25) * crestThinness * uSunColor * (0.65 + 0.35 * sunElevation);

  // 5. Dual-Lobe Solar Specular (razor-sharp capillary sparkles + molten golden sheen highway)
  vec3 halfVec = normalize(sunDir + viewDir);
  float NoH = clamp(dot(normal, halfVec), 0.0001, 1.0);
  float specTight = pow(NoH, 640.0) * 5.2;
  float specBroad = pow(NoH, 46.0) * 0.55;
  vec3 specular = uSunColor * (specTight + specBroad) * smoothstep(0.0, 0.06, sunDir.y);

  // 6. Soft Contact Shadows under Ship Hull and Islands (grounds 3D objects in the sea)
  vec2 shipRel = vWorldPos.xz - uShipPos.xz;
  vec2 shipFwd = normalize(uShipForward + vec2(1e-5, 0.0));
  vec2 shipRight = vec2(-shipFwd.y, shipFwd.x);
  // Shift hull shadow subtly away from sun direction
  vec2 sunShadowOffset = -normalize(sunDir.xz + vec2(1e-5)) * 1.6;
  vec2 shRel = shipRel - sunShadowOffset;
  float hullShadowDist = length(vec2(dot(shRel, shipFwd) / 5.4, dot(shRel, shipRight) / 2.2));
  float shadowFactor = mix(0.42, 1.0, smoothstep(0.55, 1.35, hullShadowDist));

  // Shoreline & obstacle surf foam + subtle coastal ambient occlusion
  float foamNoiseA = texture2D(uFoamMap, vWorldPos.xz * 0.075 + vec2(uTime * 0.015, -uTime * 0.012)).r;
  float foamNoiseB = texture2D(uFoamMap, vWorldPos.xz * 0.165 + vec2(-uTime * 0.022, uTime * 0.018)).r;
  float foamPattern = foamNoiseA * 0.6 + foamNoiseB * 0.4;

  float shoreFoam = 0.0;
  for (int i = 0; i < MAX_OBSTACLES; i++) {
    if (i >= uObstacleCount) break;
    vec4 obs = uObstacles[i];
    float distToCenter = length(vWorldPos.xz - obs.xy);
    float edgeDist = distToCenter - obs.z;
    if (edgeDist < obs.w && edgeDist > -3.0) {
      float wavePulse = sin(edgeDist * 1.8 - uTime * 2.6 + foamNoiseA * 4.0) * 0.5 + 0.5;
      float ring = smoothstep(obs.w, 0.0, edgeDist);
      shoreFoam = max(shoreFoam, ring * (0.45 + 0.55 * wavePulse) * smoothstep(0.22, 0.72, foamPattern + ring * 0.35));

      // Subtle dark shallow/contact shadow right at rock base
      float rockAo = smoothstep(0.0, obs.w * 0.85, edgeDist);
      shadowFactor *= mix(0.65, 1.0, rockAo);
    }
  }

  // Combine Fresnel reflection + refracted water body + SSS + specular
  vec3 seaColor = mix(waterBody + sss, reflectionColor, fresnel);
  seaColor *= shadowFactor;
  seaColor += specular * shadowFactor;

  // 7. Dynamic Crest Whitecaps + Shoreline Surf + Ship Kelvin Wake Foam
  float crestThreshold = mix(0.38, 0.18, clamp((uWaveIntensity - 0.5) * 0.6, 0.0, 1.0));
  float crestFoam = smoothstep(crestThreshold, crestThreshold + 0.32, vCrestFactor) *
                    smoothstep(0.42, 0.78, foamPattern) * 0.65 * midDetailFade;
  float wakeFoam = computeShipWake(vWorldPos.xz, foamPattern);
  float totalFoam = clamp(max(max(crestFoam, shoreFoam), wakeFoam), 0.0, 1.0);

  vec3 foamColor = mix(vec3(0.76, 0.86, 0.92), vec3(1.0, 0.98, 0.95), sunLit * 0.65 + 0.35) *
                   mix(vec3(0.55, 0.62, 0.72), uSunColor, 0.55);
  seaColor = mix(seaColor, foamColor, totalFoam * 0.88);

  // 8. Seamless Exponential Atmospheric Horizon Fog
  float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 1.55));
  fogFactor = clamp(fogFactor, 0.0, 1.0);
  seaColor = mix(seaColor, uHorizonColor, fogFactor);

  gl_FragColor = vec4(seaColor, 1.0);
}
`;
