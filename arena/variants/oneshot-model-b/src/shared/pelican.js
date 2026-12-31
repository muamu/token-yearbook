import * as THREE from 'three';

const TAU = Math.PI * 2;
const C = {
  feather: '#f5f2e9', featherShade: '#d9e5e9', featherTip: '#b9ccd5',
  red: '#b91f2d', redLight: '#e33b42', tyre: '#171d29', cream: '#efe2c2',
  gold: '#d6a84b', brass: '#c8953e', beak: '#f2a52e', pouch: '#f5c04f',
  eye: '#24160f', scarf: '#d92536', leather: '#542c28', navy: '#13243c',
  cyan: '#59e3ff', violet: '#b48bff', emerald: '#2cf2c9',
};

const geoms = {
  sphere: new THREE.SphereGeometry(1, 28, 20),
  smallSphere: new THREE.SphereGeometry(1, 16, 12),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
};
const mat = (color, roughness = 0.48, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function mesh(geometry, material, parent, position = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function ellipsoid(parent, material, position, scale) {
  return mesh(geoms.sphere, material, parent, position, scale);
}

function rod(parent, material, a, b, radius = 0.025, radius2 = radius) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const delta = end.clone().sub(start);
  const m = mesh(new THREE.CylinderGeometry(radius2, radius, delta.length(), 10), material, parent);
  m.position.copy(start).add(end).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return m;
}

function tube(parent, material, points, radius = 0.025, segments = 32) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material, parent);
}

function torus(parent, material, radius, thickness, position, rotation = [0, 0, 0], arc = TAU) {
  const m = mesh(new THREE.TorusGeometry(radius, thickness, 10, 48, arc), material, parent, position);
  m.rotation.set(...rotation);
  return m;
}

function makeMaterials() {
  return {
    white: mat(C.feather, 0.68), shade: mat(C.featherShade, 0.72), tip: mat(C.featherTip, 0.7),
    red: mat(C.red, 0.28, 0.55), redLight: mat(C.redLight, 0.25, 0.45),
    tyre: mat(C.tyre, 0.82), cream: mat(C.cream, 0.65), chrome: mat('#c8d3d7', 0.2, 0.88),
    brass: mat(C.brass, 0.24, 0.8), gold: mat(C.gold, 0.24, 0.78), darkGold: mat('#715129', 0.35, 0.72),
    beak: mat(C.beak, 0.4), pouch: mat(C.pouch, 0.58), eye: mat(C.eye, 0.15),
    scarf: mat(C.scarf, 0.62), leather: mat(C.leather, 0.75), navy: mat(C.navy, 0.34, 0.5),
    cyan: new THREE.MeshStandardMaterial({ color: C.cyan, emissive: C.cyan, emissiveIntensity: 0.8, roughness: 0.3 }),
    violet: new THREE.MeshStandardMaterial({ color: C.violet, emissive: C.violet, emissiveIntensity: 0.65, roughness: 0.3 }),
    emerald: new THREE.MeshStandardMaterial({ color: C.emerald, emissive: C.emerald, emissiveIntensity: 0.5, roughness: 0.3 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fff0b5', emissive: '#ffd47a', emissiveIntensity: 1.4, roughness: 0.18 }),
  };
}

function makeWheel(M, x) {
  const wheel = new THREE.Group();
  wheel.name = x > 0 ? 'wheelFront' : 'wheelRear';
  wheel.position.set(x, 0.64, 0);
  torus(wheel, M.tyre, 0.565, 0.062, [0, 0, 0]);
  torus(wheel, M.cream, 0.552, 0.037, [0, 0, 0.049]);
  torus(wheel, M.cream, 0.552, 0.037, [0, 0, -0.049]);
  torus(wheel, M.chrome, 0.515, 0.015, [0, 0, 0]);
  // 28 individually modelled, laced spokes.
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * TAU;
    const b = a + (i % 2 ? 0.24 : -0.24);
    rod(wheel, M.chrome,
      [Math.cos(b) * 0.07, Math.sin(b) * 0.07, i % 2 ? 0.035 : -0.035],
      [Math.cos(a) * 0.512, Math.sin(a) * 0.512, 0], 0.0055);
  }
  const hub = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.19, 16), M.brass, wheel);
  hub.rotation.x = Math.PI / 2;
  ellipsoid(wheel, M.chrome, [0, 0, 0.108], [0.045, 0.045, 0.023]);
  ellipsoid(wheel, M.chrome, [0, 0, -0.108], [0.045, 0.045, 0.023]);
  return wheel;
}

