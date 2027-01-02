"""Image clé ultra réaliste : la lance à un doigt du masque, pluie figée. python image_cle.py base.blend assets/ sortie.png [largeur] [échantillons]"""
import bpy,bmesh,sys,math,os,time,random
import numpy as np
from mathutils import Vector as V,Matrix,Quaternion
src,AS,out=sys.argv[1:4]; LW=int(sys.argv[4]) if len(sys.argv)>4 else 432; SP=int(sys.argv[5]) if len(sys.argv)>5 else 32; SIDE=float(sys.argv[6]) if len(sys.argv)>6 else 50
bpy.ops.wm.open_mainfile(filepath=src); sc=bpy.context.scene; O=bpy.data.objects; col=sc.collection.objects; random.seed(4); rg=np.random.default_rng(4)
for i in bpy.data.images:
    if '/tex/' in i.filepath: i.filepath=i.filepath.replace('/tex/','/tex_s/')
for o in list(O):
    if o.name.startswith(('tour','sbire','ennemi','R_ennemi')) or (o.parent and o.parent.name.startswith('ennemi')): bpy.data.objects.remove(o)
# pose
def joue(arm,base,clip,f):
    best=None
    for a in bpy.data.actions:
        if a.name.startswith(f'{base}|{clip}') and a.name[len(base)+1+len(clip):][:1] in('','.'):
            for cb in [cb for L in a.layers for s in L.strips for cb in s.channelbags]:
                l=[(fc.data_path.split('"')[1],fc) for fc in cb.fcurves if fc.data_path.startswith('pose.bones["')]
                if best is None or len(l)>len(best): best=l
    for b,fc in best:
        if b in arm.pose.bones: getattr(arm.pose.bones[b],fc.data_path.rsplit('.',1)[1])[fc.array_index]=fc.evaluate(f)
D=V((1,1,0)).normalized(); SOL=.44; lane=lambda s,z=SOL:V((72,72,z))+D*s; YF=lane(5.2)
def place(n,p,c): r=O['R_'+n]; r.location=p; r.rotation_mode='XYZ'; r.rotation_euler=(0,0,math.radians(c+90))
place('yone',YF,45); joue(O['yone'],'yone','Attack3',7); place('kalista',lane(11.5),225); joue(O['kalista'],'kalista','Spell1_Up',12)
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get()
def fige(n,nom):  # maillage posé, soudé, prêt à être subdivisé
    o=next(x for x in O if x.type=='MESH' and x.parent==O[n]); e=o.evaluated_get(dg); me=bpy.data.meshes.new_from_object(e,depsgraph=dg); me.transform(o.matrix_world); k=O.new(nom,me); col.link(k)
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.0004); bm.to_mesh(me); bm.free(); me.shade_smooth(); return k
Y=fige('yone','Yone'); K=fige('kalista','Kalista')
for o in list(O):
    if o.parent or o.name.startswith('R_') or o.type=='ARMATURE': o.hide_render=True
# ---------- nœuds
class N:
    def __init__(s,m): m.use_nodes=True; s.t=m.node_tree; s.t.nodes.clear(); s.o=s('OutputMaterial'); s.p=s('BsdfPrincipled'); s.l(s.p,'BSDF',s.o,'Surface')
    def __call__(s,k,**a):
        n=s.t.nodes.new('ShaderNode'+k); [setattr(n,x,v) for x,v in a.items()]; return n
    def l(s,a,ao,b,bi): s.t.links.new(a.outputs[ao],b.inputs[bi])
    def m(s,op,a,b=None,c=None,clamp=False):
        n=s('Math',operation=op,use_clamp=clamp)
        for i,x in enumerate((a,b,c)):
            if x is None: continue
            if isinstance(x,(int,float)): n.inputs[i].default_value=x
            else: s.t.links.new(x,n.inputs[i])
        return n.outputs[0]
    def pas(s,x,a,b): n=s('MapRange',interpolation_type='SMOOTHSTEP'); s.t.links.new(x,n.inputs[0]); n.inputs[1].default_value=a; n.inputs[2].default_value=b; return n.outputs[0]
    def mix(s,f,a,b,rgb=False):
        n=s('Mix',data_type='RGBA' if rgb else 'FLOAT'); i=(6,7,2) if rgb else (2,3,0)
        for x,j in((a,i[0]),(b,i[1]),(f,0)):
            if hasattr(x,'links'): s.t.links.new(x,n.inputs[j])
            else: n.inputs[j].default_value=(*x,1) if isinstance(x,tuple) else x
        return n.outputs[i[2]]
    def set(s,k,x):
        if hasattr(x,'links'): s.t.links.new(x,s.p.inputs[k])
        else: s.p.inputs[k].default_value=x
