"""Son de la transition, entièrement synthétisé (aucun échantillon, aucun droit à demander). Usage : python son.py sortie.wav"""
import sys, wave, numpy as np
SR=48000; D=2.8; n=int(SR*D); rng=np.random.default_rng(7); mix=np.zeros((n,2))
def band(x,lo,hi):
    f=np.fft.rfftfreq(len(x),1/SR); X=np.fft.rfft(x); return np.fft.irfft(X/(1+(lo/np.maximum(f,1))**6)/(1+(f/hi)**6),len(x))
def put(x,t,g=1,pan=0):
    i=int(t*SR); x=x[:max(0,n-i)]; a=(pan+1)*np.pi/4; mix[i:i+len(x),0]+=x*g*np.cos(a)*1.414; mix[i:i+len(x),1]+=x*g*np.sin(a)*1.414
def T(d): return np.arange(int(SR*d))/SR
def whoosh(d,peak,lo,hi):
    t=T(d); x=sum(band(rng.standard_normal(len(t)),lo*k,hi*k)*np.exp(-((t/d-c)/.22)**2) for k,c in((1,peak*.7),(2.1,peak),(4,peak*1.1)))
    e=np.minimum(t/(d*peak),1)**2*np.minimum((d-t)/(d*(1-peak)+1e-6),1)**1.5; x*=e; return x/np.abs(x).max()
def metal(d,f0,decay,bright):
    t=T(d); x=sum(np.sin(2*np.pi*f0*r*t+rng.random()*6)*np.exp(-t*decay*(1+.55*i))/(1+i*bright) for i,r in enumerate((1,1.51,2.32,3.17,4.41,5.83,7.9)))
    c=band(rng.standard_normal(len(t)),2500,11000)*np.exp(-t*420); return x/np.abs(x).max()*.6+c/np.abs(c).max()*.7
put(whoosh(.36,.8,220,900),0,.34,-.5); put(whoosh(.36,.8,300,1200),.06,.34,.5)          # les deux G arrivent
put(metal(.2,1150,42,.5),.30,.30,-.4); put(metal(.2,1380,42,.5),.36,.34,.4)                # clip, clip
put(whoosh(.24,.92,500,2600),.44,.16)                                                      # la tension
t=T(.9); ph=2*np.pi*np.cumsum(46+110*np.exp(-t*34))/SR; sub=np.sin(ph)*np.exp(-t*6.5); body=band(rng.standard_normal(len(t)),90,700)*np.exp(-t*38)
put(np.tanh(1.7*(sub+.9*body/np.abs(body).max())),.68,.62); put(metal(.7,540,11,.35),.68,.34); put(metal(.12,2100,60,.3),.715,.24,.15)  # lock-in
put(whoosh(.5,.35,350,1700),1.02,.2,-.25)                                                  # le casque glisse
for f,at,g in((293.66,1.2,.13),(440,1.36,.15)):                                            # signature : deux notes
    t=T(1.3); put((np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)*np.exp(-t*5)+.12*np.sin(2*np.pi*3.01*f*t)*np.exp(-t*9))*np.exp(-t*3.2)*np.minimum(t/.006,1),at,g)
put(metal(.15,900,55,.5),2.35,.22); put(whoosh(.42,.55,260,1300),2.36,.42)                 # réouverture
ir=np.zeros((int(SR*.5),2)); tt=np.arange(len(ir))/SR
for c in(0,1): ir[:,c]=band(rng.standard_normal(len(ir)),300,5000)*np.exp(-tt*13)
L=n+len(ir); wet=np.fft.irfft(np.fft.rfft(mix,L,axis=0)*np.fft.rfft(ir,L,axis=0),L,axis=0)[:n]; mix+=wet*.10/np.abs(wet).max()*np.abs(mix).max()
mix*=np.minimum(1,(D-np.arange(n)/SR)/.06)[:,None]; mix=np.tanh(mix*1.15); mix*=.84/np.abs(mix).max()
with wave.open(sys.argv[1],'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype('<i2').tobytes())
