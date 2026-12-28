#!/usr/bin/env python3
"""Prépare un rush d'origine (Drive, disque) pour l'interface de montage.
  ingest.py prep RUSH --pid PROJET --out DIR [--id mXXX] [--name "Nom affiché"]
      -> DIR/<id>/ : p0.mp4, p1.mp4… (copie légère ≤ 30 Mo par morceau), strip.jpg, poster.jpg, doc.json, analyse.json ;
         DIR/originaux/<id>.<ext> : lien vers l'original, lu par render_timeline.js --media DIR/originaux
  ingest.py doc DIR/<id> p0.mp4=ASSET strip.jpg=ASSET poster.jpg=ASSET …
      -> doc.json complété avec les identifiants rendus par upload_asset, à écrire dans media/<id>
  ingest.py join SORTIE PART…   -> recolle les morceaux d'un rush déposé dans l'interface (réencodage évité)"""
import json, math, os, re, struct, subprocess as sp, sys, argparse, secrets, time
def run(*a, **k): return sp.run(a, check=True, capture_output=True, **k)
def ff(*a): return run('ffmpeg', '-y', '-v', 'error', *map(str, a))
def probe(f): return json.loads(run('ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', f).stdout)
def prep(a):
    j = probe(a.rush); v = next((s for s in j['streams'] if s['codec_type'] == 'video' and not s.get('disposition', {}).get('attached_pic')), None); au = any(s['codec_type'] == 'audio' for s in j['streams'])
    dur = float(j['format']['duration']); mid = a.id or 'm' + secrets.token_hex(5); d = os.path.join(a.out, mid); os.makedirs(d, exist_ok=True); od = os.path.join(a.out, 'originaux'); os.makedirs(od, exist_ok=True)
    o = os.path.join(od, mid + os.path.splitext(a.rush)[1].lower());
    if not os.path.exists(o): os.symlink(os.path.abspath(a.rush), o)
    doc = dict(pid=a.pid, name=a.name or os.path.basename(a.rush), kind='video' if v else 'audio', dur=round(dur, 3), size=int(j['format']['size']), at=int(time.time() * 1000), parts=[], state='pret', origine='drive')
    rate = 4.5e6 if v else 1.6e5; L = min(dur, max(5, 26e6 * 8 / (rate + 1.6e5))); n = max(1, math.ceil(dur / L - 1e-6)); L = dur / n
    if v:
        w, h = v['width'], v['height']; rot = abs(int(next((s['rotation'] for s in v.get('side_data_list', []) if 'rotation' in s), 0)))
        if rot in (90, 270): w, h = h, w
        doc.update(w=w, h=h, fps=round(eval(v['avg_frame_rate']) if v['avg_frame_rate'][-2:] != '/0' else 30, 3)); hdr = re.search('arib|2084', v.get('color_transfer', '')); doc['hdr'] = bool(hdr)
        vf = ('zscale=t=linear:npl=203,tonemap=hable,zscale=p=bt709:t=bt709:m=bt709:r=tv,' if hdr else '') + f"scale='if(gt(iw,ih),-2,min(iw,1080))':'if(gt(iw,ih),min(ih,1080),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"
    for i in range(n):
        s = i * L; c = ['-ss', f'{s:.4f}', '-t', f'{L:.4f}', '-i', a.rush]
        c += ['-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', 21, '-maxrate', '4500k', '-bufsize', '9M', '-g', 15] if v else ['-vn']
        ff(*c, '-c:a', 'aac', '-b:a', '160k', '-ac', 2, '-movflags', '+faststart', f'{d}/p{i}.mp4'); doc['parts'].append(dict(f=f'p{i}.mp4', s=round(s, 3), d=round(L, 3)))
    if v:
        m = max(1, min(80, math.ceil(dur / 1.5))); tw = 2 * round(45 * w / h); ff('-i', a.rush, '-an', '-vf', f'fps={m / dur:.6f},scale={tw}:90,tile={m}x1', '-frames:v', 1, '-q:v', 4, f'{d}/strip.jpg'); doc['strip'] = dict(f='strip.jpg', n=m)
        ff('-ss', min(1, dur / 3), '-i', a.rush, '-frames:v', 1, '-vf', 'scale=480:-2', '-q:v', 4, f'{d}/poster.jpg'); doc['poster'] = 'poster.jpg'
    an = {}
    if au:
        raw = run('ffmpeg', '-v', 'error', '-i', a.rush, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-').stdout; N = min(6000, math.ceil(dur * 20)); x = struct.unpack(f'<{len(raw) // 2}h', raw); k = max(1, len(x) / N); doc['peaks'] = [min(100, round(max(map(abs, x[int(i * k):int((i + 1) * k)] or [0])) / 327.68)) for i in range(N)]
        e = sp.run(['ffmpeg', '-hide_banner', '-i', a.rush, '-af', 'silencedetect=n=-38dB:d=0.35', '-vn', '-f', 'null', '-'], capture_output=True, text=True).stderr; an['silences'] = list(zip([round(float(t), 2) for t in re.findall(r'silence_start: (-?[\d.]+)', e)], [round(float(t), 2) for t in re.findall(r'silence_end: ([\d.]+)', e)]))
    if v:
        e = sp.run(['ffmpeg', '-hide_banner', '-i', a.rush, '-an', '-vf', "scale=320:-2,select='gt(scene,0.3)',showinfo", '-f', 'null', '-'], capture_output=True, text=True).stderr; an['coupes'] = [round(float(t), 2) for t in re.findall(r'pts_time:([\d.]+)', e)]
    json.dump(doc, open(f'{d}/doc.json', 'w'), ensure_ascii=False); json.dump(an, open(f'{d}/analyse.json', 'w')); print(mid, f'{dur:.1f} s', f'{n} morceau(x)', 'à envoyer :', *sorted(f'{d}/{f}' for f in os.listdir(d) if not f.endswith('.json')))
def doc(d, kv):
    m = dict(x.split('=') for x in kv); j = json.load(open(f'{d}/doc.json'))
    for p in j['parts']: p['a'] = m[p.pop('f')] if 'f' in p else p['a']
    if j.get('strip', {}).get('f'): j['strip'] = dict(a=m[j['strip']['f']], n=j['strip']['n'])
    if j.get('poster') in m: j['poster'] = m[j['poster']]
    json.dump(j, open(f'{d}/doc.json', 'w'), ensure_ascii=False); print(f'{d}/doc.json')
def join(out, parts):
    l = out + '.txt'; open(l, 'w').write(''.join(f"file '{os.path.abspath(p)}'\n" for p in parts)); ff('-f', 'concat', '-safe', 0, '-i', l, '-c', 'copy', '-movflags', '+faststart', out); os.remove(l); print(out)
if __name__ == '__main__':
    if len(sys.argv) < 3: sys.exit(__doc__)
    if sys.argv[1] == 'prep':
        p = argparse.ArgumentParser(); p.add_argument('_'); p.add_argument('rush'); p.add_argument('--pid', required=True); p.add_argument('--out', required=True); p.add_argument('--id'); p.add_argument('--name'); prep(p.parse_args())
    elif sys.argv[1] == 'doc': doc(sys.argv[2], sys.argv[3:])
    elif sys.argv[1] == 'join': join(sys.argv[2], sys.argv[3:])