def corps(m,force=1.,brille=0.,acier=False):
    im=next(n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE'); g=N(m); t=g('TexImage',image=im,interpolation='Cubic'); co=g('TexCoord'); h=g('SeparateColor',mode='HSV'); g.l(t,0,h,0); H,Sa,Va=h.outputs
    rouge=g.m('MULTIPLY',g.pas(Sa,.55,.75),g.pas(Va,.10,.3)); rouge=g.m('MULTIPLY',rouge,g.m('SUBTRACT',1,g.m('MULTIPLY',g.pas(H,.05,.12),g.m('SUBTRACT',1,g.pas(H,.84,.9)))))
    peau=g.m('MULTIPLY',g.pas(Va,.38,.52),g.m('SUBTRACT',1,g.m('MULTIPLY',g.pas(H,.07,.14),g.m('SUBTRACT',1,g.pas(H,.86,.93))))); peau=g.m('MULTIPLY',peau,g.m('MULTIPLY',g.pas(Sa,.07,.13),g.m('SUBTRACT',1,g.pas(Sa,.5,.6))))
    sombre=g.m('SUBTRACT',1,g.pas(Va,.16,.3)); gris=g.m('MULTIPLY',g.pas(Va,.3,.45),g.m('SUBTRACT',1,g.m('MAXIMUM',peau,rouge)))
    obj=co.outputs['Object']
    def noise(e,d=6,r=.6): n=g('TexNoise'); g.t.links.new(obj,n.inputs['Vector']); n.inputs['Scale'].default_value=e; n.inputs['Detail'].default_value=d; n.inputs['Roughness'].default_value=r; return n.outputs[0]
    pores=g('TexVoronoi'); g.t.links.new(obj,pores.inputs['Vector']); pores.inputs['Scale'].default_value=620; gout=g('TexVoronoi',feature='SMOOTH_F1'); g.t.links.new(obj,gout.inputs['Vector']); gout.inputs['Scale'].default_value=95; gout.inputs['Smoothness'].default_value=.1; gout.inputs['Randomness'].default_value=1
    perle=g.m('MULTIPLY',g.m('SUBTRACT',1,g.pas(gout.outputs[0],.12,.34)),g.pas(noise(21,2),.50,.60))   # gouttes d'eau sur les surfaces
    fib=g('TexWave',wave_type='BANDS',bands_direction='Z'); g.t.links.new(obj,fib.inputs['Vector']); fib.inputs['Scale'].default_value=420; fib.inputs['Distortion'].default_value=3; fib2=g('TexWave',wave_type='BANDS',bands_direction='X'); g.t.links.new(obj,fib2.inputs['Vector']); fib2.inputs['Scale'].default_value=420; fib2.inputs['Distortion'].default_value=3; trame=g.m('MULTIPLY',fib.outputs[1],fib2.outputs[1])
    # couleur : on retire une partie des ombres peintes
    bc=g('HueSaturation'); g.l(t,0,bc,'Color'); bc.inputs['Saturation'].default_value=.92; coul=bc.outputs[0]
    coul=g.mix(peau,coul,g.mix(.55,coul,(.50,.31,.235),True),True); coul=g.mix(rouge,coul,g.mix(.45,coul,(.30,.006,.012),True),True); coul=g.mix(g.m('MULTIPLY',gris,.5),coul,(.23,.22,.205),True)
    sale=g.m('MULTIPLY',g.pas(noise(9,8,.7),.48,.72),.5); coul=g.mix(g.m('MULTIPLY',sale,gris),coul,(.05,.035,.028),True); g.set('Base Color',coul)
    if acier: g.set('Metallic',g.pas(Va,.25,.5))
    # relief : dessin peint, puis grain propre à chaque matière
    b1=g('Bump'); b1.inputs['Strength'].default_value=.55*force; b1.inputs['Distance'].default_value=.006; g.t.links.new(Va,b1.inputs['Height'])
    gr=g.mix(peau,g.mix(rouge,g.m('MULTIPLY',trame,.9),g.m('MULTIPLY',noise(240,3),.16)),g.m('ADD',g.m('MULTIPLY',pores.outputs[0],.32),g.m('MULTIPLY',noise(160),.25)))
    b2=g('Bump'); b2.inputs['Strength'].default_value=.5; b2.inputs['Distance'].default_value=.0009; g.t.links.new(gr,b2.inputs['Height']); g.l(b1,0,b2,'Normal')
    b3=g('Bump'); b3.inputs['Strength'].default_value=.9; b3.inputs['Distance'].default_value=.0022; g.t.links.new(perle,b3.inputs['Height']); g.l(b2,0,b3,'Normal'); g.l(b3,0,g.p,'Normal'); g.l(b3,0,g.p,'Coat Normal')
    r=g.mix(rouge,.82,g.m('ADD',.17,g.m('MULTIPLY',noise(34,8,.7),.22))); r=g.mix(peau,r,g.m('ADD',.30,g.m('MULTIPLY',noise(18),.22))); r=g.mix(perle,r,.05); g.set('Roughness',.2 if acier else r)
    g.set('Coat Weight',g.m('MAXIMUM',g.m('MULTIPLY',rouge,.9),g.m('MAXIMUM',g.m('MULTIPLY',peau,.35),g.m('MULTIPLY',perle,.9)))); g.set('Coat Roughness',.07)
    if not acier: g.set('Subsurface Weight',g.m('MULTIPLY',peau,.9)); g.p.inputs['Subsurface Radius'].default_value=(1,.32,.16); g.set('Subsurface Scale',.012); g.set('Sheen Weight',g.m('MULTIPLY',gris,.25))
    return g
for m in Y.data.materials:
    if m.name.startswith(('Katana','GhostKatana')): corps(m,.5,acier=True)
    else: corps(m)
for m in K.data.materials:
    g=corps(m,.8); t=next(n for n in g.t.nodes if n.type=='TEX_IMAGE'); h=next(n for n in g.t.nodes if n.type=='SEPARATE_COLOR'); e=g.m('MULTIPLY',g.pas(h.outputs[2],.55,.95),g.pas(h.outputs[1],.5,.8)); g.l(t,0,g.p,'Emission Color'); g.set('Emission Strength',g.m('MULTIPLY',e,1.2))
for o,n in((Y,2),(K,1)):
    s=o.modifiers.new('sub','SUBSURF'); s.levels=0; s.render_levels=n
# ---------- lance : la vraie lance de Kalista, isolée
bi=next(i for i,m in enumerate(Y.data.materials) if m.name=='Body'); im=next(n.image for n in Y.data.materials[bi].node_tree.nodes if n.type=='TEX_IMAGE'); px=np.array(im.pixels[:]).reshape(im.size[1],im.size[0],4); uvl=Y.data.uv_layers[0].data
rou,noi=[],[]
for f in Y.data.polygons:  # masque (rouge) et cheveux (noir), lus dans la texture
    if f.material_index!=bi: continue
    a=np.mean([uvl[l].uv for l in f.loop_indices],0)%1; q_=px[int(a[1]*(px.shape[0]-1)),int(a[0]*(px.shape[1]-1)),:3]
    if .52<a[0]<.70 and a[1]>.70 and q_[0]>.25 and q_[0]>2.5*q_[1]: rou.append(f.center[:])
    if a[0]>.55 and .45<a[1]<.85 and q_.max()<.16: noi.append(f.center[:])
rou,noi=np.array(rou),np.array(noi); tete=V(np.median(rou,0)); ar_=noi[np.linalg.norm(noi-np.array(tete),axis=1)<.35]; D=tete-V(ar_.mean(0)); D.z=0; D.normalize(); MASQ=tete; print('TETE',[round(x,2) for x in tete],'regard',[round(x,2) for x in D],len(rou),len(ar_))
for o in O:
    if o.parent: o.hide_viewport=True
bpy.context.view_layer.update()
ki=next(i for i,m in enumerate(K.data.materials) if m.name.startswith('Spear'))
L=K.copy(); L.data=K.data.copy(); L.name='Lance'; col.link(L); bm=bmesh.new(); bm.from_mesh(L.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=ki],context='FACES'); bm.to_mesh(L.data); bm.free()
bm=bmesh.new(); bm.from_mesh(K.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index==ki],context='FACES'); bm.to_mesh(K.data); bm.free()
P=np.array([v.co for v in L.data.vertices]); c=P.mean(0); _,_,vt=np.linalg.svd(P-c); q=(P-c)@vt.T; 
large=lambda a:np.ptp(q[a][:,1]) if a.sum()>2 else 0
ext=np.ptp(q[:,0]); hi,lo=q[:,0]>q[:,0].max()-ext*.22,q[:,0]<q[:,0].min()+ext*.22
if large(lo)>large(hi): vt[0]*=-1; vt[1]*=-1; q=(P-c)@vt.T
q[:,0]-=q[:,0].max(); q*=.9; print('LANCE longueur',round(float(np.ptp(q[:,0])),2),'largeur',round(float(np.ptp(q[:,1])),3))
TIP=MASQ+V((0,0,0.0)); nose=None
# point du masque visé : rayon tiré depuis l'avant
dirL=(-D+V((0,0,-.06))).normalized(); dg=bpy.context.evaluated_depsgraph_get(); hit=sc.ray_cast(dg,MASQ-dirL*1.2,dirL); print('IMPACT',hit[0],[round(x,3) for x in hit[1]],hit[4].name if hit[4] else None)
TIP=hit[1]-dirL*.012; u=dirL; w=u.cross(V((0,0,1))).normalized(); z=w.cross(u); B=np.array([u,z,w]); L.data.vertices.foreach_set('co',(q@B+np.array(TIP)).astype('f4').ravel()); L.data.update()
ml=bpy.data.materials.new('acier_lance'); g=N(ml); co=g('TexCoord'); ns=g('TexNoise'); g.l(co,'Object',ns,'Vector'); ns.inputs['Scale'].default_value=55; ns.inputs['Detail'].default_value=12; ns.inputs['Roughness'].default_value=.72; mg=g('TexVoronoi',feature='DISTANCE_TO_EDGE'); g.l(co,'Object',mg,'Vector'); mg.inputs['Scale'].default_value=24
fis=g.m('SUBTRACT',1,g.pas(mg.outputs[0],.0,.035)); fis=g.m('MULTIPLY',fis,g.pas(ns.outputs[0],.45,.6)); g.set('Metallic',1.); g.set('Base Color',g.mix(g.pas(ns.outputs[0],.4,.65),(.32,.37,.38),(.07,.10,.11),True)); g.set('Roughness',g.m('ADD',.16,g.m('MULTIPLY',ns.outputs[0],.35))); g.p.inputs['Emission Color'].default_value=(.06,.9,.75,1); g.set('Emission Strength',g.m('MULTIPLY',fis,9)); b=g('Bump'); b.inputs['Strength'].default_value=.8; b.inputs['Distance'].default_value=.004; g.t.links.new(ns.outputs[0],b.inputs['Height']); g.l(b,0,g.p,'Normal')
L.data.materials.clear(); L.data.materials.append(ml); [setattr(p,'material_index',0) for p in L.data.polygons]; L.modifiers['sub'].render_levels=2
# ---------- caméra : 85 mm, trois quarts face
CA=math.atan2(D.y,D.x)+math.radians(SIDE); cam=O.new('cam',bpy.data.cameras.new('cam')); col.link(cam); sc.camera=cam; C=MASQ+D*.10+V((0,0,-.045)); cam.location=C+V((math.cos(CA),math.sin(CA),0))*1.16+V((0,0,-.05)); cam.rotation_mode='QUATERNION'; cam.rotation_quaternion=(C-cam.location).to_track_quat('-Z','Y')@Quaternion((0,0,1),-.07)
cd=cam.data; cd.sensor_fit='VERTICAL'; cd.sensor_height=36; cd.lens=58; cd.dof.use_dof=True; cd.dof.focus_distance=(MASQ+D*.11-cam.location).length-.02; cd.dof.aperture_fstop=1.1*2; cd.dof.aperture_blades=9; cd.clip_start=.02; cd.clip_end=400
fwd=(C-cam.location).normalized(); dr=fwd.cross(V((0,0,1))).normalized(); up=dr.cross(fwd)
# ---------- cheveux : mèches qui suivent la surface des cheveux peints
bi=next(i for i,m in enumerate(Y.data.materials) if m.name=='Body'); im=next(n.image for n in Y.data.materials[bi].node_tree.nodes if n.type=='TEX_IMAGE'); px=np.array(im.pixels[:]).reshape(im.size[1],im.size[0],4); uvl=Y.data.uv_layers[0].data; me=Y.data; me.calc_loop_triangles(); tris=[]
for lt in me.loop_triangles:
    if me.polygons[lt.polygon_index].material_index!=bi: continue
    uv=np.array([uvl[l].uv for l in lt.loops]); a=uv.mean(0)%1; cpx=px[int(a[1]*(px.shape[0]-1)),int(a[0]*(px.shape[1]-1)),:3]; p=np.array([me.vertices[v].co for v in lt.vertices])
    if cpx.max()<.34 and a[0]>.55 and .45<a[1]<.86 and p[:,2].mean()>SOL+1.15: tris.append((p,uv))
