/* Moteur d'image et de son du montage BitEye. Le même fichier sert à l'aperçu (page) et au rendu final (render_timeline.js).
   Une timeline = {w,h,fps,tracks:[{id,kind,name,mute,hide,role,duck}],clips:[…],markers:[…]}. Voir SKILL.md pour le format. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Comp = make(); })(this, function () {
  'use strict';
  const C = { night: '#022539', night2: '#0B3550', turq: '#03DA9F', soft: '#EAEEF1' };
  const EPS = 0.021;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const io = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const out = k => 1 - Math.pow(1 - clamp(k), 3);
  const end = c => c.start + c.dur;
  const isVisual = tr => tr.kind !== 'audio';
  const onTrack = (p, id) => p.clips.filter(c => c.track === id).sort((a, b) => a.start - b.start);
  const prevOf = (p, c) => p.clips.find(o => o !== c && o.track === c.track && Math.abs(end(o) - c.start) < EPS);
  const nextOf = (p, c) => p.clips.find(o => o !== c && o.track === c.track && Math.abs(o.start - end(c)) < EPS);
  const length = p => p.clips.reduce((m, c) => Math.max(m, end(c)), 0);
  const speed = c => c.speed || 1;
  // Prolongement d'un plan sous une transition (moitié avant la coupe, moitié après).
  const head = (p, c) => c.tin && c.tin.type !== 'coupe' && prevOf(p, c) ? c.tin.dur / 2 : 0;
  const tail = (p, c) => { const n = nextOf(p, c); return n ? head(p, n) : 0; };
  const span = (p, c) => [Math.max(0, c.start - head(p, c)), end(c) + tail(p, c)];
  const VIT = { accel: k => .45 + 1.65 * k * k, freine: k => 2.1 - 3.3 * k + 1.65 * k * k, coup: k => k < .3 || k > .7 ? 1.55 : .175 };
  const rate = (c, t) => c.gel ? 0 : speed(c) * (VIT[c.courbe] ? VIT[c.courbe](clamp((t - c.start) / c.dur)) : 1);
  function adv(c, u) { const f = VIT[c.courbe]; if (!f || u <= 0) return u * (f ? f(0) : 1); const k = Math.min(u, c.dur), n = 40; let a = 0; for (let i = 0; i < n; i++) a += f((i + .5) * k / n / c.dur) * k / n; return a + (u > k ? (u - k) * f(1) : 0); }
  const srcTime = (c, t, max) => clamp((c.in || 0) + (c.gel ? 0 : adv(c, t - c.start) * speed(c)), 0, Math.max(0, (max || 1e9) - 0.04));
  const special = c => !!(c.gel || VIT[c.courbe]); // plan sans son propre, images choisies une à une

  /* ---------- son ---------- */
  function voiceLevel(p, t) { // 0..1 : présence d'une voix à l'instant t, avec rampe de 0,3 s
    let v = 0;
    for (const tr of p.tracks) if (tr.role === 'voix' && !tr.mute) for (const c of p.clips) if (c.track === tr.id && (c.vol ?? 1) > 0.02)
      v = Math.max(v, clamp((t - c.start + .3) / .3) * clamp((end(c) + .3 - t) / .3));
    return v;
  }
  function gain(p, c, t) {
    const tr = p.tracks.find(x => x.id === c.track); if (!tr || tr.mute || c.kind === 'text' || c.kind === 'image' || c.kind === 'color' || c.kind === 'effet' || special(c)) return 0;
    const [a, b] = span(p, c); if (t < a || t >= b) return 0;
    let g = c.vol ?? 1; const h = head(p, c), q = tail(p, c);
    if (h) g *= Math.sin(clamp((t - a) / (2 * h)) * Math.PI / 2);
    if (q) g *= Math.cos(clamp((t - (b - 2 * q)) / (2 * q)) * Math.PI / 2);
    if (c.fadeIn) g *= clamp((t - c.start) / c.fadeIn);
    if (c.fadeOut) g *= clamp((end(c) - t) / c.fadeOut);
    if (tr.duck) g *= Math.pow(10, -Math.abs(tr.duck) * voiceLevel(p, t) / 20);
    return g;
  }

  /* ---------- calques de travail ---------- */
  const BUF = {};
  function buf(n, w, h, o) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); let b = BUF[n]; if (!b) { const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); b = BUF[n] = { c, x: c.getContext('2d', o) }; } if (b.c.width !== w || b.c.height !== h) { b.c.width = w; b.c.height = h; } else { b.x.setTransform(1, 0, 0, 1, 0, 0); b.x.globalAlpha = 1; b.x.globalCompositeOperation = 'source-over'; b.x.filter = 'none'; b.x.clearRect(0, 0, w, h); } return b; }
  const scaleOf = ctx => ctx.getTransform().a || 1;
  function layer(ctx, p, n, fn) { const k = scaleOf(ctx), b = buf(n, p.w * k, p.h * k); b.x.setTransform(k, 0, 0, k, 0, 0); fn(b.x); return b.c; }
  const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  /* Dessine un calque plein cadre transformé, prolongé par ses reflets : aucun bord noir pendant un mouvement. */
  function mirror(ctx, p, img, o) { const W = p.w, H = p.h, z = o.scale || 1, fx = (o.fx ?? .5) * W, fy = (o.fy ?? .5) * H; ctx.save(); ctx.globalAlpha *= o.alpha ?? 1; ctx.translate(fx + (o.dx || 0), fy + (o.dy || 0)); if (o.rot) ctx.rotate(o.rot); ctx.scale(z, z); ctx.translate(-fx, -fy);
    const nx = o.dx || o.rot || z < 1 ? 1 : 0, ny = o.dy || o.rot || z < 1 ? 1 : 0; for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) { ctx.save(); ctx.translate(i * W + (i ? W : 0), j * H + (j ? H : 0)); ctx.scale(i ? -1 : 1, j ? -1 : 1); if (i) ctx.translate(0, 0); ctx.drawImage(img, 0, 0, W, H); ctx.restore(); } ctx.restore(); }
  /* Flou de mouvement : moyenne de n copies le long du trajet f(k), k de -0,5 à 0,5. */
  const Q = { flou: 1 }; // le rendu final double les échantillons du flou de mouvement
  function motion(ctx, p, img, n, f, alpha = 1) { n = n > 1 ? Math.round(n * Q.flou) : 1; for (let i = 0; i < n; i++) mirror(ctx, p, img, { ...f(n > 1 ? i / (n - 1) - .5 : 0), alpha: alpha / (i + 1) }); }
  function cut(s, w, h) { // personne détourée : la moitié basse du fichier porte le masque
    const b = buf('cut', w, h), q = Math.min(1, 720 / w), m = buf('mat', w * q, h * q, { willReadFrequently: true }); m.x.drawImage(s.img, 0, s.sh, s.sw, s.sh, 0, 0, m.c.width, m.c.height); const d = m.x.getImageData(0, 0, m.c.width, m.c.height), a = d.data; for (let i = 0; i < a.length; i += 4) a[i + 3] = a[i]; m.x.putImageData(d, 0, 0);
    b.x.drawImage(s.img, 0, 0, s.sw, s.sh, 0, 0, w, h); b.x.globalCompositeOperation = 'destination-in'; b.x.imageSmoothingQuality = 'high'; b.x.drawImage(m.c, 0, 0, w, h); return b.c; }

  /* ---------- image ---------- */
  function key(c, t, name, def) { // image clé : c.kf = [{t (s depuis le début du plan), scale, x, y, rot, opacity}]
    const base = c[name] ?? def, ks = (c.kf || []).filter(k => k[name] != null).sort((a, b) => a.t - b.t); if (!ks.length) return base;
    const u = t - c.start; if (u <= ks[0].t) return ks[0][name]; const l = ks[ks.length - 1]; if (u >= l.t) return l[name];
    for (let i = 1; i < ks.length; i++) if (u <= ks[i].t) { const a = ks[i - 1], b = ks[i], k = (u - a.t) / Math.max(1e-6, b.t - a.t); return a[name] + (b[name] - a[name]) * (c.lin ? k : k * k * (3 - 2 * k)); }
    return base;
  }
  function filterOf(c, k, blur) {
    const g = c.grade || {}, f = [];
    if (g.exp) f.push(`brightness(${1 + g.exp})`); if (g.con) f.push(`contrast(${1 + g.con})`); if (g.sat) f.push(`saturate(${1 + g.sat})`);
    if (blur) f.push(`blur(${(blur * k).toFixed(2)}px)`); return f.join(' ') || 'none';
  }
  function drawMedia(ctx, p, c, t, get, m) {
    const F = c.cadre, W = p.w * (F ? F.w : 1), H = p.h * (F ? F.h : 1), s = get(c, srcTime(c, t, c.mdur)); if (!s && c.kind !== 'color') return false; if (s && !s.sw) { s.sw = s.img.videoWidth || s.img.naturalWidth || s.img.width; s.sh = (s.img.videoHeight || s.img.naturalHeight || s.img.height) / (s.pack ? 2 : 1); }
    const op = key(c, t, 'opacity', 1) * (m.alpha ?? 1); if (op <= .002) return true;
    ctx.save(); ctx.globalAlpha = op;
    if (m.clip) { ctx.beginPath(); ctx.rect(...m.clip); ctx.clip(); }
    if (m.dx || m.dy) ctx.translate(m.dx || 0, m.dy || 0);
    if (c.kind === 'color') { ctx.fillStyle = c.color || C.night; ctx.fillRect(F ? F.x * p.w : 0, F ? F.y * p.h : 0, W, H); ctx.restore(); return true; }
    if (F) { ctx.translate(F.x * p.w, F.y * p.h); ctx.beginPath(); ctx.roundRect(0, 0, W, H, (F.r || 0) * p.w); ctx.clip(); }
    const k = ctx.getTransform().a || 1, fit = c.fit || 'cover', cov = Math.max(W / s.w, H / s.h), con = Math.min(W / s.w, H / s.h);
    if (fit === 'flou') { // la source entière sur son propre fond flouté
      ctx.filter = `blur(${(W * .035 * k).toFixed(1)}px) brightness(.55)`; const z = cov * 1.15; ctx.drawImage(s.img, 0, 0, s.sw || s.w, s.sh || s.h, W / 2 - s.w * z / 2, H / 2 - s.h * z / 2, s.w * z, s.h * z);
    }
    const z = (fit === 'cover' ? cov : con) * key(c, t, 'scale', 1) * (m.scale || 1);
    ctx.translate(W / 2 + key(c, t, 'x', 0) * W, H / 2 + key(c, t, 'y', 0) * H); const r = key(c, t, 'rot', 0); if (r) ctx.rotate(r * Math.PI / 180);
    if (c.flip) ctx.scale(-1, 1);
    ctx.filter = filterOf(c, k, m.blur);
    const w = s.w * z, h = s.h * z;
    const put = (img, sw, sh, x, y) => ctx.drawImage(img, 0, 0, sw, sh, x, y, w, h);
    if (c.sujet && s.pack) { const cw = Math.min(s.w * 2, w * k), ch = cw * h / w, q = cut(s, cw, ch), gw = q.width, gh = q.height;
      if (c.contour) { const o = buf('sil', gw, gh); o.x.drawImage(q, 0, 0); o.x.globalCompositeOperation = 'source-in'; o.x.fillStyle = c.contour.color || '#fff'; o.x.fillRect(0, 0, gw, gh); const r = (c.contour.w || .008) * p.w; for (let i = 0; i < 20; i++) put(o.c, gw, gh, -w / 2 + Math.cos(i / 20 * 6.2832) * r, -h / 2 + Math.sin(i / 20 * 6.2832) * r); }
      if (c.ombre) { ctx.shadowColor = `rgba(0,8,16,${c.ombre})`; ctx.shadowBlur = p.w * .05 * k; } put(q, gw, gh, -w / 2, -h / 2); ctx.restore(); return true; }
    const SW = s.sw || s.w, SH = s.sh || s.h;
    if (m.smear) { const n = 9; for (let i = 0; i < n; i++) { ctx.globalAlpha = op / (i + 1); put(s.img, SW, SH, -w / 2 + m.smear * (i / (n - 1) - .5), -h / 2); } }
    else put(s.img, SW, SH, -w / 2, -h / 2);
    ctx.filter = 'none'; const T = c.grade && c.grade.temp;
    if (T) { ctx.globalAlpha = op * Math.abs(T) * .5; ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = T > 0 ? '#ff8a1e' : '#1e78ff'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    ctx.restore(); return true;
  }
  const veil = (ctx, p, col, a) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = col; ctx.fillRect(0, 0, p.w, p.h); ctx.restore(); };
  function drawPair(ctx, p, A, B, t, get) {
    const d = B.tin.dur, k = clamp((t - (B.start - d / 2)) / d), e = io(k), W = p.w, H = p.h, one = (c, m) => drawAny(ctx, p, c, t, get, m || {});
    switch (B.tin.type) {
      case 'noir': case 'blanc': one(k < .5 ? A : B); veil(ctx, p, B.tin.type === 'noir' ? '#000' : '#fff', 1 - Math.abs(2 * k - 1)); break;
      case 'glisse': one(A, { dx: -e * W }); one(B, { dx: (1 - e) * W }); break;
      case 'monte': one(A, { dy: -e * H }); one(B, { dy: (1 - e) * H }); break;
      case 'balayage': { const v = Math.sin(k * Math.PI) * W * .32; one(A, { dx: -e * W, smear: v }); one(B, { dx: (1 - e) * W, smear: v }); break; }
      case 'zoom': if (k < .5) one(A, { scale: 1 + e * 1.1, blur: k * 14 }); else one(B, { scale: 1 + (1 - e) * .55, blur: (1 - k) * 14 }); break;
      case 'volet': one(A); one(B, { clip: [W * (1 - e), 0, W * e + 1, H] }); break;
      case 'fouet': case 'fouetg': case 'fouetb': case 'fouetr': { const a = layer(ctx, p, 'A', x => drawAny(x, p, A, t, get, {})), b = layer(ctx, p, 'B', x => drawAny(x, p, B, t, get, {})), y = B.tin.type === 'fouetr' || B.tin.type === 'fouetb', sg = B.tin.type === 'fouetg' || B.tin.type === 'fouetb' ? 1 : -1, L = y ? H : W, first = k < .5, q = first ? Math.pow(k * 2, 2.4) : Math.pow((1 - k) * 2, 2.4), off = sg * L * .92 * q * (first ? 1 : -1), bl = L * .62 * Math.pow(first ? k * 2 : (1 - k) * 2, 1.5); motion(ctx, p, first ? a : b, bl < 6 ? 1 : 22, u => ({ [y ? 'dy' : 'dx']: off + u * bl })); break; }
      case 'traverse': { const a = layer(ctx, p, 'A', x => drawAny(x, p, A, t, get, {})), b = layer(ctx, p, 'B', x => drawAny(x, p, B, t, get, {})), fx = B.tin.x ?? .5, fy = B.tin.y ?? .5, z = Math.pow(B.tin.z || 5, k * k * (3 - 2 * k)), kb = clamp((k - .42) / .3); if (kb < 1) motion(ctx, p, a, k < .05 ? 1 : 14, u => ({ scale: Math.max(1, z * (1 + u * .28 * Math.sin(k * Math.PI))), fx, fy })); if (kb > 0) motion(ctx, p, b, k > .95 ? 1 : 12, u => ({ scale: (.62 + .38 * out((k - .42) / .58)) * (1 + u * .22 * (1 - k)) }), kb); break; }
      case 'punch': { const a = layer(ctx, p, 'A', x => drawAny(x, p, A, t, get, {})), b = layer(ctx, p, 'B', x => drawAny(x, p, B, t, get, {})), f = k < .5, q = f ? Math.pow(k * 2, 2.6) : Math.pow((1 - k) * 2, 2.6); motion(ctx, p, f ? a : b, q < .02 ? 1 : 16, u => ({ scale: (f ? 1 + q * 1.5 : 1 + q * .9) * (1 + u * .5 * q) })); break; }
      case 'rotation': { const a = layer(ctx, p, 'A', x => drawAny(x, p, A, t, get, {})), b = layer(ctx, p, 'B', x => drawAny(x, p, B, t, get, {})), f = k < .5, q = f ? Math.pow(k * 2, 2.5) : Math.pow((1 - k) * 2, 2.5); motion(ctx, p, f ? a : b, q < .02 ? 1 : 16, u => ({ rot: (f ? 1 : -1) * q * 1.25 + u * .5 * q, scale: 1 + q * .5 })); break; }
      case 'oeil': { one(A); const z = Math.pow(e, 1.4) * Math.hypot(W, H) * 1.9, eye = r => { ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(0, -r * 1.02, r, 0); ctx.quadraticCurveTo(0, r * 1.02, -r, 0); ctx.closePath(); }; const cx = (B.tin.x ?? .5) * W, cy = (B.tin.y ?? .5) * H, pl = (g, r, f) => { ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.42 * (1 - k)); eye(r); f(); }; pl(0, z * 1.22 + W * .02 * Math.min(1, k * 8), () => { ctx.fillStyle = C.turq; ctx.fill(); ctx.restore(); }); pl(0, z * 1.1, () => { ctx.fillStyle = C.night; ctx.fill(); ctx.restore(); }); pl(0, z, () => { ctx.clip(); ctx.rotate(.42 * (1 - k)); ctx.translate(-cx, -cy); one(B, { scale: 1.18 - .18 * e }); ctx.restore(); }); break; }
      case 'glitch': { const L = layer(ctx, p, 'A', x => drawAny(x, p, k < .5 ? A : B, t, get, {})), g = Math.sin(k * Math.PI), f = Math.floor(t * 18); split(ctx, p, L, W * .035 * g); const kk = L.width / W; for (let i = 0; i < 9; i++) if (hash(f * 9 + i) < g) { const y = hash(f + i * 7) * H, h = (.015 + .1 * hash(i + f * 3)) * H, dx = (hash(i * 5 + f) - .5) * W * .5 * g; ctx.drawImage(L, 0, y * kk, L.width, Math.max(1, Math.min(h * kk, L.height - y * kk)), dx, y, W, h); } break; }
      case 'lumiere': { one(A); one(B, { alpha: clamp((k - .3) / .4) }); leak(ctx, p, k, Math.sin(k * Math.PI)); break; }
      case 'bandes': { one(A); const n = 6, b = layer(ctx, p, 'B', x => drawAny(x, p, B, t, get, {})), kk = b.width / W; for (let i = 0; i < n; i++) { const q = io(clamp((k * 1.6 - i * .6 / (n - 1)))), w = W / n; ctx.drawImage(b, i * w * kk, 0, w * kk, b.height, i * w, (i % 2 ? 1 : -1) * (1 - q) * H, w + .5, H); } break; }
      case 'empile': { const a = layer(ctx, p, 'A', x => drawAny(x, p, A, t, get, {})); ctx.fillStyle = C.night; ctx.fillRect(0, 0, W, H); mirror2(ctx, p, a, 1 - .14 * e, 1 - .55 * e); ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = W * .06 * scaleOf(ctx); ctx.fillStyle = C.night; ctx.fillRect(0, (1 - e) * H, W, H); ctx.restore(); one(B, { dy: (1 - e) * H }); break; }
      default: one(A); one(B, { alpha: k });
    }
  }
  function mirror2(ctx, p, img, z, al) { ctx.save(); ctx.globalAlpha *= al; ctx.translate(p.w / 2, p.h / 2); ctx.scale(z, z); ctx.beginPath(); ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, p.w * .04 * (1 - z) * 7); ctx.clip(); ctx.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
  function split(ctx, p, img, d) { // décalage rouge / cyan
    if (d < .5) { ctx.drawImage(img, 0, 0, p.w, p.h); return; } const one = (n, col) => { const b = buf(n, img.width, img.height); b.x.drawImage(img, 0, 0); b.x.globalCompositeOperation = 'multiply'; b.x.fillStyle = col; b.x.fillRect(0, 0, img.width, img.height); return b.c; }, r = one('r', '#f00'), g = one('g', '#0ff');
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, p.w, p.h); ctx.globalCompositeOperation = 'lighter'; const v = d * p.h / p.w; ctx.drawImage(r, -2 * d, -v, p.w + 2 * d, p.h + 2 * v); ctx.drawImage(g, 0, -v, p.w + 2 * d, p.h + 2 * v); ctx.restore(); }
  function leak(ctx, p, k, a) { if (a <= 0) return; const W = p.w, H = p.h; ctx.save(); ctx.globalCompositeOperation = 'screen'; for (const [x, y, r, col] of [[-.2 + 1.3 * k, .25, .85, '255,140,50'], [.1 + 1.1 * k, .8, .7, '255,70,60'], [-.35 + 1.5 * k, .55, .55, '255,220,150']]) { const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * Math.max(W, H) * .75); g.addColorStop(0, `rgba(${col},${.85 * a})`); g.addColorStop(.5, `rgba(${col},${.3 * a})`); g.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); } ctx.restore(); }
  /* Effets posés sur une piste : ils agissent sur tout ce qui est dessous. */
  const FX = { impact: ['Coup de zoom', .45, 'Impacts'], secousse: ['Secousse', .5, 'Impacts'], flash: ['Flash', .35, 'Impacts'], rgb: ['Décalage de couleurs', .5, 'Impacts'], glitch: ['Bug numérique', .4, 'Impacts'], flou: ['Mise au point', .7, 'Ambiance'], fuite: ['Fuite de lumière', 1.6, 'Ambiance'], lueur: ['Lueur douce', 3, 'Ambiance'], vignette: ['Vignette', 4, 'Ambiance'], grain: ['Grain film', 4, 'Ambiance'], cinema: ['Bandes cinéma', 4, 'Ambiance'], nb: ['Noir et blanc', 3, 'Ambiance'], nuit: ['Assombrir', 3, 'Ambiance'], miroir: ['Miroir', 2, 'Illusions'], tunnel: ['Tunnel infini', 1.6, 'Illusions'], mosaique: ['Écrans multiples', 1.2, 'Illusions'] };
  let NOISE = null; function noise() { if (NOISE) return NOISE; const b = buf('noise', 256, 256), d = b.x.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (hash(i * .37) + hash(i * 1.73) - 1) * 150; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } b.x.putImageData(d, 0, 0); return NOISE = b.c; }
  function applyFx(ctx, p, c, t) { const u = t - c.start, k = clamp(u / c.dur), f = c.force ?? 1, W = p.w, H = p.h, dec = Math.pow(1 - k, 2), edge = Math.min(1, u / Math.min(.3, c.dur / 3), c.net ? 1 : (c.dur - u) / Math.min(.3, c.dur / 3)), snap = () => { const s = buf('fx', ctx.canvas.width, ctx.canvas.height); s.x.drawImage(ctx.canvas, 0, 0); return s.c; };
    ctx.save(); switch (c.fx) {
      case 'impact': { const s = snap(), a = f * .17 * Math.exp(-k * 5) * (1 - k); motion(ctx, p, s, a < .004 ? 1 : 8, q => ({ scale: 1 + a + Math.abs(q) * a * .8 })); break; }
      case 'secousse': { const s = snap(), a = f * W * .022 * dec, q = n => Math.sin(u * 61 + n * 2.1) * .6 + Math.sin(u * 97 + n * 5.3) * .4; mirror(ctx, p, s, { dx: a * q(1) || .01, dy: a * q(4) || .01, rot: f * .012 * dec * q(7), scale: 1 + .03 * f * dec }); break; }
      case 'flash': ctx.globalAlpha = clamp(f * dec); ctx.fillStyle = c.color || '#fff'; ctx.fillRect(0, 0, W, H); break;
      case 'rgb': split(ctx, p, snap(), f * W * .02 * dec); break;
      case 'glitch': { const s = snap(), kk = s.width / W, n = Math.floor(u * 18); split(ctx, p, s, f * W * .02 * (.4 + hash(n))); for (let i = 0; i < 7; i++) if (hash(n * 7 + i) < .6) { const y = hash(n + i * 3) * H, h = (.01 + .07 * hash(i + n)) * H; ctx.drawImage(s, 0, y * kk, s.width, Math.max(1, Math.min(h * kk, s.height - y * kk)), (hash(i * 9 + n) - .5) * W * .3 * f, y, W, h); } break; }
      case 'flou': { const s = snap(), b = f * 26 * dec * scaleOf(ctx); if (b > .4) { ctx.filter = `blur(${b.toFixed(1)}px)`; mirror(ctx, p, s, { scale: 1.06 }); } break; }
      case 'fuite': leak(ctx, p, k, f * .8 * Math.sin(k * Math.PI)); break;
      case 'lueur': { const s = snap(), g = buf('glow', s.width / 4, s.height / 4); g.x.filter = `blur(${(W * .006 * scaleOf(ctx)).toFixed(1)}px) contrast(1.25)`; g.x.drawImage(s, 0, 0, g.c.width, g.c.height); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = clamp(.5 * f * edge); ctx.drawImage(g.c, 0, 0, W, H); break; }
      case 'vignette': { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .42, W / 2, H / 2, Math.hypot(W, H) * .56); g.addColorStop(0, 'rgba(1,14,24,0)'); g.addColorStop(1, `rgba(1,14,24,${clamp(.62 * f)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); break; }
      case 'grain': { const n = noise(), z = W / 1080 * 1.6, i = Math.floor(t * 24); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = clamp(.22 * f); ctx.scale(z, z); const ox = hash(i) * 256, oy = hash(i + .5) * 256; for (let x = -ox; x < W / z; x += 256) for (let y = -oy; y < H / z; y += 256) ctx.drawImage(n, x, y); break; }
      case 'cinema': { const h = H * .09 * f * out(u / .5) * out((c.dur - u) / .4); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h + 1); break; }
      case 'nb': { ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = clamp(f * edge); ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); break; }
      case 'nuit': ctx.globalAlpha = clamp(.72 * f * edge); ctx.fillStyle = c.color || C.night; ctx.fillRect(0, 0, W, H); break;
      case 'miroir': { const s = snap(), q = s.width / 2; ctx.drawImage(s, 0, 0, q, s.height, 0, 0, W / 2, H); ctx.translate(W, 0); ctx.scale(-1, 1); ctx.drawImage(s, 0, 0, q, s.height, 0, 0, W / 2, H); break; }
      case 'tunnel': { const s = snap(), z0 = 1 + k * .9; for (let i = 0; i < 6; i++) { const z = z0 * Math.pow(.62, i); ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(i * .06 * f * Math.sin(k * 3.14)); ctx.scale(z, z); if (i) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30 * scaleOf(ctx); } ctx.drawImage(s, -W / 2, -H / 2, W, H); ctx.restore(); } break; }
      case 'mosaique': { const s = snap(), n = f > 1.2 ? 3 : 2; ctx.fillStyle = C.night; ctx.fillRect(0, 0, W, H); for (let i = 0; i < n * n; i++) { const q = out((u - i * .04) / .3), w = W / n, h = H / n, x = (i % n) * w, y = Math.floor(i / n) * h; ctx.globalAlpha = q; ctx.drawImage(s, x + w * (1 - q) * .2 + 3, y + h * (1 - q) * .2 + 3, w * (.6 + .4 * q) - 6, h * (.6 + .4 * q) - 6); } break; }
    } ctx.restore(); }
  /* Entrée et sortie d'un plan, d'un titre ou d'un cadre. */
  const MOVES = { gauche: 'Glisse depuis la gauche', droite: 'Glisse depuis la droite', haut: 'Tombe du haut', bas: 'Monte du bas', pop: 'Surgit', choc: 'Frappe', fondu: 'Fondu' };
  function drawAny(ctx, p, c, t, get, m) { let k = 1, y = null; if (c.entree) { const q = clamp((t - c.start) / (c.entree.dur || .4)); if (q < 1) { k = out(q); y = c.entree.type; } } if (c.sortie) { const q = clamp((end(c) - t) / (c.sortie.dur || .3)); if (q < 1) { k = q * q * (3 - 2 * q); y = c.sortie.type; } } if (!y) return drawOne(ctx, p, c, t, get, m);
    const r = 1 - k, F = c.cadre, cx = p.w * (F ? F.x + F.w / 2 : c.text?.x ?? .5), cy = p.h * (F ? F.y + F.h / 2 : c.text?.y ?? .5); ctx.save(); let al = 1; if (y === 'gauche') ctx.translate(-r * p.w, 0); else if (y === 'droite') ctx.translate(r * p.w, 0); else if (y === 'haut') ctx.translate(0, -r * p.h); else if (y === 'bas') ctx.translate(0, r * p.h); else { al = clamp(k * 1.6); const z = y === 'pop' ? .6 + .4 * k + .08 * Math.sin(k * Math.PI) : y === 'choc' ? 1 + r * r * 1.4 : 1; ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-cx, -cy); }
    const ok = drawOne(ctx, p, c, t, get, { ...m, alpha: (m?.alpha ?? 1) * al }); ctx.restore(); return ok; }
  function drawOne(ctx, p, c, t, get, m) { return c.kind === 'text' ? drawText(ctx, p, c, t, get, m) : drawMedia(ctx, p, c, t, get, m); }
  /* Dessine la timeline à l'instant t. get(clip, tSource) → {img,w,h} ou null (image pas encore prête). Rend false s'il manque une image. */
  function draw(ctx, p, t, get) {
    let ok = true; ctx.save(); ctx.fillStyle = p.bg || '#000'; ctx.fillRect(0, 0, p.w, p.h); ctx.restore();
    const need = (c, s) => { const r = get(c, s); if (!r && (c.kind === 'media' || c.kind === 'image')) ok = false; return r; };
    for (const tr of [...p.tracks].reverse()) {
      if (!isVisual(tr) || tr.hide) continue;
      const act = onTrack(p, tr.id).filter(c => { const [a, b] = span(p, c); return t >= a - 1e-6 && t < b - 1e-6; });
      const B = act.find(c => head(p, c) && Math.abs(t - c.start) <= head(p, c) + 1e-6), A = B && prevOf(p, B);
      if (B && A) { drawPair(ctx, p, A, B, t, need); continue; }
      const c = act[act.length - 1]; if (!c) continue; if (c.kind === 'effet') { applyFx(ctx, p, c, t); continue; }
      let a = 1; if (c.kind !== 'text') {
        if (c.tin && c.tin.type !== 'coupe' && !prevOf(p, c)) a *= clamp((t - c.start) / c.tin.dur);
        if (c.tout && c.tout.type !== 'coupe' && !nextOf(p, c)) a *= clamp((end(c) - t) / c.tout.dur);
      }
      drawAny(ctx, p, c, t, need, { alpha: a });
    }
    return ok;
  }

  /* ---------- textes ---------- */
  const AR = /[\u0600-\u06FF]/;
  const font = (px, w) => `${w} ${px}px Sora, Cairo, sans-serif`;
  function layout(ctx, str, max, px, w) { // lignes de mots mesurés ; *mot* = accent
    ctx.font = font(px, w); const sp = ctx.measureText(' ').width, L = [];
    for (const par of String(str || '').replace(/VISION Workspace/gi, m => m.replace(' ', '\u00a0')).split('\n')) { let l = { ws: [], w: 0 }; L.push(l); let acc = false;
      for (let raw of par.split(/[ \t]+/).filter(Boolean)) { if (raw.startsWith('*')) { acc = true; raw = raw.slice(1); } let off = false; if (/\*[.,!?…]*$/.test(raw)) { off = true; raw = raw.replace('*', ''); }
        const ww = ctx.measureText(raw).width; if (l.ws.length && l.w + sp + ww > max) { l = { ws: [], w: 0 }; L.push(l); }
        l.ws.push({ s: raw, w: ww, x: l.w + (l.ws.length ? sp : 0), acc }); l.w += ww + (l.ws.length > 1 ? sp : 0); if (off) acc = false; } }
    return L;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  function words(ctx, L, cx, y, px, lh, o) { // o: align, color, accent, anim(i) → {a,dy}
    let i = 0; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    for (const l of L) { const rtl = AR.test(l.ws.map(w => w.s).join('')), x0 = o.align === 'gauche' ? cx : o.align === 'droite' ? cx - l.w : cx - l.w / 2; ctx.direction = rtl ? 'rtl' : 'ltr';
      for (const w of l.ws) { const m = o.anim ? o.anim(i++, w) : { a: 1, dy: 0 }; if (m.a <= 0) continue; ctx.save(); ctx.globalAlpha *= m.a; ctx.fillStyle = m.color || (w.acc ? o.accent : o.color);
        const x = rtl ? x0 + l.w - w.x - w.w : x0 + w.x; ctx.textAlign = 'left'; ctx.direction = AR.test(w.s) ? 'rtl' : 'ltr'; if (AR.test(w.s)) { ctx.textAlign = 'right'; ctx.fillText(w.s, x + w.w, y + m.dy); } else ctx.fillText(w.s, x, y + m.dy); ctx.restore(); }
      y += lh; }
  }
  const DEF = { titre: { y: .24, size: .085 }, bandeau: { x: .07, y: .7, size: .042 }, soustitre: { y: .8, size: .05 }, chiffre: { y: .42, size: .22 }, cta: { y: .4, size: .072 }, geant: { y: .3, size: 1 } };
  function groups(c) { // sous-titres : groupes courts, coupés sur les pauses
    if (c._g && c._gw === c.text.words) return c._g; const max = c.text.max || 4, g = []; let cur = null;
    for (const w of c.text.words || []) { const l = cur && cur[cur.length - 1]; if (!cur || cur.length >= max || w[0] - (l[0] + l[1]) > .45 || /[.!?؟]$/.test(l[2])) { cur = []; g.push(cur); } cur.push(w); }
    Object.defineProperty(c, '_g', { value: g, writable: true, configurable: true }); Object.defineProperty(c, '_gw', { value: c.text.words, writable: true, configurable: true }); return g;
  }
  function drawText(ctx, p, c, t, get, m) {
    const x = c.text || {}, st = x.style || 'titre', d = DEF[st] || DEF.titre, W = p.w, H = p.h, U = Math.min(W, H), u = t - c.start, left = end(c) - t;
    const px = U * d.size * (x.size || 1), col = x.color || '#fff', acc = x.accent || C.turq, cx = W * (x.x ?? d.x ?? .5), y0 = H * (x.y ?? d.y);
    const al = (c.net ? 1 : clamp(left / .25)) * (m.alpha ?? 1) * key(c, t, 'opacity', 1); if (al <= 0) return true;
    ctx.save(); ctx.globalAlpha = al; if (m.dx || m.dy) ctx.translate(m.dx || 0, m.dy || 0);
    const rise = dl => i => { const k = out((u - (dl || 0) - i * .06) / .45); return { a: k, dy: (1 - k) * px * .5 }; };
    const an = x.anim === 'aucune' ? null : x.anim === 'fondu' ? () => ({ a: clamp(u / .4), dy: 0 }) : rise(0);
    const zk = key(c, t, 'scale', 1); if (zk !== 1) { ctx.translate(cx, y0); ctx.scale(zk, zk); ctx.translate(-cx, -y0); }
    if (st === 'geant') { // lignes pleine largeur, faites pour passer derrière une personne
      const LL = String(x.t || '').split('\n').map(s => { const a = /^\*.*\*$/.test(s), q = s.replace(/\*/g, ''); ctx.font = font(100, 800); const w = ctx.measureText(q).width || 1; return { q, a, px: Math.min(W * .93 * (x.size || 1) / w * 100, H * .3) }; }), gap = l => l.px * (/[ÀÂÉÈÊËÎÏÔÙÛÇ]/.test(l.q) ? .13 : 0), tot = LL.reduce((n, l, i) => n + l.px * .92 + (i ? gap(l) : 0), 0); let y = y0 - tot / 2;
      LL.forEach((l, i) => { if (i) y += gap(l); const kk = x.anim === 'aucune' ? 1 : out((u - i * .09) / .42), b = y + l.px * .8; y += l.px * .92; if (kk <= 0) return; ctx.save(); ctx.beginPath(); ctx.rect(-W, b - l.px * .95, W * 3, l.px * 1.2); ctx.clip(); ctx.font = font(l.px, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.direction = AR.test(l.q) ? 'rtl' : 'ltr'; const yy = b + (1 - kk) * l.px * 1.15; if (x.contour) { ctx.lineWidth = l.px * .018; ctx.lineJoin = 'round'; ctx.strokeStyle = l.a ? acc : col; ctx.strokeText(l.q, cx, yy); } else { ctx.fillStyle = l.a ? acc : col; ctx.fillText(l.q, cx, yy); } ctx.restore(); });
    } else if (st === 'titre') {
      const L = layout(ctx, x.t, W * .86, px, 750), lh = px * 1.14; if (x.fond) { const w = Math.max(...L.map(l => l.w)) + px, h = L.length * lh + px * .55, k = out(u / .4); ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = x.fond === true ? C.night : x.fond; rr(ctx, cx - w / 2, y0 - px * 1.12, w, h, px * .28); ctx.fill(); ctx.restore(); }
      else if (col !== C.night) { ctx.shadowColor = 'rgba(0,12,22,.55)'; ctx.shadowBlur = px * .35 * (ctx.getTransform().a || 1); }
      words(ctx, L, cx, y0, px, lh, { align: x.align, color: col, accent: acc, anim: an });
      if (x.sub) { ctx.shadowBlur *= .6; const s = px * .46; words(ctx, layout(ctx, x.sub, W * .8, s, 500), cx, y0 + L.length * lh + s * .25, s, s * 1.35, { align: x.align, color: C.soft, accent: acc, anim: x.anim === 'aucune' ? null : () => { const k = out((u - .35) / .5); return { a: k, dy: 0 }; } }); }
    } else if (st === 'bandeau') { // nom + fonction
      const k = out(u / .5), k2 = out((u - .14) / .5), s = px * .68, pad = px * .55; ctx.font = font(px, 700); const w1 = ctx.measureText(x.t || '').width + pad * 2, h1 = px * 1.75; ctx.font = font(s, 600); const w2 = ctx.measureText(x.sub || '').width + pad * 2, h2 = s * 1.95;
      const rtl = AR.test(x.t || ''), X = w => rtl ? W - cx - w : cx, box = (w, y, h, f, kk) => { ctx.save(); ctx.beginPath(); ctx.rect(rtl ? X(w) + w * (1 - kk) : X(w), y, w * kk, h); ctx.clip(); ctx.fillStyle = f; rr(ctx, X(w), y, w, h, px * .16); ctx.fill(); };
      const put = (s_, px_, wt, f, w, y, h) => { ctx.font = font(px_, wt); ctx.fillStyle = f; ctx.textBaseline = 'middle'; ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left'; ctx.fillText(s_, rtl ? X(w) + w - pad : X(w) + pad, y + h * .53); ctx.restore(); };
      if (x.t) { box(w1, y0, h1, C.night, k); put(x.t, px, 700, '#fff', w1, y0, h1); } if (x.sub) { box(w2, y0 + h1 + px * .08, h2, acc, k2); put(x.sub, s, 600, C.night, w2, y0 + h1 + px * .08, h2); }
    } else if (st === 'soustitre') {
      const g = groups(c).find((g, i, all) => u >= g[0][0] - .04 && u < Math.min(g[g.length - 1][0] + g[g.length - 1][1] + .3, all[i + 1] ? all[i + 1][0][0] - .04 : 1e9)); 
      if (g || (x.t && !(x.words || []).length)) { const L = layout(ctx, g ? g.map(w => w[2]).join(' ') : x.t, W * .82, px, 700), lh = px * 1.3; ctx.lineJoin = 'round'; 
        const w = Math.max(...L.map(l => l.w)) + px * 1.1; if (x.fond !== false) { ctx.save(); ctx.globalAlpha *= .82; ctx.fillStyle = C.night; rr(ctx, cx - w / 2, y0 - px * 1.12, w, L.length * lh + px * .4, px * .3); ctx.fill(); ctx.restore(); } else { ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = px * .3 * (ctx.getTransform().a || 1); }
        words(ctx, L, cx, y0, px, lh, { color: col, accent: acc, anim: g ? i => ({ a: 1, dy: 0, color: u >= g[i][0] - .03 && u < g[i][0] + g[i][1] + .05 ? acc : col }) : null }); }
    } else if (st === 'chiffre') {
      const k = out(u / 1.1), num = String(x.t || '').replace(/\d[\d\s]*/, n => { const v = Math.round(+n.replace(/\s/g, '') * k); return v.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + (/\s$/.test(n) ? ' ' : ''); });
      ctx.shadowColor = col === C.night ? 'transparent' : 'rgba(0,12,22,.5)'; ctx.shadowBlur = px * .15 * (ctx.getTransform().a || 1); ctx.globalAlpha *= clamp(u / .2); let q = px; ctx.font = font(q, 800); const fw = ctx.measureText(x.t || '').width; if (fw > W * .86) { q *= W * .86 / fw; ctx.font = font(q, 800); } ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = acc; ctx.fillText(num, cx, y0);
      if (x.sub) { const s = px * .26; words(ctx, layout(ctx, x.sub, W * .8, s, 600), cx, y0 + s * 1.7, s, s * 1.3, { color: col, accent: acc, anim: rise(.3) }); }
    } else if (st === 'cta') {
      const k = out(u / .45); ctx.save(); ctx.globalAlpha *= k; if (x.fond !== false) { ctx.fillStyle = typeof x.fond === 'string' ? x.fond : C.night; ctx.fillRect(0, 0, W, H); } const lg = get({ kind: 'logo', id: 'logo' }, 0), z = U * .2; if (lg) ctx.drawImage(lg.img, cx - z / 2, y0 - z * 1.75 + (1 - k) * 30, z, z); ctx.restore();
      const L = layout(ctx, x.t, W * .84, px, 750); words(ctx, L, cx, y0 + px * .4, px, px * 1.16, { color: '#fff', accent: acc, anim: rise(.15) }); let y = y0 + px * .4 + L.length * px * 1.16;
      const pill = (s, f, fg, dl, q) => { const kk = out((u - dl) / .4); ctx.save(); ctx.globalAlpha *= kk; ctx.font = font(q, 700); const w = ctx.measureText(s).width + q * 1.8, h = q * 2; ctx.fillStyle = f; rr(ctx, cx - w / 2, y + (1 - kk) * q, w, h, h / 2); ctx.fill(); ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = AR.test(s) ? 'rtl' : 'ltr'; ctx.fillText(s, cx, y + (1 - kk) * q + h * .52); ctx.restore(); y += h + q * .7; };
      if (x.sub) { const s = px * .48; const l2 = layout(ctx, x.sub, W * .8, s, 500); words(ctx, l2, cx, y + s * .3, s, s * 1.35, { color: C.soft, accent: acc, anim: rise(.35) }); y += l2.length * s * 1.35 + s * .5; }
      if (x.tel) pill(x.tel, acc, C.night, .55, px * .72); if (x.mot) pill(x.mot, C.night2, '#fff', .7, px * .5);
    }
    ctx.restore(); return true;
  }
  return { Q, draw, gain, span, end, head, tail, prevOf, nextOf, length, srcTime, speed, clamp, onTrack, voiceLevel, colors: C, srcTimeAdv: adv, rate, special, VIT, FX, MOVES, drawPair, TCAT: { coupe: ['Bases'], fondu: ['Bases', .5, ''], noir: ['Bases', .6, 'grave'], blanc: ['Bases', .35, 'souffle'], lumiere: ['Bases', .9, 'souffle-long'], fouet: ['Énergie', .5, 'fouet'], fouetg: ['Énergie', .5, 'fouet'], fouetr: ['Énergie', .5, 'fouet'], fouetb: ['Énergie', .5, 'fouet'], punch: ['Énergie', .5, 'souffle'], rotation: ['Énergie', .55, 'souffle'], glitch: ['Énergie', .4, 'glitch'], traverse: ['Illusions', .8, 'aspire'], oeil: ['Illusions', .8, 'souffle-long'], bandes: ['Graphiques', .7, 'souffle-grave'], empile: ['Graphiques', .6, 'souffle'], volet: ['Graphiques', .5, 'souffle'], glisse: ['Graphiques', .5, 'souffle'], monte: ['Graphiques', .5, 'souffle'], balayage: ['Énergie', .5, 'souffle'], zoom: ['Énergie', .5, 'souffle'] }, TRANS: { coupe: 'Coupe franche', fondu: 'Fondu enchaîné', noir: 'Fondu au noir', blanc: 'Flash blanc', glisse: 'Glissé latéral', monte: 'Glissé vertical', balayage: 'Balayage flouté', zoom: 'Zoom traversant', volet: 'Volet', fouet: 'Fouet vers la gauche', fouetg: 'Fouet vers la droite', fouetr: 'Fouet vers le haut', fouetb: 'Fouet vers le bas', punch: 'Coup de zoom', rotation: 'Rotation', traverse: 'Traversée d’écran', oeil: 'Œil BitEye', glitch: 'Bug numérique', lumiere: 'Fuite de lumière', bandes: 'Bandes croisées', empile: 'Cartes empilées' } };
});
