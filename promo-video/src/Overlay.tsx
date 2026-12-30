import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BUSINESS as B, FPS, timeline } from './data';
import { WIPE } from './World';

type S = ReturnType<typeof timeline>[number];
const D = 'Ramabhadra, NotoTe', T = 'NotoTe', GOLD = '#ffc85c', CREAM = '#fff6e6';
const ez = Easing.bezier(0.16, 1, 0.3, 1);
const at = (f: number, a: number, len = 20) => interpolate(f, [a, a + len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ez });
const rise = (f: number, a: number, y = 50): React.CSSProperties => ({ opacity: at(f, a), transform: `translateY(${(1 - at(f, a)) * y}px)` });
const shadow = '0 3px 6px rgba(20,8,0,.55), 0 8px 40px rgba(20,8,0,.55)';
export const fmt = (p: string) => p.slice(0, 5) + ' ' + p.slice(5);

const Subtitle: React.FC<{ s: S; f: number }> = ({ s, f }) => { if (!s.subs.length) return null; const tot = s.subs.reduce((a, b) => a + b.length, 0); let a = 8; const span = s.frames - 16; for (const t of s.subs) { const l = (t.length / tot) * span; if (f >= a - 8 && f < a + l) return <div style={{ position: 'absolute', left: 80, right: 80, top: 1390, display: 'flex', justifyContent: 'center' }}><div style={{ ...rise(f, a, 24), background: 'rgba(12,14,48,.8)', borderRadius: 18, padding: '20px 36px 22px', color: '#fff', font: `700 45px/1.5 ${T}`, textAlign: 'center', textWrap: 'balance' }}>{t}</div></div>; a += l; } return null; };

const Header: React.FC = () => <div style={{ position: 'absolute', top: 150, left: 72, display: 'flex', alignItems: 'center', gap: 18 }}><Img src={staticFile('emblem.png')} style={{ height: 74, filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.5))' }} /><div style={{ color: CREAM, font: `700 34px/1.2 ${T}`, textShadow: shadow }}>{B.nameEn}</div></div>;

const Size: React.FC<{ mm: number; f: number }> = ({ mm, f }) => <div style={{ position: 'absolute', left: 72, top: 640, display: 'flex', alignItems: 'flex-end', gap: 26, ...rise(f, 22) }}>{[10, 20, 40].map((n) => <div key={n} style={{ textAlign: 'center', opacity: n === mm ? 1 : 0.6 }}><div style={{ width: n * 2.6, height: n * 2.6, margin: '0 auto 10px', borderRadius: '50%', border: `4px solid ${n === mm ? GOLD : '#fff'}`, background: n === mm ? GOLD : 'transparent' }} /><div style={{ color: n === mm ? GOLD : '#fff', font: `700 32px/1 ${T}`, textShadow: shadow, whiteSpace: 'nowrap' }}>{n} mm</div></div>)}</div>;

const Title: React.FC<{ s: S; f: number }> = ({ s, f }) => <><Header /><div style={{ position: 'absolute', left: 72, right: 60, top: 288 }}>
  <div style={{ ...rise(f, 6), color: CREAM, font: `400 ${s.mm ? 122 : (s.te!.length > 9 ? 138 : 168)}px/1.62 ${D}`, textShadow: shadow, whiteSpace: 'nowrap', marginTop: -30 }}>{s.te}</div>
  <div style={{ ...rise(f, 13, 30), color: GOLD, font: `700 54px/1.2 ${T}`, textShadow: shadow, marginTop: 4 }}>{s.en}</div></div>{s.mm ? <Size mm={s.mm} f={f} /> : null}</>;

const Intro: React.FC<{ s: S; f: number }> = ({ f }) => <><div style={{ position: 'absolute', left: 60, right: 60, top: 330, textAlign: 'center' }}><div style={{ ...rise(f, 10, 70), color: CREAM, font: `400 150px/1.35 ${D}`, textShadow: shadow }}>ఇల్లు</div><div style={{ ...rise(f, 18, 70), color: GOLD, font: `400 118px/1.35 ${D}`, textShadow: shadow, whiteSpace: 'nowrap' }}>కట్టుకుంటున్నారా?</div></div></>;

