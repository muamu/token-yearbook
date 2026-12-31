// V5 Match Cut transition renderer.
// Renders onto its own transparent WebGL canvas inside #ui-root between #scene-overlays and #global-hud,
// so the morph covers scene DOM cards while global HUD/subtitles stay on top.
//
// All five transitions are single-pass, zero-NaN (no pow of negative/zero bases; safeAtan guards (0,0)),
// deterministic, and 16:9 1920x1080 logical-pixel aligned (origin top-left, centre (960,540);
// see docs/V5-DIRECTOR-PLAN.md §1 & §2.3):
//
//  0 PROLOGUE -> BLACKHOLE   24-spoke wheel -> relativistic log spiral + golden shard infall -> photon ring
//      u=0: wheel @ (960,540), outer tyre r=335 cyan, inner rim r=316, gold rings r=194/119,
//           24 alternating champagne-gold / ion-cyan straight spokes, hub r=18.4, 48 tyre ticks.
//      mid: hub opens into pure black horizon (r -> 250); 24 spokes shear into continuous constant-width
//           logarithmic spiral accretion filaments; during u∈[0.15,0.55] warm golden shards echoing the
//           shattered year-total numeral spirals inward into the event horizon.
//      u=1: pure black horizon r=250, razor 1.5px white-gold photon ring, tilted Doppler disk, lensed stars.
//
//  1 BLACKHOLE -> GALAXY     twin galaxies -> silky gravitational tidal ∞ bridge (seamless V5 anchor)
//      u=0: host (800,565) r≈225 (warm gold-white core + soft blue-gold arms),
//           companion (1120,475) r≈160 (cool violet-cyan core + pale rose-pink dust lanes),
//           axis -15.7°, soft connecting star bridge, obsidian-indigo background matched to blackhole.js.
//      mid: galaxies remain organically alive as domain-warped spiral filaments braid into a depth-sorted,
//           chromatically dispersed ∞ tidal silk ribbon (foci mathematically locked to both cores!),
//           with 3-plane parallax stardust depth flow and a delicate rose-gold volumetric shock ripple at u≈0.5.
//      u=1: seamless handoff to galaxy.js t=0 (same anchors 225/160, -15.7°, deep midnight indigo sky).
//
//  2 GALAXY -> OCEAN         tidal tail -> dive beneath sea surface -> Snell's window & gothic underwater colonnade
//      u=0: exact galaxy.js anchorCol match — indigo-violet tidal tail y = 430 + 0.00034*(x-960)²
//           + vortex coil (760,490) r=140, inner ring r=123, 3 rotating violet-white nodes.
//      mid: camera plunges beneath the surface; vortex rises & refracts into shimmering Snell's window
//           while the tidal tail spreads into an undulating caustic ocean ceiling; diagonal god rays
//           and rising micro-bubbles fill abyssal teal-sapphire water.
//      u=1: underwater opening (Snell's window centered (960,285) rx=340 ry=142, surface underside ≈268px,
//           faint gothic stone colonnade arches receding to vanishing point (960,565)).
//
//  3 OCEAN -> CLOCKWORK      mirror ripples -> Swiss guilloché watch dial
//      u=0: water ripple (960,540) r=150 ion-cyan + outer rings to r≈318 + hovering dew beads.
//      mid: ripples frost-crystallise smoothly into rhodium/ice-blue bezel & radial sunburst + flinqué
//           guilloché; 12 gold batons & 60 ticks light clockwise; blued-steel hands lock at 12.
//      u=1: precision dial r=150, chapter ring r=128, ruby chaton, hands at 12.
//
//  4 CLOCKWORK -> AGI        ruby starburst -> 4D/3D perspective tesseract light web
//      u=0: ruby heart r≈14 @ (960,540) + N/E/S/W rays ±430px + short 45° secondary rays.
//      mid: cross rays rotate & split into fine filaments folding into a true perspective-projected 4D/3D
//           rotating tesseract wireframe with delicate neural veins; dawn horizon opens gently to y≈648.
//      u=1: exact anchor match—outer square 280 (rotated 45°), inner square 140, corner connectors, cross star,
//           ruby heart, midnight indigo sky, golden dawn horizon y≈648.
//
// Envelope: quintic smootherstep (zero 1st & 2nd derivative at endpoints); strictly transparent at u=0 / u=1,
//           100% opaque across u∈[0.15, 0.85] to cleanly hide the u=0.5 scene swap.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float u;
uniform int uMode;
uniform vec2 uRes;
uniform vec3 uFromCol;
uniform vec3 uToCol;

#define PI 3.14159265359
#define TAU 6.28318530718
#define WHEEL_ROT 0.3240

// ------------------------------------------------------------------ zero-NaN shared math
float sat(float x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }
float ease01(float x) { return x * x * (3.0 - 2.0 * x); }
float smooth5(float x) { float t = sat(x); return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
float eseg(float a, float b, float x) { return ease01(sat((x - a) / max(b - a, 1e-4))); }
float seg5(float a, float b, float x) { return smooth5((x - a) / max(b - a, 1e-4)); }
float gauss(float x, float w) { float q = x / max(w, 1e-4); return exp(-(q * q)); }
float safePow(float x, float y) { return pow(max(x, 1e-4), y); }
float safeAtan(float y, float x) { return atan(y, abs(x) < 1e-5 && abs(y) < 1e-5 ? 1e-5 : x); }
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }

float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) { return 0.64 * vnoise(p) + 0.36 * vnoise(p * 2.07 + vec2(13.1, 7.7)); }

