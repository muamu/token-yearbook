import * as THREE from 'three';
import { createHero, animateHero } from '../shared/pelican.js';
import { createLabel3D, setLabelText } from '../shared/label3d.js';
import { clamp, lerp, smooth, easeOut, pulse, mulberry32 } from '../shared/utils.js';

const TAU = Math.PI * 2;

function addLine(group, points, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
  const material = new THREE.LineBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geometry, material);
  group.add(line);
  return line;
}

function makeBlueprint() {
  const group = new THREE.Group();
  const cyan = '#59e3ff';
  const gold = '#ffbe5c';
  const segments = [];
  const circle = (cx, cy, r, count = 64) => {
    const pts = [];
    for (let i = 0; i <= count; i++) {
      const a = i / count * TAU;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]);
    }
    segments.push(pts);
  };
  const path = (pts) => segments.push(pts);

  circle(-2.15, 0.92, 1.02);
  circle(2.35, 0.92, 1.02);
  path([[-2.15, 0.92, 0], [-0.75, 2.15, 0], [0.75, 0.92, 0], [-2.15, 0.92, 0]]);
  path([[-0.75, 2.15, 0], [1.45, 2.05, 0], [0.75, 0.92, 0]]);
  path([[1.45, 2.05, 0], [2.35, 0.92, 0]]);
  path([[1.35, 2.55, 0], [1.85, 2.55, 0]]);
  path([[-0.95, 2.4, 0], [-0.25, 2.4, 0]]);
  path([[-0.6, 1.75, 0], [-0.25, 2.8, 0], [0.15, 3.0, 0], [0.55, 2.78, 0]]);
  path([[0.0, 3.25, 0], [0.5, 3.55, 0], [0.95, 3.3, 0], [0.65, 3.02, 0]]);
  path([[0.62, 3.06, 0], [1.95, 2.88, 0], [1.0, 2.58, 0], [0.45, 2.72, 0]]);
  path([[-0.6, 1.75, 0], [-1.25, 1.1, 0], [-0.55, 0.35, 0], [0.25, 1.25, 0], [-0.6, 1.75, 0]]);
  path([[-0.95, 2.25, 0], [-1.7, 2.55, 0], [-2.1, 2.25, 0]]);
  path([[0.0, 2.95, 0], [0.22, 2.98, 0]]);
  path([[-1.75, 0.0, 0], [1.95, 0.0, 0]]);

  for (let i = 0; i < segments.length; i++) {
    const line = addLine(group, segments[i], i > 9 ? gold : cyan, 0.82);
    line.userData.count = line.geometry.attributes.position.count;
    line.geometry.setDrawRange(0, 0);
  }
  return group;
}

function makeScanPlane() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      void main() {
        float scanA = (vUv.y - 0.5) * 18.0;
        float core = exp(-scanA * scanA);
        float grid = step(0.94, fract(vUv.x * 34.0)) * 0.18 + step(0.96, fract(vUv.y * 22.0)) * 0.12;
        vec3 col = mix(vec3(0.15, 0.8, 1.0), vec3(1.0, 0.75, 0.35), vUv.y);
        gl_FragColor = vec4(col, (core * 0.75 + grid) * uOpacity);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), material);
  mesh.position.set(0, 2.0, 0.45);
  return mesh;
}

function makeArch() {
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: '#ffbe5c', emissive: '#b76816', emissiveIntensity: 1.6,
    metalness: 0.78, roughness: 0.24,
  });
  const trim = new THREE.MeshBasicMaterial({
    color: '#ffe29a', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending,
  });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(5.7, 0.16, 12, 96, Math.PI), gold);
  arch.position.y = 0.25;
  group.add(arch);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(5.95, 0.035, 8, 96, Math.PI), trim);
  halo.position.set(0, 0.25, 0.05);
  group.add(halo);
  for (const x of [-5.7, 5.7]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.3, 12), gold);
    leg.position.set(x, 0.1, 0);
    group.add(leg);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.12, 20), gold);
    base.position.set(x, -0.02, 0);
    group.add(base);
  }
  return group;
}