const Brand: React.FC<{ f: number }> = ({ f }) => <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(14,18,80,${0.78 * at(f, 0)}) 0%, rgba(14,18,80,${0.5 * at(f, 0)}) 70%, rgba(14,18,80,.1) 100%)`, alignItems: 'center', textAlign: 'center' }}>
  <Img src={staticFile('emblem.png')} style={{ height: 330, marginTop: 300, ...rise(f, 4) }} /><div style={{ ...rise(f, 14), color: '#fff', font: `400 136px/1.4 ${D}`, marginTop: 40, whiteSpace: 'nowrap' }}>{B.nameTe}</div><div style={{ ...rise(f, 20), color: GOLD, font: `700 72px/1.2 ${T}`, letterSpacing: 2 }}>{B.nameEn}</div>
  <div style={{ width: 760 * at(f, 26, 26), height: 4, background: GOLD, margin: '44px 0' }} /><div style={{ ...rise(f, 32), color: '#fff', font: `700 54px/1.55 ${T}`, width: 860, textWrap: 'balance' }}>{B.tagTe}</div><div style={{ ...rise(f, 40), color: '#dfe3ff', font: `700 37px/1.3 ${T}`, marginTop: 22 }}>{B.tagEn}</div></AbsoluteFill>;

const Recap: React.FC<{ f: number; all: S[] }> = ({ f, all }) => { const mats = all.filter((s) => s.kind === 'material'), tr = all.filter((s) => s.kind === 'transport'); const cell = (s: S, i: number, w: number, h: number) => <div key={s.id} style={{ width: w, height: h, position: 'relative', borderRadius: 20, overflow: 'hidden', ...rise(f, 6 + i * 5, 60) }}><Img src={staticFile(`thumbs/${s.id}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,transparent 35%,rgba(10,13,60,.92) 88%)' }} /><div style={{ position: 'absolute', left: 18, right: 10, bottom: 14, color: '#fff' }}><div style={{ font: `700 38px/1.4 ${T}`, whiteSpace: 'nowrap' }}>{s.te}</div><div style={{ font: `500 26px/1.2 ${T}`, color: GOLD }}>{s.en!.replace(' Aggregates', '').replace(' (TMT Steel Rods)', ' (TMT)')}</div></div></div>;
  const head = (t: string, d: number): React.ReactNode => <div style={{ ...rise(f, d), color: GOLD, font: `400 62px/1.4 ${D}`, margin: '14px 0 12px' }}>{t}</div>; const last = mats.length % 2;
  return <AbsoluteFill style={{ background: `rgba(13,17,74,${0.86 * at(f, 0)})`, padding: '118px 64px 0' }}>{head('నిర్మాణ సామగ్రి', 2)}<div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>{mats.map((s, i) => cell(s, i, last && i === 0 ? 952 : 467, 174))}</div>{head('రవాణా సౌకర్యం', 40)}<div style={{ display: 'flex', gap: 18 }}>{tr.map((s, i) => cell(s, i + 8, 305, 174))}</div></AbsoluteFill>; };

const Contact: React.FC<{ f: number }> = ({ f }) => <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(13,17,74,${0.9 * at(f, 0)}), rgba(13,17,74,${0.8 * at(f, 0)}))`, alignItems: 'center', textAlign: 'center' }}>
  <div style={{ marginTop: 170, perspective: 1600 }}><Img src={staticFile('card.jpg')} style={{ width: 900, borderRadius: 10, boxShadow: '0 40px 90px rgba(0,0,0,.6)', opacity: at(f, 4), transform: `rotateY(${interpolate(f, [4, 60, 420], [-50, -7, 6], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })}deg) rotateX(4deg)` }} /></div>
  <div style={{ ...rise(f, 24), color: GOLD, font: `400 88px/1.4 ${D}`, marginTop: 52 }}>ఇప్పుడే కాల్ చేయండి</div>
  {B.phones.map((p, i) => <div key={p} style={{ ...rise(f, 32 + i * 8), color: '#fff', font: `700 ${i ? 78 : 78}px/1.36 ${T}`, letterSpacing: 2, fontVariantNumeric: 'tabular-nums' }}>{fmt(p)}</div>)}
  <div style={{ width: 760 * at(f, 58, 26), height: 4, background: GOLD, margin: '30px 0 24px' }} /><div style={{ ...rise(f, 62), color: '#fff', font: `700 47px/1.6 ${T}` }}>{B.addressTe.map((a) => <div key={a}>{a}</div>)}</div><div style={{ ...rise(f, 70), color: '#dfe3ff', font: `500 33px/1.4 ${T}`, marginTop: 14 }}>{B.addressEn}</div></AbsoluteFill>;

export const Overlay: React.FC<{ scenes: S[] }> = ({ scenes }) => { const g = useCurrentFrame(), i = Math.max(0, scenes.findIndex((s) => g < s.from + s.frames)), s = scenes[i], f = g - s.from, p = i ? interpolate(f, [0, WIPE], [0, 1], { extrapolateRight: 'clamp' }) : 1, q = p * p * (3 - 2 * p), titled = s.kind === 'material' || s.kind === 'transport';
  const out = i < scenes.length - 1 ? interpolate(f, [s.frames - 7, s.frames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  return <><AbsoluteFill style={{ background: titled || s.kind === 'intro' ? 'linear-gradient(180deg, rgba(24,22,60,.46) 0%, rgba(24,22,60,.3) 30%, transparent 44%, transparent 72%, rgba(20,10,20,.3) 100%)' : 'none', mixBlendMode: 'multiply' }} /><AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 65% at 50% 52%, transparent 55%, rgba(18,8,4,.3) 100%)' }} />
    <AbsoluteFill style={{ opacity: out }}>{titled && <Title s={s} f={f} />}{s.kind === 'intro' && <Intro s={s} f={f} />}{s.kind === 'brand' && <Brand f={f} />}{s.kind === 'recap' && <Recap f={f} all={scenes} />}{s.kind === 'contact' && <Contact f={f} />}<Subtitle s={s} f={f} /></AbsoluteFill>
    {p < 1 && <div style={{ position: 'absolute', top: 0, bottom: 0, left: q * 1080 - 8, width: 16, background: GOLD, boxShadow: '0 0 90px 30px rgba(255,170,70,.55)' }} />}</>; };
void FPS;