print('CHEVEUX triangles',len(tris))
if tris:
    from mathutils.bvhtree import BVHTree
    TP=np.array([t[0] for t in tris]); TU=np.array([t[1] for t in tris]); e1,e2=TP[:,1]-TP[:,0],TP[:,2]-TP[:,0]; d1,d2=TU[:,1]-TU[:,0],TU[:,2]-TU[:,0]; det=d1[:,0]*d2[:,1]-d2[:,0]*d1[:,1]; det=np.where(abs(det)<1e-9,1e-9,det); tv=(-d2[:,:1]*e1+d1[:,:1]*e2)/det[:,None]; tv*=-1; tv/=np.linalg.norm(tv,axis=1,keepdims=True)+1e-9
    nr=np.cross(e1,e2); ar=np.linalg.norm(nr,axis=1); nr/=ar[:,None]+1e-12; bvh=BVHTree.FromPolygons([tuple(p) for p in TP.reshape(-1,3)],[(3*i,3*i+1,3*i+2) for i in range(len(TP))]); NB=22000; cu=bpy.data.hair_curves.new('cheveux'); pts=[]; sz=[]
    for i in rg.choice(len(TP),NB,p=ar/ar.sum()):
        r1,r2=rg.random(2); r1=math.sqrt(r1); p=TP[i][0]*(1-r1)+TP[i][1]*r1*(1-r2)+TP[i][2]*r1*r2; off=rg.uniform(.0005,.006); L1=[]; cur=p.copy(); j=i; sens=1 if tv[i][2]<.3 else -1; wv=rg.uniform(0,6.28,3)
        for s in range(14):
            L1.append(cur+nr[j]*off+np.array([math.sin(s*.7+wv[0]),math.sin(s*.6+wv[1]),math.sin(s*.8+wv[2])])*.0012*(s/5)); nx=cur+sens*tv[j]*.016+np.array([0,0,-.0015]); h=bvh.find_nearest(V(nx),.03)
            if h[0] is None: 
                for z_ in range(3): L1.append(L1[-1]+(L1[-1]-L1[-2] if len(L1)>1 else np.array([0,0,-.01]))*.8+np.array([0,0,-.003]))
                break
            cur=np.array(h[0]); j=h[2]
        if len(L1)>3: pts.append(np.array(L1)); sz.append(len(L1))
    cu.add_curves(sz); cu.points.foreach_set('position',np.concatenate(pts).astype('f4').ravel()); ra=np.concatenate([np.linspace(1,.25,n)*.00016*rg.uniform(.7,1.5) for n in sz]); cu.points.foreach_set('radius',ra.astype('f4')); ho=O.new('cheveux',cu); col.link(ho)
    mh=bpy.data.materials.new('cheveux'); g=N(mh); hb=g('BsdfHairPrincipled'); hb.parametrization='MELANIN'; hb.inputs['Melanin'].default_value=.93; hb.inputs['Roughness'].default_value=.22; hb.inputs['Radial Roughness'].default_value=.3; g.t.links.new(hb.outputs[0],g.o.inputs[0]); cu.materials.append(mh); print('CHEVEUX mèches',len(sz))
