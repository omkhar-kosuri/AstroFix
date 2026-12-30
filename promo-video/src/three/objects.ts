import * as THREE from 'three';
import { M, V, bar, box, chrome, clamp, cyl, darkMetal, fbm, inst, mat, mesh, mix, noise, paint, rng, rockGeos, smooth } from './util';

export type HeightFn = (x: number, z: number) => number;
export const heapHeight = (R: number, H: number, seed = 0): HeightFn => (x, z) => {
  const a = Math.atan2(z, x), r = Math.hypot(x, z) / (R * (0.9 + 0.2 * noise(Math.cos(a) * 1.6 + 9 + seed, Math.sin(a) * 1.6 + 9)));
  const base = r < 0.12 ? 1 - r * r * 3.6 : 1.036 - r * 0.92; // rounded peak, straight slope at the angle of repose
  const foot = smooth(1.12, 0.82, r) * 0 + base;
  return H * foot + (fbm(x * 2.2 + seed, z * 2.2) - 0.5) * H * 0.12 - (r > 1 ? (r - 1) * H * 0.6 : 0);
};
export const heap = (R: number, h: HeightFn, m: THREE.Material, seg = 180) => {
  const g = new THREE.PlaneGeometry(R * 2.6, R * 2.6, seg, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-0.12, h(p.getX(i), p.getZ(i))));
  g.computeVertexNormals(); return mesh(g, m);
};
/** Stones covering a heap. update(k) with k 0..1 drops them into place. */
export const stones = (R: number, h: HeightFn, size: number, n: number, opts: { tint?: [number, number, number]; seed?: number; spill?: number; drop?: number } = {}) => {
  const { tint = [0.6, 0.615, 0.64], seed = 3, spill = 1.25, drop = 0.35 } = opts;
  const r = rng(seed), geos = rockGeos(), per = Math.ceil(n / geos.length), group = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, flatShading: true });
  const set = geos.map((g) => { const im = inst(g, m, per); group.add(im); return { im, d: [] as { p: THREE.Vector3; q: THREE.Quaternion; s: number; t: number }[] }; });
  const c = new THREE.Color();
  set.forEach(({ im, d }) => { for (let i = 0; i < per; i++) {
    const edge = r() < 0.07, rad = R * (edge ? 0.95 + r() * r() * (spill - 0.9) : Math.sqrt(r())), a = r() * Math.PI * 2, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const s = size * (0.72 + r() * 0.5);
    d.push({ p: V(x, Math.max(h(x, z), 0) + s * (0.12 + r() * 0.24), z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, r() * 6.3)), s, t: r() < drop ? r() : -9 });
    const l = 0.72 + r() * 0.55, w = r() * 0.05; im.setColorAt(i, c.setRGB((tint[0] + w) * l * 0.4, (tint[1] + w * 0.5) * l * 0.4, tint[2] * l * 0.4));
  } });
  const o = new THREE.Object3D(), spin = new THREE.Quaternion();
  const update = (sec: number) => set.forEach(({ im, d }) => { d.forEach((k, i) => {
    const land = k.t * 2.2 + 0.25, u = k.t < 0 ? 0 : clamp(land - sec, 0, 1);
    o.position.copy(k.p); o.quaternion.copy(k.q); o.position.y += u > 0 ? u * u * 7 + u * 1.2 : 0;
    if (u > 0) { o.quaternion.multiply(spin.setFromEuler(new THREE.Euler(u * 7, u * 5, 0))); }
    o.scale.setScalar(k.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  }); im.instanceMatrix.needsUpdate = true; });
  update(99); return { group, update };
};
/** Continuous falling stream of grains between two heights. */
export const stream = (n: number, size: number, m: THREE.Material, w = 0.12) => {
  const im = inst(rockGeos()[0], m, n), r = rng(8), d = Array.from({ length: n }, () => ({ t: r(), x: (r() + r() - 1) * w, z: (r() + r() - 1) * w, s: size * (0.5 + r()), a: r() * 6 })), o = new THREE.Object3D();
  const update = (sec: number, top: THREE.Vector3, bottomY: number, on: number, vx = 0) => { d.forEach((k, i) => {
    const T = Math.sqrt((2 * Math.max(0.1, top.y - bottomY)) / 9.8), u = (k.t + sec / T) % 1, tt = u * T;
    o.position.set(top.x + k.x * (1 + u * 1.5) + vx * tt, top.y - 4.9 * tt * tt, top.z + k.z * (1 + u * 1.5)); o.rotation.set(k.a + sec * 5, k.a, 0); o.scale.setScalar(k.t < on ? k.s : 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  }); im.instanceMatrix.needsUpdate = true; };
  return { im, update };
};
/** Ribbed TMT bar along x: two longitudinal ribs plus slanted transverse ribs, in real geometry. */
export const tmtGeo = (R: number, L: number, seg: number) => {
  const g = new THREE.CylinderGeometry(R, R, L, 18, seg, false), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rr = Math.hypot(x, z); if (rr < R * 0.5) continue; const a = Math.atan2(z, x);
    const side = Math.abs(Math.sin(a)), ph = (y / (R * 1.35) + (a > 0 ? a : -a) * 0.55) % 1, f = ((ph + 1) % 1), rib = side > 0.28 ? smooth(0.2, 0.36, f) * smooth(0.8, 0.64, f) * 0.15 : 0.12 * smooth(0.28, 0.1, side);
    const k = 1 + rib; p.setX(i, x * k); p.setZ(i, z * k); }
  g.computeVertexNormals(); g.rotateZ(Math.PI / 2); return g;
};
export const rodBundle = (R: number, L: number, rows: number[], seg = 260, seed = 1) => {
  const n = rows.reduce((a, b) => a + b, 0), im = inst(tmtGeo(R, L, seg), M.steel(), n), o = new THREE.Object3D(), r = rng(seed), c = new THREE.Color(); let i = 0;
  const end: THREE.Vector3[] = [];
  rows.forEach((k, j) => { for (let q = 0; q < k; q++) { o.position.set((r() - 0.5) * R * 5, R * 1.12 + j * R * 1.96, (q - (k - 1) / 2) * R * 2.26); o.rotation.set(r() * 6.3, (r() - 0.5) * 0.004, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); const l = 0.8 + r() * 0.35; im.setColorAt(i++, c.setRGB(l * 1.02, l, l * 0.98)); end.push(o.position.clone()); } });
  return { im, end };
};
const jitterUv = (g: THREE.BufferGeometry) => g;
export const bricks = (w: number, h: number, d: number, m: THREE.Material, pos: { p: THREE.Vector3; ry?: number; t: number }[], tone: number, seed = 2) => {
  const g = jitterUv((box(w, h, d, m, 0, 0, 0, Math.min(h, d) * 0.07) as THREE.Mesh).geometry), im = inst(g, m, pos.length), r = rng(seed), c = new THREE.Color(), o = new THREE.Object3D();
  const j = pos.map(() => [(r() - 0.5) * 0.02, (r() - 0.5) * 0.012, r()]);
  pos.forEach((_, i) => { const l = 1 + (r() - 0.5) * tone; im.setColorAt(i, c.setRGB(l, l * (1 - r() * tone * 0.22), l * (1 - r() * tone * 0.3))); });
  const update = (sec: number) => { pos.forEach((k, i) => { const u = clamp((k.t + 0.55 - sec) / 0.55), e = u * u; o.position.copy(k.p); o.position.y += e * 2.6; o.position.z += e * 0.9 + j[i][1]; o.rotation.set(e * 1.2, (k.ry ?? 0) + j[i][0] + e * 0.8, e * 0.5); o.scale.setScalar(k.t - sec > 0.56 ? 0 : 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true; };
  update(99); return { im, update };
};
export const ground = () => { const g = new THREE.PlaneGeometry(240, 240, 120, 120); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z); p.setY(i, d > 14 ? (fbm(x * 0.12, z * 0.12) - 0.5) * 0.7 * smooth(14, 30, d) : 0); } g.computeVertexNormals(); return mesh(g, M.dirt()); };

export const building = (floors = 4, bx = 4, bz = 2) => {
  const g = new THREE.Group(), c = M.concrete(), sp = 3.2, fh = 3, reb = mat('#6b4a38', 0.7, 0.5), r = rng(4), W = bx * sp, D = bz * sp;
  for (let f = 0; f <= floors; f++) { if (f) g.add(box(W + 1, 0.26, D + 1, c, 0, f * fh, 0, 0.02));
    for (let i = 0; i <= bx; i++) for (let k = 0; k <= bz; k++) { const x = i * sp - W / 2, z = k * sp - D / 2;
      if (f < floors) g.add(box(0.36, fh, 0.36, c, x, f * fh + fh / 2, z, 0.015));
      else { g.add(box(0.36, 0.7, 0.36, c, x, f * fh + 0.45, z, 0.015)); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(cyl(0.02, 1.5, reb, 'y', x + a * 0.12, f * fh + 1.4, z + b * 0.12, 6)); } } }
  const wall = M.brick().clone(); wall.map = brickWall().map; wall.bumpMap = brickWall().bumpMap; wall.bumpScale = 0.8;
  for (let f = 0; f < floors; f++) for (let i = 0; i < bx; i++) if (r() > 0.3 + f * 0.17) { const hh = r() > 0.4 ? fh - 0.26 : 1.3; g.add(box(sp - 0.36, hh, 0.2, wall, (i + 0.5) * sp - W / 2, f * fh + 0.13 + hh / 2, D / 2, 0)); }
  const sc = mat('#c28a2e', 0.45, 0.6), z0 = D / 2 + 1.1, z1 = z0 + 1; // scaffolding
  for (let i = 0; i <= bx * 2; i++) { const x = (i * sp) / 2 - W / 2; for (const z of [z0, z1]) g.add(cyl(0.035, floors * fh, sc, 'y', x, (floors * fh) / 2, z, 6)); }
  for (let f = 1; f <= floors; f++) { for (const z of [z0, z1]) g.add(cyl(0.03, W, sc, 'x', 0, f * fh - 0.6, z, 6)); g.add(box(W, 0.06, 0.9, M.wood(), 0, f * fh - 0.65, (z0 + z1) / 2, 0)); }
  for (let i = 0; i < bx; i++) for (let f = 0; f < floors; f++) g.add(bar(V(i * sp - W / 2, f * fh, z1), V((i + 1) * sp - W / 2, (f + 1) * fh, z1), 0.025, sc));
  return g;
};
let bw: ReturnType<typeof paint> | undefined;
const brickWall = () => (bw ??= paint(512, [1, 1], (u, v) => { const row = Math.floor(v * 14), x = u * 6 + (row % 2) * 0.5, fx = x % 1, fy = (v * 14) % 1, mort = fx < 0.05 || fy < 0.13, n = fbm(u * 40, v * 40), t = noise(Math.floor(x) * 7.3, row * 3.7); return mort ? { c: [168, 158, 146], h: 0.2 } : { c: [138 + t * 40 + n * 20, 76 + t * 28 + n * 16, 54 + t * 20 + n * 12], h: 0.7 + n * 0.3 }; }));

export const crane = (H = 22) => {
  const g = new THREE.Group(), y = mat('#e2a017', 0.42, 0.35), top = new THREE.Group(), s = 0.55;
  const lattice = (len: number, w: number, put: (a: number, u: number, v: number) => THREE.Vector3, to: THREE.Group) => { for (const [u, v] of [[-w, -w], [w, -w], [-w, w], [w, w]]) to.add(bar(put(0, u, v), put(len, u, v), 0.06, y)); const st = w * 2.2; for (let a = 0, i = 0; a < len - st; a += st, i++) { const f = i % 2 ? 1 : -1; to.add(bar(put(a, -w * f, w), put(a + st, w * f, w), 0.032, y), bar(put(a, w, -w * f), put(a + st, w, w * f), 0.032, y), bar(put(a, -w, -w * f), put(a + st, -w, w * f), 0.032, y)); } };
  lattice(H, s, (a, u, v) => V(u, a, v), g);
  lattice(15, 0.4, (a, u, v) => V(a, u, v), top); lattice(6, 0.4, (a, u, v) => V(-a, u, v), top);
  top.add(box(1.8, 1.3, 1.1, M.concrete(), -5.4, -0.7, 0), box(1.3, 1.6, 1.2, y, 0.9, -1, 0.9, 0.08), box(1.2, 0.8, 1.22, mat('#16222e', 0.1, 0.3), 1, -0.8, 0.92, 0.05), bar(V(0, 0, 0), V(0, 3.6, 0), 0.12, y), bar(V(0, 3.6, 0), V(13, 0.4, 0), 0.03, darkMetal()), bar(V(0, 3.6, 0), V(-5.6, 0.4, 0), 0.03, darkMetal()));
  const hook = new THREE.Group(); hook.add(bar(V(0, 0, 0), V(0, -8, 0), 0.025, darkMetal()), rodBundleSmall()); hook.position.set(10, 0, 0); top.add(hook); top.position.y = H; g.add(top); return { g, top, hook };
};
const rodBundleSmall = () => { const g = new THREE.Group(); for (let i = 0; i < 9; i++) g.add(cyl(0.045, 5, M.steel(), 'x', 0, -9 + Math.floor(i / 3) * 0.09, (i % 3) * 0.1 - 0.1, 6)); g.add(bar(V(0, -8, 0), V(1.6, -8.85, 0), 0.02, darkMetal()), bar(V(0, -8, 0), V(-1.6, -8.85, 0), 0.02, darkMetal())); return g; };

export const tree = (seed: number, h = 5) => { const g = new THREE.Group(), r = rng(seed), leaf = mat(['#48632a', '#56702f', '#3d5a2c'][seed % 3], 0.95); leaf.flatShading = true; g.add(mesh(new THREE.CylinderGeometry(0.1, 0.2, h * 0.55, 8), mat('#5a4330', 0.95), 0, h * 0.27, 0));
  const im = inst(new THREE.TetrahedronGeometry(0.14), leaf, 2200), o = new THREE.Object3D(), c = new THREE.Color(); for (let i = 0; i < 2200; i++) { const b = Math.floor(r() * 6), a = r() * 6.3, q = Math.acos(2 * r() - 1), R = h * 0.19 * (0.55 + r() * 0.55); o.position.set(Math.cos(b * 1.05) * h * 0.15 * (b ? 1 : 0) + R * Math.sin(q) * Math.cos(a), h * (0.68 + (b % 3) * 0.08) + R * Math.cos(q) * 0.8, Math.sin(b * 1.05) * h * 0.15 * (b ? 1 : 0) + R * Math.sin(q) * Math.sin(a)); o.rotation.set(r() * 6, r() * 6, r() * 6); o.scale.setScalar(0.7 + r() * 0.8); o.updateMatrix(); im.setMatrixAt(i, o.matrix); const l = 0.7 + r() * 0.6; im.setColorAt(i, c.setRGB(l, l, l * 0.9)); } g.add(im); return g; };
export const shovel = () => { const g = new THREE.Group(); g.add(cyl(0.028, 1.5, M.wood(), 'y', 0, 0.75, 0, 10), box(0.3, 0.42, 0.03, chrome(), 0, -0.15, 0, 0.014), cyl(0.025, 0.24, M.wood(), 'x', 0, 1.5, 0, 10)); return g; };
export { mix };
