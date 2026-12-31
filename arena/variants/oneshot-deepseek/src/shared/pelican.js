// The hero: a round white pelican with an orange gular pouch, crimson double scarf,
// riding a red Riviera vintage bicycle. Five vehicle poses share the same character.

import * as THREE from 'three';
import { clamp, lerp, TAU } from './utils.js';
import { glowSprite } from './materials.js';

function tubeBetween(a, b, radius, material, radial = 10) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radial, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(va).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function taperedTube(a, b, rStart, rEnd, material, radial = 14) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rEnd, rStart, len, radial, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(va).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function ellipsoid(rx, ry, rz, material, x = 0, y = 0, z = 0, seg = 28) {
  const geo = new THREE.SphereGeometry(1, seg, Math.max(14, Math.floor(seg * 0.7)));
  geo.scale(rx, ry, rz);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  return mesh;
}

// Riding-leg rig constants (rider-local space; bike bottom bracket sits at BB_X/BB_Y).
const BB_X = -0.08;
const BB_Y = 0.66;
const LEG_HIP_X = -0.24;
const LEG_HIP_Y = 1.62;
const LEG_HIP_Z = 0.2;
const LEG_L1 = 0.64;
const LEG_L2 = 0.64;
const PEDAL_R = 0.31;
const PEDAL_Z = 0.2;

const _ikUp = new THREE.Vector3(0, 1, 0);
const _ikBone = new THREE.Vector3();
const _ikHip = new THREE.Vector3();
const _ikAnkle = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikPerp = new THREE.Vector3();
const _ikKnee = new THREE.Vector3();

function aimBone(mesh, a, b) {
  _ikBone.subVectors(b, a);
  const len = Math.max(1e-4, _ikBone.length());
  mesh.position.copy(a).addScaledVector(_ikBone, 0.5);
  _ikBone.multiplyScalar(1 / len);
  mesh.quaternion.setFromUnitVectors(_ikUp, _ikBone);
  mesh.scale.set(1, len, 1);
}

// Two-bone IK from hip to pedal-driven ankle; knees bend forward (+X), feet stay on pedals.
function poseBikeLegs(u, crankAngle, bob, lean) {
  const sin = Math.sin(crankAngle);
  const cos = Math.cos(crankAngle);
  for (const leg of u.legRig) {
    const s = leg.sign;
    // pedalA sits at +Z (local +Y), pedalB at -Z (local -Y); both rotate with the crank.
    const py = s * PEDAL_R;
    const px = BB_X - py * sin;
    const pyW = BB_Y + py * cos;
    const pz = s * PEDAL_Z;

    _ikAnkle.set(px + 0.01, pyW + 0.105, pz);
    _ikHip.set(LEG_HIP_X - lean * LEG_HIP_Y, LEG_HIP_Y + bob + lean * LEG_HIP_X, s * LEG_HIP_Z);

    _ikDir.subVectors(_ikAnkle, _ikHip);
    let dist = _ikDir.length();
    const maxD = LEG_L1 + LEG_L2 - 0.002;
    if (dist > maxD) {
      dist = maxD;
      _ikAnkle.copy(_ikHip).addScaledVector(_ikDir, dist / (_ikDir.length() || 1));
      _ikDir.subVectors(_ikAnkle, _ikHip);
    } else if (dist < 0.04) {
      dist = 0.04;
      _ikAnkle.copy(_ikHip).addScaledVector(_ikDir, dist / (_ikDir.length() || 1));
      _ikDir.subVectors(_ikAnkle, _ikHip);
    }
    _ikDir.normalize();

    _ikPerp.set(1, 0.25, s * 0.12);
    _ikPerp.addScaledVector(_ikDir, -_ikPerp.dot(_ikDir));
    if (_ikPerp.lengthSq() < 1e-6) _ikPerp.set(1, 0, 0);
    _ikPerp.normalize();

    const along = (LEG_L1 * LEG_L1 - LEG_L2 * LEG_L2 + dist * dist) / (2 * dist);
    const lift = Math.sqrt(Math.max(0, LEG_L1 * LEG_L1 - along * along));
    _ikKnee.copy(_ikHip).addScaledVector(_ikDir, along).addScaledVector(_ikPerp, lift);

    aimBone(leg.thigh, _ikHip, _ikKnee);
    aimBone(leg.shin, _ikKnee, _ikAnkle);
    leg.knee.position.copy(_ikKnee);
    leg.foot.position.set(px + 0.045, pyW + 0.062, pz);
    leg.foot.rotation.z = Math.sin(crankAngle + (s > 0 ? 0 : Math.PI)) * 0.1;
  }
}