# ---------- pluie figée
eau=bpy.data.materials.new('eau'); g=N(eau); g.set('Base Color',(1,1,1,1)); g.set('Roughness',0.); g.set('IOR',1.333); g.set('Transmission Weight',1.)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=1); go=bpy.context.object; go.data.materials.append(eau); go.data.shade_smooth(); gm=go.data; bpy.data.objects.remove(go)
for i in range(1500):
    dist=.25+rg.random()**.55*3.4; x,y=rg.uniform(-.34,.34)*dist,rg.uniform(-.55,.55)*dist; p=cam.location+fwd*dist+dr*x+up*y
    if (p-MASQ).length<.16: continue
    r=float(.0011+.0021*rg.random()**2.2)*(1 if dist>.6 else .5); o=O.new('g',gm); col.link(o); o.location=p; o.scale=(r*rg.uniform(.85,1.05),r*rg.uniform(.85,1.05),r*rg.uniform(1,1.6)); o.rotation_euler=(rg.uniform(-.2,.2),rg.uniform(-.2,.2),0)
# ---------- lumière et air
def lampe(n,p,cible,t,w,c,ty=None):
    l=bpy.data.lights.new(n,'AREA'); l.energy=w; l.color=c; l.size=t; 
    if ty: l.shape='RECTANGLE'; l.size_y=ty
    o=O.new(n,l); col.link(o); o.location=p; o.rotation_mode='QUATERNION'; o.rotation_quaternion=(cible-p).to_track_quat('-Z','Y'); o.visible_camera=False; return o