function makeBicycle(M) {
  const bike = new THREE.Group();
  bike.name = 'rivieraBicycle';
  bike.add(makeWheel(M, -0.84), makeWheel(M, 0.88));
  const rear = [-0.84, 0.64, 0], front = [0.88, 0.64, 0];
  const crank = [-0.12, 0.63, 0], seat = [-0.39, 1.44, 0], head = [0.58, 1.48, 0];
  for (const z of [-0.065, 0.065]) {
    rod(bike, M.red, [seat[0], seat[1], z], [rear[0], rear[1], z], 0.026);
    rod(bike, M.red, [seat[0], seat[1], z], [head[0], head[1], z], 0.031);
    rod(bike, M.red, [head[0], head[1], z], [crank[0], crank[1], z], 0.032);
    rod(bike, M.red, [crank[0], crank[1], z], [rear[0], rear[1], z], 0.026);
    rod(bike, M.red, [head[0], head[1], z], [front[0], front[1], z], 0.029);
  }
  rod(bike, M.chrome, [-0.4, 1.44, 0], [-0.43, 1.62, 0], 0.024);
  // Cream Riviera twin pinstripes.
  for (const z of [-0.094, 0.094]) {
    rod(bike, M.cream, [-0.38, 1.44, z], [0.57, 1.48, z], 0.006);
    rod(bike, M.cream, [0.57, 1.48, z], [0.9, 0.65, z], 0.006);
  }
  // Fenders follow the wheel arc, stopping before the lowest point.
  for (const x of [-0.84, 0.88]) {
    const fender = torus(bike, M.red, 0.653, 0.043, [x, 0.64, 0], [0, 0, -0.12], Math.PI * 1.12);
    fender.scale.z = 1.7;
    for (const a of [0.32, 2.72]) {
      rod(bike, M.chrome, [x, 0.64, 0.07], [x + Math.cos(a) * 0.64, 0.64 + Math.sin(a) * 0.64, 0.07], 0.009);
    }
  }
  // Chain ring, chain and crank arms.
  const chainRing = torus(bike, M.brass, 0.17, 0.018, [-0.12, 0.63, 0.115]);
  chainRing.name = 'chainRing';
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    rod(bike, M.brass, [-0.12, 0.63, 0.115], [-0.12 + Math.cos(a) * 0.15, 0.63 + Math.sin(a) * 0.15, 0.115], 0.01);
  }
  tube(bike, M.darkGold, [[-0.84, 0.72, 0.13], [-0.5, 0.8, 0.13], [-0.12, 0.79, 0.13], [-0.12, 0.46, 0.13], [-0.84, 0.56, 0.13], [-0.84, 0.72, 0.13]], 0.009, 40);
  const crankGroup = new THREE.Group();
  crankGroup.name = 'crank';
  crankGroup.position.set(-0.12, 0.63, 0);
  bike.add(crankGroup);
  rod(crankGroup, M.chrome, [0, 0, 0.13], [0.16, -0.09, 0.13], 0.018);
  rod(crankGroup, M.chrome, [0, 0, -0.13], [-0.16, 0.09, -0.13], 0.018);
  mesh(new THREE.BoxGeometry(0.14, 0.04, 0.11), M.leather, crankGroup, [0.18, -0.09, 0.17]);
  mesh(new THREE.BoxGeometry(0.14, 0.04, 0.11), M.leather, crankGroup, [-0.18, 0.09, -0.17]);
  // Sprung leather saddle.
  const saddle = new THREE.Group();
  saddle.name = 'saddle';
  saddle.position.set(-0.43, 1.66, 0);
  bike.add(saddle);
  ellipsoid(saddle, M.leather, [0, 0, 0], [0.24, 0.065, 0.15]);
  ellipsoid(saddle, M.leather, [0.22, -0.01, 0], [0.17, 0.05, 0.075]);
  for (const z of [-0.09, 0.09]) {
    const springPts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      springPts.push([-0.13 + Math.cos(t * TAU * 4) * 0.034, -0.06 - t * 0.12, z + Math.sin(t * TAU * 4) * 0.034]);
    }
    tube(saddle, M.chrome, springPts, 0.008, 40);
  }
  // Swept handlebar, grips, bell and headlamp.
  tube(bike, M.chrome, [[0.58, 1.48, 0], [0.54, 1.76, 0], [0.62, 1.91, 0.28], [0.75, 1.92, 0.39]], 0.026);
  tube(bike, M.chrome, [[0.58, 1.48, 0], [0.54, 1.76, 0], [0.62, 1.91, -0.28], [0.75, 1.92, -0.39]], 0.026);
  rod(bike, M.leather, [0.62, 1.92, 0.29], [0.78, 1.92, 0.43], 0.034);
  rod(bike, M.leather, [0.62, 1.92, -0.29], [0.78, 1.92, -0.43], 0.034);
  ellipsoid(bike, M.brass, [0.62, 1.98, 0.23], [0.09, 0.052, 0.09]);
  rod(bike, M.brass, [0.62, 1.94, 0.23], [0.68, 1.9, 0.27], 0.013);
  rod(bike, M.chrome, [0.72, 1.45, 0], [0.92, 1.53, 0], 0.021);
  const lamp = mesh(new THREE.CylinderGeometry(0.105, 0.085, 0.14, 20), M.brass, bike, [0.99, 1.56, 0]);
  lamp.rotation.z = -Math.PI / 2;
  const lens = mesh(new THREE.CircleGeometry(0.093, 24), M.lamp, bike, [1.065, 1.56, 0]);
  lens.rotation.y = Math.PI / 2;
  return bike;
}

