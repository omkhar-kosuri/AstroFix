import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const h2 = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v);
};
export const fbm = (x: number, y: number, o = 4) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) { s += a * noise(x, y); n += a; x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s / n; };

type RGB = [number, number, number];
/** Paint a colour map and matching bump map from a per-pixel function. */
export const paint = (size: number, repeat: [number, number], fn: (u: number, v: number, x: number, y: number) => { c: RGB; h: number }) => {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const a = mk(), b = mk(); const ax = a.getContext('2d')!, bx = b.getContext('2d')!;
  const A = ax.createImageData(size, size), B = bx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const { c, h } = fn(x / size, y / size, x, y); const i = (y * size + x) * 4;
    A.data[i] = c[0]; A.data[i + 1] = c[1]; A.data[i + 2] = c[2]; A.data[i + 3] = 255;
    B.data[i] = B.data[i + 1] = B.data[i + 2] = clamp(h) * 255; B.data[i + 3] = 255;
  }
  ax.putImageData(A, 0, 0); bx.putImageData(B, 0, 0);
  const t = (c: HTMLCanvasElement, srgb: boolean) => { const q = new THREE.CanvasTexture(c); q.wrapS = q.wrapT = THREE.MirroredRepeatWrapping; q.repeat.set(...repeat); q.anisotropy = 8; if (srgb) q.colorSpace = THREE.SRGBColorSpace; return q; };
  return { map: t(a, true), bumpMap: t(b, false) };
};
const cm = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const memo = <T,>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };

const granular = (dark: RGB, light: RGB, grain: number, rep: [number, number], bump: number) => memo(() => {
  const r = rng(5);
  return new THREE.MeshStandardMaterial({ ...paint(512, rep, (u, v) => { const n = fbm(u * 7, v * 7), g = r(); return { c: cm(dark, light, clamp(n * 0.75 + (g - 0.5) * grain + 0.15)), h: n * 0.4 + g * 0.6 }; }), bumpScale: bump, roughness: 0.96 });
});
export const M = {
  dirt: granular([104, 84, 64], [160, 134, 104], 0.3, [40, 40], 0.5),
  sand: granular([176, 128, 74], [232, 190, 128], 0.4, [5, 5], 0.7),
  robo: granular([98, 99, 101], [172, 172, 170], 0.6, [5, 5], 0.9),
  concrete: granular([140, 137, 131], [176, 172, 164], 0.08, [0.6, 0.6], 0.25),
  gravelBase: granular([58, 60, 64], [104, 106, 110], 0.6, [6, 6], 2),
  asphalt: granular([48, 49, 52], [82, 82, 84], 0.4, [30, 3], 0.4),
  brick: granular([132, 72, 50], [184, 108, 76], 0.22, [2, 2], 0.5),
  block: granular([120, 122, 122], [168, 169, 166], 0.3, [1.6, 1.6], 0.6),
  wood: memo(() => new THREE.MeshStandardMaterial({ ...paint(256, [1, 1], (u, v) => { const n = fbm(u * 3, v * 46); return { c: cm([104, 66, 36], [184, 134, 82], n), h: n }; }), bumpScale: 1, roughness: 0.8 })),
  steel: memo(() => new THREE.MeshStandardMaterial({ ...paint(256, [1, 8], (u, v) => { const n = fbm(u * 6, v * 9); return { c: cm([104, 110, 122], [164, 170, 182], n), h: n }; }), bumpScale: 0.4, roughness: 0.42, metalness: 0.72, envMapIntensity: 1.5 })),
};
export const paintMat = (color: string, rough = 0.32) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.7 });
export const mat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const rubber = memo(() => mat('#1b1b1d', 0.88));
export const chrome = memo(() => mat('#c9ccd2', 0.22, 0.95));
export const darkMetal = memo(() => mat('#2a2c31', 0.55, 0.6));
export const glass = memo(() => new THREE.MeshPhysicalMaterial({ color: '#0e1a26', roughness: 0.06, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.7 }));

/** Box with rounded edges, flat faces and UVs in metres (three's own version has wrong normals for non-unit sizes). */
const roundedBox = (w: number, h: number, d: number, r: number) => {
  const S = 5, g = new THREE.BoxGeometry(1, 1, 1, S, S, S).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, half = 0.5 / S, q = new THREE.Vector3(), b = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const f = (v: number) => { const k = v - Math.sign(v) * half; return Math.abs(k) < 1e-6 ? 0 : k; }; q.set(f(x), f(y), f(z)).normalize();
    const X = b[0] * Math.sign(x) + q.x * r, Y = b[1] * Math.sign(y) + q.y * r, Z = b[2] * Math.sign(z) + q.z * r; p.setXYZ(i, X, Y, Z); n.setXYZ(i, q.x, q.y, q.z);
    if (ax > 0.5) uv.setXY(i, Z, Y); else if (ay > 0.5) uv.setXY(i, X, Z); else uv.setXY(i, X, Y); }
  return g;
};
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
export const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, r = 0.02) => mesh(r > 0 ? roundedBox(w, h, d, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d), m, x, y, z);
export const cyl = (r: number, len: number, m: THREE.Material, axis: 'x' | 'y' | 'z', x = 0, y = 0, z = 0, seg = 20) => { const g = new THREE.CylinderGeometry(r, r, len, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); return mesh(g, m, x, y, z); };
export const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => { const o = mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return o; };
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Angular crushed-stone shapes: convex hulls of jittered sphere points, unit diameter. */
export const rockGeos = memo(() => [1, 2, 3, 4, 5].map((s) => {
  const r = rng(s * 97), p: THREE.Vector3[] = [];
  const sx = 0.8 + r() * 0.35, sy = 0.62 + r() * 0.3, sz = 0.75 + r() * 0.35;
  for (let i = 0; i < 15; i++) { const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.42 + r() * 0.16); p.push(v.multiply(new THREE.Vector3(sx, sy, sz))); }
  return new ConvexGeometry(p);
}));
export const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; };