function makeWheel(mats, x) {
  const g = new THREE.Group();
  g.position.set(x, 0.62, 0);

  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.058, 12, 56), mats.tire);
  g.add(tire);
  const wall = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.03, 8, 56), mats.cream);
  wall.position.z = 0.012;
  g.add(wall);
  const wall2 = wall.clone();
  wall2.position.z = -0.012;
  g.add(wall2);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.018, 8, 56), mats.steel);
  rim.position.z = 0.02;
  g.add(rim);
  const rim2 = rim.clone();
  rim2.position.z = -0.02;
  g.add(rim2);

  // 28 thin spokes in two flanges
  const pts = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    const side = i % 2 === 0 ? 0.055 : -0.055;
    pts.push(Math.cos(a) * 0.07, Math.sin(a) * 0.07, side, Math.cos(a) * 0.52, Math.sin(a) * 0.52, side * 0.25);
  }
  const spokeGeo = new THREE.BufferGeometry();
  spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(spokeGeo, mats.spoke));

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.17, 16), mats.gold);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), mats.red);
  g.add(hubCap);
  return g;
}

function makeBoard(mats, variant = 'astral') {
  const g = new THREE.Group();
  const bodyMat = variant === 'surf' ? mats.boardSurf : mats.boardNavy;
  const stripeMat = variant === 'surf' ? mats.emerald : mats.cyan;
  const trimMat = variant === 'surf' ? mats.gold : mats.gold;

  const deck = ellipsoid(1.85, 0.075, 0.52, bodyMat, 0, 0.64, 0, 36);
  g.add(deck);
  const under = ellipsoid(1.72, 0.06, 0.44, mats.navyDeep, 0, 0.585, 0, 28);
  g.add(under);
  // Rails / stripes on top
  const railL = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.022, 0.055), trimMat);
  railL.position.set(0.05, 0.712, 0.34);
  g.add(railL);
  const railR = railL.clone();
  railR.position.z = -0.34;
  g.add(railR);
  const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.02, 0.09), stripeMat);
  centerStripe.position.set(0, 0.716, 0);
  g.add(centerStripe);
  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.02, 0.05), trimMat);
  noseStripe.position.set(1.25, 0.718, 0);
  g.add(noseStripe);

  // Fin underneath rear
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 4), trimMat);
  fin.position.set(-1.15, 0.42, 0);
  fin.rotation.z = 0.18;
  fin.scale.z = 0.35;
  g.add(fin);

  if (variant === 'astral') {
    // Cyan thrusters at the tail
    for (const z of [-0.22, 0, 0.22]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.3, 14), mats.steel);
      nozzle.rotation.z = Math.PI / 2;
      nozzle.position.set(-1.62, 0.63, z);
      g.add(nozzle);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), mats.thruster);
      core.rotation.y = -Math.PI / 2;
      core.position.set(-1.78, 0.63, z);
      g.add(core);
      const gl = glowSprite({ color: '#59e3ff', size: 0.75, opacity: 0.85 });
      gl.position.set(-1.9, 0.63, z);
      g.add(gl);
      g.userData.thrusterGlows = g.userData.thrusterGlows || [];
      g.userData.thrusterGlows.push(gl);
    }
  } else {
    // Surfboard glow rail
    const gl = glowSprite({ color: '#2cf2c9', size: 2.4, opacity: 0.3 });
    gl.position.set(0, 0.56, 0);
    gl.scale.set(3.8, 1.1, 1);
    g.add(gl);
  }
  return g;
}

