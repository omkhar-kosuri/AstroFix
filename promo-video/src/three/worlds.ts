import * as THREE from 'three';
import { M, V, box, clamp, cyl, fbm, inst, mat, mix, noise, rng, rockGeos, smooth } from './util';
import { bricks, building, crane, ground, heap, heapHeight, rodBundle, shovel, stones, stream, tree } from './objects';
import { lorry, tipper, tractor } from './vehicles';

export type World = { scene: THREE.Scene; camera: THREE.PerspectiveCamera; update: (sec: number, dur: number) => void };
const SUN = V(-0.55, 0.2, -0.8).normalize();
const skyMat = () => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, t: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float t;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.1+3.;a*=.5;}return s;}
  void main(){ vec3 v=normalize(d); float y=max(v.y,0.); float s=max(dot(v,sun),0.);
  vec3 c=mix(vec3(1.0,.66,.36),vec3(.62,.63,.70),smoothstep(0.,.22,y)); c=mix(c,vec3(.13,.27,.52),smoothstep(.12,.75,y));
  vec2 p=v.xz/(y+.18)*1.1+vec2(t*.02,0.); float k=smoothstep(.46,.8,fb(p))*smoothstep(.02,.25,y); c=mix(c,mix(vec3(.72,.62,.62),vec3(1.25,.93,.68),s),k*.75);
  c+=vec3(1.,.55,.22)*pow(s,6.)*.45+vec3(1.,.8,.5)*pow(s,90.)*1.4+vec3(1.,.93,.8)*smoothstep(.9988,.9994,s)*1.2;
  if(v.y<0.) c=mix(vec3(1.0,.66,.36),vec3(.30,.22,.15),smoothstep(0.,-.12,v.y)); gl_FragColor=vec4(pow(max(c,0.),vec3(2.1)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` });

let env: THREE.Texture | undefined;
export const makeEnv = (r: THREE.WebGLRenderer) => { const p = new THREE.PMREMGenerator(r), s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), skyMat())); env = p.fromScene(s, 0.02).texture; };

const base = (span: number, fov = 34) => {
  const scene = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), skyMat()); scene.add(sky); scene.environment = env!; scene.environmentIntensity = 1.35; scene.fog = new THREE.Fog('#dfa677', 26, 150);
  const key = new THREE.DirectionalLight('#ffd9a8', 3.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 3; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; const c = key.shadow.camera; c.left = c.bottom = -span; c.right = c.top = span; c.near = 1; c.far = 90; key.position.set(-20, 21, 14); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#ff9d52', 2.2); rim.position.copy(SUN).multiplyScalar(40); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(fov, 1080 / 1920, 0.1, 600);
  return { scene, camera, key, sky, look: (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); camera.lookAt(t); sky.position.copy(p); } };
};
/** soft backlit dust motes */
const dust = (scene: THREE.Scene, n: number, box3: [number, number, number], size = 0.03) => { const g = new THREE.BufferGeometry(), r = rng(31), p = new Float32Array(n * 3), b = Array.from({ length: n }, () => [r() - 0.5, r(), r() - 0.5, r()]); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d')!, gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,225,180,1)'); gr.addColorStop(1, 'rgba(255,225,180,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); const o = new THREE.Points(g, new THREE.PointsMaterial({ size, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); o.frustumCulled = false; scene.add(o); return (s: number) => { b.forEach((k, i) => { p[i * 3] = (k[0] + Math.sin(s * 0.5 + k[3] * 9) * 0.03) * box3[0]; p[i * 3 + 1] = ((k[1] + s * 0.02 * (0.5 + k[3])) % 1) * box3[1]; p[i * 3 + 2] = k[2] * box3[2]; }); g.attributes.position.needsUpdate = true; }; };
const pebbles = (scene: THREE.Scene, n: number, R: number) => { const im = inst(rockGeos()[1], mat('#8d7355', 0.95), n), r = rng(77), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * R; o.position.set(Math.cos(a) * d, 0.008, Math.sin(a) * d); o.rotation.set(r() * 6, r() * 6, 0); o.scale.setScalar(0.02 + r() * r() * 0.09); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } scene.add(im); };
const yard = (scene: THREE.Scene, seed = 0) => { scene.add(ground()); pebbles(scene, 1500, 11); const b = building(3 + (seed % 2), 4, 2); b.position.set(seed % 2 ? 9 : -9, 0, -30); b.rotation.y = seed % 2 ? -0.45 : 0.4; scene.add(b); const c = crane(20); c.g.position.set(seed % 2 ? -5 : 6, 0, -38); c.top.rotation.y = 0.7 + seed; scene.add(c.g); for (let i = 0; i < 7; i++) { const t = tree(seed * 7 + i, 4.5 + (i % 3)); t.position.set(-24 + i * 8, 0, -44 - (i % 2) * 6); scene.add(t); } return c; };

const site = (mode: 'intro' | 'brand' | 'recap' | 'contact'): World => {
  const b = base(17, 40); b.scene.add(ground()); pebbles(b.scene, 2500, 26); const bl = building(4, 4, 2); b.scene.add(bl); const c = crane(21); c.g.position.set(8.8, 0, -5); b.scene.add(c.g);
  const h = heapHeight(2.2, 1.2, 4), hp = heap(2.2, h, M.sand()); hp.position.set(-4.4, 0, 9); b.scene.add(hp); const h2 = heapHeight(1.8, 1, 8), g = new THREE.Group(); g.add(heap(1.8, h2, M.gravelBase(), 80), stones(1.8, h2, 0.13, 2600, { drop: 0 }).group); g.position.set(3.8, 0, 9.6); b.scene.add(g);
  for (let i = 0; i < 8; i++) { const t = tree(i, 6 + (i % 3)); t.position.set(-34 + i * 9.5, 0, -26 - (i % 3) * 6); b.scene.add(t); } const pos: { p: THREE.Vector3; t: number }[] = []; for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) for (let z = 0; z < 6; z++) pos.push({ p: V(-0.9 + x * 0.24, 0.06 + y * 0.115, 10.4 + z * 0.12), t: -9 }); b.scene.add(bricks(0.23, 0.11, 0.115, M.brick(), pos, 0.45).im); const d = dust(b.scene, 260, [26, 13, 26], 0.09);
  return { ...b, update: (s, dur) => { const k = s / dur; d(s); c.top.rotation.y = -2.5 + s * 0.09; c.hook.position.x = 9 - k * 2;
    if (mode === 'intro') { const e = smooth(0, 1, k); b.look(V(mix(-12, -5, e), mix(1.3, 8, e), mix(30, 37, e)), V(mix(0, 1.6, e), mix(6.5, 10.5, e), 0)); }
    else if (mode === 'brand') b.look(V(mix(12, 6, k), 5, mix(38, 34, k)), V(1.6, 11, 0)); else b.look(V(mix(-7, -4, k), 3.4, 30), V(1, 9, 0)); } };
};

const pile = (kind: 'sand' | 'robosand'): World => {
  const b = base(6), robo = kind === 'robosand', m = robo ? M.robo() : M.sand(); yard(b.scene, robo ? 1 : 0); const R = 2.15, H = 1.42, h = heapHeight(R, H, robo ? 5 : 1), hp = heap(R, h, m, 260); b.scene.add(hp);
  const gm = new THREE.MeshStandardMaterial({ color: robo ? '#b9b9b8' : '#d9ab6c', roughness: 0.9, flatShading: true }), n = 16000, im = inst(rockGeos()[2], gm, n), r = rng(9), o = new THREE.Object3D(), c = new THREE.Color(), sz = robo ? 0.03 : 0.017; im.castShadow = false;
  for (let i = 0; i < n; i++) { const a = r() * 6.3, q = R * (r() < 0.08 ? 0.95 + r() * 0.35 : Math.sqrt(r())), x = Math.cos(a) * q, z = Math.sin(a) * q; o.position.set(x, Math.max(0, h(x, z)) + sz * 0.15, z); o.rotation.set(r() * 6, r() * 6, 0); o.scale.setScalar(sz * (0.5 + r())); o.updateMatrix(); im.setMatrixAt(i, o.matrix); const l = robo ? 0.5 + r() * 0.8 : 0.75 + r() * 0.45; im.setColorAt(i, c.setRGB(l, l, l)); } const grp = new THREE.Group(); grp.add(hp, im); b.scene.add(grp);
  const st = stream(5200, robo ? 0.026 : 0.017, gm, 0.07); b.scene.add(st.im); const sh = shovel(); sh.position.set(-0.95, h(-0.95, 0.95) + 0.02, 0.95); sh.rotation.set(-0.35, 0.5, 0.22); if (!robo) b.scene.add(sh); const d = dust(b.scene, 160, [6, 4, 6], 0.035);
  return { ...b, update: (s, dur) => { const k = s / dur, g = mix(0.74, 1, smooth(0, dur * 0.75, s)); grp.scale.set(mix(0.9, 1, g), g, mix(0.9, 1, g)); if (!robo) sh.visible = true; st.update(s, V(0, 5.6, 0), H * g - 0.05, 1 - smooth(dur * 0.62, dur * 0.8, s)); d(s); const a = mix(-0.35, 0.3, k) * (robo ? -1 : 1), q = mix(10, 8.4, smooth(0, 1, k)); b.look(V(Math.sin(a) * q, mix(1.6, 2.5, k), Math.cos(a) * q), V(0, 1.12, 0)); } };
};

const metal = (mm: number): World => {
  const b = base(6); yard(b.scene, mm / 10); const R = 2.05, H = 1.3, h = heapHeight(R, H, 6), size = mm * 0.0068, n = mm === 10 ? 15000 : mm === 20 ? 6500 : 2100; b.scene.add(heap(R, (x, z) => h(x, z) - size * 0.2, M.gravelBase(), 120)); const st = stones(R, h, size, n, { seed: mm, drop: 0.3 }); b.scene.add(st.group); const d = dust(b.scene, 140, [6, 4, 6], 0.035);
  return { ...b, update: (s, dur) => { const k = s / dur; st.update(s); d(s); const a = mix(0.4, -0.2, k), q = mix(9.4, 7.6, smooth(0, 1, k)); b.look(V(Math.sin(a) * q, mix(1.5, 2.7, k), Math.cos(a) * q), V(0, 1.12, 0)); } };
};

const steel = (): World => {
  const b = base(6, 32); yard(b.scene, 1); const g = new THREE.Group(); const main = rodBundle(0.055, 7, [22, 21, 20, 19, 18, 17, 16, 15], 420); g.add(main.im);
  for (const x of [-2.2, 0.2, 2.5]) { g.add(box(0.2, 0.2, 3, M.wood(), x, -0.1, 0, 0.02)); } g.position.y = 0.2; g.rotation.y = -1.12; b.scene.add(g);
  const hs = [0, 1, 2].map((i) => { const q = new THREE.Group(), rod = rodBundle(0.075, 4.6, [1], 420, i + 5).im; rod.position.y = -0.084; q.add(rod); b.scene.add(q); return q; }); const d = dust(b.scene, 160, [6, 4, 6], 0.035);
  return { ...b, update: (s, dur) => { const k = s / dur; d(s); hs.forEach((q, i) => { const e = smooth(0.2 + i * 0.22, 1.7 + i * 0.22, s); q.position.set(mix(5, 0.05, e), 1.42 + i * 0.27 + Math.sin(s * 1.2 + i) * 0.015, 0.4); q.rotation.set(s * 0.7 + i, 0, 0); q.rotation.order = 'ZYX'; q.rotation.y = -0.5; q.rotation.z = 0.16; }); const a = mix(-0.5, 0.05, smooth(0, 1, k)), z = mix(7.6, 8.6, k); b.look(V(Math.sin(a) * z, mix(1.4, 2.4, k), Math.cos(a) * z), V(0, 1.3, 0)); } };
};

const wall = (cement: boolean): World => {
  const b = base(6); yard(b.scene, cement ? 0 : 1); const m = cement ? M.block() : M.brick(), [w, h, d] = cement ? [0.4, 0.2, 0.2] : [0.23, 0.095, 0.11], j = 0.012, cols = cement ? 6 : 10, rows = cement ? 8 : 16, pos: { p: THREE.Vector3; t: number }[] = [], tone = cement ? 0.2 : 0.5; let i = 0; const total = cols * rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const edge = y > rows * 0.6 && x > cols - (y - rows * 0.6) * 0.8; if (edge) continue; pos.push({ p: V((x - cols / 2 + (y % 2) * 0.5) * (w + j), h / 2 + y * (h + j), -0.5), t: (i++ / total) * 3.6 - 0.9 }); }
  const wl = bricks(w, h, d, m, pos, tone); b.scene.add(wl.im); const mort = inst(new THREE.BoxGeometry(cols * (w + j) - w, h + j, d * 0.55), mat('#a39a8d', 0.95), rows), o = new THREE.Object3D(); b.scene.add(mort);
  const stack: { p: THREE.Vector3; ry?: number; t: number }[] = [], sx = cement ? 3 : 5, sy = cement ? 4 : 7, sz = cement ? 4 : 7; for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) stack.push({ p: V((x - (sx - 1) / 2) * (w + 0.006), 0.13 + h / 2 + y * (h + 0.003), (z - (sz - 1) / 2) * (d + 0.006)), t: -9 }); const sk = bricks(w, h, d, m, stack, tone, 6), sg = new THREE.Group(); sg.add(sk.im); for (let q = 0; q < 5; q++) sg.add(box(sx * w + 0.1, 0.03, 0.12, M.wood(), 0, 0.115, (q - 2) * 0.19, 0.005)); for (const q of [-0.4, 0, 0.4]) sg.add(box(0.1, 0.1, sz * d + 0.1, M.wood(), q, 0.05, 0, 0.005)); sg.position.set(0.55, 0, 0.95); sg.rotation.y = -0.45; b.scene.add(sg);
  const loose = [[-0.75, 1.0, 0.5], [-0.5, 1.3, 1.4], [-0.95, 1.45, -0.3]].map(([x, z, ry]) => ({ p: V(x, h / 2, z), ry, t: -9 })); b.scene.add(bricks(w, h, d, m, loose, tone, 9).im); const du = dust(b.scene, 140, [6, 4, 6], 0.035);
  return { ...b, update: (s, dur) => { const k = s / dur; wl.update(s); du(s); for (let y = 0; y < rows; y++) { const rt = ((y * cols) / total) * 3.6 - 0.9 + 0.95, vis = s > rt + 0.1 && y < rows * 0.6; o.position.set((0.25 - 0.5) * (w + j), (h + j) * (y + 0.5), -0.5); o.scale.setScalar(vis ? 1 : 0); o.updateMatrix(); mort.setMatrixAt(y, o.matrix); } mort.instanceMatrix.needsUpdate = true; const a = mix(-0.42, 0.22, smooth(0, 1, k)), q = mix(9.2, 8.2, k); b.look(V(Math.sin(a) * q, mix(1.2, 2.1, k), Math.cos(a) * q), V(0, 1.1, 0)); } };
};

const road = (scene: THREE.Scene) => { scene.add(ground()); const r = box(240, 0.06, 7.4, M.asphalt(), 0, 0.0, 0, 0); r.castShadow = false; scene.add(r); const w = mat('#e9e4d6', 0.7), n = inst(new THREE.BoxGeometry(2.2, 0.01, 0.14), w, 60), o = new THREE.Object3D(); for (let i = 0; i < 60; i++) { o.position.set(-90 + i * 4.5, 0.036, -2.1); o.updateMatrix(); n.setMatrixAt(i, o.matrix); } n.castShadow = false; scene.add(n); for (const z of [-3.45, 3.45]) { const l = box(240, 0.01, 0.1, w, 0, 0.033, z, 0); l.castShadow = false; scene.add(l); }
  const r2 = rng(3); for (let i = 0; i < 24; i++) { const t = tree(i, 4.5 + r2() * 3); t.position.set(-55 + i * 5.2 + r2() * 2, 0, -9 - r2() * 9); scene.add(t); } for (let i = 0; i < 9; i++) { const x = -52 + i * 14; scene.add(cyl(0.09, 7.4, M.concrete(), 'y', x, 3.7, -5.4, 10), box(0.1, 0.1, 1.9, M.concrete(), x, 6.9, -5.4)); } const b = building(4); b.position.set(16, 0, -40); scene.add(b); const c = crane(21); c.g.position.set(27, 0, -44); scene.add(c.g); };
const puffs = (scene: THREE.Scene, n: number) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(226,190,146,.55)'); g.addColorStop(1, 'rgba(226,190,146,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const tex = new THREE.CanvasTexture(cv), r = rng(21), a = Array.from({ length: n }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); scene.add(s); return { s, t: r(), y: r(), z: r() - 0.5 }; }); return (sec: number, x0: number, len: number, amt: number, spread = 2.2) => a.forEach((k) => { const u = (k.t + sec * 0.55) % 1; k.s.position.set(x0 - u * len, 0.25 + u * (0.5 + k.y), k.z * spread); k.s.scale.setScalar(0.5 + u * 2.2); (k.s.material as THREE.SpriteMaterial).opacity = amt * (1 - u) * Math.min(1, u * 6); }); };

const drive = (kind: 'tractor' | 'lorry'): World => {
  const b = base(9, 34); road(b.scene); const v = kind === 'tractor' ? tractor() : lorry(); b.scene.add(v.g); v.g.position.z = 0.6; const pf = puffs(b.scene, 26), speed = kind === 'tractor' ? 4.2 : 6.5, off = kind === 'tractor' ? -0.7 : 0.3, big = kind === 'lorry' ? 1.5 : 1.12;
  return { ...b, update: (s, dur) => { const k = s / dur, x = -14 + s * speed; v.g.position.x = x; v.roll(s * speed, s); pf(s, x + (kind === 'lorry' ? -3 : -3.4), 5, 0.5); b.key.position.set(x - 20, 21, 14); b.key.target.position.set(x, 0, 0); const a = mix(1.12, 0.74, smooth(0, 1, k)), q = mix(15, 16.5, k) * big, cx = x + off + (1 - smooth(0, 1.1, s)) * -3.5; b.look(V(cx + Math.sin(a) * q, mix(1.6, 3.6, k), 0.6 + Math.cos(a) * q), V(cx, kind === 'lorry' ? 2.7 : 2.3, 0.6)); } };
};
const dump = (): World => {
  const b = base(9, 34); yard(b.scene, 1); const v = tipper(); b.scene.add(v.g); v.g.position.z = 0; const pf = puffs(b.scene, 34), R = 1.75, h = heapHeight(R, 1.15, 3), pg = new THREE.Group(); pg.add(heap(R, (x, z) => h(x, z) - 0.04, M.gravelBase(), 90), stones(R, h, 0.15, 2300, { drop: 0, seed: 14 }).group); b.scene.add(pg);
  const st = stream(700, 0.15, new THREE.MeshStandardMaterial({ color: '#85888e', roughness: 0.88, flatShading: true }), 0.75), gate = v.bed!.userData.gate as THREE.Group, ram = v.g.children[v.g.children.length - 1].userData.ram as THREE.Mesh; b.scene.add(st.im); const up = V(0, 1, 0);
  return { ...b, update: (s, dur) => { const e = 1 - Math.pow(1 - clamp(s / 1.7), 3), x = mix(9, 1.6, e); v.g.position.x = x; v.g.rotation.y = 0; v.roll(-(9 - x), s); const t = smooth(1.7, 4.1, s) * 0.82; v.bed!.rotation.z = t; gate.rotation.z = -t * 1.25; const flow = smooth(2.5, 3.1, s) * (1 - smooth(5.6, 6.5, s)), emp = smooth(2.6, 6.3, s); v.load!.position.y = 1.1 - emp * 0.98; v.load!.position.x = 2.45 - emp * 0.55; v.load!.scale.set(1 - emp * 0.25, 1 - emp * 0.5, 1); v.load!.visible = emp < 0.985;
    const A = V(1.15, 1.0, 0), B = V(-3.45 + Math.cos(t) * 3.9, 1.12 + Math.sin(t) * 3.9, 0); ram.position.copy(A).add(B).multiplyScalar(0.5); ram.scale.y = A.distanceTo(B); ram.quaternion.setFromUnitVectors(up, B.clone().sub(A).normalize()); st.update(s, V(x - 3.55, 1.25, 0), 0.25, flow, -0.9); const g = smooth(2.8, 6.2, s); pg.position.set(x - 4.35, 0, 0); pg.scale.setScalar(Math.max(0.001, Math.pow(g, 0.6))); pg.visible = g > 0.001; pf(s, x - 4, 2.6, 0.45 * Math.max(flow, 1 - e)); const k = s / dur, a = mix(0.95, -0.72, smooth(0.12, 0.95, k)), q = mix(22, 27, k); b.look(V(Math.sin(a) * q, mix(1.8, 4.4, k), Math.cos(a) * q), V(mix(0.6, 0.3, k), 3.1, 0)); } };
};
void fbm; void noise;
export const buildWorld = (id: string): World => {
  switch (id) { case 'intro': case 'brand': case 'recap': case 'contact': return site(id); case 'steel': return steel(); case 'sand': case 'robosand': return pile(id); case 'redbricks': return wall(false); case 'cementbricks': return wall(true); case 'metal10': return metal(10); case 'metal20': return metal(20); case 'metal40': return metal(40); case 'tractor': case 'lorry': return drive(id); case 'tipper': return dump(); default: throw new Error('no world ' + id); }
};