perp=V((math.cos(CA),math.sin(CA),0)); H=V((0,0,1))
lampe('lune',MASQ-perp*3.2-D*1.2+H*2.3,MASQ,1.1,330,(.56,.70,1)); [lampe(f'fond{i}',MASQ-perp*(7+4*i)+D*(5-7*i)+H*5,MASQ-perp*(9+4*i)+D*(2-4*i)-H*2,2.5,900,c_) for i,c_ in enumerate(((.35,.5,1),(.5,.2,1)))]; lampe('contre_violet',MASQ-perp*2.2+D*2.4+H*.3,MASQ,.7,120,(.46,.16,1)); lampe('face',MASQ+perp*1.7+D*1.9+H*1.2,MASQ,.6,62,(1,.74,.52)); lampe('lueur_lance',TIP+H*.10+D*.10,MASQ,.05,.16,(.10,1,.85))
W=bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True; nt=W.node_tree; bg=nt.nodes['Background']; en=nt.nodes.new('ShaderNodeTexEnvironment'); en.image=bpy.data.images.load(f'{AS}/shanghai_bund.hdr'); hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.45; nt.links.new(en.outputs[0],hs.inputs['Color']); mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(.45,.55,1,1); nt.links.new(hs.outputs[0],mx.inputs[6]); nt.links.new(mx.outputs[2],bg.inputs[0]); bg.inputs[1].default_value=.10
for a in W.cycles_visibility.bl_rna.properties.keys() if hasattr(W,'cycles_visibility') else []:
    if a=='camera': W.cycles_visibility.camera=False