float lineG(float d, float w) { return gauss(d, w); }
float blob(vec2 p, vec2 c, float sx, float sy) {
  vec2 d = p - c;
  return exp(-(sq(d.x / max(sx, 1e-4)) + sq(d.y / max(sy, 1e-4))));
}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = sat(dot(pa, ba) / max(dot(ba, ba), 1e-4));
  return length(pa - ba * h);
}
float boxDist(vec2 q, float h) {
  vec2 d = abs(q) - h;
  return abs(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
}
float polarLine(float ang, float n, float phase, float r, float w) {
  float stepA = TAU / n;
  float c = (ang - phase) / stepA;
  float k = floor(c + 0.5);
  float dA = (c - k) * stepA * r;
  return lineG(dA, w);
}
float arcSeg(vec2 p, vec2 c, float rad, float midAng, float halfW, float w) {
  vec2 d = p - c;
  float rr = length(d);
  float a = safeAtan(-d.y, d.x);
  float da = abs(atan(sin(a - midAng), cos(a - midAng)));
  return lineG(rr - rad, w) * smoothstep(halfW, halfW * 0.45, da);
}
float stars(vec2 P, float cell, float density, float seed) {
  vec2 g = P / cell;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash21(id + seed);
  if (h < 1.0 - density) return 0.0;
  vec2 o = (vec2(hash21(id + seed + 3.7), hash21(id + seed + 8.1)) - 0.5) * 0.62;
  float d = length(f - o) * cell;
  float amp = (h - (1.0 - density)) / max(density, 1e-3);
  float twk = 0.76 + 0.24 * sin(uTime * (1.2 + amp * 1.9) + h * 61.0);
  return exp(-(d * d) / (0.55 + amp * 0.9)) * (0.30 + 0.70 * amp) * twk;
}

// Soft filmic shoulder to preserve highlights without harsh flat clipping
vec3 softTone(vec3 c, float knee) {
  vec3 k = vec3(knee);
  vec3 over = max(c - k, vec3(0.0));
  return min(c, k) + over / (vec3(1.0) + over * 0.85);
}

// Multi-color aurora spectrum (aligned to Ocean V5 curtains: electric cyan-teal -> emerald -> electric blue -> violet)
vec3 auroraPalette(float ph) {
  float k = fract(ph);
  vec3 cCyan   = vec3(0.14, 0.94, 0.96);
  vec3 cEmer   = vec3(0.10, 0.92, 0.68);
  vec3 cBlue   = vec3(0.20, 0.58, 1.06);
  vec3 cViolet = vec3(0.58, 0.36, 1.08);
  if (k < 0.28) return mix(cCyan, cEmer, smooth5(k / 0.28));
  if (k < 0.58) return mix(cEmer, cBlue, smooth5((k - 0.28) / 0.30));
  if (k < 0.82) return mix(cBlue, cViolet, smooth5((k - 0.58) / 0.24));
  return mix(cViolet, cCyan, smooth5((k - 0.82) / 0.18));
}

// ================================================================== MC0  24-spoke wheel -> relativistic spiral -> black hole
float lensedStars(vec2 P, float k) {
  float r = length(P);
  float w = gauss(r - 306.0, 88.0) * (0.72 + 0.28 * sin(r * 0.085 + 1.3));
  if (w < 0.012) return 0.0;
  float a = safeAtan(-P.y, P.x);
  float NA = 88.0;
  float ac = (a / TAU + 0.5) * NA;
  float rj = r + 10.0 * sin(ac * 0.9 + 1.7) + 5.0 * sin(ac * 2.1 - 0.4);
  vec2 cid = vec2(floor(ac), floor(rj / 14.0));
  vec2 f = vec2(fract(ac) - 0.5, fract(rj / 14.0) - 0.5);
  float h = hash21(cid + 71.3);
  if (h < 0.66) return 0.0;
  float amp = (h - 0.66) / 0.34;
  float dx = f.x * (TAU * max(r, 120.0) / NA);
  float dy = f.y * 14.0;
  float m = exp(-(dy * dy) / 2.8) * exp(-(dx * dx) / (26.0 + 160.0 * amp));
  return m * (0.28 + 0.72 * amp) * w * k;
}

// Warm golden shattered shards (echoing the year-total numeral) spiraling inward into the black hole horizon (u ∈ [0.15, 0.55])
vec3 spiralShards(float r, float ang, float R_hole, float u, float t, float drag, float cellA, float cellR, float seed, float shardLen) {
  float envU = seg5(0.11, 0.22, u) * (1.0 - seg5(0.47, 0.62, u));
  if (envU < 0.005 || r < R_hole - 4.0 || r > 520.0) return vec3(0.0);

  float K = 5.4 * drag * (0.28 + 0.72 * drag);
  float lnRef = log(max(440.0 / max(r, 38.0), 0.28));
  float spiralAng = ang - (WHEEL_ROT + K * lnRef + u * 1.65);

  // Inward radial drift so golden shards visibly accelerate toward and plunge behind the horizon
  float infall = max(u - 0.11, 0.0) * 1.95;
  float uR = lnRef * 12.0 - infall * 9.5;
  float uA = spiralAng / TAU * cellA;
  vec2 g = vec2(uA, uR / cellR);
  vec2 id = floor(g);
  id.x = mod(id.x, cellA);                       // eliminate ±PI branch-cut seam on left side
  vec2 f = fract(g) - 0.5;
  float h = hash21(id + seed);
  if (h < 0.70) return vec3(0.0);

  vec2 jitter = (vec2(hash21(id + seed + 3.1), hash21(id + seed + 9.7)) - 0.5) * 0.56;
  vec2 df = f - jitter;
  // Slightly elongated crystal shard oriented along the logarithmic spiral tangent
  float tilt = (hash21(id + seed + 17.3) - 0.5) * 0.9 + t * (0.6 + h * 1.1);
  vec2 sr = rot2(vec2(df.x * 1.0, df.y * 0.55), tilt * 0.35);
  float dAlong = sr.x * shardLen;
  float dCross = sr.y * (shardLen * 0.42);
  // Crisp faceted diamond-like core + warm champagne halo
  float facet = exp(-(abs(dAlong) * 1.45 + abs(dCross) * 2.35));
  float core = exp(-(sq(dAlong * 0.95) + sq(dCross * 1.9)));
  float glint = 0.65 + 0.35 * sin(t * (3.2 + h * 4.5) + h * 53.0);

  // Heat shift from warm amber-gold outside to bright white-gold just outside the photon ring
  float heat = 1.0 - sat((r - R_hole) / 210.0);
  vec3 cShard = mix(vec3(1.18, 0.76, 0.30), vec3(1.36, 1.16, 0.80), 0.35 + 0.55 * heat);
  float rEnv = smoothstep(R_hole - 2.0, R_hole + 16.0, r) * (1.0 - smoothstep(320.0, 500.0, r));
  float amp = (h - 0.70) / 0.30;
  return cShard * (facet * 0.72 + core * 0.46) * (0.38 + 0.72 * amp) * glint * rEnv * envU;
}

vec3 glassMC0(vec2 P, float u, float t) {
  float r = length(P);
  float ang = safeAtan(-P.y, P.x);

  // Align strictly with blackhole.js t=0:
  //   T_SHADOW=250px, T_TILT=+16.0° (y-up => rot2(P, +0.279253) in y-down coords maps right-side-up to +X axis!),
  //   T_ELEV=9.0° (sin=0.156434), T_FOCAL=2400, camDist≈25.077, Doppler bright on LEFT (dq.x < 0).
  float tiltTarget = 0.279253; // +16.0° in y-up / right-side-up
  float diskTilt = mix(0.0, tiltTarget, smooth5(sat((u - 0.14) / 0.72)));
  vec2 dq = rot2(P, diskTilt);
  float angD = safeAtan(-dq.y, dq.x);
  float saD = sin(angD);

  float shrink   = smooth5(sat(u / 0.86));
  float open     = smooth5(sat((u - 0.06) / 0.84));
  float archM    = smooth5(sat((u - 0.14) / 0.64));
  float archMask = smoothstep(0.16, 0.56, u);
  float warm     = ease01(sat((u - 0.04) / 0.74));
  float photonOn = smooth5(sat((u - 0.24) / 0.40));
  float diskOn   = smooth5(sat((u - 0.30) / 0.56));
  float breath   = gauss(u - 0.52, 0.095);
  float lensK    = ease01(sat((u - 0.46) / 0.48));

  float R_tire = mix(335.0, 250.0, shrink);
  float R_rim  = mix(316.0, 250.0, smooth5(sat((u - 0.02) / 0.84)));
  float R_hole = mix(18.4, 250.0, open);
  // Lensed upper/lower arches hug tightly right outside the 250px shadow like GARGA_FRAG
  float R_arcU = mix(194.3, 272.0, archM);
  float R_arcL = mix(118.9, 259.0, archM);

  // Match blackhole.js GARGA_FRAG warm relativistic palette
  vec3 cyan     = vec3(0.30, 0.88, 1.04);
  vec3 silver   = vec3(0.84, 0.94, 1.00);
  vec3 cInner   = vec3(1.55, 1.42, 1.18);
  vec3 cMid     = vec3(1.54, 1.00, 0.44);
  vec3 cOuter   = vec3(1.20, 0.50, 0.13);
  vec3 cFar     = vec3(0.52, 0.10, 0.045);
  vec3 cAppTint = vec3(1.40, 1.28, 1.02);
  vec3 cRecTint = vec3(0.82, 0.30, 0.10);
  vec3 gold     = vec3(1.08, 0.74, 0.32);
  vec3 goldPale = vec3(1.16, 0.96, 0.66);
  vec3 champ    = vec3(1.42, 1.14, 0.66);
  vec3 hot      = vec3(1.55, 1.28, 0.80);

  // ---------- layer 1: prologue dark studio -> deep relativistic obsidian cosmos (seamless with blackhole.js) ----------
  vec3 spaceBg = mix(vec3(0.011, 0.018, 0.038), vec3(0.0009, 0.0014, 0.0038), smoothstep(0.0, 820.0, r));
  spaceBg += vec3(0.016, 0.044, 0.076) * gauss(r, 560.0) * (1.0 - warm) * 0.48;
  float nBg = fbm2(P * 0.0031 + vec2(3.1, 8.7));
  spaceBg += vec3(0.056, 0.072, 0.145) * (nBg * nBg * nBg) * 0.16 * (1.0 - 0.72 * warm);
  float starAmt = smoothstep(0.06, 0.44, u);
  spaceBg += vec3(0.68, 0.80, 1.00) * stars(P, 15.0, 0.14, 7.0) * 0.56 * starAmt;
  spaceBg += vec3(1.00, 0.90, 0.76) * stars(P, 44.0, 0.10, 23.0) * 0.84 * starAmt;
  if (lensK > 0.01) spaceBg += vec3(0.78, 0.85, 1.00) * lensedStars(P, lensK) * 0.92;

  float wheelPhase = 1.0 - smooth5(sat((u - 0.06) / 0.48));
  vec3 nightBg = vec3(0.0014, 0.0022, 0.0065);
  vec3 haloCol = mix(vec3(0.16, 0.13, 0.095), vec3(0.12, 0.24, 0.30), smoothstep(32.0, 178.0, r));
  nightBg += haloCol * gauss(r, 300.0) * 0.96;
  float dT = r - R_tire;
  float bloom = 0.34 * gauss(dT, 34.0) + 0.12 * gauss(dT, 120.0) + 0.042 * gauss(dT, 260.0);
  nightBg += vec3(0.28, 0.82, 0.98) * bloom * 0.88;
  vec3 col = mix(spaceBg, nightBg, wheelPhase);

  // Subtle deep-amber gravitational corona wrapping photon ring (stronger on approaching LEFT side)
  float dopGlobal = mix(0.56, 1.24, smoothstep(-0.85, 0.85, clamp(-dq.x / 460.0, -1.0, 1.0)));
  col += mix(cFar, cOuter, 0.45) * gauss(r - 270.0, 82.0) * (0.16 + 0.28 * breath) * dopGlobal * smoothstep(0.18, 0.65, u);

  vec3 geo = vec3(0.0);

  // 2a. outer tyre 335 -> 250, cyan -> champagne-gold photon ring feeder
  float wT = mix(3.4, 1.25, shrink);
  float gT = lineG(r - R_tire, wT) * 1.08 + lineG(r - R_tire, wT * 2.8) * 0.20;
  vec3 tireCol = mix(mix(cyan, silver, 0.45), champ, smoothstep(0.06, 0.68, u));
  geo += tireCol * gT * mix(1.0, 0.42, smoothstep(0.60, 0.94, u));

  // 2b. inner rim 316 -> 250
  float rimK = 1.0 - smoothstep(0.62, 0.92, u);
  float gRim = lineG(r - R_rim, mix(1.9, 1.0, shrink));
  geo += mix(mix(cyan, silver, 0.42), champ, warm * 0.82) * gRim * mix(0.95, 0.26, warm) * rimK;

  // 2c. 48 tyre ticks (12 major), aligned to prologue wheel, dissolve softly before spiral intensifies
  float tickK = 1.0 - smoothstep(0.08, 0.36, u);
  if (tickK > 0.01) {
    float Rt = R_tire * 0.972;
    float kf = (ang - 0.0634) / TAU * 48.0;
    float ki = floor(kf + 0.5);
    float dA = (kf - ki) * (TAU / 48.0) * Rt;
    float isMajor = step(abs(mod(mod(ki, 4.0) + 3.0, 4.0)), 0.5);
    float halfL = mix(3.5, 5.8, isMajor);
    float halfW = mix(0.85, 1.3, isMajor);
    float tick = smoothstep(halfL + 0.5, halfL - 0.5, abs(r - Rt)) * smoothstep(halfW + 0.5, halfW - 0.5, abs(dA));
    geo += mix(cyan, goldPale, 0.30 + 0.62 * warm) * tick * 0.86 * tickK;
  }

  // 2d. 24 continuous logarithmic-spiral spokes (true perpendicular SDF -> silk accretion filaments)
  float drag = ease01(sat((u - 0.01) / 0.86));
  float spokeK = 1.0 - smoothstep(0.76, 0.98, u);
  if (spokeK > 0.01 && r > R_hole - 6.0 && r < R_tire + 36.0) {
    float K = 5.4 * drag * (0.28 + 0.72 * drag);
    float lnRef = log(max(335.0 / max(r, 42.0), 0.35));
    float spin = WHEEL_ROT + u * 1.10;
    float phase = ang - (spin + K * lnRef);
    float per = TAU / 24.0;
    float sf = phase / per;
    float si = floor(sf + 0.5);
    float dAng = (sf - si) * per;
    float normScale = inversesqrt(1.0 + K * K);
    float dPerp = abs(dAng) * r * normScale;

    float isGold = 1.0 - step(0.5, mod(mod(si, 2.0) + 2.0, 2.0));
    vec3 spBaseCol = mix(cyan, goldPale, isGold);
    vec3 spWarmCol = mix(vec3(1.12, 0.76, 0.36), vec3(1.30, 1.12, 0.82), 0.35 + 0.45 * isGold);
    float spWarm = smoothstep(0.08, 0.68, u + (1.0 - sat((r - 220.0) / 115.0)) * 0.22);
    vec3 spCol = mix(spBaseCol, spWarmCol, spWarm);

    float rIn  = mix(118.9, max(R_hole - 1.0, 22.0), ease01(sat((u - 0.02) / 0.56)));
    float rOut = mix(316.2, R_tire + mix(0.0, 22.0, smoothstep(0.32, 0.85, u)), ease01(sat((u - 0.04) / 0.68)));
    float span = smoothstep(rIn - 3.0, rIn + 14.0, r) * (1.0 - smoothstep(rOut - 18.0, rOut + 8.0, r));

    float flow = 0.72 + 0.28 * sin(lnRef * 14.0 - u * 11.0 - t * 0.9 + si * 1.618);
    float dop = 0.74 + 0.42 * sat(-dq.x / 320.0 + 0.16);

    float wS = mix(1.35, 0.72, drag);
    float coreLine = lineG(dPerp, wS);
    float haloLine = lineG(dPerp, wS * 3.8 + 0.9) * (0.22 + 0.16 * drag);
    float strandFade = mix(1.0, 0.42, smoothstep(0.45, 0.88, u));
    geo += spCol * (coreLine * 0.92 + haloLine) * flow * dop * span * spokeK * strandFade;

    float dustMask = smoothstep(0.18, 0.55, u) * (1.0 - smoothstep(0.74, 0.96, u));
    if (dustMask > 0.01) {
      float dustN = vnoise(vec2(si * 2.1 + lnRef * 4.5, r * 0.03 - u * 4.0));
      geo += mix(cOuter, champ, 0.4) * lineG(dPerp, 6.2) * dustN * 0.28 * span * dustMask;
    }
  }

  // 2d-extra. Warm golden shard stardust echoing the shattered year-total numeral spiraling inward
  if (u > 0.11 && u < 0.63) {
    geo += spiralShards(r, ang, R_hole, u, t, drag, 24.0, 1.35, 19.3, 4.8) * 1.05;
    geo += spiralShards(r, ang, R_hole, u, t, drag, 44.0, 0.92, 61.7, 6.4) * 0.72;
    geo += spiralShards(r, ang, R_hole, u, t, drag, 76.0, 0.68, 103.1, 8.2) * 0.48;
  }

  // 2e. gold rings 194 / 119 -> tilted Gargantua upper & lower gravitationally lensed arches (aligned to +16°!)
  float topW = smoothstep(-0.18, 0.46, saD);
  float botW = smoothstep(-0.14, 0.48, -saD);
  float dArch = max(r - 251.2, 0.0);
  float archTexU = 0.72 + 0.28 * fbm2(vec2(angD * 6.0 - u * 4.0 - t * 0.25, r * 0.055));
  float archTexL = 0.74 + 0.26 * fbm2(vec2(angD * 5.0 + u * 3.5 - t * 0.22, r * 0.065 + 4.1));
  float archDop  = mix(0.48, 1.28, smoothstep(-0.90, 0.90, clamp(-dq.x / 290.0, -1.0, 1.0)));

  // Ring morph curve (prologue concentric gold rings) fading smoothly into real warped lensing fan
  float ringMorphK = 1.0 - smooth5(sat((u - 0.50) / 0.34));
  float wUp = mix(1.85, 8.2, archM * (0.4 + 0.6 * archM));
  float mUp = mix(1.0, topW, archMask);
  geo += mix(goldPale, hot, archM * 0.55) * (lineG(r - R_arcU, wUp) * 0.78 + lineG(r - R_arcU, wUp * 2.5) * 0.22) * mUp * ringMorphK;
  float wLo = mix(1.75, 4.4, archM);
  float mLo = mix(1.0, botW, archMask);
  geo += mix(goldPale, champ, archM * 0.68) * (lineG(r - R_arcL, wLo) * 0.72 + lineG(r - R_arcL, wLo * 2.5) * 0.20) * mLo * ringMorphK;

  // Warped upper & lower lensed accretion arches (matches GARGA_FRAG bending disk over black shadow)
  if (diskOn > 0.01) {
    float trU = sat(dArch / 128.0);
    vec3 colU = mix(cInner, cMid, smoothstep(0.0, 0.20, trU));
    colU = mix(colU, cOuter, smoothstep(0.18, 0.56, trU));
    colU = mix(colU, cFar, smoothstep(0.50, 0.98, trU));
    colU = mix(colU, cAppTint, smoothstep(0.0, 1.0, clamp(-dq.x / 260.0, 0.0, 1.0)) * 0.42);
    colU = mix(colU, cRecTint, smoothstep(0.0, 1.0, clamp(dq.x / 260.0, 0.0, 1.0)) * 0.68);
    float fanU = (exp(-dArch / 30.0) * 0.74 + exp(-sq((dArch - 12.0) / 8.5)) * 0.52 + exp(-dArch / 72.0) * 0.22)
               * smoothstep(248.0, 252.5, r) * topW * archTexU;
    geo += colU * fanU * archDop * diskOn * 0.96;

    float trL = sat(dArch / 76.0);
    vec3 colL = mix(cMid, cOuter, smoothstep(0.0, 0.52, trL));
    colL = mix(colL, cFar, smoothstep(0.46, 0.98, trL));
    colL = mix(colL, cAppTint, smoothstep(0.0, 1.0, clamp(-dq.x / 260.0, 0.0, 1.0)) * 0.34);
    colL = mix(colL, cRecTint, smoothstep(0.0, 1.0, clamp(dq.x / 260.0, 0.0, 1.0)) * 0.62);
    float fanL = (exp(-dArch / 18.0) * 0.62 + exp(-sq((dArch - 7.5) / 5.2)) * 0.42 + exp(-dArch / 44.0) * 0.16)
               * smoothstep(248.0, 252.5, r) * botW * archTexL;
    geo += colL * fanL * archDop * diskOn * 0.80;
  }

  // 2f. hub ring 18.4 -> opening horizon rim
  float hubK = 1.0 - smoothstep(0.56, 0.90, u);
  float wHub = mix(3.1, 1.35, open);
  geo += mix(goldPale, champ, open * 0.72) * (lineG(r - R_hole, wHub) * 0.92 + lineG(r - R_hole, wHub * 2.8) * 0.22) * hubK;

  // ---------- tilted Doppler accretion disk (matches GARGA_FRAG T_ELEV=9°, T_TILT=+16°, wide fiery sweep!) ----------
  // Aspect ratio matches sin(9.0°) = 0.1564: inner bright peak ~335×52.4px extending smoothly out to ~1100×172px
  float elSin = 0.1564;
  float rxPeak = 335.0;
  float ryPeak = rxPeak * elSin;  // 52.4 px
  float rrDisk = sqrt(sq(dq.x) + sq(dq.y / elSin));
  float diskAng = safeAtan(dq.y / elSin, dq.x);
  float lrD = log(max(rrDisk / 250.0, 0.35));

  // Silk Keplerian spiral streaks along the tilted disk plane
  float nD1 = fbm2(vec2(lrD * 2.6, diskAng * 2.5 - u * 4.5 - t * 0.28));
  float nD2 = fbm2(vec2(lrD * 5.8 + 1.3, diskAng * 4.0 + lrD * 2.8 - u * 6.0 - t * 0.42));
  float swirl = 0.56 + 0.46 * nD1 + 0.30 * sin(diskAng * 3.0 + lrD * 9.5 - u * 8.0 - t * 0.5);
  float fineFil = 0.62 + 0.38 * nD2 + 0.22 * sin(lrD * 28.0 - diskAng * 2.0 - u * 5.0);

  // Relativistic Doppler beaming: LEFT (dq.x < 0) bright warm-white-gold, RIGHT (dq.x > 0) dimmer deep amber-crimson
  float dopRaw = clamp(-dq.x / 420.0, -1.0, 1.0);
  float appFac = smoothstep(-0.10, 0.85, dopRaw);
  float recFac = smoothstep(0.05, 0.90, -dopRaw);
  float dop = mix(0.32, 1.32, smoothstep(-0.95, 0.95, dopRaw));

  float trD = sat((rrDisk - 270.0) / 880.0);
  vec3 dCol = mix(cInner, cMid, smoothstep(0.0, 0.14, trD));
  dCol = mix(dCol, cOuter, smoothstep(0.11, 0.42, trD));
  dCol = mix(dCol, cFar, smoothstep(0.34, 0.92, trD));
  dCol = mix(dCol, cAppTint, appFac * 0.50);
  dCol = mix(dCol, cRecTint, recFac * 0.78);

  // Radial brightness envelope matching GARGA_FRAG peak around hr=3.5 (rrDisk≈335px) tapering wide across frame
  float dInEdge = smoothstep(235.0, 286.0, rrDisk);
  float dOutFade = 1.0 - smoothstep(640.0, 1280.0, rrDisk);
  float dPeak = exp(-sq((rrDisk - rxPeak) / 102.0));
  float dBody = exp(-max(rrDisk - 270.0, 0.0) / 310.0);
  float dBand = (dPeak * 0.90 + dBody * 0.58) * dInEdge * dOutFade;

  // Vertical soft thickness so the wide disk feels volumetric, not a flat razor card
  float vHalf = mix(10.0, 42.0, sat((rrDisk - 250.0) / 620.0));
  float vertEnv = gauss(dq.y, vHalf * 1.45) * 0.42 + gauss(dq.y, vHalf * 0.65) * 0.68;

  // Back disk pass (behind shadow)
  if (diskOn > 0.01) {
    float ex = dq.x / rxPeak, ey = dq.y / ryPeak;
    float ee = sqrt(ex * ex + ey * ey) + 1e-4;
    float dEl = (ee - 1.0) * ryPeak;
    float sharpRim = (lineG(dEl, 8.0) * 0.52 + lineG(dEl, 2.8) * 0.34) * smoothstep(248.0, 260.0, r);
    geo += dCol * (dBand * swirl * fineFil * 0.92 + sharpRim * 0.55) * dop * diskOn;
    // Soft glowing orange outer skirt fanning gracefully along ±16° disk wings
    float wingEnv = gauss(dq.y, 44.0 + abs(dq.x) * 0.085) * smoothstep(240.0, 310.0, abs(dq.x)) * (1.0 - smoothstep(680.0, 1080.0, abs(dq.x)));
    geo += mix(cOuter, cFar, sat((abs(dq.x) - 340.0) / 640.0)) * wingEnv * (0.38 + 0.52 * nD1) * dop * diskOn * 0.72;
    geo += mix(cMid, cInner, 0.45) * vertEnv * gauss(rrDisk - 340.0, 74.0) * 0.24 * diskOn * dop;
  }

  // ---------- compose: background + filaments, then pure-black shadow, photon ring, foreground disk ----------
  vec3 outc = col + geo;
  float holeMask = 1.0 - smoothstep(R_hole - 1.2, R_hole + 1.2, r);
  outc = mix(outc, vec3(0.0), holeMask);

  // prologue warm hub disc dissolves into the abyss as the event horizon opens
  float hubFillK = 1.0 - smoothstep(0.02, 0.18, u);
  if (hubFillK > 0.004) {
    outc += vec3(0.42, 0.34, 0.20) * smoothstep(R_hole + 1.5, 5.0, r) * hubFillK;
    outc += goldPale * gauss(r, 3.0) * 0.45 * hubFillK;
  }

  // razor-thin golden photon ring hugging black shadow at r=251.2px (matches GARGA_FRAG uShadowPx + 1.2)
  float gPh1 = lineG(r - 251.2, 1.05) * (1.15 * photonOn + 0.52 * breath);
  float gPh2 = lineG(r - 253.8, 2.35) * (0.24 * photonOn + 0.12 * breath);
  float gPhG = exp(-max(r - 250.0, 0.0) / 20.0) * smoothstep(249.5, 252.2, r) * 0.08 * photonOn;
  outc += vec3(1.55, 1.22, 0.66) * gPh1
        + vec3(1.00, 0.56, 0.20) * gPh2
        + vec3(0.85, 0.46, 0.15) * gPhG;

  // foreground accretion disk band crossing cleanly IN FRONT of the lower edge of the shadow (tilted +16°!)
  if (diskOn > 0.01) {
    float nearCurveY = 58.0 + 0.00018 * dq.x * dq.x; // perspective bow of near edge crossing below center
    float dNear = dq.y - nearCurveY;
    float foreSpan = smoothstep(-520.0, -210.0, dq.x) * (1.0 - smoothstep(210.0, 520.0, dq.x))
                   + smoothstep(210.0, 320.0, abs(dq.x)) * (1.0 - smoothstep(680.0, 1020.0, abs(dq.x)));
    foreSpan = sat(foreSpan);
    float fMask = smoothstep(-48.0, 26.0, dq.y) * smoothstep(180.0, 56.0, dq.y) * foreSpan;
    float fBand = (gauss(dNear, 28.0) * 0.58 + gauss(dNear, 9.5) * 0.62 + gauss(dNear - 18.0, 46.0) * 0.30)
                * swirl * fineFil * fMask;
    float trF = sat((dNear + 24.0) / 145.0);
    vec3 fCol = mix(cInner, cMid, smoothstep(0.0, 0.28, trF));
    fCol = mix(fCol, cOuter, smoothstep(0.24, 0.72, trF));
    fCol = mix(fCol, cAppTint, appFac * 0.42);
    fCol = mix(fCol, cRecTint, recFac * 0.76);
    // Softly obscure the shadow right behind the dense glowing foreground plasma band
    float fOcc = sat(fBand * 0.72 * diskOn);
    outc = mix(outc, fCol * dop * (0.90 + 0.35 * swirl), fOcc);
    outc += fCol * fBand * dop * diskOn * 0.52;
  }

  return softTone(outc * (1.0 + 0.05 * breath), 1.08);
}

// ================================================================== MC1  twin galaxies -> silky gravitational tidal ∞ bridge
// Soft organic spiral galaxy matched pixel-for-pixel to V5 §2.3:
//   host:      (800,565) r=225  warm gold-white nucleus + soft blue-gold spiral arms
//   companion: (1120,475) r=160 cool violet-cyan core + pale rose-pink dust lanes
vec3 galaxyBody(vec2 Q, vec2 C, float R, float squash, float rot, float spin, float armK, float stretch, float isComp,
                vec3 cCusp, vec3 cCore, vec3 cArmIn, vec3 cArmOut, vec3 cDust, vec3 cHII, float seed) {
  vec2 q = rot2(Q - C, -rot);
  q.x /= (1.0 + 0.22 * stretch);
  q.y /= (squash * (1.0 + 0.18 * stretch));
  float rr = length(q) / max(R, 1.0);
  if (rr > 1.32) return vec3(0.0);

  float a = safeAtan(q.y, q.x);
  float lr = log(max(rr, 0.045));

  // Organic domain warp so arms read as real tidal star clouds (zero robotic pinwheel rings)
  vec2 nw1 = vec2(fbm2(q * 0.016 + vec2(seed + 1.3, 4.7)), fbm2(q * 0.016 + vec2(8.1, seed + 2.9)));
  float nClump = fbm2(q * 0.032 + nw1 * 1.4 + vec2(seed * 0.7, 3.1));
  float warpA = (nw1.x - 0.5) * 0.52 + (nw1.y - 0.5) * 0.24;

  // Nucleus + soft golden/lavender bulge envelope
  float nuc = exp(-rr * rr * 52.0) * 1.08 + exp(-rr * rr * 11.5) * 0.36 + exp(-rr * rr * 185.0) * 0.85;
  float phDir = isComp > 0.5 ? -1.0 : 1.0;
  float ph = 2.0 * (a + warpA) - phDir * lr * 4.45 + spin;
  float phSec = 2.0 * (a - warpA * 0.7) - phDir * lr * 3.15 + spin * 0.82 + 1.85;

  float c1 = 0.5 + 0.5 * cos(ph);
  float c2 = 0.5 + 0.5 * cos(phSec);
  float armBrk = 0.42 + 0.76 * smoothstep(0.24, 0.74, nClump);
  float arm1 = c1 * c1 * c1 * armBrk;
  float arm2 = c2 * c2 * c2 * c2 * (0.34 + 0.44 * nClump) * 0.54;
  float env = smoothstep(0.04, 0.21, rr) * exp(-safePow(rr / 0.62, 2.15)) * (1.0 - smoothstep(0.88, 1.18, rr));
  float ridge = 0.70 + 0.30 * sin(ph * 3.0 + seed + nw1.y * 2.8);
  float arms = (arm1 + arm2) * env * ridge;

  // Soft dust lane sitting just inside the primary spiral edge
  float dustPh = 0.5 + 0.5 * cos(ph - 1.15);
  float dustLane = dustPh * dustPh * dustPh * smoothstep(0.11, 0.28, rr) * (1.0 - smoothstep(0.76, 1.04, rr)) * (0.38 + 0.62 * nw1.y);
  // Host uses gentle warm-umber attenuation; companion shows delicate luminous pale rose-pink dust bands
  float atten = isComp > 0.5 ? (1.0 - 0.24 * dustLane * armK) : (1.0 - 0.44 * dustLane * armK);

  // Delicate HII / starburst knots riding the spiral ridge
  float sH = 0.5 + 0.5 * sin(ph * 2.0 + 1.5 + seed + nw1.x * 2.4);
  float sH2 = sH * sH;
  float hii = sH2 * sH2 * sH * arm1 * env * smoothstep(0.45, 0.78, nClump);

  // Warm gold-white cusp + soft inner bulge
  vec3 c = (cCore * nuc * 0.72 + cCusp * exp(-rr * rr * 140.0) * 0.54) * (0.76 + 0.24 * atten);
  // Soft inner-to-outer arm gradient with champagne-gold / violet-cyan silk veil
  vec3 armCol = mix(cArmIn, cArmOut, smoothstep(0.14, 0.82, rr + (nw1.x - 0.5) * 0.16));
  float armHalo = exp(-rr * rr * 4.4) * (0.55 + 0.45 * c1) * 0.12;
  c += armCol * (arms * 0.96 + armHalo) * atten * armK;
  // Translucent diffuse disk halo so galaxy seamlessly merges with deep space (no hard edge)
  c += mix(cCore, cArmOut, 0.55) * exp(-rr * rr * 2.8) * 0.068 * (1.0 - smoothstep(0.78, 1.24, rr));
  // Dust lane layer (warm umber veil for host; delicate pale rose-pink interstellar dust bands for companion)
  float dustGain = isComp > 0.5 ? 0.42 : 0.16;
  c += cDust * dustLane * dustGain * armK;
  // Soft starburst knots
  c += cHII * hii * 0.42 * armK;
  // Fine embedded arm stars
  float sd = stars(q + seed * 7.3, 12.0, 0.22, seed + 3.0);
  c += mix(cArmOut, cCusp, 0.35) * sd * env * (0.38 + 0.82 * arms) * 0.68 * armK;
  return c;
}

// Soft 3-plane parallax stardust drifting along the gravitational tidal flow
vec3 mc1DustFlow(vec2 L, float dInf, float th, float u, float t) {
  float flowEnv = seg5(0.04, 0.28, u) * (1.0 - seg5(0.74, 0.98, u));
  if (flowEnv < 0.005) return vec3(0.0);

  vec3 acc = vec3(0.0);
  // Mid plane: crisp gold-to-cyan stardust carried along the ∞ stream
  float streamMask = gauss(dInf, 28.0) * 0.85 + 0.15 * exp(-length(L) / 380.0);
  vec2 uvM = L * mix(1.06, 0.90, u) + vec2(u * 64.0 + t * 5.0, -u * 18.0);
  acc += mix(vec3(1.08, 0.90, 0.62), vec3(0.68, 0.88, 1.12), smoothstep(-160.0, 160.0, L.x))
       * stars(uvM, 13.0, 0.24, 21.7) * streamMask * 0.58;

  // Far plane: fine lavender-blue depth stars drifting gently across frame
  vec2 uvF = L * mix(1.12, 0.98, u) - vec2(u * 24.0, u * 10.0);
  acc += vec3(0.66, 0.78, 1.04) * stars(uvF, 22.0, 0.16, 47.3) * 0.30;

  // Near bokeh plane: softly blurred out-of-focus golden-rose & ice-cyan motes gliding past lens
  vec2 g = (L * mix(0.78, 0.56, u) + vec2(-u * 92.0, u * 26.0)) / 108.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash21(id + 88.1);
  if (h > 0.74) {
    vec2 off = (vec2(hash21(id + 91.2), hash21(id + 97.6)) - 0.5) * 0.52;
    float d = length(f - off) * 108.0;
    float rad = 6.0 + 11.0 * ((h - 0.74) / 0.26);
    float bokeh = gauss(d, rad) * 0.24 + gauss(d, rad * 0.42) * 0.10;
    float warmMix = hash21(id + 109.5);
    vec3 bCol = mix(vec3(0.56, 0.84, 1.12), mix(vec3(1.12, 0.88, 0.56), vec3(0.98, 0.62, 0.78), 0.45), warmMix);
    acc += bCol * bokeh * (0.45 + 0.55 * sin(t * 1.4 + h * 40.0));
  }
  return acc * flowEnv;
}

vec3 glassMC1(vec2 P, float u, float t) {
  float s = smooth5(u);
  float peak = sin(PI * s);
  float roll = 0.082 * peak;                       // subtle graceful camera breath
  vec2 Q = rot2(P, roll);

  float orbit = 0.215 * peak;                      // soft orbital swing (returns exact to 0 at both ends)
  vec2 M = vec2(0.0, -20.0);                       // midpoint of (800,565) and (1120,475)
  float axisAng = -0.27416 + orbit;                // exact -15.708° at u=0 and u=1
  vec2 L = rot2(Q - M, -axisAng);
  vec2 Ch = M + rot2(vec2(-166.208, 0.0), axisAng);
  vec2 Cc = M + rot2(vec2( 166.208, 0.0), axisAng);
  // Locked to V5 §2.3 pixel anchors at both endpoints (tiny gentle breathing mid-morph)
  float R_h = 225.0 + 12.0 * peak;
  float R_c = 160.0 + 9.0 * peak;
  // Keep spiral arms organically alive throughout so they braid into silk instead of vanishing
  float armK = 1.0 - 0.30 * peak;

  // ---------- layer 1: continuous deep obsidian -> twilight indigo -> midnight sapphire (sRGB-matched to OutputPass!) ----------
  float rQ = length(Q);
  float rM = length(Q - M);
  vec3 bgBH  = mix(vec3(0.0060, 0.0070, 0.0180), vec3(0.0012, 0.0018, 0.0048), smoothstep(0.0, 920.0, rQ));
  vec3 bgGal = mix(vec3(0.0100, 0.0180, 0.0720), vec3(0.0040, 0.0060, 0.0240), smoothstep(0.0, 940.0, rQ));
  vec3 col = mix(bgBH, bgGal, s);

  // Subtle ambient galactic dust glow warming smoothly mid-morph (no harsh purple slab)
  float midNeb = fbm2(Q * 0.0028 + vec2(2.3 + u * 0.4, 6.1));
  float midGlow = peak * gauss(rM, 440.0);
  col += mix(vec3(0.022, 0.014, 0.026), vec3(0.014, 0.020, 0.046), smoothstep(-220.0, 220.0, L.x)) * (0.45 + 0.55 * midNeb) * midGlow;
  col += vec3(0.016, 0.022, 0.052) * (midNeb * midNeb * midNeb) * (0.20 + 0.25 * peak) * gauss(rM, 660.0);

  // Deep field stars continuous across blackhole.js <-> galaxy.js
  col += vec3(0.70, 0.82, 1.00) * stars(Q, 17.0, 0.12, 17.0) * 0.42;
  col += vec3(1.00, 0.90, 0.78) * stars(Q, 48.0, 0.09, 41.0) * 0.64;

  // ---------- layer 2: twin galaxies locked to V5 §2.3 color & pixel contracts ----------
  // Host (left, 800,565, r=225): warm gold-white nucleus + soft blue-gold spiral arms
  col += galaxyBody(
    Q, Ch, R_h, 0.62, axisAng, 0.35 + 0.88 * s, armK, peak * 0.85, 0.0,
    vec3(1.44, 1.28, 0.98),                        // warm gold-white cusp
    vec3(1.26, 0.92, 0.48),                        // warm golden bulge
    vec3(1.16, 0.88, 0.48),                        // soft gold inner arms
    vec3(0.50, 0.74, 1.10),                        // soft blue-gold outer arms
    vec3(0.28, 0.17, 0.13),                        // subtle warm umber dust veil
    vec3(1.06, 0.60, 0.46),                        // peach-rose HII knots
    0.0
  );
  // Companion (right, 1120,475, r=160): cool violet-cyan core + delicate pale rose-pink dust lanes
  col += galaxyBody(
    Q, Cc, R_c, 0.72, axisAng + 0.20, 1.10 - 0.72 * s, armK, peak * 0.75, 1.0,
    vec3(0.90, 0.96, 1.28),                        // cool pale cyan-lavender cusp
    vec3(0.58, 0.74, 1.20),                        // cool violet-cyan core
    vec3(0.40, 0.82, 1.16),                        // cool cyan inner arms
    vec3(0.58, 0.46, 1.18),                        // soft violet outer arms
    vec3(0.96, 0.56, 0.72),                        // pale rose-pink dust lanes
    vec3(1.02, 0.58, 0.78),                        // pale rose starburst knots
    4.0
  );

  // ---------- layer 3: silky gravitational tidal ∞ ribbon (foci mathematically at ±166.2px = both cores!) ----------
  float aL = 235.05;
  float x = L.x, y = L.y;
  float x2 = x * x, y2 = y * y, rr2 = x2 + y2;
  float F = rr2 * rr2 - aL * aL * (x2 - y2);
  vec2 grad = vec2(4.0 * x * rr2 - 2.0 * aL * aL * x, 4.0 * y * rr2 + 2.0 * aL * aL * y);
  float dInfRaw = abs(F) / (length(grad) + 34.0);
  float th = safeAtan(y, x);

  float infK = seg5(0.14, 0.40, u) * (1.0 - seg5(0.60, 0.88, u));
  if (infK > 0.005) {
    // 360°-periodic seamless noise on the lemniscate loop (zero ±PI seam on left host lobe!)
    vec2 thDir = vec2(cos(th), sin(th));
    float silkWarp = (fbm2(thDir * 2.2 + vec2(-u * 1.4, sqrt(max(rr2, 1.0)) * 0.011)) - 0.5) * 14.0;
    float dInf = max(dInfRaw + silkWarp * 0.42, 0.0);

    // 3D figure-8 over/under depth at midpoint
    float zDepth = sin(th * 2.0 + 0.35);
    float frontK = 0.5 + 0.5 * zDepth;
    float depthScale = mix(0.66, 1.18, frontK);

    // Soft traveling ionized gas waves along the ∞ loop
    float nSilk = fbm2(thDir * 3.4 + vec2(-u * 2.4 - t * 0.22, dInfRaw * 0.042 + 1.7));
    float flowWave = 0.55 + 0.45 * sin(th * 9.0 - u * 11.0 - t * 0.55 + nSilk * 2.8);
    float silkTex = 0.42 + 0.58 * nSilk;

    // Warm gold-blue (left host side) blending into cool violet-cyan & pale rose (right companion side)
    float sideLR = smoothstep(-210.0, 210.0, x);
    vec3 cHostSilk = mix(vec3(1.18, 0.90, 0.52), vec3(0.56, 0.78, 1.14), 0.38 + 0.28 * sin(th + 0.8));
    vec3 cCompSilk = mix(vec3(0.50, 0.82, 1.18), vec3(0.96, 0.58, 0.76), 0.34 + 0.22 * cos(th * 2.0 - 0.5));
    vec3 cBackTint = vec3(0.46, 0.42, 0.92);
    vec3 infCol = mix(cBackTint, mix(cHostSilk, cCompSilk, sideLR), mix(0.32, 1.0, frontK));

    // Wide translucent silk curtain + medium ribbon + whisper-soft inner shimmer (NO razor 1.25px neon wire!)
    float curtain = lineG(dInf, 28.0 * depthScale) * 0.24
                  + lineG(dInf, 12.5 * depthScale) * 0.42
                  + lineG(dInf, 4.6 * depthScale)  * 0.52;
    // Two gently braided secondary silk currents shifted softly along the ribbon normal
    float brOffset1 = sin(th * 4.0 - u * 7.0) * 9.5 * depthScale;
    float brOffset2 = cos(th * 3.0 + u * 6.0) * 7.2 * depthScale;
    float sA = lineG(dInfRaw - abs(brOffset1) * 0.72, 4.8 * depthScale) * (0.45 + 0.55 * nSilk);
    float sB = lineG(dInfRaw - abs(brOffset2) * 0.58 - 3.5, 3.6 * depthScale) * (0.40 + 0.60 * flowWave);

    // Subtle analytic chromatic dispersion along the ribbon edge (warm amber inner / cyan outer prism kiss)
    float dispPx = 2.6 * peak;
    float dispR = lineG(max(dInfRaw - dispPx, 0.0), 6.5 * depthScale);
    float dispB = lineG(dInfRaw + dispPx, 6.5 * depthScale);
    vec3 dispCol = vec3(dispR * 0.95, (dispR + dispB) * 0.38, dispB * 1.06) * 0.16;

    // Fade gently where the silk intersects host/companion cores so it blends out of the spiral arms
    float coreSoft = mix(0.76, 1.0, smoothstep(26.0, 96.0, min(length(Q - Ch), length(Q - Cc))));
    col += (infCol * (curtain * silkTex + (sA * 0.28 + sB * 0.22) * flowWave) + dispCol)
         * infK * coreSoft * mix(0.68, 1.08, frontK) * 0.88;
  }

  // ---------- layer 3b: natural parallax stardust depth flow ----------
  col += mc1DustFlow(L, dInfRaw, th, u, t);

  // ---------- layer 3c: continuous soft warm-gold -> lavender -> cool-cyan tidal bridge ----------
  float brEnv = smoothstep(-195.0, -108.0, x) * (1.0 - smoothstep(108.0, 195.0, x));
  float brCurve = y + 8.0 * sin(x * 0.015 + u * 1.8) + (fbm2(vec2(x * 0.012 - t * 0.08, 2.3)) - 0.5) * 6.0;
  float brNoise = 0.48 + 0.52 * fbm2(vec2(x * 0.020 - t * 0.12 - u * 1.6, brCurve * 0.05));
  float br = (lineG(brCurve, 18.0) * 0.28 + lineG(brCurve, 6.2) * 0.46 + lineG(brCurve, 2.4) * 0.26) * brEnv * brNoise;
  vec3 brCol = mix(vec3(1.08, 0.86, 0.58), vec3(0.58, 0.82, 1.16), smoothstep(-150.0, 150.0, x));
  brCol = mix(brCol, vec3(0.78, 0.58, 1.06), 0.34 * gauss(x, 90.0));
  float brK = mix(0.78, 0.68, s) * (1.0 - 0.24 * peak);
  col += brCol * br * brK * 0.86;

  // ---------- layer 3d: subtle emerging tidal wisps toward galaxy.js t=0 ----------
  float tailK = seg5(0.58, 0.92, u) * (1.0 - 0.32 * smoothstep(0.92, 1.0, u));
  if (tailK > 0.01) {
    float tH = arcSeg(L, vec2(-166.2, 330.0), 330.0, 2.07, 0.54, 28.0) * 0.30 + arcSeg(L, vec2(-166.2, 330.0), 330.0, 2.07, 0.54, 9.5) * 0.36;
    float tC = arcSeg(L, vec2(166.2, -330.0), 330.0, -1.07, 0.48, 28.0) * 0.28 + arcSeg(L, vec2(166.2, -330.0), 330.0, -1.07, 0.48, 9.0) * 0.34;
    col += mix(vec3(0.54, 0.72, 1.12), vec3(1.04, 0.86, 0.58), 0.28) * tH * tailK * 0.52;
    col += mix(vec3(0.46, 0.82, 1.14), vec3(0.92, 0.58, 0.76), 0.32) * tC * tailK * 0.50;
  }

  // ---------- layer 4: u≈0.5 soft volumetric rose-gold shock ripple & anamorphic breath (zero neon rings / zero white blob!) ----------
  float flashK = gauss(u - 0.50, 0.095);
  if (flashK > 0.004) {
    vec2 qf = Q - M;
    float rf = length(qf);
    float angf = safeAtan(-qf.y, qf.x);
    float ripNoise = 0.58 + 0.42 * fbm2(vec2(cos(angf), sin(angf)) * 2.1 + vec2(u * 1.2, rf * 0.025));

    // Gentle rose-amber heart & diffused anamorphic lens kiss
    vec3 fc = vec3(1.16, 0.84, 0.54) * gauss(rf, 26.0) * 0.42;
    fc += vec3(1.02, 0.48, 0.60) * gauss(rf, 78.0) * 0.24;
    fc += vec3(1.12, 0.86, 0.62) * gauss(qf.y, 7.5) * exp(-abs(qf.x) / 185.0) * 0.24;

    // Soft chromatic expanding tidal ripple (gold inner -> rose-gold mid -> violet-cyan outer)
    float rWave = 28.0 + 168.0 * smooth5(sat((u - 0.32) / 0.36));
    float wIn  = lineG(rf - (rWave - 10.0), 12.0) * 0.24 + lineG(rf - (rWave - 6.0), 4.5) * 0.22;
    float wMid = lineG(rf - rWave, 15.0) * 0.30 + lineG(rf - rWave, 5.2) * 0.28;
    float wOut = lineG(rf - (rWave + 12.0), 16.0) * 0.22;
    fc += vec3(1.18, 0.90, 0.52) * wIn * ripNoise;
    fc += vec3(1.14, 0.54, 0.66) * wMid * ripNoise;
    fc += vec3(0.56, 0.72, 1.14) * wOut * ripNoise;

    col += fc * flashK;
  }

  return softTone(col, 1.06);
}

// ================================================================== MC2  tidal tail -> multi-color aurora refraction ripples -> ocean swells
// ================================================================== MC2  galaxy tidal tail -> underwater plunge -> Snell's window & gothic colonnade
// u=0 matches galaxy.js anchorCol pixel-closely:
//   - Deep midnight cosmos vec3(0.0007, 0.0011, 0.0052) + faint parabolic band halo
//   - Parabolic tidal tail y = 430 + 0.00034*(x-960)^2 (center-rel: arcY = -110 + 0.00034*X^2)
//   - Vortex coil at (760,490) (center-rel: V0 = (-200, -50)), outer r=140, inner r=123, 3 violet-white nodes
// u=1 enters Ocean's UNDERWATER gothic colonnade opening:
//   - Abyssal teal-sapphire gradient: deep indigo-navy below -> sunlit cyan-teal scattering upward
//   - Snell's window overhead centered at (960, 285) (center-rel (0, -255)), rx=340, ry=142
//   - Rippling underside of ocean surface near y≈268px
//   - Diagonal golden-cyan volumetric god rays + rising micro-bubbles
//   - Faint submerged gothic stone colonnade arches receding to vanishing point (960, 565)
float mc2Dots(vec2 p, float cell, float seed, float dens) {
  vec2 gp = p / cell + seed;
  vec2 gi = floor(gp);
  float rnd = hash21(gi + 3.7);
  if (rnd > dens) return 0.0;
  vec2 gf = fract(gp);
  vec2 off = vec2(hash21(gi + 1.3), hash21(gi + 8.1)) * 0.7 + 0.15;
  float d = length(gf - off) * cell;
  return exp(-(d * d) * 1.7) * (0.35 + 0.65 * sq(hash21(gi + 5.9)));
}

// Soft underwater gothic colonnade arch silhouette for seamless entry into submerged ocean hall
float gothicArchSil(vec2 P, vec2 vp, float depthScale, float archW, float springY, float crownY, float pillarW) {
  vec2 q = (P - vp) / depthScale;
  float ax = abs(q.x);
  // Vertical stone pillar columns flanking the central nave
  float inPillarX = smoothstep(archW + pillarW + 10.0, archW + pillarW - 4.0, ax)
                  * smoothstep(archW - 8.0, archW + 4.0, ax);
  float pillarY = smoothstep(springY - 8.0, springY + 12.0, q.y) * (1.0 - smoothstep(460.0, 580.0, q.y));
  float pillar = inPillarX * pillarY;

  // Pointed gothic arch spandrel connecting pillars overhead
  float normX = sat(ax / max(archW, 1.0));
  // Ogive pointed gothic curve: springY at normX=1, crownY at normX=0
  float archTop = mix(crownY, springY, safePow(normX, 1.55));
  float bandThick = 24.0 + 18.0 * normX;
  float inArch = smoothstep(archTop - bandThick, archTop - bandThick + 10.0, q.y)
               * (1.0 - smoothstep(archTop - 4.0, archTop + 10.0, q.y))
               * smoothstep(archW + pillarW + 8.0, archW + pillarW - 8.0, ax);
  return max(pillar, inArch);
}

vec3 glassMC2(vec2 P, float u, float t) {
  // Redesigned V8 MC2: Galaxy core vortex @ (960,540) -> plunge dive -> Sunken Underwater Cathedral!
  // Matches ocean.js t=0 (bright Snell's window ceiling y≈140, gothic teal-bronze colonnade arches,
  // central glowing portal orb @ (960,565) -> P=(0,25), diagonal god rays & rising bubbles).
  float X = P.x;
  float Y = P.y;
  vec2 vp = vec2(0.0, 25.0); // screen (960, 565) exact vanishing portal in ocean.js t=0!

  float dive    = seg5(0.00, 0.78, u);
  float waterOn = seg5(0.14, 0.72, u);
  float snellOn = seg5(0.28, 0.92, u);
  float raysOn  = seg5(0.32, 0.95, u);
  float archOn  = seg5(0.46, 0.96, u);
  float galFade = 1.0 - seg5(0.18, 0.68, u);

  // Subtle plunging parallax sweep downward into water
  vec2 Q = P;
  float rC = length(Q - vp);
  float aC = safeAtan(Q.y - vp.y, Q.x - vp.x);

  // ---------- 1. Base transition: midnight cosmos -> abyssal teal-sapphire cathedral water ----------
  vec3 space = vec3(0.002, 0.004, 0.014);
  space += vec3(0.56, 0.74, 1.00) * stars(P + vec2(960.0, 540.0), 46.0, 0.16, 3.1) * 0.22;
  space += vec3(0.95, 0.80, 0.52) * stars(P + vec2(960.0, 540.0), 72.0, 0.10, 17.7) * 0.16;

  float yNorm = sat((Q.y + 540.0) / 1080.0);
  vec3 uwTop = vec3(0.065, 0.275, 0.355);
  vec3 uwMid = vec3(0.014, 0.105, 0.168);
  vec3 uwBot = vec3(0.006, 0.036, 0.068);
  vec3 uw = mix(uwTop, uwMid, smoothstep(0.05, 0.50, yNorm));
  uw = mix(uw, uwBot, smoothstep(0.48, 0.98, yNorm));
  vec3 col = mix(space, uw, waterOn);

  // ---------- 2. Galaxy spiral vortex pulling stars straight into the central portal (0 -> 0.68) ----------
  if (galFade > 0.005) {
    // Tidal ribbon band sweeping across center, swirling inward as we dive!
    float swirlAng = aC + (2.6 * dive) / (0.35 + rC / 260.0) - t * 0.65;
    float spiralArm = safePow(0.5 + 0.5 * cos(swirlAng * 3.0 - rC * 0.018), 6.0);
    float spiralArm2 = safePow(0.5 + 0.5 * cos(swirlAng * 2.0 + rC * 0.012 + 1.2), 8.0);
    float ringEnv = smoothstep(42.0, 160.0, rC) * (1.0 - smoothstep(420.0, 920.0, rC));
    float rushStreak = safePow(0.5 + 0.5 * cos(aC * 28.0 + sin(rC * 0.03) * 0.8), 10.0) * seg5(0.08, 0.46, u) * (1.0 - seg5(0.55, 0.88, u));

    vec3 galCol = vec3(0.18, 0.42, 0.92) * spiralArm * ringEnv * 0.62
                + vec3(0.92, 0.64, 0.36) * spiralArm2 * ringEnv * 0.42
                + vec3(0.32, 0.84, 0.96) * rushStreak * smoothstep(80.0, 380.0, rC) * 0.55;
    // Soft glowing center vortex ring aligning directly onto underwater cathedral orb!
    float vtxRing = gauss(rC - mix(210.0, 88.0, dive), 22.0 + 18.0 * dive);
    galCol += mix(vec3(0.52, 0.42, 1.0), vec3(0.45, 0.92, 0.98), dive) * vtxRing * 0.52;
    col += galCol * galFade;
  }

  // ---------- 3. Bright liquid surface ceiling & Snell's window opening at TOP (exact match to ocn_505.png!) ----------
  if (snellOn > 0.01) {
    float waveCeil = 14.0 * sin(X * 0.0085 + t * 1.1) + 18.0 * (fbm2(vec2(X * 0.006 + t * 0.14, 1.9)) - 0.5);
    float ceilY = -360.0 + 0.00018 * X * X + waveCeil;
    float inCeil = smoothstep(ceilY + 120.0, ceilY - 40.0, Q.y);
    float caust = fbm2(vec2(X * 0.014 + t * 0.18, Q.y * 0.022 - t * 0.24));
    float caustLace = safePow(0.5 + 0.5 * sin(X * 0.028 + caust * 5.0 + t * 1.4), 3.0);

    // Sunlit cyan-white Snell's window opening near top-center (960, 120) -> P=(0, -420)
    vec2 snellD = (Q - vec2(0.0, -415.0)) / vec2(460.0, 175.0);
    float snellCore = exp(-dot(snellD, snellD) * 1.45);
    vec3 ceilCol = mix(vec3(0.06, 0.34, 0.46), vec3(0.76, 0.95, 0.98), sat(snellCore * 0.95 + caustLace * 0.35));
    col = mix(col, ceilCol, sat(inCeil * 0.72 + snellCore * 0.55) * snellOn);

    // Bright turquoise liquid-plunge flash crest right as camera ducks below surface (u ~ 0.42)
    float plungeFlash = gauss(u - 0.42, 0.11);
    col += vec3(0.18, 0.58, 0.68) * plungeFlash * (0.28 + 0.22 * caustLace);
  }

  // ---------- 4. Diagonal volumetric god rays streaming down from top Snell's window ----------
  if (raysOn > 0.01) {
    vec2 rd = Q - vec2(0.0, -460.0);
    float downFade = smoothstep(-20.0, 160.0, rd.y) * (1.0 - smoothstep(640.0, 1060.0, rd.y));
    float rayAng = safeAtan(rd.x, max(rd.y + 80.0, 10.0));
    float rays = safePow(0.5 + 0.5 * cos(rayAng * 9.0 + 0.35 - t * 0.28), 6.0) * 0.58
               + safePow(0.5 + 0.5 * cos(rayAng * 14.0 - 1.1 + t * 0.22), 9.0) * 0.40;
    float rayMask = downFade * gauss(rd.x, 580.0);
    col += vec3(0.28, 0.76, 0.86) * rays * rayMask * raysOn * 0.34;
  }

  // ---------- 5. Sunken gothic colonnade arches receding cleanly into glowing center orb (960, 565) ----------
  if (archOn > 0.01) {
    float sFar  = gothicArchSil(Q, vp, 0.56, 300.0, -40.0, -290.0, 44.0) * 0.50;
    float sMid  = gothicArchSil(Q, vp, 0.96, 360.0, -10.0, -320.0, 56.0) * 0.68;
    float sNear = gothicArchSil(Q, vp, 1.52, 420.0,  20.0, -350.0, 68.0) * 0.82;
    float sil = clamp(max(max(sFar, sMid), sNear), 0.0, 0.88) * archOn;
    // Deep teal-bronze stone tones matching ocn_505.png arches
    vec3 stoneCol = vec3(0.016, 0.088, 0.125);
    col = mix(col, stoneCol, sil * 0.82);
    // Warm subtle brass-cyan rim along inner arch lip
    float archRim = smoothstep(0.06, 0.34, sil) * (1.0 - smoothstep(0.46, 0.78, sil));
    col += vec3(0.24, 0.56, 0.64) * archRim * archOn * 0.42;
  }

  // ---------- 6. Glowing central portal orb anchored 1:1 to ocean.js underwater focal (960, 565) ----------
  float orbGlow = exp(-(rC * rC) / (2.0 * 115.0 * 115.0));
  float orbCore = exp(-(rC * rC) / (2.0 * 44.0 * 44.0));
  float orbRing = gauss(rC - 92.0, 5.5);
  col += vec3(0.20, 0.62, 0.76) * orbGlow * (0.28 + 0.34 * snellOn);
  col += vec3(0.76, 0.94, 0.98) * orbCore * (0.22 + 0.48 * archOn);
  col += vec3(0.58, 0.88, 0.96) * orbRing * 0.32 * seg5(0.20, 0.90, u);

  // ---------- 7. Rising underwater micro-bubbles ----------
  float bubOn = seg5(0.26, 0.88, u);
  if (bubOn > 0.01) {
    vec2 bUv1 = Q + vec2(12.0 * sin(Q.y * 0.01 + t * 0.7), t * 52.0 + u * 180.0);
    vec2 bUv2 = Q + vec2(-10.0 * cos(Q.y * 0.014 + t * 0.9), t * 32.0 + u * 100.0);
    float b1 = stars(bUv1, 56.0, 0.16, 131.0);
    float b2 = stars(bUv2, 88.0, 0.13, 173.0);
    col += vec3(0.52, 0.90, 0.98) * (b1 * 0.48 + b2 * 0.62) * bubOn;
  }

  return softTone(col, 1.15);
}

// ================================================================== MC3  mirror ripples -> Swiss guilloché watch dial
vec4 handLayers(vec2 P, float ang, float len, float wmax, float tail) {
  vec2 dir = vec2(sin(ang), -cos(ang));        // clockwise from 12 o'clock (y down)
  vec2 prp = vec2(cos(ang), sin(ang));
  float along = dot(P, dir);
  float across = dot(P, prp);
  float tt = sat((along + tail) / (len + tail));
  float env = smoothstep(-tail - 1.0, -tail + 4.0, along) * (1.0 - smoothstep(len - 0.5, len + 2.0, along));
  float w = wmax * safePow(max(sin(tt * PI), 0.0), 0.58) * (0.50 + 0.50 * tt);
  float fill = smoothstep(w + 0.9, w - 0.9, abs(across)) * env;
  float hi  = gauss(across + w * 0.42, max(w * 0.34, 0.8)) * env;
  float hi2 = gauss(across - w * 0.55, max(w * 0.30, 0.8)) * env;
  float rim = smoothstep(w + 2.0, w + 0.2, abs(across)) * env * (1.0 - fill);
  return vec4(fill, hi, hi2, rim);
}

vec3 glassMC3(vec2 P, float u, float t) {
  float r = length(P);
  float angU = safeAtan(-P.y, P.x);

  float freeze  = smooth5(sat(u / 0.58));
  float dialOn  = smooth5(sat((u - 0.12) / 0.44));
  float pConv   = smooth5(sat((u - 0.05) / 0.52));
  // Gentle sapphire push-through breath that returns accurately to r=150 at u=1
  float expT    = sat((u - 0.58) / 0.42);
  float dialS   = 1.0 + 0.82 * safePow(max(0.0, sin(expT * PI)), 1.65);
  float flash12 = gauss(u - 0.52, 0.052);
  float handVis = smoothstep(0.24, 0.36, u);
  float rubK    = smooth5(sat((u - 0.12) / 0.34));
  float dropK   = 1.0 - smooth5(sat((u - 0.28) / 0.34));

  // Damped mechanical detent click-lock at u=0.52 for blued-steel hands (gentle ~1-2° overshoot settle)
  float ht = sat((u - 0.24) / 0.28);
  float detent = 1.0 - exp(-ht * 8.6) * cos(ht * 9.8);
  float handA = (1.0 - detent) * (1.0 - smoothstep(0.50, 0.56, u));

  vec3 ion  = vec3(0.32, 0.94, 0.92);
  vec3 rho  = vec3(0.76, 0.85, 0.96);
  vec3 gold = vec3(1.16, 0.86, 0.42);

  // ---------- layer 1: Ocean V5 deep sapphire water -> Clockwork dark studio (seamless edge tones) ----------
  vec3 waterBg = mix(vec3(0.014, 0.062, 0.094), vec3(0.0025, 0.010, 0.024), smoothstep(0.0, 840.0, r));
  waterBg += vec3(0.026, 0.120, 0.140) * gauss(r, 420.0) * 0.52;
  float wr = 0.5 + 0.5 * sin(r * 0.072 + 1.5 * vnoise(vec2(r * 0.004 + 1.0, angU * 1.3)) - t * 0.7 - u * 2.0);
  float wr2 = wr * wr;
  waterBg += vec3(0.06, 0.24, 0.28) * (wr2 * wr2) * exp(-r / 420.0) * 0.22;

  vec3 clockBg = mix(vec3(0.013, 0.022, 0.044), vec3(0.0025, 0.0040, 0.0092), smoothstep(0.0, 780.0, r));
  float nC = fbm2(P * 0.0032 + vec2(5.5, 2.2));
  clockBg += vec3(0.022, 0.036, 0.076) * (nC * nC * nC) * 0.28;
  clockBg += vec3(0.60, 0.72, 0.92) * stars(P + vec2(0.0, u * 22.0), 30.0, 0.055, 77.0) * 0.24 * freeze;
  vec3 col = mix(waterBg, clockBg, freeze);

  // ---------- layer 2: ripples frost-crystallising into bezel / chapter ring ----------
  float mainK = 1.0 - freeze;
  float frostGlint = 0.78 + 0.22 * cos(angU * 24.0 + u * 8.0);
  float gMain = (lineG(r - 150.0, 2.0) * 1.24 + lineG(r - 150.0, 8.5) * 0.32 + lineG(r - 150.0, 28.0) * 0.12) * frostGlint;
  col += mix(ion, rho, freeze * 0.55) * gMain * mainK;
  // Soft crystalline frost halo during the water -> silver transition
  float frostRing = seg5(0.08, 0.24, u) * (1.0 - seg5(0.32, 0.56, u));
  col += vec3(0.56, 0.88, 0.98) * lineG(r - mix(150.0, 146.0, freeze), 12.0) * 0.18 * frostRing;

  float rA = mix(208.0, 141.0, pConv);
  float rB = mix(262.0, 128.0, pConv);
  float rC = mix(318.0, 149.0, pConv);
  vec3 ringTint = mix(ion, rho, pConv * 0.92);
  col += ringTint * (lineG(r - rA, mix(1.8, 1.4, pConv)) * 0.80 + lineG(r - rA, 6.5) * 0.18) * 0.60 * (1.0 - pConv * 0.55);
  col += ringTint * (lineG(r - rB, mix(1.7, 1.4, pConv)) * 0.68 + lineG(r - rB, 6.5) * 0.15) * 0.48 * (1.0 - pConv * 0.35);
  col += ringTint * (lineG(r - rC, 1.9) * 0.72 + lineG(r - rC, 8.5) * 0.15) * 0.32 * (1.0 - pConv);
  col += gold * lineG(r - rB, 1.15) * 0.48 * pConv * (1.0 - pConv * 0.4) * 0.38;

  // ---------- layer 3: hovering dew droplets ----------
  if (dropK > 0.01) {
    for (int i = 0; i < 10; i++) {
      float fi = float(i);
      float h1 = hash11(fi * 7.13 + 1.1);
      float h2 = hash11(fi * 3.71 + 5.3);
      float h3 = hash11(fi * 9.37 + 2.9);
      if (h1 >= 0.28) {
        float rr = 98.0 + 240.0 * h2;
        float aa = fi * 0.6283 + h3 * 2.0 + t * 0.04;
        vec2 c = vec2(cos(aa), sin(aa)) * rr;
        c.y += 2.6 * sin(t * 0.8 + fi * 1.7);
        float R3 = 2.4 + 4.8 * h3;
        float d = length(P - c);
        float bead = smoothstep(R3, R3 - 1.3, d);
        float rim = lineG(d - R3, 1.05);
        float hi = gauss(length(P - c - vec2(-R3 * 0.30, -R3 * 0.35)), R3 * 0.42);
        vec3 bcol = mix(vec3(0.08, 0.32, 0.38), vec3(0.62, 0.94, 0.98), rim * 0.9 + 0.14);
        col = mix(col, bcol, bead * 0.70 * dropK);
        col += vec3(0.84, 0.98, 1.00) * hi * 0.68 * dropK;
        col += vec3(0.36, 0.92, 0.90) * rim * 0.48 * dropK;
      }
    }
  }

  // ---------- precision watch dial (drawn in D = P / dialS) ----------
  if (dialOn > 0.01) {
    vec2 D = P / dialS;
    float rd = length(D);
    float thd = safeAtan(D.x, -D.y);                  // clockwise from 12 o'clock
    float cwFrac = mod(thd / TAU + 1.0, 1.0);         // [0..1) starting at 12

    // Radial sunburst + concentric flinqué guilloché sweeping outward from center
    float guiRev = ease01(sat((u - 0.14) / 0.38));
    float guiMask = 1.0 - smoothstep(guiRev * 136.0 - 16.0, guiRev * 136.0 + 4.0, rd);
    float sunburst = 0.5 + 0.5 * cos(thd * 48.0 + 0.25 * sin(rd * 0.18));
    float flinque  = 0.5 + 0.5 * cos(rd * 0.95 + 0.7 * sin(thd * 18.0 + rd * 0.04));
    float waveRing = 0.5 + 0.5 * cos(rd * 0.36 - 0.6 * sin(thd * 24.0));
    float iceMix = 1.0 - ease01(sat((u - 0.14) / 0.46));

    vec3 fBase = mix(vec3(0.088, 0.132, 0.186), vec3(0.028, 0.048, 0.088), smoothstep(10.0, 128.0, rd));
    vec3 fcol = fBase * (0.46 + 0.42 * sunburst + 0.46 * flinque + 0.24 * waveRing);
    // Subtle crystalline cyan glint as the water freezes into silver engraving
    fcol += vec3(0.14, 0.34, 0.42) * sunburst * iceMix * 0.55;
    vec2 sp = rot2(D, 0.72);
    fcol += vec3(0.09, 0.16, 0.24) * gauss(sp.y - 6.0, 72.0) * 0.52;
    fcol *= 1.0 - 0.38 * smoothstep(92.0, 128.0, rd);
    float faceMask = smoothstep(129.0, 127.0, rd);
    col = mix(col, fcol, faceMask * dialOn * (0.35 + 0.62 * guiMask));

    // Brushed/polished bezel band (141..150) with knurled edge
    float bez = smoothstep(139.8, 141.6, rd) * smoothstep(151.2, 149.4, rd);
    float ca1 = 0.5 + 0.5 * cos(thd * 2.0 - 1.15);
    float ca2 = 0.5 + 0.5 * cos(thd * 2.0 + 1.40);
    float specA = safePow(ca1, 2.4);
    float specB = ca2 * ca2 * ca2;
    float knurl = 0.86 + 0.14 * sin(thd * 120.0);
    vec3 bezCol = vec3(0.16, 0.21, 0.29) + vec3(0.76, 0.84, 0.96) * (specA * 0.80 + specB * 0.32) * knurl;
    bezCol += gold * 0.08 * lineG(rd - 141.5, 1.5);
    col = mix(col, bezCol, bez * dialOn);

    // Crisp rhodium & champagne-gold structural rings
    col += vec3(0.74, 0.84, 0.96) * (lineG(rd - 150.0, 1.15) * 0.95 + lineG(rd - 150.0, 4.0) * 0.22) * dialOn;
    col += vec3(0.58, 0.70, 0.88) * (lineG(rd - 141.0, 0.95) * 0.80 + lineG(rd - 141.0, 3.4) * 0.18) * dialOn;
    col += vec3(0.74, 0.86, 1.00) * (lineG(rd - 128.0, 1.35) * 0.90 + lineG(rd - 128.0, 5.0) * 0.24) * dialOn;
    col += gold * lineG(rd - 125.4, 0.85) * 0.58 * dialOn;

    // 60 minute ticks lighting up clockwise (u ∈ [0.20, 0.50])
    float tickSweep = sat((u - 0.20) / 0.30);
    float k60 = thd / (TAU / 60.0);
    float k60f = floor(k60 + 0.5);
    float dA60 = (k60 - k60f) * (TAU / 60.0) * rd;
    float is5 = step(abs(mod(k60f + 60.0, 5.0)), 0.5);
    float idx60 = mod(k60f + 60.0, 60.0) / 60.0;
    float lit60 = smoothstep(idx60 - 0.03, idx60 + 0.02, tickSweep + 0.01);
    float rT0 = mix(130.4, 129.0, is5);
    float rT1 = mix(136.2, 137.4, is5);
    float tSeg = smoothstep(rT0 - 0.8, rT0 + 0.8, rd) * (1.0 - smoothstep(rT1 - 0.8, rT1 + 0.8, rd));
    col += mix(vec3(0.76, 0.86, 0.98), gold, is5 * 0.45) * lineG(dA60, mix(0.72, 1.05, is5)) * tSeg * (0.18 + 0.78 * lit60) * dialOn;

    // 12 gold hour batons lighting up one by one clockwise (u ∈ [0.20, 0.52])
    float batonSweep = sat((u - 0.20) / 0.32) * 12.0;
    float k12 = thd / (TAU / 12.0);
    float k12f = floor(k12 + 0.5);
    float k12m = mod(k12f + 12.0, 12.0);
    float dA12 = (k12 - k12f) * (TAU / 12.0) * rd;
    float is12 = step(abs(k12m), 0.5);
    float batonLit = sat((batonSweep - k12m) * 2.4);
    float batonSpark = gauss(batonSweep - k12m - 0.25, 0.42) * step(0.18, u) * (1.0 - smoothstep(0.50, 0.62, u));
    float rH0 = mix(103.2, 96.8, is12);
    float rH1 = mix(123.9, 126.4, is12);
    float hw  = mix(2.2, 2.85, is12);
    float hSeg = smoothstep(rH0 - 1.0, rH0 + 1.0, rd) * (1.0 - smoothstep(rH1 - 1.0, rH1 + 1.0, rd));
    float baton = smoothstep(hw + 0.7, hw - 0.7, abs(dA12)) * hSeg;
    float bevel = smoothstep(hw + 2.0, hw + 0.5, abs(dA12)) * hSeg * (1.0 - baton);
    vec3 gcol = vec3(1.18, 0.88, 0.42) * (0.72 + 0.48 * smoothstep(rH0, rH1, rd));
    col += gcol * baton * (0.14 + 0.86 * batonLit) * dialOn;
    col += vec3(1.30, 1.10, 0.72) * baton * batonSpark * 0.75 * dialOn;
    col += vec3(0.84, 0.60, 0.28) * bevel * 0.42 * batonLit * dialOn;

    // Gentle travelling sheen sweeping the chapter ring as 12 o'clock locks
    float ringFlash = gauss(abs(cwFrac - sat((u - 0.48) / 0.28)), 0.04) * smoothstep(0.46, 0.52, u) * (1.0 - smoothstep(0.70, 0.82, u));
    col += gold * lineG(rd - 128.0, 2.4) * ringFlash * 0.65;

    // Blued-steel hands sweeping smoothly with crisp detent click-lock at 12
    vec3 blued  = vec3(0.09, 0.28, 0.76);
    vec3 blueHi = vec3(0.44, 0.72, 1.18);
    vec4 hh = handLayers(D, -0.72 * handA, 82.0, 7.2, 19.0);
    vec4 hm = handLayers(D, -2.35 * handA, 112.0, 5.2, 21.0);
    col = mix(col, blued * 0.90, hh.x * 0.94 * dialOn * handVis);
    col += blueHi * hh.y * 0.58 * dialOn * handVis;
    col += vec3(0.03, 0.08, 0.22) * hh.z * 0.42 * dialOn * handVis;
    col = mix(col, blued, hm.x * 0.96 * dialOn * handVis);
    col += blueHi * hm.y * 0.66 * dialOn * handVis;
    col += vec3(0.04, 0.10, 0.26) * hm.z * 0.42 * dialOn * handVis;

    // Gold chaton + faceted ruby bearing + blued steel arbor
    col += gold * (lineG(rd - 16.0, 2.4) * 0.88 + lineG(rd - 16.0, 5.6) * 0.18) * 0.92 * dialOn;
    float gemR = 11.0;
    float gem = smoothstep(gemR + 0.8, gemR - 1.2, rd);
    vec3 gemCol = vec3(0.88, 0.08, 0.14) + vec3(0.76, 0.20, 0.16) * gauss(length(D - vec2(-3.5, -4.0)), 4.8) * 0.75;
    gemCol *= 0.70 + 0.48 * smoothstep(gemR, 2.0, rd);
    col = mix(col, gemCol, gem * dialOn);
    col += vec3(0.96, 0.52, 0.46) * gauss(length(D - vec2(-3.8, -4.2)), 1.6) * 0.88 * dialOn;
    col = mix(col, vec3(0.14, 0.34, 0.82), smoothstep(4.4, 3.0, rd) * dialOn);
    col += vec3(0.54, 0.76, 1.12) * gauss(length(D - vec2(-1.2, -1.4)), 1.1) * 0.68 * dialOn;

    // Subtle curved sapphire crystal reflection gliding across the dial during push-through
    float cAng = (u - 0.55) * 1.4;
    vec2 sc = rot2(D, cAng);
    float glassBand = smoothstep(140.0, 134.0, rd) * smoothstep(0.0, 18.0, 140.0 - rd)
                    * (gauss(sc.y + 52.0, 18.0) * 0.09 + gauss(sc.y - 68.0, 12.0) * 0.05);
    col += vec3(0.72, 0.88, 1.04) * glassBand * dialOn;

    // Restrained crisp champagne-gold star twinkle at 12 o'clock (zero blowout!)
    if (flash12 > 0.004) {
      vec2 dP = (D - vec2(0.0, -128.0)) * dialS;
      float d12 = length(dP);
      float f = exp(-(d12 * d12) / 68.0) * 0.78
              + lineG(dP.x, 1.15) * exp(-abs(dP.y) / 48.0) * 0.68
              + lineG(dP.y, 1.15) * exp(-abs(dP.x) / 34.0) * 0.48
              + exp(-(d12 * d12) / 900.0) * 0.22;
      col += vec3(1.26, 1.08, 0.72) * f * flash12;
    }
  }

  // central water droplet crystallising into ruby bearing
  float beadMix = 1.0 - rubK;
  if (beadMix > 0.01) {
    float bead = smoothstep(12.0, 9.0, r);
    vec3 beadCol = mix(vec3(0.09, 0.32, 0.38), vec3(0.60, 0.94, 0.98), 0.35 + 0.58 * lineG(r - 10.5, 1.6));
    col = mix(col, beadCol, bead * beadMix * 0.82);
    col += vec3(0.86, 0.98, 1.00) * gauss(length(P - vec2(-3.4, -3.6)), 3.0) * 0.70 * beadMix;
  }
  return softTone(col, 1.12);
}

// ================================================================== MC4  ruby starburst -> 4D/3D tesseract light web
float rayPair(vec2 pr, float Rmax, float w0, float w1) {
  float ax = abs(pr.x), ay = abs(pr.y);
  float tx = ax / Rmax;
  float wx = mix(w0, w1, smoothstep(0.46, 0.58, tx));
  float ex = smoothstep(0.0, 14.0, ax) * safePow(max(0.0, 1.0 - tx), 1.2);
  float h = (lineG(pr.y, wx) + lineG(pr.y, wx * 3.8) * 0.14) * ex;
  float ty = ay / Rmax;
  float wy = mix(w0, w1, smoothstep(0.46, 0.58, ty));
  float ey = smoothstep(0.0, 14.0, ay) * safePow(max(0.0, 1.0 - ty), 1.2);
  float v = (lineG(pr.x, wy) + lineG(pr.x, wy * 3.8) * 0.14) * ey;
  return h + v;
}

// Perspective project a 3D cube corner (with slight 4D depth scaling) into screen space px
vec3 projVert(vec3 v3, float scale, float rotX, float rotY, float rotZ, float perspAmt) {
  vec2 pxy = rot2(v3.xy, rotZ);
  vec2 pxz = rot2(vec2(pxy.x, v3.z), rotY);
  vec2 pyz = rot2(vec2(pxy.y, pxz.y), rotX);
  float z = pyz.y;
  float k = 1.0 / (1.0 + z * perspAmt);
  return vec3(pxz.x * scale * k, pyz.x * scale * k, z);
}

// One edge contribution: front edges shine champagne-gold, deep rear edges cool cyan-indigo
vec3 edgeCol(vec2 P, vec3 a, vec3 b, float alpha, vec3 cFront, vec3 cBack) {
  float d = segDist(P, a.xy, b.xy);
  float zMid = 0.5 * (a.z + b.z);
  float depthK = sat(0.5 - zMid * 0.42);
  float core = lineG(d, mix(1.05, 1.75, depthK));
  float halo = lineG(d, mix(3.6, 5.8, depthK)) * 0.18;
  vec3 ec = mix(cBack, cFront, depthK);
  return ec * (core * mix(0.62, 1.02, depthK) + halo) * alpha;
}

vec3 tesseractWeb(vec2 P, float u, float rotStar, float crossK, float splitK, float tessK, float netK, float warmToCool) {
  float r = length(P);
  float ang = safeAtan(-P.y, P.x);
  vec3 cyan  = vec3(0.32, 0.80, 1.24);
  vec3 goldW = vec3(1.22, 1.00, 0.68);
  vec3 warmW = vec3(1.28, 0.74, 0.42);
  vec3 glow = vec3(0.0);

  // --- N/E/S/W cross rays (stay crisp, avoid piling energy at center) ---
  vec2 pr = rot2(P, rotStar);
  float rays = rayPair(pr, 430.0, 2.8, 1.15);
  vec3 rayCol = mix(warmW, mix(goldW, cyan, 0.22 + 0.18 * sin(r * 0.018)), warmToCool);
  glow += rayCol * rays * 0.92 * crossK;

  // short 45° secondary rays
  vec2 pd = rot2(P, rotStar + 0.785398);
  float axd = abs(pd.x), ayd = abs(pd.y);
  float exd = smoothstep(0.0, 10.0, axd) * safePow(max(0.0, 1.0 - axd / 168.0), 1.45);
  float eyd = smoothstep(0.0, 10.0, ayd) * safePow(max(0.0, 1.0 - ayd / 168.0), 1.45);
  float rayD = lineG(pd.y, 1.05) * exd + lineG(pd.x, 1.05) * eyd;
  glow += mix(warmW, cyan, 0.28 + 0.24 * warmToCool) * rayD * 0.46 * crossK * (0.62 + 0.38 * (1.0 - splitK));

  // --- split into 8 / 16 delicate filaments during transition ---
  float filK = splitK * (1.0 - ease01(sat((u - 0.56) / 0.30)));
  if (filK > 0.01) {
    float fEnv8  = smoothstep(22.0, 58.0, r) * exp(-r / 185.0) * (1.0 - smoothstep(320.0, 420.0, r));
    float fEnv16 = smoothstep(26.0, 74.0, r) * exp(-r / 118.0) * (1.0 - smoothstep(245.0, 330.0, r));
    float f8  = polarLine(ang, 8.0,  rotStar + TAU / 16.0, r, 1.05) * fEnv8;
    float f16 = polarLine(ang, 16.0, rotStar + TAU / 32.0, r, 0.85) * fEnv16;
    glow += mix(cyan, goldW, 0.32 * (1.0 - warmToCool)) * (f8 * 0.72 + f16 * 0.42) * filK;
  }

  // --- TRUE perspective 3D/4D rotating tesseract wireframe (culled to center sphere for 60fps) ---
  if (tessK > 0.01 && r < 340.0) {
    // 3D rotation peaks gracefully mid-transition, settling back to exact flat anchor at u=1:
    // outer square half-side 140 rotated 45°, inner square half-side 70 upright, corners connected.
    float fold = sin(PI * ease01(sat((u - 0.16) / 0.84)));
    float rotX = 0.56 * fold;
    float rotY = 0.72 * fold * (0.85 + 0.15 * sin(u * PI * 2.0));
    float rotZ_O = mix(0.0, -PI * 0.25, ease01(sat((u - 0.20) / 0.72))) + 0.32 * fold;
    float rotZ_I = 0.18 * fold;
    float persp  = 0.26 * fold;

    float sO = mix(72.0, 140.0, ease01(sat((u - 0.18) / 0.58)));
    float sI = mix(36.0,  70.0, ease01(sat((u - 0.26) / 0.56)));
    float zSpread = fold * 0.92;   // 0 at u=1 so front/back squares coincide cleanly on anchor!

    // Outer 8 vertices
    vec3 O0 = projVert(vec3(-1.0, -1.0, -zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O1 = projVert(vec3( 1.0, -1.0, -zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O2 = projVert(vec3( 1.0,  1.0, -zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O3 = projVert(vec3(-1.0,  1.0, -zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O4 = projVert(vec3(-1.0, -1.0,  zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O5 = projVert(vec3( 1.0, -1.0,  zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O6 = projVert(vec3( 1.0,  1.0,  zSpread), sO, rotX, rotY, rotZ_O, persp);
    vec3 O7 = projVert(vec3(-1.0,  1.0,  zSpread), sO, rotX, rotY, rotZ_O, persp);

    // Inner 8 vertices
    vec3 I0 = projVert(vec3(-1.0, -1.0, -zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I1 = projVert(vec3( 1.0, -1.0, -zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I2 = projVert(vec3( 1.0,  1.0, -zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I3 = projVert(vec3(-1.0,  1.0, -zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I4 = projVert(vec3(-1.0, -1.0,  zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I5 = projVert(vec3( 1.0, -1.0,  zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I6 = projVert(vec3( 1.0,  1.0,  zSpread), sI, rotX, rotY, rotZ_I, persp);
    vec3 I7 = projVert(vec3(-1.0,  1.0,  zSpread), sI, rotX, rotY, rotZ_I, persp);

    // When zSpread -> 0 at u=1, fade back-face duplicates so brightness stays crisp (zero double-bright blowout!)
    float backW = smoothstep(0.03, 0.28, zSpread);
    float connW = ease01(sat((u - 0.34) / 0.34));
    vec3 tCol = vec3(0.0);

    // Outer front face (always visible)
    tCol += edgeCol(P, O0, O1, 1.0, goldW, cyan);
    tCol += edgeCol(P, O1, O2, 1.0, goldW, cyan);
    tCol += edgeCol(P, O2, O3, 1.0, goldW, cyan);
    tCol += edgeCol(P, O3, O0, 1.0, goldW, cyan);
    // Outer back face + depth struts (only during 3D rotation)
    if (backW > 0.01) {
      tCol += edgeCol(P, O4, O5, backW * 0.85, goldW, cyan);
      tCol += edgeCol(P, O5, O6, backW * 0.85, goldW, cyan);
      tCol += edgeCol(P, O6, O7, backW * 0.85, goldW, cyan);
      tCol += edgeCol(P, O7, O4, backW * 0.85, goldW, cyan);
      tCol += edgeCol(P, O0, O4, backW * 0.72, goldW, cyan);
      tCol += edgeCol(P, O1, O5, backW * 0.72, goldW, cyan);
      tCol += edgeCol(P, O2, O6, backW * 0.72, goldW, cyan);
      tCol += edgeCol(P, O3, O7, backW * 0.72, goldW, cyan);
    }

    // Inner front face
    float inK = ease01(sat((u - 0.26) / 0.30));
    if (inK > 0.01) {
      tCol += edgeCol(P, I0, I1, inK * 0.92, vec3(1.26, 1.12, 0.84), cyan);
      tCol += edgeCol(P, I1, I2, inK * 0.92, vec3(1.26, 1.12, 0.84), cyan);
      tCol += edgeCol(P, I2, I3, inK * 0.92, vec3(1.26, 1.12, 0.84), cyan);
      tCol += edgeCol(P, I3, I0, inK * 0.92, vec3(1.26, 1.12, 0.84), cyan);
      if (backW > 0.01) {
        tCol += edgeCol(P, I4, I5, inK * backW * 0.75, goldW, cyan);
        tCol += edgeCol(P, I5, I6, inK * backW * 0.75, goldW, cyan);
        tCol += edgeCol(P, I6, I7, inK * backW * 0.75, goldW, cyan);
        tCol += edgeCol(P, I7, I4, inK * backW * 0.75, goldW, cyan);
        tCol += edgeCol(P, I0, I4, inK * backW * 0.62, goldW, cyan);
        tCol += edgeCol(P, I1, I5, inK * backW * 0.62, goldW, cyan);
        tCol += edgeCol(P, I2, I6, inK * backW * 0.62, goldW, cyan);
        tCol += edgeCol(P, I3, I7, inK * backW * 0.62, goldW, cyan);
      }
    }

    // 4D inter-cube diagonal connectors (always converge neatly on corner anchor at u=1)
    if (connW > 0.01) {
      tCol += edgeCol(P, O0, mix(O0, I0, connW), connW * 0.84, goldW, cyan);
      tCol += edgeCol(P, O1, mix(O1, I1, connW), connW * 0.84, goldW, cyan);
      tCol += edgeCol(P, O2, mix(O2, I2, connW), connW * 0.84, goldW, cyan);
      tCol += edgeCol(P, O3, mix(O3, I3, connW), connW * 0.84, goldW, cyan);
      if (backW > 0.01) {
        tCol += edgeCol(P, O4, mix(O4, I4, connW), connW * backW * 0.65, goldW, cyan);
        tCol += edgeCol(P, O5, mix(O5, I5, connW), connW * backW * 0.65, goldW, cyan);
        tCol += edgeCol(P, O6, mix(O6, I6, connW), connW * backW * 0.65, goldW, cyan);
        tCol += edgeCol(P, O7, mix(O7, I7, connW), connW * backW * 0.65, goldW, cyan);
      }
    }

    // Crisp luminous vertex nodes on the outer & inner front vertices
    float nv = gauss(length(P - O0.xy), 3.2) + gauss(length(P - O1.xy), 3.2)
             + gauss(length(P - O2.xy), 3.2) + gauss(length(P - O3.xy), 3.2);
    float ni = (gauss(length(P - I0.xy), 2.6) + gauss(length(P - I1.xy), 2.6)
              + gauss(length(P - I2.xy), 2.6) + gauss(length(P - I3.xy), 2.6)) * inK;
    tCol += goldW * nv * 0.62 + cyan * ni * 0.56;

    // Softly compress overlapping wire density so mid-morph never collapses into a white box!
    glow += softTone(tCol * tessK, 0.92);
  }

  // --- delicate curved neural veins pulsing softly inside the tesseract cavity ---
  if (netK > 0.01 && r < 118.0) {
    vec2 wq = rot2(P, 0.18 * sin(r * 0.022 + uTime * 0.22 + u * 2.0));
    wq += 7.0 * vec2(sin(wq.y * 0.042 + 1.2 + uTime * 0.18), sin(wq.x * 0.036 + 2.0 - uTime * 0.15));
    float cell = 32.0;
    vec2 g = wq / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float hA = hash21(id + 3.0);
    float hB = hash21(id + 17.0);
    // Diagonal delicate synaptic filaments instead of boxy grid lines
    float eD1 = step(0.56, hA) * lineG(abs(f.x - f.y) * cell * 0.707, 0.72);
    float eD2 = step(0.60, hB) * lineG(abs(f.x + f.y) * cell * 0.707, 0.72);
    vec2 fc = abs(fract(g + 0.5) - 0.5) * cell;
    float dn = length(fc);
    float hn = hash21(floor(g + 0.5) + 41.0);
    float pulse = 0.65 + 0.35 * sin(uTime * 1.8 + hn * 30.0);
    float node = step(0.66, hn) * exp(-(dn * dn) / 2.6) * pulse;
    // Hollow near center ruby heart (r > 22) and feather inside inner square
    float netMask = smoothstep(20.0, 38.0, r) * (1.0 - smoothstep(netK * 92.0 - 20.0, netK * 92.0, r));
    glow += mix(cyan, vec3(0.55, 0.90, 1.18), 0.35) * (eD1 + eD2) * netMask * 0.52 * netK;
    glow += goldW * node * netMask * 0.85 * netK;
  }
  return glow;
}

vec3 glassMC4(vec2 P, float u, float t) {
  float r = length(P);
  float rotStar = (PI * 0.25) * sin(PI * smooth5(sat((u - 0.03) / 0.58)));
  float crossK = 1.0 - 0.62 * sin(PI * sat(u / 0.88));
  float splitK = smooth5(sat((u - 0.06) / 0.26));
  float tessK  = smooth5(sat((u - 0.16) / 0.26));
  float netK   = smooth5(sat((u - 0.46) / 0.40));
  float warmToCool = smooth5(sat((u - 0.06) / 0.60));
  float horizonOpen = smooth5(sat((u - 0.50) / 0.40));
  float horizK = smoothstep(0.46, 0.72, u);
  float bgMix  = smooth5(sat((u - 0.44) / 0.46));
  float hY     = 108.0 * horizonOpen;                              // horizon y: 540 -> 648
  float disp   = 0.0042 * sin(PI * sat((u - 0.22) / 0.60));

  // ---------- layer 1a: clockwork dark studio (matched to clockwork.js 0x03050c) ----------
  vec3 clockBg = mix(vec3(0.012, 0.018, 0.036), vec3(0.0020, 0.0030, 0.0072), smoothstep(0.0, 820.0, r));
  float nK = fbm2(P * 0.0033 + vec2(1.7, 4.4));
  clockBg += vec3(0.022, 0.034, 0.068) * (nK * nK * nK) * 0.28;
  float hintK = 1.0 - smoothstep(0.02, 0.28, u);
  clockBg += vec3(0.10, 0.13, 0.22) * (lineG(r - 392.0, 1.2) * 0.34 + lineG(r - 306.0, 1.0) * 0.24 + lineG(r - 520.0, 1.4) * 0.16) * hintK;
  clockBg += vec3(0.55, 0.62, 0.80) * stars(P, 34.0, 0.04, 91.0) * 0.18 * hintK;

  // ---------- layer 1b: AGI midnight indigo sky (0x03060f) + gentle golden dawn horizon y≈648 ----------
  float hpos = P.y - hY;
  float skyT = smoothstep(-8.0, -420.0, hpos);
  vec3 agi = mix(vec3(0.046, 0.080, 0.162), vec3(0.010, 0.022, 0.060), skyT);
  agi += vec3(0.70, 0.78, 1.00) * stars(P, 20.0, 0.09, 113.0) * 0.38 * (0.35 + 0.65 * skyT);
  float hill = hY + 8.5 * sin(P.x * 0.0042 + 0.6) + 4.5 * sin(P.x * 0.0105 + 2.1) + 2.5 * sin(P.x * 0.023 + 0.3);
  float groundM = smoothstep(hill - 1.2, hill + 1.6, P.y);
  vec3 ground = mix(vec3(0.009, 0.016, 0.036), vec3(0.003, 0.005, 0.012), smoothstep(hY, hY + 260.0, P.y));
  agi = mix(agi, ground, groundM);
  float gband = gauss(P.y - hill, 12.0 + 18.0 * horizK);
  float gcore = gauss(P.x, 220.0 + 180.0 * horizK);
  vec3 dcol = mix(vec3(0.38, 0.52, 0.90), vec3(1.18, 0.94, 0.56), 0.25 + 0.75 * gcore);
  dcol = mix(dcol, vec3(1.28, 1.12, 0.78), gauss(P.x, 140.0));
  agi += dcol * gband * (0.20 + 0.66 * gcore) * horizK;
  agi += vec3(0.26, 0.22, 0.26) * gauss(P.y - hill - 42.0, 68.0) * gauss(P.x, 340.0) * 0.20 * horizK * groundM;

  vec3 col = mix(clockBg, agi, bgMix);

  // Gentle golden dawn horizon thread unveiling outward (no explosive white bar!)
  float lineSpan = 80.0 + 680.0 * horizonOpen;
  float openLine = gauss(P.y - hY, 2.0 + 1.8 * horizK) * gauss(P.x, lineSpan);
  col += vec3(1.28, 1.06, 0.68) * openLine * horizK * (0.72 - 0.28 * bgMix);

  // ---------- layer 2: rays / 4D-3D tesseract / neural filaments (subtle chromatic edge dispersion) ----------
  vec3 g0 = tesseractWeb(P, u, rotStar, crossK, splitK, tessK, netK, warmToCool);
  vec3 glow = g0;
  if (disp > 0.0004 && r < 340.0) {
    vec3 gIn  = tesseractWeb(P * (1.0 + disp), u, rotStar, crossK, splitK, tessK, netK, warmToCool);
    vec3 gOut = tesseractWeb(P * (1.0 - disp), u, rotStar, crossK, splitK, tessK, netK, warmToCool);
    glow = vec3(mix(g0.r, gIn.r, 0.55), g0.g, mix(g0.b, gOut.b, 0.55));
  }
  col += glow;

  // ---------- layer 3: restrained core halo + faceted ruby heart (ZERO white square blowout!) ----------
  vec3 coreCol = mix(vec3(1.26, 0.72, 0.36), vec3(1.24, 1.04, 0.68), warmToCool);
  float core = gauss(r, 14.0) * 0.72 + gauss(r, 34.0) * 0.24 + gauss(r, 110.0) * 0.06;
  col += coreCol * core;

  float gem = smoothstep(14.2, 11.4, r);
  vec3 gemCol = vec3(1.18, 0.14, 0.18) * (0.64 + 0.48 * gauss(length(P - vec2(-4.0, -4.0)), 5.8));
  gemCol += vec3(1.28, 0.54, 0.40) * lineG(r - 13.0, 1.1) * 0.52;
  col = mix(col, gemCol, gem * 0.90);

  return softTone(col, 1.08);
}

void main() {
  vec2 P = vec2((vUv.x - 0.5) * 1920.0, (0.5 - vUv.y) * 1080.0);
  float uc = clamp(u, 0.0, 1.0);
  float t = uTime;
  vec3 col;
  if (uMode == 0) col = glassMC0(P, uc, t);
  else if (uMode == 1) col = glassMC1(P, uc, t);
  else if (uMode == 2) col = glassMC2(P, uc, t);
  else if (uMode == 3) col = glassMC3(P, uc, t);
  else col = glassMC4(P, uc, t);

  // whisper-soft mid-transition ambient tint (strictly 0 at u=0 and u=1 so deep space never flashes)
  float rr = length(P);
  float midBreath = sin(PI * uc);
  col += mix(uFromCol, uToCol, uc) * 0.005 * gauss(rr, 780.0) * midBreath;

  // Quintic transparency envelope: strictly 0 at u=0 and u=1, zero 1st & 2nd derivative at edges.
  // MC1 (uMode==1) uses a wider silky 0.34 cross-dissolve (~0.41s each side) so blackhole <-> galaxy
  // blends fluidly without any abrupt hard cut while still reaching vis=1.0 across u=0.5 swap!
  float vis = uMode == 1
    ? (seg5(0.0, 0.34, uc) * (1.0 - seg5(0.66, 1.0, uc)))
    : (seg5(0.0, 0.15, uc) * (1.0 - seg5(0.85, 1.0, uc)));
  if (uMode == 1) {
    col += mix(vec3(0.18, 0.14, 0.28), vec3(0.14, 0.20, 0.34), uc) * 0.06 * gauss(rr, 680.0) * midBreath;
  }
  float dither = (hash21(gl_FragCoord.xy + 13.7) - 0.5) / 255.0;
  vec3 outc = max(max(col, vec3(0.0)) * vis + dither * vis, vec3(0.0));
  gl_FragColor = vec4(outc, vis);
}
`;

function hexToVec3(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class TransitionTunnel {
  constructor(renderer, envMap = null) {
    this.mainRenderer = renderer;
    this.envMap = envMap;
    const parent = document.getElementById('stage') || renderer.domElement.parentElement;
    const c = document.createElement('canvas');
    c.id = 'match-cut-canvas';
    c.width = 1920;
    c.height = 1080;
    c.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;z-index:5;display:none;';
    const uiRoot = document.getElementById('ui-root');
    const globalHud = document.getElementById('global-hud');
    if (uiRoot) {
      uiRoot.insertBefore(c, globalHud && globalHud.parentElement === uiRoot ? globalHud : null);
    } else {
      parent.appendChild(c);
    }
    this.canvas = c;
    // Shader outputs premultiplied colour (rgb*vis, vis); canvas declares premultipliedAlpha so
    // browser compositing is exact and linear (zero alpha at u=0 / u=1).
    this.renderer = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true, premultipliedAlpha: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(1920, 1080, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        u: { value: 0 },
        uMode: { value: 0 },
        uRes: { value: new THREE.Vector2(1920, 1080) },
        uFromCol: { value: new THREE.Vector3(0.35, 0.89, 1.0) },
        uToCol: { value: new THREE.Vector3(1.0, 0.75, 0.36) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this._lastMode = -1;
    this._prewarmed = false;
  }

  // Force real GPU/Metal PSO compilation of the 5-in-1 shader ahead of time via a 1x1 hidden draw.
  prewarm() {
    if (this._prewarmed) return;
    this._prewarmed = true;
    try {
      const prevDisplay = this.canvas.style.display;
      // Keep canvas hidden so the compositor never presents this warm-up frame.
      this.canvas.style.display = 'none';
      this.renderer.setScissorTest(true);
      this.renderer.setScissor(0, 0, 1, 1);
      this.mat.uniforms.u.value = 0.5;
      this.mat.uniforms.uMode.value = 0;
      this.renderer.render(this.scene, this.camera);
      this.renderer.setScissorTest(false);
      this.renderer.getContext()?.flush?.();
      this.mat.uniforms.u.value = 0;
      this.canvas.style.display = prevDisplay;
    } catch (_) {
      this.renderer.setScissorTest(false);
      this._prewarmed = false;
    }
  }

  // mode = 0..4 match cut index (from CHAPTERS[warpFrom].matchCut)
  render(t, dt, u, fromHex = '#59e3ff', toHex = '#ffbe5c', mode = 0) {
    this.canvas.style.display = 'block';
    const uu = Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0;
    const mm = Number.isFinite(mode) ? Math.max(0, Math.min(4, Math.round(mode))) : 0;
    this.mat.uniforms.uTime.value = Number.isFinite(t) ? t : 0;
    this.mat.uniforms.u.value = uu;
    this.mat.uniforms.uMode.value = mm;
    if (mm !== this._lastMode || fromHex !== this._fromHex || toHex !== this._toHex) {
      this._lastMode = mm;
      this._fromHex = fromHex;
      this._toHex = toHex;
      const f = hexToVec3(fromHex, [0.35, 0.89, 1.0]);
      const g = hexToVec3(toHex, [1.0, 0.75, 0.36]);
      this.mat.uniforms.uFromCol.value.set(f[0], f[1], f[2]);
      this.mat.uniforms.uToCol.value.set(g[0], g[1], g[2]);
    }
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
  }

  hide() {
    if (this.canvas) this.canvas.style.display = 'none';
  }

  resize(w, h) {
    // Fixed logical resolution 1920x1080.
  }

  dispose() {
    this.quad?.geometry?.dispose();
    this.mat?.dispose();
    this.renderer?.dispose();
    this.canvas?.remove();
  }
}