function makeWing(M, side) {
  const wing = new THREE.Group();
  wing.name = side > 0 ? 'wingL' : 'wingR';
  wing.position.set(-0.15, 1.88, side * 0.27);
  const base = ellipsoid(wing, M.white, [-0.18, -0.15, side * 0.13], [0.48, 0.24, 0.13]);
  base.rotation.z = -0.28;
  for (let i = 0; i < 6; i++) {
    const f = ellipsoid(wing, i > 3 ? M.shade : M.white,
      [-0.48 - i * 0.055, -0.28 - i * 0.036, side * (0.13 + i * 0.017)],
      [0.28 - i * 0.016, 0.075, 0.045]);
    f.rotation.z = -0.36 - i * 0.04;
  }
  return wing;
}

function makeScarf(M) {
  const scarf = new THREE.Group();
  scarf.name = 'scarf';
  scarf.position.set(0.24, 2.44, 0);
  const collar = torus(scarf, M.scarf, 0.215, 0.068, [0, 0, 0], [Math.PI / 2, 0, 0]);
  collar.scale.set(1, 1, 0.85);
  const stripes = new THREE.Group();
  stripes.name = 'scarfStripes';
  scarf.add(stripes);
  for (const z of [-0.215, 0.215]) {
    const band = torus(stripes, M.cream, 0.218, 0.013, [0, -0.012, z], [0, Math.PI / 2, 0]);
    band.scale.y = 0.92;
  }
  // Two cloth ribbons with skinned-like CPU vertices, updated without allocations.
  const tails = [];
  for (const side of [-1, 1]) {
    const positions = new Float32Array(13 * 2 * 3);
    const indices = [];
    for (let i = 0; i < 12; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(indices);
    const ribbonMaterial = M.scarf.clone();
    ribbonMaterial.side = THREE.DoubleSide;
    const tail = mesh(geometry, ribbonMaterial, scarf, [-0.05, -0.03, side * 0.14]);
    tail.name = side > 0 ? 'scarfTailL' : 'scarfTailR';
    tails.push({ mesh: tail, side, positions });
  }
  scarf.userData.tails = tails;
  return scarf;
}

function makePelican(M) {
  const bird = new THREE.Group();
  bird.name = 'pelican';
  const body = new THREE.Group();
  body.name = 'bodyRig';
  bird.add(body);
  ellipsoid(body, M.white, [-0.2, 1.78, 0], [0.64, 0.53, 0.43]);
  ellipsoid(body, M.white, [0.17, 1.77, 0], [0.43, 0.47, 0.39]);
  ellipsoid(body, M.shade, [-0.54, 1.62, 0], [0.3, 0.26, 0.34]);
  // Tail feathers.
  for (let i = -2; i <= 2; i++) {
    const feather = ellipsoid(body, i % 2 ? M.shade : M.white, [-0.79, 1.63 + Math.abs(i) * 0.025, i * 0.085], [0.32, 0.075, 0.06]);
    feather.rotation.z = 0.28;
    feather.rotation.y = -i * 0.12;
  }
  tube(body, M.white, [[0.08, 1.9, 0], [0.3, 2.1, 0], [0.18, 2.34, 0], [0.27, 2.58, 0], [0.48, 2.69, 0]], 0.19, 40);
  ellipsoid(body, M.white, [0.48, 2.69, 0], [0.33, 0.31, 0.28]);
  // Small crest.
  for (let i = 0; i < 3; i++) {
    const crest = ellipsoid(body, M.white, [0.35 - i * 0.06, 2.95 - i * 0.035, 0], [0.07, 0.16 - i * 0.025, 0.045]);
    crest.rotation.z = 0.55 + i * 0.13;
  }
  // Upper bill is a tapered, flattened cone plus a hooked tip.
  const bill = mesh(new THREE.ConeGeometry(0.155, 0.96, 24), M.beak, body, [0.98, 2.61, 0], [1, 1, 0.64]);
  bill.rotation.z = -Math.PI / 2;
  bill.rotation.y = -0.03;
  tube(body, M.beak, [[1.4, 2.63, 0], [1.5, 2.57, 0], [1.47, 2.46, 0], [1.4, 2.43, 0]], 0.055, 16);
  rod(body, M.darkGold, [0.68, 2.59, 0.094], [1.4, 2.59, 0.055], 0.008);
  rod(body, M.darkGold, [0.68, 2.59, -0.094], [1.4, 2.59, -0.055], 0.008);
  // Flexible throat pouch.
  ellipsoid(body, M.pouch, [0.97, 2.4, 0], [0.46, 0.23, 0.16]);
  tube(body, M.brass, [[0.62, 2.44, 0.12], [0.96, 2.31, 0.15], [1.33, 2.45, 0.08]], 0.009, 20);
  tube(body, M.brass, [[0.62, 2.44, -0.12], [0.96, 2.31, -0.15], [1.33, 2.45, -0.08]], 0.009, 20);
  // Eyes: gold orbital ring, dark brown iris, tiny catchlights.
  for (const side of [-1, 1]) {
    const z = side * 0.255;
    torus(body, M.gold, 0.081, 0.017, [0.57, 2.77, z]);
    ellipsoid(body, M.eye, [0.575, 2.77, z + side * 0.008], [0.066, 0.069, 0.034]);
    ellipsoid(body, M.white, [0.596, 2.797, z + side * 0.038], [0.019, 0.021, 0.01]);
    // Cheek blush.
    ellipsoid(body, mat('#efb8a4', 0.8), [0.54, 2.62, side * 0.266], [0.075, 0.04, 0.012]);
  }
  const wingL = makeWing(M, 1);
  const wingR = makeWing(M, -1);
  body.add(wingL, wingR);
  const scarf = makeScarf(M);
  body.add(scarf);
  // Legs straddle the saddle; feet rest on the pedals.
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.name = side > 0 ? 'legL' : 'legR';
    body.add(leg);
    tube(leg, M.beak, [[-0.23, 1.49, side * 0.22], [-0.02, 1.17, side * 0.28], [-0.05, 0.87, side * 0.3]], 0.043, 16);
    const foot = ellipsoid(leg, M.beak, [0.05, 0.83, side * 0.3], [0.18, 0.045, 0.095]);
    foot.rotation.z = -0.15;
    legs.push(leg);
  }
  bird.userData.bodyRig = body;
  bird.userData.wings = [wingL, wingR];
  bird.userData.scarf = scarf;
  bird.userData.legs = legs;
  return bird;
}