bpy.ops.mesh.primitive_cube_add(size=1,location=MASQ-perp*7+H*1); br=bpy.context.object; br.name='brume'; br.scale=(26,26,9); mv=bpy.data.materials.new('brume'); mv.use_nodes=True; t=mv.node_tree; t.nodes.clear(); oo=t.nodes.new('ShaderNodeOutputMaterial'); vo=t.nodes.new('ShaderNodeVolumePrincipled'); nn=t.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value=7; nn.inputs['Detail'].default_value=3; mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=.38; mr.inputs[2].default_value=.72; mr.inputs[3].default_value=.0015; mr.inputs[4].default_value=.014; tc=t.nodes.new('ShaderNodeTexCoord'); t.links.new(tc.outputs['Object'],nn.inputs['Vector']); t.links.new(nn.outputs[0],mr.inputs[0]); t.links.new(mr.outputs[0],vo.inputs['Density']); vo.inputs['Anisotropy'].default_value=.45; vo.inputs['Color'].default_value=(.75,.8,1,1); t.links.new(vo.outputs[0],oo.inputs['Volume']); br.data.materials.append(mv)
# décor : vraie carte, mouillée
for m in bpy.data.materials:
    if m.use_nodes and (b:=m.node_tree.nodes.get('Principled BSDF')) and any(n.type=='TEX_IMAGE' for n in m.node_tree.nodes) and m.name not in('Body',): b.inputs['Roughness'].default_value=.32; b.inputs['Coat Weight'].default_value=.4