export function createPelicanRider({ pose = 'bicycle' } = {}) {
  const rider = new THREE.Group();
  rider.name = 'PelicanRider';

  // Materials
  const mats = {
    white: new THREE.MeshPhysicalMaterial({ color: '#f6f1e7', roughness: 0.56, metalness: 0.0, clearcoat: 0.28, clearcoatRoughness: 0.5, sheen: 0.45, sheenColor: new THREE.Color('#dfe9ff'), emissive: new THREE.Color('#17130d'), emissiveIntensity: 0.24 }),
    whiteShade: new THREE.MeshPhysicalMaterial({ color: '#e7e2d7', roughness: 0.62, metalness: 0.0, clearcoat: 0.18, sheen: 0.35, sheenColor: new THREE.Color('#cfe0ff'), emissive: new THREE.Color('#12100c'), emissiveIntensity: 0.22 }),
    featherTip: new THREE.MeshPhysicalMaterial({ color: '#d3dce8', roughness: 0.5, metalness: 0.05, clearcoat: 0.25, emissive: new THREE.Color('#0d1420'), emissiveIntensity: 0.2 }),
    pouch: new THREE.MeshPhysicalMaterial({ color: '#ff9a36', roughness: 0.42, metalness: 0.02, clearcoat: 0.42, clearcoatRoughness: 0.35, emissive: new THREE.Color('#4a1c02'), emissiveIntensity: 0.35, sheen: 0.3, sheenColor: new THREE.Color('#ffd58a') }),
    beak: new THREE.MeshPhysicalMaterial({ color: '#ffb347', roughness: 0.38, metalness: 0.04, clearcoat: 0.5, emissive: new THREE.Color('#4a2604'), emissiveIntensity: 0.3 }),
    beakTip: new THREE.MeshPhysicalMaterial({ color: '#e8752a', roughness: 0.42, metalness: 0.05, clearcoat: 0.4, emissive: new THREE.Color('#3b1502'), emissiveIntensity: 0.25 }),
    scarf: new THREE.MeshPhysicalMaterial({ color: '#e0263c', roughness: 0.62, metalness: 0.0, clearcoat: 0.15, emissive: new THREE.Color('#4b0710'), emissiveIntensity: 0.5, side: THREE.DoubleSide }),
    eye: new THREE.MeshPhysicalMaterial({ color: '#241309', roughness: 0.12, metalness: 0.0, clearcoat: 1.0 }),
    pupil: new THREE.MeshBasicMaterial({ color: '#090604' }),
    eyeGlint: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    gold: new THREE.MeshStandardMaterial({ color: '#ffbe5c', roughness: 0.24, metalness: 0.85, emissive: new THREE.Color('#5a3606'), emissiveIntensity: 0.35 }),
    red: new THREE.MeshPhysicalMaterial({ color: '#d6222c', roughness: 0.26, metalness: 0.55, clearcoat: 0.85, clearcoatRoughness: 0.22, emissive: new THREE.Color('#3a0508'), emissiveIntensity: 0.32 }),
    redDark: new THREE.MeshPhysicalMaterial({ color: '#9f151e', roughness: 0.34, metalness: 0.5, clearcoat: 0.6, emissive: new THREE.Color('#240305'), emissiveIntensity: 0.25 }),
    leather: new THREE.MeshPhysicalMaterial({ color: '#6b3f24', roughness: 0.58, metalness: 0.05, clearcoat: 0.25, emissive: new THREE.Color('#160b05'), emissiveIntensity: 0.2 }),
    tire: new THREE.MeshStandardMaterial({ color: '#0c0e14', roughness: 0.88, metalness: 0.0 }),
    cream: new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.62, metalness: 0.02, emissive: new THREE.Color('#2a2417'), emissiveIntensity: 0.25 }),
    steel: new THREE.MeshStandardMaterial({ color: '#c9d2df', roughness: 0.22, metalness: 0.92 }),
    spoke: new THREE.LineBasicMaterial({ color: '#e7d8b6', transparent: true, opacity: 0.88 }),
    navyDeep: new THREE.MeshPhysicalMaterial({ color: '#0a1530', roughness: 0.3, metalness: 0.6, clearcoat: 0.7, emissive: new THREE.Color('#07142e'), emissiveIntensity: 0.5 }),
    boardNavy: new THREE.MeshPhysicalMaterial({ color: '#14234f', roughness: 0.24, metalness: 0.55, clearcoat: 0.9, emissive: new THREE.Color('#0a1a44'), emissiveIntensity: 0.45 }),
    boardSurf: new THREE.MeshPhysicalMaterial({ color: '#f4efe2', roughness: 0.3, metalness: 0.15, clearcoat: 0.9, emissive: new THREE.Color('#17362f'), emissiveIntensity: 0.35 }),
    emerald: new THREE.MeshStandardMaterial({ color: '#2cf2c9', roughness: 0.3, metalness: 0.4, emissive: new THREE.Color('#2cf2c9'), emissiveIntensity: 0.9 }),
    cyan: new THREE.MeshStandardMaterial({ color: '#59e3ff', roughness: 0.25, metalness: 0.5, emissive: new THREE.Color('#59e3ff'), emissiveIntensity: 1.0 }),
    thruster: new THREE.MeshBasicMaterial({ color: '#9ff4ff' }),
    haloGold: new THREE.MeshBasicMaterial({ color: '#ffbe5c', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
    haloCyan: new THREE.MeshBasicMaterial({ color: '#59e3ff', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
    haloViolet: new THREE.MeshBasicMaterial({ color: '#b48bff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    lens: new THREE.MeshBasicMaterial({ color: '#fff1c9' }),
  };

  // ── Bicycle ───────────────────────────────────────────────────────────────
  const bike = new THREE.Group();
  bike.name = 'RivieraBike';
  rider.add(bike);

  const seatTop = [-0.42, 1.56, 0];
  const headTop = [0.62, 1.6, 0];
  const headBot = [0.7, 1.35, 0];
  const bb = [-0.08, 0.66, 0];
  const rearHub = [-0.98, 0.62, 0];
  const frontHub = [0.98, 0.62, 0];

  bike.add(tubeBetween(rearHub, seatTop, 0.036, mats.red));
  bike.add(tubeBetween(rearHub, bb, 0.04, mats.red));
  bike.add(tubeBetween(bb, seatTop, 0.045, mats.red));
  bike.add(tubeBetween(seatTop, headTop, 0.048, mats.red));
  bike.add(tubeBetween(bb, headBot, 0.05, mats.red));
  bike.add(tubeBetween(headTop, headBot, 0.052, mats.red));
  bike.add(tubeBetween(headBot, frontHub, 0.04, mats.red));
  // curved front fork accent
  bike.add(tubeBetween([0.69, 1.42, 0.05], [0.84, 0.98, 0.05], 0.03, mats.steel));
  bike.add(tubeBetween([0.69, 1.42, -0.05], [0.84, 0.98, -0.05], 0.03, mats.steel));
  // seat post + saddle
  bike.add(tubeBetween(seatTop, [-0.5, 1.76, 0], 0.03, mats.steel));
  const saddle = ellipsoid(0.33, 0.085, 0.21, mats.leather, -0.48, 1.78, 0, 24);
  saddle.rotation.z = -0.06;
  bike.add(saddle);
  const saddleNose = ellipsoid(0.18, 0.06, 0.11, mats.leather, -0.18, 1.77, 0, 20);
  bike.add(saddleNose);
  // saddle springs
  for (const z of [-0.14, 0.14]) {
    const spring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 6, 14), mats.steel);
    spring.position.set(-0.64, 1.7, z);
    spring.rotation.x = Math.PI / 2;
    bike.add(spring);
  }
  // lugs
  for (const p of [seatTop, headTop, headBot, bb]) {
    const lug = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), mats.gold);
    lug.position.set(p[0], p[1], p[2]);
    bike.add(lug);
  }

  // Wheels + fenders
  const rearWheel = makeWheel(mats, -0.98);
  const frontWheel = makeWheel(mats, 0.98);
  bike.add(rearWheel, frontWheel);

  const rearFender = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.038, 8, 30, Math.PI * 0.9), mats.red);
  rearFender.position.set(-0.98, 0.62, 0);
  rearFender.rotation.z = 0.38;
  bike.add(rearFender);
  const frontFender = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.038, 8, 30, Math.PI * 0.86), mats.red);
  frontFender.position.set(0.98, 0.62, 0);
  frontFender.rotation.z = 0.05;
  bike.add(frontFender);
  // fender stays
  bike.add(tubeBetween([-0.98, 0.62, 0.07], [-1.52, 0.95, 0.07], 0.014, mats.steel, 6));
  bike.add(tubeBetween([0.98, 0.62, 0.07], [1.48, 0.95, 0.07], 0.014, mats.steel, 6));

  // Handlebar & stem
  bike.add(tubeBetween(headTop, [0.67, 1.86, 0], 0.034, mats.steel));
  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.6, 1.88, -0.36),
    new THREE.Vector3(0.72, 1.92, -0.2),
    new THREE.Vector3(0.67, 1.87, 0),
    new THREE.Vector3(0.72, 1.92, 0.2),
    new THREE.Vector3(0.6, 1.88, 0.36),
  ]);
  bike.add(new THREE.Mesh(new THREE.TubeGeometry(barCurve, 24, 0.032, 8, false), mats.steel));
  for (const z of [-0.35, 0.35]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 12), mats.leather);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0.58, 1.88, z);
    bike.add(grip);
  }
  // Brass bell
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12, 0, TAU, 0, Math.PI * 0.62), mats.gold);
  bell.position.set(0.63, 1.97, 0.22);
  bike.add(bell);

  // Headlamp
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 18), mats.gold);
  lampBody.rotation.z = -Math.PI / 2;
  lampBody.position.set(0.9, 1.56, 0);
  bike.add(lampBody);
  const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.105, 20), mats.lens);
  lampLens.rotation.y = Math.PI / 2;
  lampLens.position.set(0.995, 1.56, 0);
  bike.add(lampLens);
  const lampGlow = glowSprite({ color: '#ffe7ad', size: 1.35, opacity: 0.8 });
  lampGlow.position.set(1.08, 1.56, 0);
  bike.add(lampGlow);

  // Drivetrain
  const crank = new THREE.Group();
  crank.position.set(bb[0], bb[1], 0);
  bike.add(crank);
  const chainring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.026, 8, 34), mats.gold);
  chainring.position.z = 0.11;
  crank.add(chainring);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    crank.add(tubeBetween([0, 0, 0.11], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.11], 0.012, mats.gold, 6));
  }
  const armA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.035), mats.steel);
  armA.position.set(0, 0.15, 0.13);
  crank.add(armA);
  const armB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.035), mats.steel);
  armB.position.set(0, -0.15, -0.13);
  crank.add(armB);
  const pedalA = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.17), mats.leather);
  pedalA.position.set(0, 0.31, 0.2);
  crank.add(pedalA);
  const pedalB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.17), mats.leather);
  pedalB.position.set(0, -0.31, -0.2);
  crank.add(pedalB);
  // Chain runs
  bike.add(tubeBetween([bb[0], bb[1] + 0.19, 0.11], [rearHub[0], rearHub[1] + 0.11, 0.11], 0.012, mats.steel, 6));
  bike.add(tubeBetween([bb[0], bb[1] - 0.19, 0.11], [rearHub[0], rearHub[1] - 0.11, 0.11], 0.012, mats.steel, 6));
  const cog = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 6, 22), mats.steel);
  cog.position.set(-0.98, 0.62, 0.11);
  bike.add(cog);

  // Riding legs + webbed feet. The feet sit on the pedals (positions derived from the
  // crank angle each frame) and the legs are solved with a 2-bone IK so the knees
  // always bend forward and the feet stay planted on the pedals at every crank angle.
  const bikeLegs = new THREE.Group();
  bikeLegs.name = 'BikeLegs';
  bike.add(bikeLegs);
  const legRig = [];
  for (const s of [1, -1]) {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.062, 1, 12), mats.beak);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 1, 12), mats.beak);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), mats.beak);
    const foot = new THREE.Group();
    foot.add(ellipsoid(0.17, 0.048, 0.135, mats.beak, 0, 0, 0, 18));
    for (const tz of [-0.075, 0, 0.075]) {
      const toe = ellipsoid(0.1, 0.036, 0.05, mats.beak, 0.11, -0.004, tz, 14);
      toe.rotation.y = tz * 1.4;
      foot.add(toe);
    }
    bikeLegs.add(thigh, shin, knee, foot);
    legRig.push({ sign: s, thigh, shin, knee, foot });
  }

  // ── Extra vehicle rigs ────────────────────────────────────────────────────
  const skiff = new THREE.Group();
  const skiffRingA = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.035, 8, 90), mats.haloGold);
  skiffRingA.rotation.x = Math.PI / 2;
  skiffRingA.position.y = 0.08;
  skiff.add(skiffRingA);
  const skiffRingB = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.025, 8, 80), mats.haloCyan);
  skiffRingB.rotation.x = Math.PI / 2;
  skiffRingB.position.y = 0.12;
  skiff.add(skiffRingB);
  const skiffGlow = glowSprite({ color: '#ffbe5c', size: 4.2, opacity: 0.28 });
  skiffGlow.position.y = 0.06;
  skiffGlow.scale.set(4.6, 1.4, 1);
  skiff.add(skiffGlow);
  rider.add(skiff);

  const quantum = new THREE.Group();
  const qRingA = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.026, 8, 96), mats.haloCyan);
  qRingA.rotation.x = Math.PI / 2 - 0.24;
  qRingA.position.y = 1.3;
  quantum.add(qRingA);
  const qRingB = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.022, 8, 96), mats.haloGold);
  qRingB.rotation.x = Math.PI / 2 + 0.3;
  qRingB.position.y = 1.45;
  quantum.add(qRingB);
  const qRingC = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.018, 8, 96), mats.haloViolet);
  qRingC.rotation.x = Math.PI / 2;
  qRingC.position.y = 1.2;
  quantum.add(qRingC);
  rider.add(quantum);

  const astral = makeBoard(mats, 'astral');
  const surf = makeBoard(mats, 'surf');
  rider.add(astral, surf);

  // ── Pelican ───────────────────────────────────────────────────────────────
  const pelican = new THREE.Group();
  pelican.name = 'Pelican';
  rider.add(pelican);

  const body = ellipsoid(0.66, 0.72, 0.58, mats.white, -0.02, 2.3, 0, 40);
  body.rotation.z = -0.2;
  pelican.add(body);
  const chest = ellipsoid(0.48, 0.55, 0.5, mats.white, 0.26, 2.22, 0, 32);
  chest.rotation.z = -0.12;
  pelican.add(chest);
  const rump = ellipsoid(0.44, 0.45, 0.5, mats.whiteShade, -0.42, 2.12, 0, 28);
  rump.rotation.z = -0.3;
  pelican.add(rump);

  // Tail feathers
  for (const [i, z] of [-0.18, 0, 0.18].entries()) {
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.52, 10), i === 1 ? mats.white : mats.featherTip);
    tail.scale.z = 0.5;
    tail.position.set(-0.86, 2.12 + (i === 1 ? 0.03 : 0), z);
    tail.rotation.z = Math.PI / 2 - 0.28 + (i === 1 ? 0.08 : 0);
    tail.rotation.y = z * 0.9;
    pelican.add(tail);
  }

  // S-neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 2.7, 0),
    new THREE.Vector3(0.48, 2.94, 0),
    new THREE.Vector3(0.32, 3.2, 0),
    new THREE.Vector3(0.4, 3.44, 0),
    new THREE.Vector3(0.47, 3.64, 0),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 44, 0.172, 18, false), mats.white);
  pelican.add(neck);
  // neck fluff collar
  const collar = ellipsoid(0.3, 0.16, 0.27, mats.whiteShade, 0.24, 2.72, 0, 24);
  collar.rotation.z = 0.3;
  pelican.add(collar);

  const head = ellipsoid(0.32, 0.3, 0.3, mats.white, 0.48, 3.69, 0, 36);
  pelican.add(head);
  // crown tuft
  for (const [i, z] of [-0.1, 0, 0.1].entries()) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 8), i === 1 ? mats.white : mats.featherTip);
    tuft.position.set(0.26, 3.9 + (i === 1 ? 0.04 : 0), z);
    tuft.rotation.z = 0.95;
    tuft.rotation.x = z * 1.2;
    pelican.add(tuft);
  }

  // Eyes
  const eyePivots = [];
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 14), mats.eye);
    eye.position.set(0.66, 3.77, s * 0.235);
    pelican.add(eye);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.02, 8, 26), mats.gold);
    ring.position.set(0.655, 3.77, s * 0.258);
    pelican.add(ring);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mats.eyeGlint);
    glint.position.set(0.69, 3.8, s * 0.3);
    pelican.add(glint);
    const lid = ellipsoid(0.11, 0.03, 0.05, mats.white, 0.64, 3.86, s * 0.24, 14);
    pelican.add(lid);
    eyePivots.push(eye);
  }

  // Long upper beak with hooked tip
  const upperBeak = taperedTube([0.7, 3.69, 0], [1.52, 3.47, 0], 0.155, 0.05, mats.beak, 16);
  upperBeak.scale.z = 0.66;
  pelican.add(upperBeak);
  const ridge = tubeBetween([0.72, 3.75, 0], [1.48, 3.53, 0], 0.032, mats.beakTip, 8);
  ridge.scale.z = 0.8;
  pelican.add(ridge);
  const hook = ellipsoid(0.075, 0.105, 0.05, mats.beakTip, 1.56, 3.43, 0, 14);
  hook.rotation.z = -0.35;
  pelican.add(hook);

  // Gular pouch (big sagging throat sac)
  const pouch = ellipsoid(0.5, 0.31, 0.26, mats.pouch, 0.98, 3.37, 0, 32);
  pouch.rotation.z = 0.07;
  pelican.add(pouch);
  const pouchThroat = ellipsoid(0.27, 0.28, 0.23, mats.pouch, 0.76, 3.46, 0, 24);
  pelican.add(pouchThroat);
  const lowerBill = tubeBetween([0.7, 3.54, 0], [1.5, 3.4, 0], 0.045, mats.beak, 10);
  lowerBill.scale.z = 1.6;
  pelican.add(lowerBill);

  // Double crimson scarf
  for (const [i, y] of [2.95, 3.06].entries()) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(i === 0 ? 0.215 : 0.205, 0.062, 12, 30), mats.scarf);
    ring.position.set(0.34 + i * 0.01, y, 0);
    ring.rotation.x = Math.PI / 2;
    ring.rotation.z = 0.16;
    pelican.add(ring);
  }
  const knot = ellipsoid(0.13, 0.11, 0.1, mats.scarf, 0.2, 3.0, 0.1, 18);
  pelican.add(knot);

  // Scarf ribbons (animated vertices)
  const ribbons = [];
  for (const [i, z] of [0.07, -0.05].entries()) {
    const geo = new THREE.PlaneGeometry(0.98, i === 0 ? 0.15 : 0.125, 14, 2);
    geo.translate(-0.49, 0, 0);
    const mat = mats.scarf.clone();
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0.2, 2.99 - i * 0.07, z);
    mesh.rotation.z = 0.1 + i * 0.07;
    mesh.rotation.y = 0.06 - i * 0.12;
    pelican.add(mesh);
    ribbons.push({ mesh, geo, base: geo.attributes.position.array.slice(), phase: i * 1.9, width: i === 0 ? 0.15 : 0.125 });
  }

  // Wings: pivot at shoulders, extend outward in local +Z (folded = hang down, spread = lift)
  const wings = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.1, 2.54, s * 0.43);
    pelican.add(pivot);
    const wing = new THREE.Group();
    pivot.add(wing);
    const arm = ellipsoid(0.52, 0.115, 0.38, mats.white, 0, 0, s * 0.5, 28);
    wing.add(arm);
    const cover = ellipsoid(0.4, 0.1, 0.3, mats.whiteShade, -0.02, -0.02, s * 0.42, 24);
    wing.add(cover);
    // Primary feathers fan
    for (let i = 0; i < 5; i++) {
      const fx = -0.3 + i * 0.15;
      const f = ellipsoid(0.115, 0.055, 0.36, i < 3 ? mats.white : mats.featherTip, fx, 0.01 - i * 0.012, s * 0.94, 18);
      f.rotation.y = s * (0.08 + i * 0.09 - 0.2);
      f.rotation.x = s * 0.04;
      wing.add(f);
    }
    // Tip feathers
    for (let i = 0; i < 3; i++) {
      const t = ellipsoid(0.075, 0.04, 0.26, mats.featherTip, 0.2 + i * 0.08, -0.01, s * 1.22, 16);
      t.rotation.y = s * (0.16 + i * 0.12);
      wing.add(t);
    }
    wings.push({ pivot, wing, sign: s });
  }

  // Standing legs + webbed feet (for boards / surfboard)
  const standRig = new THREE.Group();
  for (const s of [1, -1]) {
    const hip = [0.02, 1.68, s * 0.22];
    const knee = [0.1, 1.24, s * 0.25];
    const ankle = [0.06, 0.84, s * 0.24];
    standRig.add(tubeBetween(hip, knee, 0.058, mats.beak, 10));
    standRig.add(tubeBetween(knee, ankle, 0.05, mats.beak, 10));
    const kneeBall = ellipsoid(0.07, 0.07, 0.07, mats.beak, knee[0], knee[1], knee[2], 14);
    standRig.add(kneeBall);
    const foot = ellipsoid(0.2, 0.05, 0.15, mats.beak, 0.14, 0.76, s * 0.25, 18);
    foot.rotation.y = s * 0.14;
    standRig.add(foot);
  }
  pelican.add(standRig);

  // Lights travelling with the hero (keeps the character readable in every chapter)
  const keyLight = new THREE.PointLight(0xffe2b8, 7.5, 14, 1.8);
  keyLight.position.set(1.7, 4.2, 2.8);
  rider.add(keyLight);
  const rimLight = new THREE.PointLight(0x7fd8ff, 5.0, 12, 1.8);
  rimLight.position.set(-2.2, 3.2, -2.4);
  rider.add(rimLight);
  const frontFill = new THREE.PointLight(0xfff0d0, 2.8, 8, 1.9);
  frontFill.position.set(0.5, 2.6, 1.8);
  rider.add(frontFill);

  rider.userData = {
    pose: 'bicycle',
    mats,
    bike,
    skiff,
    quantum,
    astral,
    surf,
    pelican,
    rearWheel,
    frontWheel,
    crank,
    bikeLegs,
    bikeFeet: bikeLegs,
    legRig,
    standRig,
    ribbons,
    wings,
    lampGlow,
    skiffRingA,
    skiffRingB,
    qRingA,
    qRingB,
    qRingC,
    keyLight,
    rimLight,
    frontFill,
    astralGlows: astral.userData.thrusterGlows || [],
    wingSpread: 0,
    eyePivots,
  };

  setPelicanPose(rider, pose);
  updatePelicanRider(rider, 0, { pose });
  return rider;
}

