"""Finition du brouillon : ciel, brume, nuages, étincelles, traversée de l'écran, textes, transition, fin.
python finition.py images/ sortie/ panneaux/ transition/ casque.png debut fin [ecran]"""
import sys,os,json,glob,math,numpy as np
from PIL import Image,ImageFilter,ImageDraw
from multiprocessing import Pool
src,out,pan,tra,casq,a0,a1=sys.argv[1:8]; ECR=len(sys.argv)>8; os.makedirs(out,exist_ok=True); FPS=24
CAM={}; [CAM.update(json.load(open(f))) for f in glob.glob(src+'/cam_*.json')]
cl=lambda x,a=0.,b=1.:max(a,min(b,x)); seg=lambda t,a,b:cl((t-a)/(b-a)); sm=lambda x:x*x*x*(x*(6*x-15)+10); mix=lambda a,b,k:a+(b-a)*k
def bruit(n=64,seed=3):
    r=np.random.default_rng(seed); v=np.zeros((n,n,n),'f4'); f=[np.fft.fftfreq(n)*n]*2+[np.fft.rfftfreq(n)*n]; k=np.sqrt(f[0][:,None,None]**2+f[1][None,:,None]**2+f[2][None,None,:]**2); k[0,0,0]=1
    F=np.fft.rfftn(r.standard_normal((n,n,n)))*k**-2.15*(k>1.5); v=np.fft.irfftn(F,(n,n,n),axes=(0,1,2)); return ((v-v.mean())/v.std()).astype('f4')
N3=bruit()
def ech(P,e):
    q=P/e*64; i=np.floor(q).astype(int); f=(q-i).astype('f4'); f=f*f*(3-2*f); o=0
    for dx in(0,1):
        for dy in(0,1):
            for dz in(0,1):
                w=(f[...,0] if dx else 1-f[...,0])*(f[...,1] if dy else 1-f[...,1])*(f[...,2] if dz else 1-f[...,2]); o=o+w*N3[(i[...,0]+dx)%64,(i[...,1]+dy)%64,(i[...,2]+dz)%64]
    return o
SUN=np.array([.72,.58,.22]); SUN/=np.linalg.norm(SUN)
def rayons(c,w,h):
    M=np.array(c['m']); ty=math.tan(c['f']/2); y,x=np.mgrid[0:h,0:w]; d=np.stack([((x+.5)/w*2-1)*ty*w/h,(1-(y+.5)/h*2)*ty,-np.ones((h,w))],-1); d/=np.linalg.norm(d,axis=-1,keepdims=True); return M[:3,3],d@M[:3,:3].T
def ciel(d):
    z=np.clip(d[...,2:],-.2,1); h=np.exp(-np.abs(z)*5.5); s=np.clip((d*SUN).sum(-1,keepdims=True),0,1)
    return np.array([.035,.03,.10])*(1-h)+np.array([.50,.27,.42])*h+np.array([1.,.55,.28])*(s**10*.55+s**180*.9)
def nuages(o,d,t,bas,haut,ech_,seuil,dens,pas,maxd):
    dz=d[...,2]; dz=np.where(np.abs(dz)<1e-4,1e-4,dz); a=(bas-o[2])/dz; b=(haut-o[2])/dz; t0=np.clip(np.minimum(a,b),0,maxd); t1=np.clip(np.maximum(a,b),0,maxd); dt=(t1-t0)/pas; T=np.ones(dz.shape,'f4'); C=np.zeros(d.shape,'f4'); rng=np.random.default_rng(5).random(dz.shape)
    sol=np.where(dz<0,(.4-o[2])/dz,1e9)
    for i in range(pas):
        s=t0+(i+.25+.5*rng)*dt; P=o+d*s[...,None]; P=P+np.array([t*1.1,t*.5,0]); e=np.clip(1-np.abs((P[...,2]-(bas+haut)/2)/((haut-bas)/2)),0,1)
        D=np.clip(ech(P,ech_)+.45*ech(P,ech_*.29)-seuil,0,2)*np.minimum(1,e*2.2)*dens*(s<sol)*np.clip((s-2)/10,0,1); L=np.clip(.55+.5*(ech(P,ech_)-ech(P+SUN*ech_*.06,ech_)),.12,1.25)[...,None]
        al=1-np.exp(-D*dt); C+=T[...,None]*al[...,None]*(np.array([.20,.17,.34])*(1-L)+np.array([1.,.74,.66])*L); T*=1-al
    fl=lambda a:np.asarray(Image.fromarray(a.astype('f4')).filter(ImageFilter.BoxBlur(1))) if False else (a+np.roll(a,1,0)+np.roll(a,-1,0)+np.roll(a,1,1)+np.roll(a,-1,1))/5
    return fl(fl(C)),fl(fl(T))
