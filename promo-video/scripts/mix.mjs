// node scripts/mix.mjs <silent.mp4> <out.mp4> : voice per scene + ducked music, normalised for social media
import { execFileSync } from 'child_process';
const { timeline, CEMENT_BRICKS_CONFIRMED: c, FPS } = await import('../src/data.ts');
const [video, out] = process.argv.slice(2), t = timeline(c), total = (t.at(-1).from + t.at(-1).frames) / FPS, f = (s) => `audio/vo-${s.id}.mp3`;
const VOICE_DB = +(process.env.VOICE_DB ?? 1.9), MUSIC_DB = +(process.env.MUSIC_DB ?? -19.6); // fixed gains: automatic levelling lifts the music between lines
const inputs = t.flatMap((s) => ['-i', f(s)]), n = t.length;
const len = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'audio/music.mp3']), tempo = Math.min(1.08, Math.max(0.93, len / total)); // fit the song to the film
const g = t.map((s, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round((s.from / FPS + 0.45) * 1000)}:all=1[v${i}]`);
g.push(t.map((_, i) => `[v${i}]`).join('') + `amix=inputs=${n}:normalize=0:duration=longest,apad,atrim=0:${total},highpass=f=80,volume=${VOICE_DB}dB,alimiter=limit=0.84:level=false,asplit[voice][key]`);
g.push(`[${n + 1}:a]aresample=48000,aformat=channel_layouts=stereo,atempo=${tempo},apad,atrim=0:${total},highpass=f=90,lowpass=f=5000,volume=${MUSIC_DB}dB,afade=t=out:st=${total - 2.5}:d=2.5[song]`);
g.push('[song][key]sidechaincompress=threshold=0.03:ratio=2:attack=150:release=900[duck]', '[duck][voice]amix=inputs=2:normalize=0,alimiter=limit=0.84:level=false[a]');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, ...inputs, '-i', 'audio/music.mp3', '-filter_complex', g.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(total), '-movflags', '+faststart', out], { stdio: 'inherit' });