# ---------- rendu
r=sc.render; r.engine='CYCLES'; r.resolution_x=LW; r.resolution_y=LW*16//9; r.resolution_percentage=100; r.compositor_device='CPU'; r.filepath=out; r.image_settings.file_format='PNG'; r.image_settings.color_depth='16'; r.film_transparent=False
c=sc.cycles; c.device='CPU'; c.samples=SP; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.sample_clamp_indirect=4; c.max_bounces=10; c.transmission_bounces=8; c.volume_bounces=1; c.caustics_reflective=c.caustics_refractive=False; c.volume_step_rate=2 if hasattr(c,'volume_step_rate') else 1
v=sc.view_settings; v.view_transform='AgX'; v.look='AgX - Medium High Contrast'; v.exposure=.35
G=bpy.data.node_groups.new('comp','CompositorNodeTree'); G.interface.new_socket('Image',in_out='OUTPUT',socket_type='NodeSocketColor'); rl=G.nodes.new('CompositorNodeRLayers'); gl=G.nodes.new('CompositorNodeGlare'); gl.inputs['Type'].default_value='Bloom'; gl.inputs['Strength'].default_value=.22; gl.inputs['Threshold'].default_value=1.2; gl.inputs['Size'].default_value=.55; le=G.nodes.new('CompositorNodeLensdist'); le.inputs['Dispersion'].default_value=.006; ou=G.nodes.new('NodeGroupOutput'); G.links.new(rl.outputs[0],gl.inputs['Image']); G.links.new(gl.outputs[0],le.inputs['Image']); G.links.new(le.outputs[0],ou.inputs[0]); sc.compositing_node_group=G
t0=time.time(); bpy.ops.render.render(write_still=True); print('TEMPS',round(time.time()-t0),'s')