def grand(a,w,h): return np.stack([np.asarray(Image.fromarray(a[...,i].astype('f4')).resize((w,h),Image.BICUBIC)) for i in range(a.shape[-1])],-1)
def proj(c,P,w,h):
    M=np.linalg.inv(np.array(c['m'])); q=M@np.array([*P,1]); 
    if q[2]>-.05: return None
    ty=math.tan(c['f']/2); return (w/2*(1+q[0]/-q[2]/(ty*w/h)),h/2*(1-q[1]/-q[2]/ty),-q[2])
D=np.array([1,1,0])/2**.5; LN=lambda s,z:np.array([72,72,z])+D*s
CH=[(10.55,LN(.5,1.5),.16,1.2),(12.6,LN(3.4,1.6),.16,1.0),(14.05,LN(4.5,1.2),.7,.5)]
TX={k:Image.open(f'{pan}/{k}.png') for k in('t1','t2','t3','t4','t5','t6')}
def colle(im,k,t,a,b,y,x=.5,e=1.):
    if not a<=t<b: return
    o=sm(seg(t,a,a+.22))*(1-sm(seg(t,b-.16,b))); T=TX[k]; z=e*mix(1.12,1,1-(1-seg(t,a,a+.35))**3)*(1+.02*seg(t,a,b)); T=T.resize((int(T.width*z),int(T.height*z)),Image.BICUBIC); al=T.getchannel('A').point(lambda v:int(v*o)); im.paste(T,(int(1080*x-T.width/2),int(1920*y-T.height/2)),al)