function makeBurst(color, seed, count = 240) {
  const rnd = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
      uProgress: { value: 0 },
    },
    vertexShader: `
      attribute float aSize;
      varying float vFade;
      uniform float uProgress;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFade = (1.0 - uProgress) * smoothstep(0.0, 0.12, uProgress);
        gl_PointSize = aSize * (190.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vFade;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5) discard;
        float core = exp(-d * d * 22.0);
        gl_FragColor = vec4(uColor + core * 0.45, core * vFade * uOpacity);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.userData.velocities = velocities;
  points.userData.seeds = Array.from({ length: count }, () => [rnd(), rnd(), rnd(), rnd()]);
  return points;
}

function setBurst(points, origin, progress, mode = 'burst', strength = 1) {
  const pos = points.geometry.attributes.position;
  const vel = points.userData.velocities;
  const seeds = points.userData.seeds;
  const p = clamp(progress);
  for (let i = 0; i < pos.count; i++) {
    const s = seeds[i];
    const theta = s[0] * TAU;
    const phi = Math.acos(2 * s[1] - 1);
    let dx = Math.sin(phi) * Math.cos(theta);
    let dy = Math.cos(phi);
    let dz = Math.sin(phi) * Math.sin(theta);
    if (mode === 'pov') {
      dx *= 0.42;
      dy *= 0.55;
      dz = Math.abs(dz) * 2.4 + 0.8;
    } else if (mode === 'implode') {
      dx = -dx; dy = -dy; dz = -dz;
    }
    const travel = mode === 'implode' ? (1 - p) * 8.5 : easeOut(p) * (3.5 + s[3] * 5.5) * strength;
    const swirl = mode === 'implode' ? p * 4.5 : p * 1.8;
    const cs = Math.cos(swirl), sn = Math.sin(swirl);
    pos.setXYZ(
      i,
      origin.x + (dx * cs - dz * sn) * travel,
      origin.y + dy * travel * 0.72 + (mode === 'burst' ? -p * p * 1.4 : 0),
      origin.z + (dx * sn + dz * cs) * travel,
    );
    vel[i * 3] = dx; vel[i * 3 + 1] = dy; vel[i * 3 + 2] = dz;
  }
  pos.needsUpdate = true;
  points.material.uniforms.uProgress.value = p;
  points.material.uniforms.uOpacity.value = p > 0 && p < 1 ? 1 : 0;
}

function makePhotonRing() {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: i < 2 ? '#ffbe5c' : '#59e3ff',
      transparent: true, opacity: 0.8 - i * 0.11,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2 + i * 0.17, 0.025 + i * 0.006, 8, 128), material);
    ring.rotation.z = i * 0.4;
    group.add(ring);
  }
  const rnd = mulberry32(7719);
  const count = 360;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rnd() * TAU;
    const r = 1.1 + rnd() * 2.0;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.sin(a) * r;
    positions[i * 3 + 2] = (rnd() - 0.5) * 0.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: '#ffe29a', size: 0.045, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  group.add(new THREE.Points(geo, mat));
  return group;
}

function makeFloor() {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({
    color: '#173d59', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending,
  });
  const vertices = [];
  for (let i = -24; i <= 24; i++) {
    vertices.push(i * 2, -0.08, -30, i * 2, -0.08, 30);
    vertices.push(-48, -0.08, i * 2, 48, -0.08, i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  group.add(new THREE.LineSegments(geo, material));
  return group;
}

function cameraPose(time) {
  const keys = [
    [0.0, 19, 9, 29, 0, 2.0, 0],
    [3.2, 9, 4.8, 16, 0, 1.8, 0],
    [5.6, 4, 1.35, 10, 3, 1.5, 0],
    [7.2, 7, 1.8, 8.5, 7, 1.7, 0],
    [8.6, 10.2, 2.05, 3.7, 13, 1.7, 0],
    [9.7, 13, 2.0, 5.2, 14.2, 1.7, -0.2],
    [11.4, 15, 5.4, 17, 17, 2.5, 0],
    [13.4, 20, 7.2, 16, 19, 3.1, 0],
    [15.6, 18, 4.2, 11, 19.5, 2.2, 0],
    [16.05, 19.7, 1.3, 4.2, 20.2, 1.1, 0],
    [17.25, 20.2, 1.1, 0.35, 20.2, 1.1, -18],
  ];
  let a = keys[0], b = keys[1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (time >= keys[i][0] && time <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
  }
  const f = smooth((time - a[0]) / Math.max(0.0001, b[0] - a[0]));
  return {
    position: new THREE.Vector3(lerp(a[1], b[1], f), lerp(a[2], b[2], f), lerp(a[3], b[3], f)),
    target: new THREE.Vector3(lerp(a[4], b[4], f), lerp(a[5], b[5], f), lerp(a[6], b[6], f)),
  };
}

export function createScene(ctx) {
  const { data, palette } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#050912', 0.018);

  const makeHero = ctx.createHero || createHero;
  const makeLabel = ctx.createLabel3D || createLabel3D;
  const setText = ctx.setLabelText || setLabelText;
  const moveHero = ctx.animateHero || animateHero;
  const hero = makeHero('bicycle');

  root.add(hero);
  root.add(makeFloor());
  const blueprint = makeBlueprint();
  blueprint.scale.setScalar(0.5);
  blueprint.position.y = 0.25;
  root.add(blueprint);
  const scan = makeScanPlane();
  root.add(scan);
  const arch = makeArch();
  arch.position.set(19.0, 0.15, -0.5);
  root.add(arch);

  const ring = makePhotonRing();
  ring.position.set(20.2, 1.1, 0);
  ring.visible = false;
  root.add(ring);

  const labels = [
    makeLabel('', { fontSize: 132, color: '#2cf2c9', align: 'center', weight: 800 }),
    makeLabel('', { fontSize: 118, color: '#b48bff', align: 'center', weight: 800 }),
    makeLabel('', { fontSize: 126, color: '#ffbe5c', align: 'center', weight: 800 }),
  ];
  labels.forEach((label) => { label.visible = false; root.add(label); });

  const captions = [
    makeLabel('', { fontSize: 30, color: '#9edfd7', align: 'center', weight: 600 }),
    makeLabel('', { fontSize: 30, color: '#c5a9ff', align: 'center', weight: 600 }),
    makeLabel('', { fontSize: 30, color: '#ffd58d', align: 'center', weight: 600 }),
  ];
  captions.forEach((label) => { label.visible = false; root.add(label); });

  const bursts = [
    makeBurst('#2cf2c9', 5101, 280),
    makeBurst('#b48bff', 5102, 320),
    makeBurst('#ffbe5c', 5103, 420),
  ];
  bursts.forEach((burst) => root.add(burst));

  const impactLights = ['#2cf2c9', '#b48bff', '#ffbe5c'].map((color) => {
    const light = new THREE.PointLight(color, 0, 18, 2);
    root.add(light);
    return light;
  });

  root.add(new THREE.HemisphereLight('#9ccfff', '#08101d', 1.1));
  const key = new THREE.DirectionalLight('#ffe2ae', 2.4);
  key.position.set(8, 12, 10);
  root.add(key);
  const rim = new THREE.DirectionalLight('#59e3ff', 1.4);
  rim.position.set(-10, 5, -8);
  root.add(rim);

  const rnd = mulberry32(20261227);
  const dustCount = 220;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (rnd() - 0.5) * 50;
    dustPositions[i * 3 + 1] = rnd() * 12;
    dustPositions[i * 3 + 2] = (rnd() - 0.5) * 34;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: '#8ccfff', size: 0.035, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  root.add(dust);

  let lastTexts = ['', '', ''];
  let lastCaptions = ['', '', ''];
  let lastLang = '';

  function heroX(time) {
    if (time < 3.2) return -1;
    if (time < 5.6) return lerp(-1, 1.8, smooth((time - 3.2) / 2.4));
    if (time < 8.4) return lerp(1.8, 7.0, smooth((time - 5.6) / 2.8));
    if (time < 11.4) return lerp(7.0, 12.8, smooth((time - 8.4) / 3.0));
    return lerp(12.8, 19.8, smooth((time - 11.4) / 4.7));
  }

  function update(local) {
    root.visible = true;
    const time = clamp(local, 0, 17.25);
    const format = ctx.format;
    if (lastLang !== ctx.lang) {
      lastTexts = ['', '', ''];
      lastCaptions = ['', '', ''];
      lastLang = ctx.lang;
    }

    const cam = cameraPose(time);
    if (ctx.camera) {
      ctx.camera.position.copy(cam.position);
      ctx.camera.lookAt(cam.target);
      ctx.camera.fov = time >= 8.6 && time < 11.4 ? 66 : (time >= 11.4 && time < 16.05 ? 43 : 50);
      ctx.camera.updateProjectionMatrix();
    }

    hero.position.set(heroX(time), 0.08 + Math.sin(time * 5.2) * 0.025, 0);
    hero.rotation.y = -0.08;
    moveHero(hero, time, 'bicycle', {
      speed: time < 3.2 ? 0 : 1.15,
      motion: clamp((time - 4.5) / 2),
      wheel: time * 5.5,
    });
    hero.visible = time >= 2.45 && time < 16.9;
    const heroScale = time < 3.2 ? lerp(0.93, 1, easeOut((time - 2.45) / 0.75)) : 1;
    hero.scale.setScalar(heroScale);

    const draw = clamp(time / 2.8);
    blueprint.children.forEach((line, i) => {
      const stagger = clamp((draw - i * 0.018) / 0.82);
      line.geometry.setDrawRange(0, Math.max(2, Math.floor(line.userData.count * stagger)));
      line.material.opacity = time < 2.75 ? 0.86 : 0.86 * (1 - smooth((time - 2.75) / 0.6));
    });
    blueprint.visible = time < 3.35;
    scan.visible = time >= 2.45 && time < 3.55;
    scan.material.uniforms.uTime.value = time;
    scan.material.uniforms.uOpacity.value = time < 3.2 ? smooth((time - 2.45) / 0.3) : 1 - smooth((time - 3.2) / 0.35);
    scan.position.y = lerp(-1.6, 5.8, clamp((time - 2.45) / 1.1));

    const texts = [
      format.int(data.summary.active_days),
      format.int(data.summary.total_sessions),
      format.token(data.summary.total),
    ];
    const capTexts = [
      ctx.lang === 'en' ? 'ACTIVE DAYS' : '活跃天',
      ctx.lang === 'en' ? 'SESSIONS' : '会话数',
      ctx.lang === 'en' ? 'ANNUAL TOKENS' : '年度总 Token',
    ];
    const windows = [[5.6, 8.4, 7.2], [8.6, 11.4, 9.7], [11.4, 16.05, 14.2]];
    const origins = [new THREE.Vector3(7.0, 2.4, 0), new THREE.Vector3(14.2, 2.15, -0.2), new THREE.Vector3(19.0, 3.7, -0.5)];
    const modes = ['burst', 'pov', 'implode'];

    labels.forEach((label, i) => {
      const [start, end, hit] = windows[i];
      const active = time >= start && time < end;
      const burstAge = time - hit;
      label.visible = active && time < hit + 0.08;
      captions[i].visible = active && time < hit + 0.35;
      bursts[i].visible = burstAge >= 0 && burstAge < 1.45;
      impactLights[i].position.copy(origins[i]);
      impactLights[i].intensity = burstAge >= 0 && burstAge < 0.7 ? Math.max(0, 28 * (1 - burstAge / 0.7)) : 0;
      if (bursts[i].visible) {
        setBurst(bursts[i], origins[i], burstAge / 1.4, modes[i], i === 2 ? 1.35 : 1);
      }
      if (!active) return;
      if (lastTexts[i] !== texts[i]) { setText(label, texts[i]); lastTexts[i] = texts[i]; }
      if (lastCaptions[i] !== capTexts[i]) { setText(captions[i], capTexts[i]); lastCaptions[i] = capTexts[i]; }
      const approach = smooth((time - start) / Math.max(0.01, hit - start));
      const targetX = i === 0 ? 4.8 : (i === 1 ? 13.0 : 17.3);
      label.position.set(lerp(origins[i].x, targetX, approach), origins[i].y, origins[i].z + 0.25);
      label.quaternion.copy(ctx.camera?.quaternion || new THREE.Quaternion());
      const entrance = easeOut((time - start) / 0.42);
      const shake = pulse(time, hit, 0.14) * 0.22;
      label.scale.setScalar((0.72 + entrance * 0.28 + shake) * (i === 2 ? 1.02 : 1));
      captions[i].position.copy(label.position).add(new THREE.Vector3(0, -1.05, 0));
      captions[i].quaternion.copy(ctx.camera?.quaternion || new THREE.Quaternion());
      captions[i].scale.setScalar(0.9);
    });

    arch.visible = time >= 11.25 && time < 16.4;
    const archIn = easeOut((time - 11.25) / 0.9);
    arch.scale.setScalar(0.82 + archIn * 0.18 + pulse(time, 14.2, 0.5) * 0.025);
    arch.rotation.z = Math.sin(time * 0.45) * 0.012;
    arch.children.forEach((child, i) => {
      if (child.material?.emissive) child.material.emissiveIntensity = 1.15 + pulse(time, 14.2, 0.5) * 2.2 + i * 0.05;
    });

    ring.visible = time >= 16.05;
    if (ring.visible) {
      const p = smooth((time - 16.05) / 1.2);
      ring.scale.setScalar(lerp(0.28, 8.5, p));
      ring.rotation.z = time * 1.8;
      ring.rotation.y = lerp(0, 0.3, p);
      ring.children.forEach((child, i) => {
        if (child.material) child.material.opacity = (0.9 - i * 0.08) * Math.sin(Math.PI * clamp(p * 0.9 + 0.05));
      });
      ring.position.set(20.2, 1.1, 0);
    }

    dust.rotation.y = time * 0.006;
    scene.fog.density = lerp(0.018, 0.045, smooth((time - 15.8) / 1.45));
  }

  function dispose() {
    const walk = (object, insideHero = false) => {
      const heroPart = insideHero || object === hero;
      if (!heroPart) object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        material?.map?.dispose?.();
        material?.dispose?.();
      });
      object.children.forEach((child) => walk(child, heroPart));
    };
    walk(root);
  }

  return { root, update, dispose };
}
