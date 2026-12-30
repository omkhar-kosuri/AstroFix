import React, { useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';
import { buildWorld, makeEnv, type World } from './three/worlds';
import { smooth } from './three/util';

export const WIPE = 14;
type Item = { id: string; from: number; frames: number };
/** One WebGL canvas for the whole film; during a transition two scenes share it through a scissored wipe. */
export const Film: React.FC<{ scenes: Item[] }> = ({ scenes }) => {
  const frame = useCurrentFrame(), { width, height, fps } = useVideoConfig(), ref = useRef<HTMLCanvasElement>(null), R = useRef<THREE.WebGLRenderer | null>(null), cache = useRef(new Map<string, World>());
  const [h] = useState(() => delayRender('webgl', { timeoutInMilliseconds: 180000 })), done = useRef(false);
  useLayoutEffect(() => {
    if (!R.current) { const r = new THREE.WebGLRenderer({ canvas: ref.current!, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(window.devicePixelRatio || 1); r.setSize(width, height, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.04; makeEnv(r); R.current = r; }
    const r = R.current, i = Math.max(0, scenes.findIndex((s) => frame < s.from + s.frames)), cur = scenes[i], prev = scenes[i - 1], p = prev ? smooth(0, WIPE, frame - cur.from + 0.5) : 1;
    const draw = (s: Item) => { let w = cache.current.get(s.id); if (!w) { if (cache.current.size > 2) { const k = cache.current.keys().next().value as string; cache.current.get(k)!.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); cache.current.delete(k); } w = buildWorld(s.id); cache.current.set(s.id, w); } w.camera.aspect = width / height; w.camera.updateProjectionMatrix(); w.update((frame - s.from) / fps, s.frames / fps + (WIPE / fps)); r.render(w.scene, w.camera); };
    r.setScissorTest(false); if (p < 1 && prev) { draw(prev); r.setScissorTest(true); r.setScissor(0, 0, width * p, height); } draw(cur); r.setScissorTest(false);
    if (!done.current) { done.current = true; continueRender(h); }
  }, [frame, scenes, width, height, fps, h]);
  return <AbsoluteFill><canvas ref={ref} style={{ width: '100%', height: '100%' }} /></AbsoluteFill>;
};