def image(i):
    t=i/FPS; f=f'{src}/{i:04d}.png'; W,H=1080,1920
    if t<46.2 and os.path.exists(f):
        R=np.asarray(Image.open(f).convert('RGBA')).astype('f4')/255; h,w=R.shape[:2]; c=CAM[str(i)]
        if t<4 and not ECR: I=R[...,:3]*np.array([1.9,1.9,1.9])
        else:
            qw,qh=w//4,h//4; o,d=rayons(c,qw,qh); S=grand(ciel(d),w,h); dz=d[...,2]; ds=np.where(dz<-.004,(.4-o[2])/np.minimum(dz,-.004),400); A=np.clip(1-np.exp(-np.maximum(ds-14,0)/95),0,.86); A=grand(A[...,None],w,h); al=R[...,3:]
            I=R[...,:3]; I=I**.92*1.9*np.array([1.08,.98,.98]); fil=np.clip((R[...,:3].max(-1,keepdims=True)-R[...,:3].min(-1,keepdims=True)-.52)*5,0,1); A=A*(1-fil); ms=f'{src}/m{i:04d}.png'
            if os.path.exists(ms): Q=np.asarray(Image.open(ms).convert('RGBA')).astype('f4')/255; net=Q[...,1:2]; dist=Q[...,:1]/np.maximum(net,.01)*200; A=A*(1-net)+net*np.clip(1-np.exp(-np.maximum(dist-14,0)/95),0,.86)
            sky=grand(ciel(d*[1,1,0]+[0,0,.03]),w,h); A2=np.where(al<.5,0,A); I=(I*(1-A2)+sky*A2)*al+S*(1-al)
            if fil.max()>.1:
                g=Image.fromarray((np.clip(I*fil,0,1)*255).astype('uint8')); I=I+sum(np.asarray(g.filter(ImageFilter.GaussianBlur(b*h/960))).astype('f4')/255*k for b,k in((5,.7),(18,.8)))
            if 4<=t<8.4 or ECR: C,T=nuages(o,d,t,31,47,54,.62,.42,18,160); T=grand(T[...,None],w,h); I=I*T+grand(C,w,h)
            if 4<=t<9 or 25.6<=t<39 or ECR: C,T=nuages(o,d,t,5.5,11,34,1.05,.07,10,80); T=grand(T[...,None],w,h); I=I*T+grand(C,w,h)
            if 18.5<=t<24: C,T=nuages(o,d,0,2,8,24,1.25,.10,10,60); k=sm(seg(t,18.5,19.5)); T=1-k*(1-grand(T[...,None],w,h)); I=I*T+k*grand(C,w,h)
        I=np.clip(I,0,4); I=I/(1+np.maximum(I-.65,0)*.9)
        im=Image.fromarray((np.clip(I,0,1)*255).astype('uint8'))
        if ECR: im.save(f'{out}/{i:04d}.png'); return
        im=im.resize((W,H),Image.LANCZOS)
        for t0,P,vit,force in CH:  # étincelles
            u=(t-t0)*vit
            if 0<=u<.55:
                rg=np.random.default_rng(int(t0*10)); L=Image.new('RGB',(W,H)); dr=ImageDraw.Draw(L)
                for _ in range(90):
                    v=rg.standard_normal(3)*np.array([1,1,.8])*5.5*force+[0,0,2.2]; life=rg.uniform(.2,.55)
                    if u>life: continue
                    p=lambda s:P+v*s*(1-.5*s)+np.array([0,0,-4.9*s*s]); a,b=proj(c,p(u),W,H),proj(c,p(max(0,u-.018)),W,H)
                    if a and b: k=1-u/life; dr.line([a[:2],b[:2]],fill=(int(255*k),int(190*k),int(95*k)),width=max(2,int(16/a[2])))
                fl=max(0,1-u/.035); G=np.asarray(L).astype('f4'); G=G+np.asarray(L.filter(ImageFilter.GaussianBlur(14))).astype('f4')*1.4; X=np.asarray(im).astype('f4'); q=proj(c,P,W,H)
                if fl>0 and q: yy,xx=np.mgrid[0:H,0:W]; G=G+(np.exp(-((xx-q[0])**2+(yy-q[1])**2)/(2*(900/q[2])**2))*fl*210)[...,None]*np.array([1,.85,.7])
                im=Image.fromarray(np.clip(X+G,0,255).astype('uint8'))
        k=math.exp(-((t-3.96)/.30)**2)  # traversée : la surface ondule, rien ne casse
        if k>.01:
            X=np.asarray(im); yy,xx=np.mgrid[0:H,0:W].astype('f4'); dx,dy=(xx-W/2)/W,(yy-H/2)/W; rr=np.sqrt(dx*dx+dy*dy)+1e-5; on=np.sin(rr*34-(t-3.5)*26)*np.exp(-rr*1.6)*.014*k*W; Y=[]
            for ch,m in((0,1.25),(1,1),(2,.75)): Y.append(X[np.clip(yy+dy/rr*on*m,0,H-1).astype(int),np.clip(xx+dx/rr*on*m,0,W-1).astype(int),ch])
            X=np.stack(Y,-1).astype('f4'); fl=np.asarray(Image.fromarray(X.astype('uint8')).resize((270,480)).filter(ImageFilter.GaussianBlur(14)).resize((W,H))).astype('f4'); X=X*(1-.3*k)+fl*.55*k; im=Image.fromarray(np.clip(X,0,255).astype('uint8'))
        if 24.12<=t<24.3: im=Image.blend(im,Image.new('RGB',(W,H),(245,242,255)),.85 if t<24.17 else .35)
    else: im=Image.new('RGB',(W,H),(8,8,18))
    yy,xx=np.mgrid[0:H,0:W]; V=1-.42*np.clip(((xx/W-.5)**2*1.3+(yy/H-.5)**2)*2.1,0,1)[...,None]; g=np.random.default_rng(i).standard_normal((H//2,W//2)); g=np.asarray(Image.fromarray(g.astype('f4')).resize((W,H)))[...,None]*2.2; im=Image.fromarray(np.clip(np.asarray(im)*V+g,0,255).astype('uint8'))
    colle(im,'t1',t,18.9,20.75,.17); colle(im,'t2',t,20.95,23.5,.15); colle(im,'t3',t,21.5,23.5,.26); colle(im,'t4',t,39.3,41.15,.2)
    j=round((t-24.25)*60)
    if 0<=j<168: p=Image.open(f'{tra}/{j:04d}.png'); im.paste(p,(0,0),p)
    if t>=45.6:  # la lame devient l'arête du casque
        nuit=Image.new('RGB',(W,H),(8,8,18)); im=Image.blend(im,nuit,sm(seg(t,45.6,46.1))); k=sm(seg(t,45.75,46.25)); q=seg(t,47.0,47.25); dr=ImageDraw.Draw(im); hh=int(900*k)
        if t<47.02: dr.polygon([(540,800-hh),(540+3,800),(540,800+hh),(540-3,800)],fill=(245,242,255))
        C=Image.open(casq).convert('RGBA'); z=760/C.height; C=C.resize((int(C.width*z),760),Image.LANCZOS); m=C.width//2; u=(1-seg(t,46.35,46.72))**2; g_=(26+16*sm(seg(t,46.72,46.92)))*(1-seg(t,46.93,47.0)**2); by=.03*math.exp(-max(0,t-47)*14)*math.cos(max(0,t-47)*40) if t>=47 else 0
        if t>=46.3:
            for s,box in((-1,(0,0,m,760)),(1,(m,0,C.width,760))): P=C.crop(box); im.paste(P,(int(540+(-m if s<0 else 0)+s*g_),int(800-380+s*u*1500+by*200)),P)
        if 47<=t<47.25: X=np.asarray(im).astype('f4'); im=Image.fromarray(np.clip(X+(1-q)**2*55,0,255).astype('uint8'))
        colle(im,'t5',t,47.5,99,.70); colle(im,'t6',t,48.1,99,.785)
    im.save(f'{out}/{i:04d}.jpg',quality=95)
if __name__=='__main__':
    L=[int(x) for x in a0[1:].split(',')] if a0[0]=='@' else range(int(a0),int(a1))
    with Pool(4) as p: p.map(image,L,chunksize=4)
