import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * The landing page's interactive spiral galaxy, drawn with WebGL.
 *
 * Drag sideways to spin it and up or down to tilt it; it also leans a little towards the mouse.
 * On a touch screen a vertical swipe still scrolls the page. Visitors who prefer reduced motion
 * get a still galaxy that moves only when they drag it. Rendering stops while it is off screen,
 * hidden behind the opening screen (`paused`) or in a background tab.
 * Without WebGL nothing is drawn and the page's own backdrop shows instead.
 */
export default function Galaxy({ paused = false, className }: { paused?: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    pausedRef.current = paused;
    wake.current();
  }, [paused]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const small = matchMedia("(max-width: 640px)").matches || (navigator.hardwareConcurrency ?? 8) <= 4;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
    } catch {
      return; // no WebGL: leave the backdrop on its own
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%;opacity:0;transition:opacity 1.2s ease;touch-action:pan-y;cursor:grab";
    canvas.setAttribute("aria-hidden", "true");
    el.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
    camera.position.set(0, 0, 11);

    // tilt (x) holds spin (y): drag sideways spins the disc about its own axis, drag up and down tilts it.
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    tilt.add(spin);
    scene.add(tilt);

    const rand = mulberry32(20261220);
    const disposables: { dispose(): void }[] = [];
    const time = { value: 0 };

    // --- The disc: stars along four arms, a warm core, then pale blue, cyan and deep blue towards the rim.
    const R = 6.2, ARMS = 4, SWIRL = 1.05;
    const N = small ? 20000 : 48000;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N);
    const core = new THREE.Color(PALETTE.core), warm = new THREE.Color(PALETTE.warm), pale = new THREE.Color(PALETTE.pale),
      mid = new THREE.Color(PALETTE.mid), rim = new THREE.Color(PALETTE.rim), knotColor = new THREE.Color(PALETTE.knot), c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = R * Math.pow(rand(), 1.55) + 0.05;
      const a = ((i % ARMS) / ARMS) * Math.PI * 2 + r * SWIRL;
      // Scatter grows with distance and falls off steeply, so the arms stay crisp with a soft haze around them.
      const s = 0.42 * (0.35 + r / R);
      const jx = Math.pow(rand(), 2.6) * (rand() < 0.5 ? 1 : -1) * s * r * 0.55;
      const jz = Math.pow(rand(), 2.6) * (rand() < 0.5 ? 1 : -1) * s * r * 0.55;
      const jy = Math.pow(rand(), 3) * (rand() < 0.5 ? 1 : -1) * (0.55 - 0.45 * (r / R)) * 0.9;
      pos[i * 3] = Math.cos(a) * r + jx;
      pos[i * 3 + 1] = jy;
      pos[i * 3 + 2] = Math.sin(a) * r + jz;
      const t = r / R;
      if (t < 0.12) c.copy(core).lerp(warm, t / 0.12);
      else if (t < 0.38) c.copy(warm).lerp(pale, (t - 0.12) / 0.26);
      else if (t < 0.72) c.copy(pale).lerp(mid, (t - 0.38) / 0.34);
      else c.copy(mid).lerp(rim, (t - 0.72) / 0.28);
      const knot = rand();
      if (knot < 0.06) c.copy(knotColor);      // young blue clusters along the arms
      else if (knot < 0.1) c.setRGB(1, 1, 1);  // plain white stars
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = (0.45 + Math.pow(rand(), 4) * 2.4) * (t < 0.1 ? 1.5 : 1);
      phase[i] = rand() * Math.PI * 2;
    }
    const disc = points(pos, col, size, phase, { size: 26, glow: 1, twinkle: 1 });
    spin.add(disc);

    // --- Dust: a few hundred big, faint puffs along the arms that read as nebula clouds.
    const D = small ? 160 : 320;
    const dpos = new Float32Array(D * 3), dcol = new Float32Array(D * 3), dsize = new Float32Array(D), dphase = new Float32Array(D);
    for (let i = 0; i < D; i++) {
      const r = 0.8 + R * 0.95 * Math.pow(rand(), 0.9);
      const a = ((i % ARMS) / ARMS) * Math.PI * 2 + r * SWIRL + (rand() - 0.5) * 0.35;
      dpos.set([Math.cos(a) * r + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.25, Math.sin(a) * r + (rand() - 0.5) * 0.6], i * 3);
      c.copy(rand() < 0.5 ? mid : rim).lerp(rim, Math.max(0, r / R - 0.6));
      dcol.set([c.r, c.g, c.b], i * 3);
      dsize[i] = 10 + rand() * 16;
      dphase[i] = rand() * Math.PI * 2;
    }
    spin.add(points(dpos, dcol, dsize, dphase, { size: 26, glow: 0.07, twinkle: 0 }));

    // --- The bright core: soft sprites, a hot warm centre inside wide blue halos.
    const glowTex = radialTexture();
    disposables.push(glowTex);
    for (const [color, scale, opacity] of [[PALETTE.heart, 3.2, 0.9], [PALETTE.mid, 9, 0.2], [PALETTE.rim, 16, 0.12]] as const) {
      const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
      disposables.push(m);
      const sp = new THREE.Sprite(m);
      sp.scale.setScalar(scale);
      tilt.add(sp);
    }

    // --- Far stars on a wide shell, which turn slowly with the galaxy for depth.
    const S = small ? 900 : 1800;
    const spos = new Float32Array(S * 3), scol = new Float32Array(S * 3), ssize = new Float32Array(S), sphase = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      const u = rand() * 2 - 1, th = rand() * Math.PI * 2, rr = 28 + rand() * 30, k = Math.sqrt(1 - u * u);
      spos.set([k * Math.cos(th) * rr, u * rr, k * Math.sin(th) * rr], i * 3);
      c.set(rand() < 0.15 ? PALETTE.knot : rand() < 0.3 ? PALETTE.pale : "#ffffff");
      scol.set([c.r, c.g, c.b], i * 3);
      ssize[i] = 0.6 + Math.pow(rand(), 5) * 2.2;
      sphase[i] = rand() * Math.PI * 2;
    }
    const sky = points(spos, scol, ssize, sphase, { size: 90, glow: 0.9, twinkle: 1 });
    scene.add(sky);

    function points(p: Float32Array, cl: Float32Array, sz: Float32Array, ph: Float32Array, o: { size: number; glow: number; twinkle: number }) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      g.setAttribute("color", new THREE.BufferAttribute(cl, 3));
      g.setAttribute("aScale", new THREE.BufferAttribute(sz, 1));
      g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: time, uSize: { value: o.size * renderer.getPixelRatio() }, uGlow: { value: o.glow }, uTwinkle: { value: o.twinkle } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        // Pure additive light. The canvas is see-through, so alpha must grow only with brightness:
        // otherwise faint dust would cover the page's own glow behind it with dark discs.
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
      });
      disposables.push(g, m);
      return new THREE.Points(g, m);
    }

    // --- Interaction: drag with inertia, a lean towards the mouse, and a slow spin of its own.
    const BASE_TILT = 1.02;
    const state = { spin: 0.6, tilt: BASE_TILT, vSpin: 0, vTilt: 0, lookX: 0, lookY: 0, toX: 0, toY: 0 };
    let drag: { id: number; x: number; y: number; t: number } | null = null;
    let dirty = true;

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      state.vSpin = state.vTilt = 0;
      canvas.style.cursor = "grabbing";
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (finePointer) {
        const b = canvas.getBoundingClientRect();
        state.toX = ((e.clientX - b.left) / b.width - 0.5) * 2;
        state.toY = ((e.clientY - b.top) / b.height - 0.5) * 2;
        dirty = true;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const now = performance.now(), dt = Math.max(1, now - drag.t);
      const dx = (e.clientX - drag.x) * 0.006, dy = (e.clientY - drag.y) * 0.004;
      state.spin += dx;
      state.tilt = clamp(state.tilt + dy, 0.2, 1.45);
      state.vSpin = (dx / dt) * 16;
      state.vTilt = (dy / dt) * 16;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now };
      dirty = true;
      wake.current();
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      canvas.style.cursor = "grab";
      if (reduced) state.vSpin = state.vTilt = 0;
    };
    canvas.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);

    // --- Size and visibility.
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // On wide screens the galaxy sits to the right of the headline; on narrow ones it is centred behind it.
      const wide = w / h > 1.25;
      tilt.position.set(wide ? Math.min(4.6, 1.9 * camera.aspect) : 0, wide ? -0.2 : 0.6, 0);
      camera.position.z = wide ? 11 : 13.5;
      camera.updateProjectionMatrix();
      dirty = true;
      wake.current();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let onScreen = true;
    const io = new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; wake.current(); }, { threshold: 0 });
    io.observe(el);

    // --- The loop. It runs only while there is something to show, and with reduced motion only after a change.
    const clock = new THREE.Clock();
    let shown = false;
    const frame = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!reduced) {
        time.value += dt;
        if (!drag) {
          state.spin += state.vSpin * dt * 3.75 + dt * 0.045;
          state.tilt = clamp(state.tilt + state.vTilt * dt * 3.75, 0.2, 1.45);
          const decay = Math.exp(-2.4 * dt);
          state.vSpin *= decay;
          state.vTilt *= decay;
          state.tilt += (BASE_TILT - state.tilt) * (1 - Math.exp(-0.25 * dt)); // drift back to the resting angle
        }
        state.lookX += (state.toX - state.lookX) * (1 - Math.exp(-3 * dt));
        state.lookY += (state.toY - state.lookY) * (1 - Math.exp(-3 * dt));
      } else if (!dirty) {
        return;
      } else {
        state.lookX = state.toX;
        state.lookY = state.toY;
      }
      spin.rotation.y = state.spin;
      tilt.rotation.x = state.tilt;
      tilt.rotation.z = -0.18 - state.lookX * 0.06;
      sky.rotation.y = state.spin * 0.12;
      camera.position.x = state.lookX * 0.55;
      camera.position.y = -state.lookY * 0.35;
      camera.lookAt(tilt.position.x * 0.35, 0, 0);
      renderer.render(scene, camera);
      dirty = false;
      if (!shown) { shown = true; canvas.style.opacity = "1"; }
    };
    let running = false;
    wake.current = () => {
      const want = onScreen && !pausedRef.current && !document.hidden;
      if (want && !running) { clock.getDelta(); renderer.setAnimationLoop(frame); running = true; }
      else if (!want && running) { renderer.setAnimationLoop(null); running = false; }
      if (want && reduced) frame();
    };
    document.addEventListener("visibilitychange", wake.current);
    wake.current();

    return () => {
      const w = wake.current;
      wake.current = () => {};
      renderer.setAnimationLoop(null);
      document.removeEventListener("visibilitychange", w);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerdown", down);
      ro.disconnect();
      io.disconnect();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return <div ref={host} className={className} />;
}

/** The galaxy's colours, from the centre outwards. Change them here to restyle it. */
const PALETTE = {
  core: "#fff8ea", // the centre
  heart: "#fff1c7", // glow round the centre
  warm: "#fde68a", // old yellow stars near the core
  pale: "#cfeaff", // the inner arms
  mid: "#38bdf8", // the outer arms, matching the site's accent
  rim: "#2563eb", // the edge and the outer halo
  knot: "#a5f3fc", // bright young clusters
} as const;

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uTwinkle;
  attribute float aScale;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vLight;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * aScale / -mv.z;
    vColor = color;
    vLight = 1.0 - uTwinkle * 0.35 * (0.5 + 0.5 * sin(uTime * 1.7 + aPhase * 6.0));
  }
`;

const FRAG = /* glsl */ `
  uniform float uGlow;
  varying vec3 vColor;
  varying float vLight;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    vec3 c = vColor * pow(1.0 - d, 2.4) * uGlow * vLight;
    gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
  }
`;

function radialTexture() {
  const s = 128, cv = document.createElement("canvas");
  cv.width = cv.height = s;
  const g = cv.getContext("2d")!;
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.18, "rgba(255,255,255,0.55)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.12)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A small seeded random generator, so the galaxy has the same shape on every visit. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