function makeSkiff(M) {
  const skiff = new THREE.Group();
  skiff.name = 'singularitySkiff';
  // A bronze anti-gravity crescent surrounding a miniature accretion ring.
  const hull = mesh(new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.navy, skiff, [-0.04, 0.55, 0], [1.12, 0.22, 0.46]);
  hull.rotation.z = Math.PI;
  torus(skiff, M.brass, 0.87, 0.055, [-0.02, 0.59, 0], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    tube(skiff, M.brass, [[-0.9, 0.58, side * 0.32], [-0.5, 0.86, side * 0.46], [0.4, 0.9, side * 0.42], [0.86, 0.64, side * 0.22]], 0.035);
  }
  const ring = torus(skiff, M.cyan, 0.43, 0.018, [0.25, 0.84, 0], [0.3, 0.7, 0]);
  ring.name = 'skiffRing';
  torus(skiff, M.brass, 0.53, 0.012, [0.25, 0.84, 0], [-0.5, -0.2, 0.4]);
  for (const side of [-1, 1]) {
    const thruster = mesh(new THREE.ConeGeometry(0.12, 0.38, 16), M.cyan, skiff, [-0.83, 0.57, side * 0.27]);
    thruster.rotation.z = Math.PI / 2;
  }
  return skiff;
}

