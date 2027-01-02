"""Lit une carte LoL (.mapgeo version 17/18) avec numpy. Usage privé. python carte.py carte.mapgeo materiaux.json sortie.npz"""
import sys,struct,json,pickle,collections,numpy as np
FMT={0:('f4',1),1:('f4',2),2:('f4',3),3:('f4',4),4:('u1',4),5:('u1',4),6:('u1',4),7:('f2',2),8:('f2',4),9:('f2',4)}
NAME={0:'pos',2:'nor',7:'uv',14:'uv7'}
class R:
    def __init__(s,b): s.b=b; s.o=0
    def u(s,f): r=struct.unpack_from('<'+f,s.b,s.o); s.o+=struct.calcsize('<'+f); return r if len(r)>1 else r[0]
    def s(s): n=s.u('I'); assert n<400,(n,s.o); r=s.b[s.o:s.o+n].decode(); s.o+=n; return r
def lire(path):
    r=R(open(path,'rb').read()); assert r.b[:4]==b'OEGM'; r.o=4; v=r.u('I')
    for _ in range(r.u('I')): r.u('I'); r.s()
    desc=[]
    for _ in range(r.u('I')):
        r.u('I'); n=r.u('I'); e=[r.u('II') for _ in range(15)][:n]; desc.append(np.dtype([(f'{NAME.get(a,"x")}{i}',FMT[f][0],(FMT[f][1],)) for i,(a,f) in enumerate(e)]))
    def bufs():
        out=[]
        for _ in range(r.u('I')): r.u('B'); n=r.u('I'); out.append((r.o,n)); r.o+=n
        return out
    vb=bufs(); ib=bufs(); ms=[]
    for k in range(r.u('I')):
        m={}; nv,nb,d=r.u('III'); ids=[r.u('i') for _ in range(nb)]
        for i,b in enumerate(ids):
            a=np.frombuffer(r.b,desc[d+i],nv,vb[b][0])
            for f in a.dtype.names:
                key=f.rstrip('0123456789') if not f.startswith('uv7') else 'uv7'
                if key!='x': m[key]=a[f].astype('f4')[:,:3]
        ni,i=r.u('II'); m['idx']=np.frombuffer(r.b,'<u2',ni,ib[i][0]); m['layer']=r.u('B'); m['grid']=r.u('I')
        if v>=18: m['vis']=r.u('I')
        m['sub']=[]
        for _ in range(r.u('I')): r.u('I'); n=r.s(); m['sub'].append((n,*r.u('IIII')))
        r.u('B'); r.o+=24; m['mat']=np.array(r.u('16f')).reshape(4,4); m['q']=r.u('B'); m['bush']=r.u('B'); m['render']=r.u('H')
        for c in('baked','stat'): m[c]=r.s(); m[c+'_so']=r.u('4f')
        m['ov']=[(r.u('I'),r.s()) for _ in range(r.u('I'))]; m['ov_so']=r.u('4f'); ms.append(m)
    return ms
if __name__=='__main__':
    ms=lire(sys.argv[1]); J=json.load(open(sys.argv[2])); pickle.dump(ms,open(sys.argv[3],'wb'))
    print(len(ms),'objets',sum(len(m['idx'])//3 for m in ms),'faces'); print('calques',collections.Counter(m['layer'] for m in ms).most_common(12)); print('vis',collections.Counter(m.get('vis') for m in ms).most_common(5)); print('q',collections.Counter(m['q'] for m in ms).most_common())
    P=np.concatenate([(np.c_[m['pos'],np.ones(len(m['pos']))]@m['mat'])[:,:3] for m in ms]); print('bornes',P.min(0),P.max(0)); print('ov',collections.Counter(a for m in ms for a in m['ov']).most_common(6))
    T={}
    for m in ms:
        for s in m['sub']:
            d=J.get(s[0],{}); T[s[0]]={x['TextureName']:x.get('texturePath') for x in d.get('samplerValues',[])}
    print(len(T),'matières'); [print(a[-50:],b) for a,b in list(T.items())[:12]]
    json.dump(T,open(sys.argv[3]+'.json','w'))
