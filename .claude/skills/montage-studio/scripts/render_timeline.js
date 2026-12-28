#!/usr/bin/env node
/* Rend une timeline du studio de montage en MP4 (même moteur que l'aperçu : app/comp.js).
   node render_timeline.js timeline.json --media DIR --out film.mp4 [--range a b] [--scale .5] [--workers 4] [--crf 17] [--no-audio]
   node render_timeline.js timeline.json --media DIR --stills 0.5,3,7.2 --out planche.jpg      (contrôle avant rendu)
   DIR contient un fichier par média : <id du média>.<ext> (original de préférence, sinon proxy). */
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { execFileSync, spawn } = require('child_process');
const Comp = require('../app/comp.js'); const APP = path.join(__dirname, '../app');
let pw; for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { pw = require(m); break; } catch (e) {} }
if (!pw) throw new Error('Playwright introuvable');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf(n); return i < 0 ? d : A[i + 1]; }, has = n => A.includes(n);
const P = JSON.parse(fs.readFileSync(A[0], 'utf8')); const MD = opt('--media', '.'), OUT = opt('--out', 'film.mp4'), K = +opt('--scale', 1), N = +opt('--workers', Math.min(4, os.cpus().length));
const fps = P.fps || 30, ri = A.indexOf('--range'), T0 = ri < 0 ? 0 : +A[ri + 1], T1 = ri < 0 ? Comp.length(P) : +A[ri + 2];
const stills = opt('--stills'), times = stills ? stills.split(',').map(Number) : Array.from({ length: Math.round((T1 - T0) * fps) }, (_, i) => T0 + i / fps);
const tmp = fs.mkdtempSync(path.join(opt('--tmp', os.tmpdir()), 'rt-')), run = (c, a, o) => execFileSync(c, a, { maxBuffer: 2 ** 31 - 1, stdio: ['ignore', 'pipe', 'pipe'], ...o });
const files = fs.readdirSync(MD), fileOf = id => { const f = files.find(f => f.replace(/\.[^.]+$/, '') === id); if (!f) throw new Error('Média absent de ' + MD + ' : ' + id); return path.join(MD, f); };
const info = {}; const probe = id => info[id] ||= (() => { const j = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', fileOf(id)])); const v = j.streams.find(s => s.codec_type === 'video'), a = j.streams.find(s => s.codec_type === 'audio'); let w = v && v.width, h = v && v.height; const r = v && Math.abs(+(v.side_data_list || []).map(s => s.rotation).find(x => x != null) || 0); if (r === 90 || r === 270) [w, h] = [h, w]; return { w, h, a: !!a, dur: +j.format.duration, hdr: v && /arib|2084/.test(v.color_transfer || ''), space: v && v.color_space }; })();
const W2 = x => 2 * Math.round(x / 2);
function frames() { // extrait les images sources nécessaires, une suite JPEG par plan
  const map = {}; const jobs = [];
  for (const c of P.clips) { const tr = P.tracks.find(t => t.id === c.track); if (!tr || tr.kind === 'audio' || tr.hide || c.kind !== 'media') continue;
    const [a, b] = Comp.span(P, c), need = times.filter(t => t >= a - 1e-6 && t < b); if (!need.length) continue; const m = probe(c.media); if (!m.w) continue; c.mdur = m.dur;
    const dir = path.join(tmp, c.id); fs.mkdirSync(dir); const z = Math.min(1, Math.max(P.w / m.w, P.h / m.h) * K * Math.max(1, c.scale || 1, ...(c.kf || []).map(k => k.scale || 1)));
    const w = W2(m.w * z), h = W2(m.h * z), vf = `${m.hdr ? 'zscale=t=linear:npl=203,tonemap=hable,zscale=p=bt709:t=bt709:m=bt709:r=tv,' : ''}scale=${w}:${h}:flags=lanczos:out_color_matrix=bt601:out_range=full,format=yuvj444p`;
    map[c.id] = { w: m.w, h: m.h };
    if (stills) need.forEach((t, i) => jobs.push(['-ss', Comp.srcTime(c, t, m.dur).toFixed(4), '-i', fileOf(c.media), '-frames:v', '1', '-vf', vf, '-q:v', '1', path.join(dir, times.indexOf(t) + '.jpg')]));
    else { const i0 = times.indexOf(need[0]), raw = (c.in || 0) + (need[0] - c.start) * Comp.speed(c), s = Math.max(0, raw); map[c.id].i0 = i0; map[c.id].lead = Math.round((s - raw) / Comp.speed(c) * fps);
      jobs.push(['-ss', s.toFixed(4), '-t', (need.length / fps * Comp.speed(c) + .5).toFixed(4), '-i', fileOf(c.media), '-vf', `setpts=(PTS-STARTPTS)/${Comp.speed(c)},fps=${fps},${vf}`, '-frames:v', String(need.length), '-q:v', '1', '-start_number', '0', path.join(dir, '%d.jpg')]); } }
  jobs.forEach(j => run('ffmpeg', ['-y', '-v', 'error', ...j])); for (const id in map) map[id].n = fs.readdirSync(path.join(tmp, id)).length; return map;
}
function audio() {
  const SR = 48000, L = Math.round((T1 - T0) * SR), mix = [new Float32Array(L), new Float32Array(L)]; let any = false;
  for (const c of P.clips) { if (c.kind !== 'media' || (c.vol ?? 1) <= 0) continue; const tr = P.tracks.find(t => t.id === c.track); if (!tr || tr.mute) continue; const m = probe(c.media); if (!m.a) continue;
    const [a, b] = Comp.span(P, c), s0 = Math.max(a, T0), s1 = Math.min(b, T1); if (s1 <= s0) continue; const sp = Comp.speed(c), raw = (c.in || 0) + (s0 - c.start) * sp, s = Math.max(0, raw), skip = (s - raw) / sp;
    const tempo = []; let q = sp; while (q > 2) { tempo.push('atempo=2'); q /= 2; } while (q < .5) { tempo.push('atempo=.5'); q /= .5; } if (Math.abs(q - 1) > 1e-3) tempo.push('atempo=' + q);
    const buf = run('ffmpeg', ['-v', 'error', '-ss', s.toFixed(5), '-t', ((s1 - s0) * sp).toFixed(5), '-i', fileOf(c.media), '-vn', '-af', [...tempo, 'aresample=48000'].join(','), '-ac', '2', '-f', 'f32le', '-']), d = new Float32Array(buf.buffer, buf.byteOffset, buf.length >> 2), o = Math.round((s0 - T0 + skip) * SR), n = Math.min(d.length >> 1, L - o); any = true;
    for (let i = 0; i < n; i += 240) { const g0 = Comp.gain(P, c, T0 + (o + i) / SR), g1 = Comp.gain(P, c, Math.min(b - 1e-4, T0 + (o + i + 240) / SR)); for (let j = i; j < Math.min(n, i + 240); j++) { const g = g0 + (g1 - g0) * (j - i) / 240; mix[0][o + j] += d[2 * j] * g; mix[1][o + j] += d[2 * j + 1] * g; } } }
  if (!any) return null; const il = new Float32Array(L * 2); for (let i = 0; i < L; i++) { il[2 * i] = mix[0][i]; il[2 * i + 1] = mix[1][i]; } const f = path.join(tmp, 'mix.f32'); fs.writeFileSync(f, Buffer.from(il.buffer));
  const inp = ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', f], tgt = `loudnorm=I=${P.lufs ?? -14}:TP=-1.5:LRA=11`, r = require('child_process').spawnSync('ffmpeg', ['-hide_banner', ...inp, '-af', tgt + ':print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, j = JSON.parse(r.slice(r.lastIndexOf('{'), r.lastIndexOf('}') + 1));
  const w = path.join(tmp, 'mix.wav'), ok = isFinite(+j.input_i) && +j.input_i > -60; run('ffmpeg', ['-y', '-v', 'error', ...inp, '-af', ok ? `${tgt}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=192000,alimiter=limit=0.75:level=false:attack=2:release=60,aresample=48000` : 'anull', '-c:a', 'pcm_s24le', w]); return w;
}
(async () => {
  const t00 = Date.now(), map = frames(), imgs = {}; for (const c of P.clips) if (c.kind === 'image') { const m = probe(c.media); imgs[c.media] = { w: m.w, h: m.h }; }
  const PAGE = `<!DOCTYPE html><style>@font-face{font-family:Sora;src:url(/fonts/sora.woff2);font-weight:100 800}@font-face{font-family:Cairo;src:url(/fonts/cairo.woff2);font-weight:200 1000}</style><canvas id=c></canvas><script src=/comp.js></script>`;
  const mime = { '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
  const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (q.method === 'POST') { const b = []; q.on('data', d => b.push(d)); q.on('end', () => { fs.writeFileSync(path.join(tmp, 'o' + path.basename(u) + '.jpg'), Buffer.concat(b)); r.end(); }); return; }
    if (u === '/') { r.setHeader('content-type', 'text/html'); return r.end(PAGE); } const f = u.startsWith('/f/') ? path.join(tmp, u.slice(3)) : u.startsWith('/m/') ? fileOf(u.slice(3)) : path.join(APP, u); fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(d); }); }).listen(0);
  const port = srv.address().port, br = await pw.chromium.launch({ args: ['--no-sandbox'] }); let next = 0, done = 0;
  const worker = async () => { const pg = await br.newPage(); pg.on('pageerror', e => { console.error(e); process.exitCode = 1; }); await pg.goto(`http://127.0.0.1:${port}/`);
    await pg.evaluate(async ({ P, K, map, imgs }) => { await Promise.all([document.fonts.load('700 40px Sora'), document.fonts.load('700 40px Cairo', 'سلام')]); const cv = document.getElementById('c'); cv.width = Math.round(P.w * K); cv.height = Math.round(P.h * K); const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high'; const st = {}; const load = async u => { const r = await fetch(u); return r.ok ? createImageBitmap(await r.blob()) : null; }; st.logo = await load('/logo.png'); for (const id in imgs) st[id] = await load('/m/' + id);
      window.go = async (i, t, still) => { const fr = {}; for (const c of P.clips) { const m = map[c.id]; if (!m) continue; const [a, b] = Comp.span(P, c); if (t < a - 1e-6 || t >= b) continue; const n = still ? i : Math.min(m.n - 1, Math.max(0, i - m.i0 - m.lead)); fr[c.id] = await load(`/f/${c.id}/${n}.jpg`); }
        ctx.setTransform(K, 0, 0, K, 0, 0); const ok = Comp.draw(ctx, P, t, c => c.kind === 'logo' ? { img: st.logo, w: 1, h: 1 } : c.kind === 'image' ? { img: st[c.media], ...imgs[c.media] } : fr[c.id] ? { img: fr[c.id], w: map[c.id].w, h: map[c.id].h } : null); const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', .98)); await fetch('/o/' + i, { method: 'POST', body: b }); Object.values(fr).forEach(f => f && f.close()); return ok; }; }, { P, K, map, imgs });
    for (;;) { const i = next++; if (i >= times.length) break; if (!await pg.evaluate(([i, t, s]) => go(i, t, s), [i, times[i], !!stills])) console.error(`image manquante à ${times[i].toFixed(2)} s`); if (++done % 150 === 0) console.log(`${done}/${times.length} images`); } };
  await Promise.all(Array.from({ length: Math.min(N, times.length) }, worker)); await br.close(); srv.close();
  if (stills) { const c = Math.min(6, times.length); run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(tmp, 'o%d.jpg'), '-vf', `scale=${opt('--tile', 360)}:-2,tile=${c}x${Math.ceil(times.length / c)}:padding=8:color=0x222222`, '-frames:v', '1', '-q:v', '2', OUT]); }
  else { const au = has('--no-audio') ? null : audio(); run('ffmpeg', ['-y', '-v', 'error', '-framerate', String(fps), '-i', path.join(tmp, 'o%d.jpg'), ...(au ? ['-i', au] : []), '-vf', 'scale=in_range=pc:in_color_matrix=bt601,format=gbrp,scale=out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', opt('--preset', 'slow'), '-crf', opt('--crf', '17'), ...(opt('--maxrate') ? ['-maxrate', opt('--maxrate'), '-bufsize', opt('--maxrate')] : []), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', ...(au ? ['-c:a', 'aac', '-b:a', '192k'] : []), '-movflags', '+faststart', OUT]); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log(`${OUT} · ${times.length} images · ${((Date.now() - t00) / 1000).toFixed(0)} s`);
})().catch(e => { console.error(e); process.exit(1); });