function makeStarboard(M) {
  const board = new THREE.Group();
  board.name = 'astralStarboard';
  ellipsoid(board, M.navy, [0, 0.54, 0], [1.25, 0.12, 0.38]);
  tube(board, M.gold, [[-1.13, 0.56, 0], [-0.65, 0.6, 0.3], [0.6, 0.6, 0.3], [1.14, 0.56, 0], [0.6, 0.6, -0.3], [-0.65, 0.6, -0.3], [-1.13, 0.56, 0]], 0.035, 48);
  rod(board, M.brass, [-0.1, 0.58, 0], [-0.1, 2.0, 0], 0.026);
  const sail = new THREE.Group();
  sail.name = 'starboardSail';
  sail.position.set(-0.1, 1.94, 0);
  board.add(sail);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.quadraticCurveTo(0.85, -0.2, 1.04, -1.26);
  sailShape.quadraticCurveTo(0.35, -0.92, 0, 0);
  const sailMat = new THREE.MeshStandardMaterial({ color: '#e8d9ae', emissive: '#7b5b22', emissiveIntensity: 0.22, side: THREE.DoubleSide, roughness: 0.68 });
  mesh(new THREE.ShapeGeometry(sailShape, 20), sailMat, sail);
  tube(sail, M.gold, [[0, 0, 0], [0.52, -0.38, 0], [1.04, -1.26, 0]], 0.018);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    ellipsoid(board, i % 2 ? M.cyan : M.violet, [-0.8 + i * 0.35, 0.69, Math.sin(a) * 0.29], [0.055, 0.04, 0.055]);
  }
  return board;
}

function makeSurfboard(M) {
  const board = new THREE.Group();
  board.name = 'surfboardVehicle';
  ellipsoid(board, mat('#167e91', 0.3), [0, 0.36, 0], [1.4, 0.085, 0.42]);
  tube(board, M.cream, [[-1.25, 0.39, 0], [-0.8, 0.43, 0.29], [0.55, 0.43, 0.3], [1.28, 0.39, 0], [0.55, 0.43, -0.3], [-0.8, 0.43, -0.29], [-1.25, 0.39, 0]], 0.022, 48);
  const stripe = mesh(new THREE.BoxGeometry(1.7, 0.012, 0.07), M.cream, board, [-0.02, 0.438, 0]);
  stripe.rotation.y = -0.03;
  for (const side of [-1, 1]) {
    const fin = mesh(new THREE.ConeGeometry(0.12, 0.3, 3), M.brass, board, [-0.82, 0.22, side * 0.18], [1, 1, 0.35]);
    fin.rotation.z = Math.PI;
  }
  return board;
}

