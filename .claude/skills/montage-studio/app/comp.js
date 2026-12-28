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
  const srcTime = (c, t, max) => clamp((c.in || 0) + (t - c.start) * speed(c), 0, Math.max(0, (max || 1e9) - 0.04));

  /* ---------- son ---------- */
  function voiceLevel(p, t) { // 0..1 : présence d'une voix à l'instant t, avec rampe de 0,3 s
    let v = 0;
    for (const tr of p.tracks) if (tr.role === 'voix' && !tr.mute) for (const c of p.clips) if (c.track === tr.id && (c.vol ?? 1) > 0.02)
      v = Math.max(v, clamp((t - c.start + .3) / .3) * clamp((end(c) + .3 - t) / .3));
    return v;
  }
  function gain(p, c, t) {
    const tr = p.tracks.find(x => x.id === c.track); if (!tr || tr.mute || c.kind === 'text' || c.kind === 'image' || c.kind === 'color') return 0;
    const [a, b] = span(p, c); if (t < a || t >= b) return 0;
    let g = c.vol ?? 1; const h = head(p, c), q = tail(p, c);
    if (h) g *= Math.sin(clamp((t - a) / (2 * h)) * Math.PI / 2);
    if (q) g *= Math.cos(clamp((t - (b - 2 * q)) / (2 * q)) * Math.PI / 2);
    if (c.fadeIn) g *= clamp((t - c.start) / c.fadeIn);
    if (c.fadeOut) g *= clamp((end(c) - t) / c.fadeOut);
    if (tr.duck) g *= Math.pow(10, -Math.abs(tr.duck) * voiceLevel(p, t) / 20);
    return g;
  }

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
    const W = p.w, H = p.h, s = get(c, srcTime(c, t, c.mdur)); if (!s && c.kind !== 'color') return false;
    const op = key(c, t, 'opacity', 1) * (m.alpha ?? 1); if (op <= .002) return true;
    ctx.save(); ctx.globalAlpha = op;
    if (m.clip) { ctx.beginPath(); ctx.rect(...m.clip); ctx.clip(); }
    if (m.dx || m.dy) ctx.translate(m.dx || 0, m.dy || 0);
    if (c.kind === 'color') { ctx.fillStyle = c.color || C.night; ctx.fillRect(0, 0, W, H); ctx.restore(); return true; }
    const k = ctx.getTransform().a || 1, fit = c.fit || 'cover', cov = Math.max(W / s.w, H / s.h), con = Math.min(W / s.w, H / s.h);
    if (fit === 'flou') { // la source entière sur son propre fond flouté
      ctx.filter = `blur(${(W * .035 * k).toFixed(1)}px) brightness(.55)`; const z = cov * 1.15; ctx.drawImage(s.img, W / 2 - s.w * z / 2, H / 2 - s.h * z / 2, s.w * z, s.h * z);
    }
    const z = (fit === 'cover' ? cov : con) * key(c, t, 'scale', 1) * (m.scale || 1);
    ctx.translate(W / 2 + key(c, t, 'x', 0) * W, H / 2 + key(c, t, 'y', 0) * H); const r = key(c, t, 'rot', 0); if (r) ctx.rotate(r * Math.PI / 180);
    if (c.flip) ctx.scale(-1, 1);
    ctx.filter = filterOf(c, k, m.blur);
    const w = s.w * z, h = s.h * z;
    if (m.smear) { const n = 9; for (let i = 0; i < n; i++) { ctx.globalAlpha = op / (i + 1); ctx.drawImage(s.img, -w / 2 + m.smear * (i / (n - 1) - .5), -h / 2, w, h); } }
    else ctx.drawImage(s.img, -w / 2, -h / 2, w, h);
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
      default: one(A); one(B, { alpha: k });
    }
  }
  function drawAny(ctx, p, c, t, get, m) { return c.kind === 'text' ? drawText(ctx, p, c, t, get, m) : drawMedia(ctx, p, c, t, get, m); }
  /* Dessine la timeline à l'instant t. get(clip, tSource) → {img,w,h} ou null (image pas encore prête). Rend false s'il manque une image. */
  function draw(ctx, p, t, get) {
    let ok = true; ctx.save(); ctx.fillStyle = p.bg || '#000'; ctx.fillRect(0, 0, p.w, p.h); ctx.restore();
    const need = (c, s) => { const r = get(c, s); if (!r && (c.kind === 'media' || c.kind === 'image')) ok = false; return r; };
    for (const tr of [...p.tracks].reverse()) {
      if (!isVisual(tr) || tr.hide) continue;
      const act = onTrack(p, tr.id).filter(c => { const [a, b] = span(p, c); return t >= a - 1e-6 && t < b - 1e-6; });
      const B = act.find(c => head(p, c) && Math.abs(t - c.start) <= head(p, c) + 1e-6), A = B && prevOf(p, B);
      if (B && A) { drawPair(ctx, p, A, B, t, need); continue; }
      const c = act[act.length - 1]; if (!c) continue;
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
  const DEF = { titre: { y: .24, size: .085 }, bandeau: { x: .07, y: .7, size: .042 }, soustitre: { y: .8, size: .05 }, chiffre: { y: .42, size: .22 }, cta: { y: .4, size: .072 } };
  function groups(c) { // sous-titres : groupes courts, coupés sur les pauses
    if (c._g && c._gw === c.text.words) return c._g; const max = c.text.max || 4, g = []; let cur = null;
    for (const w of c.text.words || []) { const l = cur && cur[cur.length - 1]; if (!cur || cur.length >= max || w[0] - (l[0] + l[1]) > .45 || /[.!?؟]$/.test(l[2])) { cur = []; g.push(cur); } cur.push(w); }
    Object.defineProperty(c, '_g', { value: g, writable: true, configurable: true }); Object.defineProperty(c, '_gw', { value: c.text.words, writable: true, configurable: true }); return g;
  }
  function drawText(ctx, p, c, t, get, m) {
    const x = c.text || {}, st = x.style || 'titre', d = DEF[st] || DEF.titre, W = p.w, H = p.h, U = Math.min(W, H), u = t - c.start, left = end(c) - t;
    const px = U * d.size * (x.size || 1), col = x.color || '#fff', acc = x.accent || C.turq, cx = W * (x.x ?? d.x ?? .5), y0 = H * (x.y ?? d.y);
    const al = clamp(left / .25) * (m.alpha ?? 1) * key(c, t, 'opacity', 1); if (al <= 0) return true;
    ctx.save(); ctx.globalAlpha = al; if (m.dx || m.dy) ctx.translate(m.dx || 0, m.dy || 0);
    const rise = dl => i => { const k = out((u - (dl || 0) - i * .06) / .45); return { a: k, dy: (1 - k) * px * .5 }; };
    const an = x.anim === 'aucune' ? null : x.anim === 'fondu' ? () => ({ a: clamp(u / .4), dy: 0 }) : rise(0);
    if (st === 'titre') {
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
  return { draw, gain, span, end, head, tail, prevOf, nextOf, length, srcTime, speed, clamp, onTrack, voiceLevel, colors: C, TRANS: { coupe: 'Coupe franche', fondu: 'Fondu enchaîné', noir: 'Fondu au noir', blanc: 'Flash blanc', glisse: 'Glissé latéral', monte: 'Glissé vertical', balayage: 'Balayage flouté', zoom: 'Zoom traversant', volet: 'Volet' } };
});
