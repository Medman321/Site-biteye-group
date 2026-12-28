#!/usr/bin/env python3
"""Banque de bruitages de la salle de montage, créée par synthèse (aucun droit à payer). Écrit app/sfx/*.mp3 et app/sons.js.
`pic` = instant fort du son (s) : c'est lui que l'on cale sur la coupe ou sur l'apparition. Relancer après toute modification."""
import numpy as np, subprocess, json, os
from scipy.signal import butter, sosfilt, fftconvolve
SR=48000; D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../app'); R=np.random.default_rng(7)
T=lambda d:np.arange(int(d*SR))/SR
def nz(d): return R.standard_normal(int(d*SR))
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,min(b,SR/2-100)],'band',fs=SR,output='sos'),x)
def lp(x,f,o=2): return sosfilt(butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
def sweep(x,fs,q=.7,n=60):  # filtre passe-bande mobile, par blocs fondus
    L=len(x);h=L//n;out=np.zeros(L+2*h);w=np.hanning(2*h)
    for i in range(n+1):
        a=max(0,(i-1)*h);seg=x[max(0,a-2000):min(L,(i+1)*h)];f=fs(min(1,i/n));y=bp(seg,max(30,f*(1-q*.5)),f*(1+q))[-(min(L,(i+1)*h)-a):]
        o=(i-1)*h;ww=w[-len(y):] if i==0 else w[:len(y)];out[max(0,o):max(0,o)+len(y)]+=y*ww
    return out[:L]
def hall(x,d=1.2,mix=.25,bright=5000):
    ir=lp(nz(d),bright)*np.exp(-T(d)*5/d);ir/=np.sqrt((ir**2).sum());y=fftconvolve(np.pad(x,(0,int(d*SR))),ir)[:len(x)+int(d*SR)]
    return np.pad(x,(0,int(d*SR)))*(1-mix)+y*mix
bell=lambda t,c,a,b:np.where(t<c,np.exp(-((t-c)/a)**2),np.exp(-((t-c)/b)**2))
def pan(m,a,b): k=np.linspace(a,b,len(m))*np.pi/4+np.pi/4;return np.stack([m*np.cos(k),m*np.sin(k)],1)*1.3
def tone(d,f): return np.sin(2*np.pi*np.cumsum(f)/SR)
S={}
def add(i,n,cat,pic,x,pk=.89):
    x=x if x.ndim==2 else np.stack([x,x],1);k=min(len(x),int(.01*SR));x=x.copy();x[-k:]*=np.linspace(1,0,k)[:,None];x*=pk/np.abs(x).max()
    f=os.path.join(D,'sfx',i+'.mp3');subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-b:a','160k',f],input=x.astype(np.float32).tobytes(),check=True)
    b=np.abs(x).max(1);n_=max(1,int(len(b)/SR*20));S[i]=dict(n=n,cat=cat,d=round(len(x)/SR,3),pic=pic,pk=[int(100*v.max()) for v in np.array_split(b,n_)])
# --- passages
def wh(d,c,a,b,f0,f1,f2,air=.35):
    t=T(d);e=bell(t,c,a,b);f=lambda k:(f0+(f1-f0)*min(1,k*d/c)**2) if k*d<c else f1+(f2-f1)*((k*d-c)/(d-c))**.6
    return sweep(nz(d),f)*e+air*hp(nz(d),5000)*e**2*.25+.5*lp(nz(d),180)*e
add('souffle','Souffle court','Passages',.17,pan(wh(.42,.17,.075,.10,400,3400,700),-.8,.8))
add('souffle-long','Souffle long','Passages',.42,pan(wh(1.0,.42,.19,.24,250,2600,350),-.9,.9))
add('souffle-grave','Souffle grave','Passages',.32,pan(hall(wh(.8,.32,.14,.2,90,900,120,.1),.6,.2,2500),.6,-.6))
add('fouet','Coup de fouet','Passages',.13,pan(wh(.34,.13,.045,.07,900,6500,1500,.8),1,-1))
t=T(.7);add('aspire','Aspiration','Passages',.62,hall((sweep(nz(.7),lambda k:300+5200*k**2.5)*(t/.7)**3.2)*np.where(t>.64,np.exp(-(t-.64)*90),1),.3,.1))
# --- impacts
def boom(d,f0,f1,dec,click=.4): t=T(d);f=f1+(f0-f1)*np.exp(-t*22);return np.tanh(1.8*tone(d,f)*np.exp(-t*dec))+click*bp(nz(d),700,5000)*np.exp(-t*70)
add('impact','Impact','Impacts',.01,hall(boom(.7,170,48,6,.7)+.35*lp(nz(.7),900)*np.exp(-T(.7)*13),1.3,.28,3500))
add('impact-doux','Impact doux','Impacts',.01,hall(boom(.5,110,52,8,.12),.7,.2,1500))
add('grave','Chute grave','Impacts',.02,tone(1.7,32+62*np.exp(-T(1.7)*2.2))*np.exp(-T(1.7)*1.9)*np.minimum(1,T(1.7)/.012))
t=T(1.1);met=sum(np.sin(2*np.pi*f*t+p)*np.exp(-t*dk) for f,p,dk in[(412,0,5),(671,1,6),(1093,2,7),(1739,.5,9),(2513,1.4,12)])
add('impact-metal','Impact métal','Impacts',.01,hall(met*.3+boom(1.1,190,55,7,.9),1.2,.3,6000))
# --- montées
d=2.0;t=T(d);k=t/d;ris=sweep(nz(d),lambda k:250+6500*k**2.2)*k**2.4+.22*tone(d,110*2**(k*2))*k**2+.12*tone(d,165*2**(k*2))*k**2
ris*=1+.35*np.sign(np.sin(2*np.pi*np.cumsum(5+16*k**2)/SR))*k;add('montee','Montée 2 s','Montées',1.97,hall(ris*np.where(t>1.97,0,1),.25,.08))
d=1.0;t=T(d);k=t/d;add('montee-courte','Montée 1 s','Montées',.98,(sweep(nz(d),lambda k:400+7000*k**2)*k**2.5+.2*tone(d,160*2**(k*1.5))*k**2)*np.where(t>.98,0,1))
d=1.3;t=T(d);add('cymbale','Cymbale inversée','Montées',1.27,sum(bp(nz(d),a,b) for a,b in[(3000,6000),(6000,12000)])*np.exp((t-1.27)*4.2)*np.where(t>1.27,np.exp(-(t-1.27)*300),1))
# --- interface et gestes
def ck(f,dec,d=.05): t=T(d);return (np.sin(2*np.pi*f*t)*.6+bp(nz(d),f*.7,f*2.2))*np.exp(-t*dec)
def seq(d,L): x=np.zeros(int(d*SR));[x.__setitem__(slice(int(a*SR),int(a*SR)+len(y)),x[int(a*SR):int(a*SR)+len(y)]+y*g) for a,y,g in L];return x
add('clic','Clic','Interface',.002,seq(.12,[(0,ck(2600,160),1),(.055,ck(3300,200),.5)]))
add('pop','Pop','Interface',.02,tone(.13,380+620*(T(.13)/.13)**.5)*np.exp(-T(.13)*32)*np.minimum(1,T(.13)/.004))
add('tic','Tic','Interface',.002,ck(4200,260,.05),.6)
t=T(.9);add('notif','Validation','Interface',.01,hall(seq(.9,[(0,sum(np.sin(2*np.pi*f*T(.5))*g for f,g in[(880,1),(1760,.3)])*np.exp(-T(.5)*9),.7),(.11,sum(np.sin(2*np.pi*f*T(.6))*g for f,g in[(1318.5,1),(2637,.25)])*np.exp(-T(.6)*7),.8)]),.6,.2),.7)
key=lambda:(bp(nz(.06),rng(1300,2600),6500)*np.exp(-T(.06)*rng(90,150))+.8*tone(.06,np.full(int(.06*SR),rng(140,220)))*np.exp(-T(.06)*110));rng=lambda a,b:R.uniform(a,b)
L=[];a=.01
while a<1.12: L+=[(a,key(),rng(.55,1)),(a+rng(.05,.07),key(),.25)];a+=rng(.075,.15)
add('clavier','Frappe clavier','Gestes',.01,hall(seq(1.3,L),.15,.12))
add('ordinateur','Ordinateur ouvert','Gestes',.05,hall(seq(.5,[(.03,ck(900,60,.12),.9),(.05,lp(nz(.3),700)*bell(T(.3),.12,.07,.1),.8),(.3,ck(1500,90,.08),.45)]),.2,.15))
def stroke(d): t=T(d);return bp(nz(d),2200,7800)*(np.sin(np.pi*t/d)**.7)*(1+.5*np.sin(2*np.pi*rng(18,34)*t))
L=[];a=.02
while a<1.0: q=rng(.06,.15);L.append((a,stroke(q),rng(.5,1)));a+=q+rng(.02,.06)
add('stylo','Stylo sur papier','Gestes',.05,seq(1.25,L),.55)
add('photo','Déclencheur photo','Gestes',.02,hall(seq(.36,[(.0,ck(1900,75,.1),1),(.018,bp(nz(.09),1500,9000)*np.exp(-T(.09)*45),.9),(.13,ck(1300,70,.12),.8),(.15,bp(nz(.1),1000,7000)*np.exp(-T(.1)*50),.6)]),.2,.12))
t=T(.5);add('page','Page tournée','Gestes',.2,bp(nz(.5),900,7000)*bell(t,.2,.12,.12)*(1+.6*lp(nz(.5),40)*8))
# --- effets
g=np.zeros(int(.5*SR));a=0
while a<.42: q=rng(.015,.05);n_=int(q*SR);f=R.choice([90,220,440,1200,3300]);g[int(a*SR):int(a*SR)+n_]=(np.sign(np.sin(2*np.pi*f*T(q)))[:n_] if R.random()<.6 else nz(q)[:n_]*.7)*rng(.3,1);a+=q+rng(0,.03)
add('glitch','Bug numérique','Effets',.03,hp(np.round(g*6)/6,120),.6)
t=T(1.6);add('scintille','Scintillement','Effets',.1,hall(seq(1.6,[(rng(0,.7),np.sin(2*np.pi*R.choice([2093,2637,3136,3951,4186,5274])*T(.4))*np.exp(-T(.4)*11),rng(.2,.6)) for _ in range(16)]),1.2,.4,9000),.55)
t=T(1.2);add('coeur','Battement','Effets',.02,seq(1.2,[(0,boom(.35,95,46,13,.05),1),(.27,boom(.35,80,42,15,.03),.7)]))
open(os.path.join(D,'sons.js'),'w').write('/* Généré par scripts/sfx.py */\n(function(r,v){if(typeof module==="object"&&module.exports)module.exports=v;else r.SONS=v})(this,'+json.dumps(S,ensure_ascii=False,separators=(',',':'))+');\n')
print(len(S),'sons',sum(os.path.getsize(os.path.join(D,'sfx',i+'.mp3')) for i in S)//1000,'ko')
