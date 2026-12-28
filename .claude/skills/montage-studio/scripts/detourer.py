#!/usr/bin/env python3
"""Prépare un rush pour les effets de profondeur (texte derrière une personne, arrêt sur image détouré).
Sortie : image restaurée en haut, masque des personnes en bas, dans un seul fichier (média `pack:true`). Rien n'est généré par IA dans l'image.
  detourer.py RUSH SORTIE.mp4 [--de s --a s] [--largeur 1080] [--matte masque.mkv]     (~0,35 s de calcul par image 720p)
Modèle : ~/.u2net/rvm_mobilenetv3_fp32.onnx (releases GitHub de PeterL1n/RobustVideoMatting)."""
import argparse,subprocess as sp,numpy as np,os,json,tempfile
a=argparse.ArgumentParser();a.add_argument('src');a.add_argument('out');a.add_argument('--de',type=float,default=0);a.add_argument('--a',type=float,default=1e9);a.add_argument('--largeur',type=int,default=1080);a.add_argument('--matte');a.add_argument('--crf',default='13');o=a.parse_args()
v=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate','-of','json',o.src]))['streams'][0]
fps=v['r_frame_rate'];f=eval(fps);W0,H0=v['width'],v['height'];k=min(1,720/min(W0,H0));W,H=2*round(W0*k/2),2*round(H0*k/2);M=o.matte or o.out+'.matte.mkv'
if not o.matte:
    import onnxruntime as ort
    so=ort.SessionOptions();so.intra_op_num_threads=max(1,os.cpu_count()-1);s=ort.InferenceSession(os.path.expanduser('~/.u2net/rvm_mobilenetv3_fp32.onnx'),so)
    rd=sp.Popen(['ffmpeg','-v','error','-i',o.src,'-vf',f'scale={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE);wr=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','gray','-s',f'{W}x{H}','-r',fps,'-i','-','-c:v','ffv1',M],stdin=sp.PIPE)
    z=lambda:[np.zeros([1,1,1,1],np.float32)]*4;rec=z();dr=np.array([.375],np.float32);prev=None;i=0
    run=lambda x,r:s.run(None,dict(src=x,r1i=r[0],r2i=r[1],r3i=r[2],r4i=r[3],downsample_ratio=dr))
    while len(b:=rd.stdout.read(W*H*3))==W*H*3:
        im=np.frombuffer(b,np.uint8).reshape(H,W,3);m=np.zeros((H,W),np.uint8)
        if o.de<=i/f<=o.a:
            sm=im[::16,::16].astype(int);x=(im.transpose(2,0,1)[None]/255).astype(np.float32)
            if prev is None or np.abs(sm-prev).mean()>28:  # coupe : on oublie le plan précédent
                rec=z()
                for _ in range(3): _,_,*rec=run(x,rec)
            prev=sm;_,p,*rec=run(x,rec);m=(np.clip((p[0,0]-.06)/.9,0,1)*255).astype(np.uint8)
        wr.stdin.write(m.tobytes());i+=1
    wr.stdin.close();wr.wait()
L=o.largeur;HH=2*round(L*H0/W0/2)
sp.run(['ffmpeg','-y','-v','error','-i',o.src,'-i',M,'-filter_complex',f'[0:v]setpts=N/({fps})/TB,hqdn3d=1.2:1:3:3,scale={L}:{HH}:flags=lanczos,cas=0.45,unsharp=9:9:0.3:3:3:0,settb=1/90000,setpts=N/({fps})/TB[c];[1:v]scale={L}:{HH}:flags=bicubic,format=yuv420p,settb=1/90000,setpts=N/({fps})/TB[m];[c][m]vstack','-r',fps,'-map','0:a?','-c:a','copy','-c:v','libx264','-crf',o.crf,'-preset','fast','-g','12','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',o.out],check=True)
print(o.out,os.path.getsize(o.out)//1000000,'Mo')