function makeGlider(M) {
  const glider = new THREE.Group();
  glider.name = 'quantumGlider';
  ellipsoid(glider, M.navy, [0, 0.53, 0], [1.05, 0.13, 0.27]);
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0.65, 0);
    shape.lineTo(-0.8, side * 0.92);
    shape.lineTo(-0.5, side * 0.08);
    shape.closePath();
    const wing = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.02, bevelSegments: 2 }), M.red, glider, [0, 0.57, 0]);
    wing.rotation.x = -Math.PI / 2;
    rod(glider, M.cyan, [0.75, 0.57, side * 0.08], [-0.77, 0.57, side * 0.89], 0.017);
    torus(glider, M.brass, 0.23, 0.035, [0.13, 0.58, side * 0.31], [Math.PI / 2, 0, 0]);
    torus(glider, M.cyan, 0.145, 0.012, [0.13, 0.58, side * 0.31], [Math.PI / 2, 0, 0]);
  }
  mesh(new THREE.ConeGeometry(0.15, 0.6, 16), M.cyan, glider, [-1.08, 0.53, 0]).rotation.z = Math.PI / 2;
  return glider;
}

const MODES = new Set(['bicycle', 'singularity-skiff', 'astral-starboard', 'surfboard', 'quantum-glider']);

export function createHero(mode = 'bicycle') {
  const activeMode = MODES.has(mode) ? mode : 'bicycle';
  const M = makeMaterials();
  const hero = new THREE.Group();
  hero.name = 'tokenYearbookPelicanHero';
  const vehicle = new THREE.Group();
  vehicle.name = 'vehicle';
  hero.add(vehicle);
  const bicycle = makeBicycle(M);
  const variants = {
    bicycle,
    'singularity-skiff': makeSkiff(M),
    'astral-starboard': makeStarboard(M),
    surfboard: makeSurfboard(M),
    'quantum-glider': makeGlider(M),
  };
  Object.entries(variants).forEach(([key, group]) => {
    group.visible = key === activeMode;
    vehicle.add(group);
  });
  const pelican = makePelican(M);
  hero.add(pelican);
  const parts = {
    wheelFront: bicycle.getObjectByName('wheelFront'),
    wheelRear: bicycle.getObjectByName('wheelRear'),
    wingL: pelican.userData.wings[0],
    wingR: pelican.userData.wings[1],
    scarf: pelican.userData.scarf,
    vehicle,
  };
  hero.userData.parts = parts;
  hero.userData.vehicles = variants;
  hero.userData.pelican = pelican;
  hero.userData.bodyRig = pelican.userData.bodyRig;
  hero.userData.legs = pelican.userData.legs;
  hero.userData.crank = bicycle.getObjectByName('crank');
  hero.userData.chainRing = bicycle.getObjectByName('chainRing');
  hero.userData.mode = activeMode;
  hero.userData.initial = {
    birdY: pelican.position.y, vehicleY: vehicle.position.y,
    bodyRot: pelican.userData.bodyRig.rotation.z,
  };
  animateHero(hero, 0, activeMode);
  return hero;
}

function updateScarf(scarf, t, speed) {
  for (const { mesh: ribbon, side, positions } of scarf.userData.tails) {
    for (let i = 0; i < 13; i++) {
      const u = i / 12;
      const wave = Math.sin(t * 5.2 - u * 5.8 + side * 0.8) * 0.055 * u;
      const width = (0.075 - u * 0.019) * (1 + Math.sin(t * 3.1 + u * 7) * 0.07);
      const x = -u * (0.68 + speed * 0.008);
      const y = -u * 0.16 + wave - u * u * 0.045;
      const z = side * u * 0.055 + Math.sin(t * 4.2 - u * 4) * 0.025 * u;
      const k = i * 6;
      positions[k] = x; positions[k + 1] = y + width; positions[k + 2] = z;
      positions[k + 3] = x; positions[k + 4] = y - width; positions[k + 5] = z;
    }
    ribbon.geometry.attributes.position.needsUpdate = true;
    ribbon.geometry.computeVertexNormals();
    ribbon.geometry.computeBoundingSphere();
  }
}

