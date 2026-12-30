import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, Composition, continueRender, delayRender, registerRoot, staticFile } from 'remotion';
import { CEMENT_BRICKS_CONFIRMED, FPS, timeline } from './data';
import { Film } from './World';
import { Overlay } from './Overlay';

const useFonts = () => { const [h] = useState(() => delayRender('fonts')); useEffect(() => { const L = 'U+0000-00FF,U+2000-206F', T = 'U+0951-0952,U+0964-0965,U+0C00-0C7F,U+200C-200D,U+25CC'; const F = (n: string, f: string, w: string, r: string) => new FontFace(n, `url(${staticFile('fonts/' + f + '-normal.woff2')})`, { weight: w, unicodeRange: r }); const fs = [F('Ramabhadra', 'ramabhadra-telugu-400', '400', T), F('Ramabhadra', 'ramabhadra-latin-400', '400', L), ...['500', '700'].flatMap((w) => [F('NotoTe', `noto-sans-telugu-telugu-${w}`, w, T), F('NotoTe', `noto-sans-telugu-latin-${w}`, w, L)])]; Promise.all(fs.map((f) => f.load().then((x) => document.fonts.add(x)))).then(() => continueRender(h)); }, [h]); };
type P = { cement: boolean; bare: boolean };
const Promo: React.FC<P> = ({ cement, bare }) => { useFonts(); const s = useMemo(() => timeline(cement), [cement]); return <AbsoluteFill style={{ background: '#141c74' }}><Film scenes={s} />{!bare && <Overlay scenes={s} />}</AbsoluteFill>; };
const Root: React.FC = () => <Composition id="Promo" component={Promo} width={1080} height={1920} fps={FPS} durationInFrames={1} defaultProps={{ cement: CEMENT_BRICKS_CONFIRMED, bare: false }} calculateMetadata={({ props }) => { const t = timeline(props.cement), l = t[t.length - 1]; return { durationInFrames: l.from + l.frames }; }} />;
registerRoot(Root);
