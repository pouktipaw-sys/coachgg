"""Bande-son du brouillon, entièrement synthétisée. python son.py sortie.wav"""
import sys,wave,numpy as np
SR=48000;D=50.;n=int(SR*D);R=np.random.default_rng(11);mix=np.zeros((n,2))
def band(x,lo,hi):
    f=np.fft.rfftfreq(len(x),1/SR);return np.fft.irfft(np.fft.rfft(x)/(1+(lo/np.maximum(f,1))**6)/(1+(f/hi)**6),len(x))
T=lambda d:np.arange(int(SR*d))/SR
nz=lambda d,lo,hi:(lambda x:x/np.abs(x).max())(band(R.standard_normal(int(SR*d)),lo,hi))
def put(x,t,g=1,p=0):
    i=int(t*SR);x=x[:max(0,n-i)];a=(p+1)*np.pi/4;mix[i:i+len(x),0]+=x*g*np.cos(a)*1.414;mix[i:i+len(x),1]+=x*g*np.sin(a)*1.414
env=lambda d,pk,a=1.5,b=1.5:np.minimum(T(d)/(d*pk),1)**a*np.minimum((d-T(d))/(d*(1-pk)),1)**b
def souffle(t,d,pk,lo,hi,g,p=0): put(nz(d,lo,hi)*env(d,pk),t,g,p)
def coup(t,g=1,f=44):
    x=T(1.6);s=np.sin(2*np.pi*np.cumsum(f+f*2.6*np.exp(-x*28))/SR)*np.exp(-x*3.4);b=nz(1.6,70,900)*np.exp(-x*30);put(np.tanh(1.6*(s+.6*b)),t,g*.62)
def tambour(t,g=1): x=T(.6);put(np.sin(2*np.pi*np.cumsum(72+70*np.exp(-x*40))/SR)*np.exp(-x*9)+.5*nz(.6,150,1800)*np.exp(-x*36),t,g*.4)
def acier(t,f=900,g=.3,p=0,q=5): x=T(1.3);s=sum(np.sin(2*np.pi*f*r*x+R.random()*6)*np.exp(-x*q*(1+.4*i))/(1+.3*i) for i,r in enumerate((1,1.47,2.09,2.76,3.9,5.2,7.1)));put(s/np.abs(s).max()*.7+nz(1.3,3000,12000)*np.exp(-x*60)*.7,t,g,p)
def nappe(t,d,fs,g,a=.3):
    x=T(d);s=sum(sum(np.sin(2*np.pi*f*h*(1+dt)*x+R.random()*6)/h**1.7 for h in range(1,7)) for f in fs for dt in(-.0025,0,.003));put(s/np.abs(s).max()*env(d,a,1.2,1.2),t,g)
# chambre
put(nz(4.2,60,260)*env(4.2,.3,1,.5),0,.05);[put(nz(.05,1500,6000)*np.exp(-T(.05)*90),t,.07,-.2) for t in(.3,.46,.81,.93,1.4,1.52,1.9,2.25)]
nappe(.2,4,(36.7,55),.14,.9);souffle(1.9,2.1,.93,180,1600,.34);coup(3.95,.8,38)
# nuages et plongée
souffle(3.9,5.3,.35,200,1500,.26);souffle(5.2,2.6,.6,500,4200,.13,.3);nappe(4,5.4,(73.4,110,146.8,220),.2,.55);tambour(7.9,.5);tambour(8.3,.6);tambour(8.7,.8)
# duel
for i,t in enumerate(np.arange(9,15.8,.45)): tambour(t,.45+.3*(i%4==0))
nappe(9,7,(36.7,73.4,77.8),.17,.8);acier(9.35,700,.12,-.3,3);souffle(10.1,.5,.85,500,4000,.3);acier(10.55,980,.38,.1);coup(10.55,.8);souffle(12.1,.5,.85,600,4500,.3,.3);acier(12.6,1240,.36,-.15);coup(12.6,.75,48);souffle(13.9,.45,.7,300,3000,.34);acier(14.05,820,.26,.2);souffle(14.9,1.1,.95,300,5200,.42);coup(15.98,1.,34)
# arrêt : presque rien
k0,k1=int(16.25*SR),int(18.6*SR);mix[k0:k1]*=np.linspace(1,.25,k1-k0)[:,None]
nappe(16.1,8,(146.8,),.035,.5);[put(np.sin(2*np.pi*58*T(.3))*np.exp(-T(.3)*16),t,.3) for t in(16.8,17.05,17.9,18.15)]
coup(18.9,.45);souffle(19.3,1.5,.8,120,700,.16);coup(20.95,.5,50)
for i,f in enumerate((293.7,440,587.3)): x=T(1.6);put(np.sin(2*np.pi*f*x)*np.exp(-x*3),21.0+.14*i,.09,-.2+.2*i)
souffle(23.1,1.05,.95,300,5600,.4);acier(24.12,520,.4);coup(24.13,1.1,36)
w=wave.open(sys.argv[2]);tr=np.frombuffer(w.readframes(w.getnframes()),'<i2').reshape(-1,2)/32768;i=int(24.25*SR);mix[i:i+len(tr)]+=tr*.85
# vol sur la carte
nappe(26.8,12.4,(55,110,164.8,220),.2,.7)
for i,t in enumerate(np.arange(27,39,.5)): tambour(t,.38+.28*(i%4==0))
for t in(28.2,30.9,33.3,35.6,37.8): coup(t,.42,50);souffle(t-.5,.9,.6,500,3500,.14,.4)
souffle(26.8,12,.5,200,1100,.1)
# revanche
coup(39.05,.8);nappe(39,7,(73.4,146.8,220,293.7),.24,.75)
for i,t in enumerate(np.arange(39.25,42.5,.25)): tambour(t,.3+.03*i)
x=T(.9);put(np.sin(2*np.pi*np.cumsum(1500*np.exp(-x*7)+90)/SR)*np.exp(-x*5),42.5,.34,.2);coup(42.58,1.05,40);acier(44.5,1500,.13,0,7);put(nz(.08,1200,6000)*np.exp(-T(.08)*70),44.95,.32);coup(44.96,.3,60)
# fin
souffle(45.9,1.1,.97,200,2600,.28);acier(46.72,1100,.2,-.3,14);acier(47.0,540,.42,0,6);coup(47.0,1.15,36)
for f,t in((293.66,47.5),(440,47.72)): x=T(2.3);put((np.sin(2*np.pi*f*x)+.3*np.sin(4*np.pi*f*x)*np.exp(-x*4))*np.exp(-x*1.9),t,.13)
ir=np.stack([band(R.standard_normal(int(SR*1.6)),200,5000)*np.exp(-T(1.6)*3.6) for _ in(0,1)],1);L=n+len(ir);wet=np.fft.irfft(np.fft.rfft(mix,L,axis=0)*np.fft.rfft(ir,L,axis=0),L,axis=0)[:n];mix+=wet*.16/np.abs(wet).max()*np.abs(mix).max()
mix*=np.minimum(1,(D-np.arange(n)/SR)/.8)[:,None];mix=np.tanh(mix*1.3);mix*=.82/np.abs(mix).max()
with wave.open(sys.argv[1],'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((mix*32767).astype('<i2').tobytes())