export function animateHero(hero, time, mode = hero.userData.mode || 'bicycle', opts = {}) {
  if (!hero?.userData?.parts) return;
  const activeMode = MODES.has(mode) ? mode : 'bicycle';
  const t = Number.isFinite(time) ? time : 0;
  const speed = Number.isFinite(opts.speed) ? opts.speed : 1;
  const motion = Number.isFinite(opts.motion) ? opts.motion : 1;
  const { parts, pelican, bodyRig, vehicles, initial } = hero.userData;
  const vehicle = parts.vehicle;
  hero.userData.mode = activeMode;
  for (const [key, group] of Object.entries(vehicles)) group.visible = key === activeMode;
  const cycling = activeMode === 'bicycle';
  const spin = t * 4.4 * speed;
  if (parts.wheelFront) parts.wheelFront.rotation.z = -spin;
  if (parts.wheelRear) parts.wheelRear.rotation.z = -spin;
  if (hero.userData.crank) hero.userData.crank.rotation.z = -spin * 0.37;
  if (hero.userData.chainRing) hero.userData.chainRing.rotation.z = -spin * 0.37;
  const bob = cycling ? Math.sin(t * 8.8 * speed) * 0.024 * motion : Math.sin(t * 2.3) * 0.075 * motion;
  const floatY = cycling ? 0 : Math.sin(t * 1.8 + 0.5) * 0.1 * motion;
  pelican.position.y = initial.birdY + bob + floatY;
  bodyRig.rotation.z = initial.bodyRot + (cycling ? Math.sin(t * 4.4 * speed) * 0.018 : Math.sin(t * 1.5) * 0.035) * motion;
  vehicle.position.y = initial.vehicleY + floatY;
  vehicle.rotation.x = cycling ? 0 : Math.sin(t * 1.3) * 0.025 * motion;
  vehicle.rotation.z = cycling ? 0 : Math.sin(t * 1.8 + 0.4) * 0.035 * motion;
  const [wingL, wingR] = pelican.userData.wings;
  if (activeMode === 'surfboard') {
    const flap = Math.sin(t * 3.4) * 0.13 * motion;
    wingL.rotation.x = 0.82 + flap;
    wingR.rotation.x = -0.82 + flap;
    wingL.rotation.y = -0.2;
    wingR.rotation.y = 0.2;
    wingL.rotation.z = -0.32;
    wingR.rotation.z = -0.32;
  } else if (activeMode === 'astral-starboard') {
    wingL.rotation.x = 0.52 + Math.sin(t * 2.2) * 0.06 * motion;
    wingR.rotation.x = -0.52 - Math.sin(t * 2.2) * 0.06 * motion;
    wingL.rotation.y = -0.1; wingR.rotation.y = 0.1;
    wingL.rotation.z = -0.18; wingR.rotation.z = -0.18;
  } else {
    wingL.rotation.x = 0.12 + Math.sin(t * 2.6) * 0.035 * motion;
    wingR.rotation.x = -0.12 - Math.sin(t * 2.6) * 0.035 * motion;
    wingL.rotation.y = 0; wingR.rotation.y = 0;
    wingL.rotation.z = -0.05; wingR.rotation.z = -0.05;
  }
  updateScarf(parts.scarf, t, speed);
  const skiffRing = vehicles['singularity-skiff'].getObjectByName('skiffRing');
  if (skiffRing) skiffRing.rotation.y = t * 0.9;
  const sail = vehicles['astral-starboard'].getObjectByName('starboardSail');
  if (sail) sail.rotation.y = Math.sin(t * 1.7) * 0.12 * motion;
  // Subtle pedal-linked leg motion, bounded to avoid detached feet.
  for (let i = 0; i < hero.userData.legs.length; i++) {
    hero.userData.legs[i].rotation.z = cycling ? Math.sin(t * 4.4 * speed + i * Math.PI) * 0.08 * motion : -0.18 + Math.sin(t * 2.3 + i) * 0.035 * motion;
  }
  return hero;
}