export function setPelicanPose(rider, pose) {
  const u = rider.userData;
  if (!u) return;
  u.pose = pose;
  const isBike = pose === 'bicycle' || pose === 'singularity-skiff' || pose === 'quantum-glider';
  u.bike.visible = isBike;
  u.skiff.visible = pose === 'singularity-skiff';
  u.quantum.visible = pose === 'quantum-glider';
  u.astral.visible = pose === 'astral-starboard';
  u.surf.visible = pose === 'surfboard';
  u.bikeLegs.visible = isBike;
  u.standRig.visible = !isBike;
  if (!isBike) {
    // Stand slightly taller on the board.
    u.pelican.position.y = 0.0;
  } else {
    u.pelican.position.y = 0.0;
  }
  u.wingSpread = pose === 'surfboard' ? 1.0 : pose === 'astral-starboard' ? 0.5 : 0.0;
}

/**
 * Deterministic per-frame rider pose.
 * opts: { pose, t, speed, wheelAngle, crankAngle, bank, wingSpread, flutter, pedal }
 */
export function updatePelicanRider(rider, t, opts = {}) {
  const u = rider.userData;
  if (!u) return;
  const pose = opts.pose || u.pose || 'bicycle';
  if (pose !== u.pose) setPelicanPose(rider, pose);
  const speed = opts.speed ?? 1;
  const isBike = pose === 'bicycle' || pose === 'singularity-skiff' || pose === 'quantum-glider';
  const wheelAngle = opts.wheelAngle ?? -t * 6.4 * speed;
  const crankAngle = opts.crankAngle ?? -t * 4.3 * speed;

  u.rearWheel.rotation.z = wheelAngle;
  u.frontWheel.rotation.z = wheelAngle;
  u.crank.rotation.z = isBike ? crankAngle : 0;

  // Subtle body bob and scarf flutter.
  const bob = Math.sin(t * 7.2) * 0.012 * (opts.bob ?? 1) * clamp(speed, 0.2, 1.5);
  u.pelican.position.y = bob;
  u.pelican.rotation.z = opts.lean ?? 0;
  if (isBike && u.legRig) poseBikeLegs(u, u.crank.rotation.z, bob, u.pelican.rotation.z);

  // Wings: folded → spread
  const spreadTarget = opts.wingSpread ?? u.wingSpread ?? 0;
  const sp = clamp(spreadTarget);
  const flap = sp > 0.15 ? Math.sin(t * (pose === 'surfboard' ? 2.3 : 3.4)) * 0.08 * sp : 0;
  for (const w of u.wings) {
    const s = w.sign;
    const folded = s * 1.12;
    const spread = s * -0.42;
    w.pivot.rotation.x = lerp(folded, spread, sp) + s * flap;
    w.pivot.rotation.z = lerp(-0.06, -0.2, sp);
    w.pivot.rotation.y = s * lerp(-0.95, 0.18, sp);
  }

  // Scarf ribbons: travelling wave along trailing axis.
  for (const r of u.ribbons) {
    const pos = r.geo.attributes.position;
    const base = r.base;
    const amp = 0.035 + 0.075 * clamp(speed, 0.15, 1.6);
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      const d = Math.abs(bx);
      const waveY = Math.sin(bx * 7.5 + t * 9.2 + r.phase) * amp * (0.25 + d * 1.2);
      const waveZ = Math.cos(bx * 5.2 + t * 7.1 + r.phase * 1.4) * amp * 0.9 * (0.2 + d);
      const droop = -d * d * 0.16;
      pos.setXYZ(i, bx, by + waveY + droop, bz + waveZ + (by / r.width) * 0.35 * Math.sin(t * 8.0 + bx * 6.0 + r.phase));
    }
    pos.needsUpdate = true;
    r.geo.computeVertexNormals();
  }

  // Lamp / thruster pulse.
  if (u.lampGlow) {
    const p = 0.72 + 0.14 * Math.sin(t * 6.0);
    u.lampGlow.material.opacity = p;
    u.lampGlow.scale.setScalar(1.25 + 0.12 * Math.sin(t * 5.0));
  }
  for (let i = 0; i < u.astralGlows.length; i++) {
    const gl = u.astralGlows[i];
    gl.material.opacity = 0.65 + 0.25 * Math.sin(t * 11 + i * 1.7);
    gl.scale.setScalar(0.65 + 0.2 * Math.sin(t * 9 + i));
  }

  // Halo rings
  if (u.skiff.visible) {
    u.skiffRingA.rotation.z = t * 0.7;
    u.skiffRingB.rotation.z = -t * 1.1;
  }
  if (u.quantum.visible) {
    u.qRingA.rotation.z = t * 0.9;
    u.qRingB.rotation.z = -t * 0.7;
    u.qRingC.rotation.z = t * 0.45;
  }

  // Blink: tiny deterministic eye squint every ~4.3 s
  const blink = Math.sin(t * 1.46) > 0.985 ? 0.35 : 1;
  for (const eye of u.eyePivots) eye.scale.y = blink;
}
