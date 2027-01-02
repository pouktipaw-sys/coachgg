"""Brouillon animé du film 1. python brouillon.py base.blend panneaux/ sortie/ debut fin [pas] [largeur hauteur]  (images 24 i/s + caméra en json)"""
import bpy,sys,math,json,os,time
from mathutils import Vector as V,Matrix,Quaternion
src,pan,out,a0,a1=sys.argv[1:6]; pas=int(sys.argv[6]) if len(sys.argv)>6 else 1; LW,LH=(int(sys.argv[7]),int(sys.argv[8])) if len(sys.argv)>8 else (540,960)
os.makedirs(out,exist_ok=True); FPS=24
bpy.ops.wm.open_mainfile(filepath=src)
for i in bpy.data.images:  # textures légères pour le brouillon
    if '/tex/' in i.filepath and os.path.exists(i.filepath.replace('/tex/','/tex_s/')): i.filepath=i.filepath.replace('/tex/','/tex_s/')
sc=bpy.context.scene; O=bpy.data.objects; col=sc.collection.objects
cl=lambda x,a=0.,b=1.:max(a,min(b,x)); seg=lambda t,a,b:cl((t-a)/(b-a)); sm=lambda x:x*x*x*(x*(6*x-15)+10); mix=lambda a,b,k:a+(b-a)*k
def mat(n,c,img=None):
    m=bpy.data.materials.new(n); m.use_nodes=True; m.diffuse_color=(*c,1); nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexImage')
    if img: t.image=bpy.data.images.load(img)
    else: t.image=bpy.data.images.new(n,4,4); t.image.generated_color=(*c,1)
    nt.links.new(t.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color']); nt.nodes.active=t; return m
OR,ROUGE,VERT=mat('or',(1,.62,.08)),mat('rouge',(1,.08,.08)),mat('vert',(.1,1,.45)); BLANC=mat('blanc',(1,1,1))
def spline(P,x):
    x=cl(x)*(len(P)-1); i=min(int(x),len(P)-2); f=x-i; p=[V(P[max(0,min(len(P)-1,i+k))]) for k in(-1,0,1,2)]
    return .5*((2*p[1])+(p[2]-p[0])*f+(2*p[0]-5*p[1]+4*p[2]-p[3])*f*f+(3*p[1]-p[0]-3*p[2]+p[3])*f**3)
TR={}
def fil(n,P,m,r=.09,N=90):
    c=bpy.data.curves.new(n,'CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=2; s=c.splines.new('POLY'); s.points.add(N)
    pts=[spline(P,i/N) for i in range(N+1)]
    for q,p in zip(s.points,pts): q.co=(*p,1)
    c.materials.append(m); o=O.new(n,c); col.link(o); TR[n]=pts; c.bevel_factor_mapping_end='SPLINE'; return o
MID=[(20,20,1.3),(30,30,1.3),(40,40,.8),(50,51,.8),(58,60,.8),(66,66,.8),(69,69,.8)]
VOL=[(78,76,14),(86,66,8.5),(95,54,6.5),(106,40,7),(120,26,8),(119,14.5,6),(108,13,4.6),(92,13,5),(78,19,7),(69,31,7),(56,37,7.5),(42,35,7.5),(31,30,7),(23,26,8.5)]
fOR=fil('fil_or',MID,OR,.055); fR=fil('fil_rouge',[(59,60.5,.75),(63,65,.75),(67,67.5,.75),(71,71,.75)],ROUGE,.08); fV=fil('fil_vert',[(71,71,.8),(68.5,72,.8),(65,69.5,.8),(62,66,.8),(60.2,62.3,.8)],VERT,.09)
fVOL=fil('fil_vol',[(x,y,max(1.2,z-3.2)) for x,y,z in VOL],OR,.06,260)
def cone(n,r1,r2,d,m):
    bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=r1,radius2=r2,depth=d); o=bpy.context.object; o.name=n; o.data.materials.append(m); o.rotation_mode='QUATERNION'; return o
LANCE=cone('lance',.02,.0,2.4,BLANC); TIR=cone('tir',.16,.16,1,mat('tir',(.45,.85,1)))
def pose_axe(o,a,b): d=b-a; o.location=(a+b)/2; o.rotation_quaternion=d.to_track_quat('Z','Y'); return d.length
# panneaux plantés dans le décor
PK=[.19,.40,.60,.78,.985]; PAN=[]
for n,k in zip(('p1','p2','p3','p4','p5'),PK):
    c,a=spline(VOL,k),spline(VOL,k-.02); u=(c-a).normalized(); cote=V((u.y,-u.x,0))*(1.1 if n in('p1','p3') else -1.1); p=c+cote+V((0,0,3.3 if n!='p5' else .2))+(u*7 if n=='p5' else V((0,0,0))); PAN.append((n,tuple(p)))
    bpy.ops.mesh.primitive_plane_add(size=1); o=bpy.context.object; o.name=n; o.scale=(5.6,3.5,1); o.data.materials.append(mat(n,(1,1,1),f'{pan}/{n}.png')); o.location=p; d=(a-c); d.z=0; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y')
    for sg in(-1,1): b=cone(f'{n}pied{sg}',.035,.035,14,BLANC); b.location=p+V((-u.y,u.x,0))*2.7*sg+V((0,0,-5.3))
# chambre
Z=-400.; EH=.60; EW=EH*16/9
def box(n,s,l,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(l[0],l[1],l[2]+Z)); o=bpy.context.object; o.scale=s; o.name=n; o.data.materials.append(m); return o
N1,N2,N3,N4=mat('n1',(.012,.012,.03)),mat('n2',(.03,.028,.06)),mat('n3',(.007,.007,.015)),mat('viol',(.35,.14,.75))
box('mur',(7,.1,4),(0,1.4,1.4),N1); box('sol',(7,6,.1),(0,-1,-.05),N3); box('bureau',(2.2,.8,.05),(0,.55,.74),N2); box('cadre',(EW+.04,.03,EH+.04),(0,.76,1.25),N3); box('pied',(.1,.1,.3),(0,.86,.85),N3); box('barre',(1.9,.02,.03),(0,1.33,2.2),N4); box('clav',(.45,.15,.03),(-.1,.35,.78),N3)
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,.742,1.25+Z),rotation=(math.pi/2,0,0)); E=bpy.context.object; E.name='ecran'; E.scale=(EW,EH,1)
ei=f'{out}/../ecran.png'; E.data.materials.append(mat('ecranm',(.1,.2,.2),ei if os.path.exists(ei) else None))
def ell(n,s,l,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14,radius=.5,location=(l[0],l[1],l[2]+Z)); o=bpy.context.object; o.scale=s; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
X0=-.215; ell('tete',(.2,.23,.27),(X0,-.28,1.33),N3); ell('dos',(.5,.3,.75),(X0,-.32,.86),N3); box('dossier',(.5,.08,.7),(X0,-.5,.7),N2); ell('cas1',(.06,.13,.13),(X0+.11,-.28,1.33),N4); ell('cas2',(.06,.13,.13),(X0-.11,-.28,1.33),N4)
# poses
ACT={}
def courbes(arm,clip):
    k=(arm.name,clip)
    if k not in ACT:
        base='yone' if arm.name=='yone' else 'kalista'; cand=[a for a in bpy.data.actions if a.name.startswith(f'{base}|{clip}') and a.name[len(base)+1+len(clip):][:1] in('','.')]; best=None
        for a in cand:
            for cb in [cb for L in a.layers for s in L.strips for cb in s.channelbags]:
                l=[]; 
                for fc in cb.fcurves:
                    if fc.data_path.startswith('pose.bones["'):
                        b=fc.data_path.split('"')[1]; 
                        if b in arm.pose.bones: l.append((arm.pose.bones[b],fc.data_path.rsplit('.',1)[1],fc.array_index,fc))
                if l and (best is None or len(l)>len(best[0])): best=(l,a.frame_range[1])
        assert best,(arm.name,clip,[a.name for a in bpy.data.actions if a.name.startswith(base+'|'+clip[:4])][:12]); ACT[k]=best
    return ACT[k]
def joue(arm,clip,f,boucle=False):
    l,fin=courbes(arm,clip); f=f%fin if boucle else cl(f,0,fin); q={}
    for b,p,i,fc in l: q.setdefault((b.name,p),{})[i]=fc.evaluate(f)
    for (b,p),d in q.items():
        x=getattr(arm.pose.bones[b],p)
        for i,v in d.items(): x[i]=v
Y,K,E1,E2=O['yone'],O['kalista'],O['ennemi1'],O['ennemi2']
def place(n,p,cap):  # cap : direction regardée (degrés, 0 = +X)
    r=O['R_'+n]; r.location=p; r.rotation_mode='XYZ'; r.rotation_euler=(0,0,math.radians(cap+90))
def piste(arm,t,L):
    for t0,t1,c,f0,f1,b in L:
        if t0<=t<t1: joue(arm,c,f0+(f1-f0)*(t-t0)/(t1-t0),b); return
SOL=.44; D=V((1,1,0)).normalized()
def lane(s,z=SOL): return V((72,72,z))+D*s   # s : distance le long de la voie du milieu
def cap(a,b): return math.degrees(math.atan2(b.y-a.y,b.x-a.x))
def yone(t):
    if t<9: s=mix(-46,-6.5,seg(t,4,9)); place('yone',lane(s),45); joue(Y,'Run_Base',t*24,True); return
    s=-6.5+1.6*sm(seg(t,9,9.7))+4.1*sm(seg(t,10.05,10.5))+2.6*sm(seg(t,12.1,12.5))+3.4*sm(seg(t,13.9,14.25))-5.4*sm(seg(t,14.25,14.3))*0
    place('yone',lane(s),45)
    piste(Y,t,[(9,9.7,'Run_Base',0,17,True),(9.7,10.05,'Attack1',0,4,False),(10.05,10.55,'Attack1',4,9,False),(10.55,11.7,'Attack1',9,13,False),(11.7,12.1,'Attack1',13,24,False),(12.1,12.6,'Attack2',0,9,False),(12.6,13.5,'Attack2',9,13,False),(13.5,13.9,'Attack2',13,24,False),(13.9,14.5,'Spell1_Dash',0,14,False),(14.5,99,'Idle1_Base',0,1800,True)])
def kali(t):
    s=1.5+2.6*sm(seg(t,11.75,12.1))+2.6*sm(seg(t,13.5,13.85))+6.9*sm(seg(t,14.3,14.75)); h=1.1*math.sin(math.pi*seg(t,11.75,12.15))+1.2*math.sin(math.pi*seg(t,13.5,13.9))+2.2*math.sin(math.pi*seg(t,14.3,14.85))
    place('kalista',lane(s,SOL+h),225)
    piste(K,t,[(0,10.4,'Idle1_Base',0,240,True),(10.4,11.75,'Attack1_0',0,6,False),(11.75,12.2,'Attack1_Dash_180',0,12,False),(12.2,13.5,'Attack1_0',0,8,False),(13.5,13.95,'Attack1_Dash_180',0,12,False),(13.95,14.3,'Attack1_0',0,8,False),(14.3,14.9,'Attack1_Dash_180',0,14,False),(14.9,16,'Spell1_Up',0,12,False),(16,99,'Spell1_Up',12,12.01,False)])
YF=lane(5.2); TM=YF+V((0,0,1.78)); EP=[lane(3.6)+V((-1,1,0)).normalized()*3.7,lane(4.6)+V((1,-1,0)).normalized()*3.5]
def ennemis(p1,p2,c1,c2,clip,f):
    place('ennemi1',p1,c1); place('ennemi2',p2,c2); joue(E1,clip,f,True); joue(E2,clip,f+9,True)
C1=[(150,126,70),(128,106,52),(108,80,34),(92,58,20),(74,48,10.5),(62,49.5,5.5),(59.5,57.5,3.2),(62.6,63.2,2.3)]
# caméra de chaque plan : position, cible, champ vertical, roulis
def camera(t):
    if t<4:
        fov=38; d=(EH/2)/math.tan(math.radians(fov/2)); k=seg(t,0,4); k=.25*k+.75*k**3.2; yf=.742-d
        return V((mix(.05,0,sm(seg(k,0,.75))),mix(-2.7,yf,k),1.25+mix(.28,0,sm(seg(k,0,.8)))+Z)),V((0,.742,1.25+Z)),fov,0
    if t<9:
        k=seg(t,4,9); k=mix(k,sm(k),.25); p=spline(C1,k); q=spline(C1,k+.06); q=q+(q-p)*1.5; q.z-=mix(14,1,seg(t,5,7.5)); w=sm(seg(t,7.4,8.6)); q=q.lerp(lane(mix(-46,-6.5,seg(t,4,9)),1.6),w)
        a,b,c=spline(C1,k-.05),p,spline(C1,k+.05); tr=(b-a).cross(c-b).z/(max((b-a).length*(c-b).length,1e-4)); return p,q,mix(38,52,sm(seg(t,4.2,6))),cl(-tr*2.2,-.55,.55)*seg(t,4.2,5)
    if t<10.55: k=seg(t,9,10.55); c=lane(-2.2,1.3); return lane(-9.3+5*k,.95)+V((1,-1,0)).normalized()*mix(1.2,4.2,sm(k)),c.lerp(lane(1,1.45),k),44,mix(0,-.1,k)
    if t<12.05: k=seg(t,10.55,12.05); a=math.radians(mix(252,284,k)); c=lane(mix(.35,1.2,sm(seg(t,11.75,12.05))),1.5); return c+V((math.cos(a),math.sin(a),0))*mix(5.0,4.3,k)+V((0,0,-.7+.5*k)),c,46,.1
    if t<13.6: k=seg(t,12.05,13.6); a=math.radians(mix(76,14,k)); c=lane(mix(2.9,3.3,k),1.5); return c+V((math.cos(a),math.sin(a),0))*mix(5.2,4.0,k)+V((0,0,mix(1.6,-.6,sm(k)))),c,48,-.1
    if t<14.9: k=seg(t,13.6,14.9); return lane(-1.5+1.2*k,1.0)+V((1,-1,0)).normalized()*2.6,lane(5.2+2.2*k,1.9+.6*math.sin(3.14*k)),54,.06
    if t<16: k=seg(t,14.9,16); return lane(mix(16.5,9.2,k**2),mix(2.9,2.25,k))+V((1,-1,0)).normalized()*mix(1.1,.75,k),TM,mix(40,30,k),0
    if t<25.8:
        k=seg(t,16,24); a=math.radians(45+mix(4,172,sm(seg(t,16,20)))+14*seg(t,19,24)); w=sm(seg(t,18.6,20.6)); r=mix(mix(4.1,2.4,sm(seg(t,16,18))),19,w); h=mix(.15,16.5,w); c=(TM+D*.5).lerp(lane(-.6,.5),w)
        b=sm(seg(t,23.35,24.15)); p=c+V((math.cos(a),math.sin(a),0))*r+V((0,0,h)); c2=TM+D*.3; a2=math.radians(118); p2=c2+V((math.cos(a2),math.sin(a2),-.02))*1.9; return p.lerp(p2,b),c.lerp(c2,b),mix(mix(36,52,w),36,b),0
    if t<39:
        x=seg(t,25.8,39)*999.99; k=(KT[int(x)]+(KT[int(x)+1]-KT[int(x)])*(x%1))/KM; p=spline(VOL,k); q=spline(VOL,min(1,k+.07)); q=q if k<.93 else q.lerp(V(PAN[4][1])+V((0,0,1.6)),seg(k,.93,1)); a,c=spline(VOL,k-.035),spline(VOL,k+.035); tr=(p-a).cross(c-p).z/max((p-a).length*(c-p).length,1e-4)
        q=p+(q-p).normalized()*10+V((0,0,-1.0)); roul=1
        for (n,pp),qk in zip(PAN[:4],PK):  # le regard accroche le panneau qui arrive
            w=.72*math.exp(-((k-(qk-.06))/.036)**2)*(1 if k<qk-.012 else 0)*sm(cl((qk-.012-k)/.02)); d2=V(pp)+V((0,0,-1.2))-p; q=q.lerp(p+d2.normalized()*10,w); roul-=w
        if k>=.93: q=p+(q-p).normalized()*6
        return p,q,56,cl(-tr*1.7,-.5,.5)*(1-seg(k,.9,1))*max(.15,roul)
    if t<41.2: k=seg(t,39,41.2); return V((mix(75,68.8,k),mix(70,66.4,k),mix(2.6,1.7,k))),yp(t)+V((0,0,1.3)),46,.08
    if t<43.3: k=seg(t,41.2,43.3); return V((mix(62.6,61.9,k),mix(56.0,57.0,k),mix(1.0,1.25,k))),V((61.2,65,2.5)),62,-.05
    k=seg(t,43.3,46); a=math.radians(mix(20,62,sm(k))); c=yp(t)+V((0,0,mix(1.9,1.72,k))); return c+V((math.cos(a),math.sin(a),0))*mix(4.6,2.1,sm(k))+V((0,0,mix(-1.2,-.35,k))),c,mix(44,34,k),0
PR=[(71,71,SOL),(68.5,72,SOL),(65,69.5,SOL),(62,66,SOL),(60.2,62.3,SOL)]
yp=lambda t:spline(PR,mix(seg(t,39.15,42.3),sm(seg(t,39.15,42.3)),.5))
def etat(t):
    ch=t<4; E.hide_render=not ch
    for n in('p1','p2','p3','p4','p5'):
        o=O[n]; v=25.8<=t<39; o.hide_render=O[n+'pied-1'].hide_render=O[n+'pied1'].hide_render=not v
    vis=lambda o,v:(setattr(o,'hide_render',not v),)
    vis(fOR,4<=t<16); vis(fR,19.3<=t<25.8); vis(fV,(20.9<=t<25.8) or 39<=t<42.6); vis(fVOL,25.8<=t<39); vis(LANCE,15.72<=t<25.8); vis(TIR,42.55<=t<42.95)
    for e in(E1,E2):
        for c in e.children: vis(c,t>=16.2)
    if 4<=t<39 or t<4: yone(max(t,4)); kali(t)
    if t<9: fOR.data.bevel_factor_end=cl(mix((lane(-46)-V((20,20,0))).length,(lane(-6.5)-V((20,20,0))).length,seg(t,4,9))/69.5+.0)
    else: fOR.data.bevel_factor_end=1
    fR.data.bevel_factor_end=sm(seg(t,19.3,20.7)); fV.data.bevel_factor_end=sm(seg(t,20.9,22.6)) if t<39 else 1
    dep=lane(9.6,2.0); tip=TM+D*.22
    a=dep.lerp(tip,seg(t,15.72,16)) if t<24.1 else tip.lerp(tip-D*2.5,seg(t,24.1,24.2)); pose_axe(LANCE,a+D*2.4+V((0,0,.12)),a)
    if 16<=t<39: place('yone',YF,45); joue(Y,'Attack3',7)
    if 16.2<=t<39:
        w=sm(seg(t,16.2,19)); d=[(YF-p).normalized() for p in EP]; ennemis(EP[0]-d[0]*3.5*(1-w),EP[1]-d[1]*3.5*(1-w),cap(EP[0],YF),cap(EP[1],YF),'Run1_ALT_C',8)
    if t>=39:
        p,q=yp(t),yp(t+.05); fin=sm(seg(t,42.1,42.7)); c=cap(p,q) if (q-p).length>1e-3 else -140
        if t>=42.1: c=mix(cap(yp(42.05),yp(42.1)),50-360,fin) if cap(yp(42.05),yp(42.1))<0 else mix(cap(yp(42.05),yp(42.1)),50,fin)
        place('yone',p,c); piste(Y,t,[(39,42.3,'Run_Fast',0,79,True),(42.3,44.4,'Attack1_ToIdle',0,30,False),(44.4,60,'Idle1_Base',0,374,True)])
        st=yp(39.15+3.15*.5)
        def suit(off,ret,stop):
            u=min(t-ret,42.75-ret); b=yp(max(39,39.15+(u-39.15)*.80))+off; return b
        k=suit(V((3.6,3.4,0)),.25,0); e1=suit(V((1.6,7,0)),.3,0); e2=suit(V((7.2,1.2,0)),.3,0); arr=t>=42.75
        place('kalista',k,cap(k,p)); joue(K,'Idle1_Base' if arr else 'Run_Haste',t*24,True); ennemis(e1,e2,cap(e1,p),cap(e2,p),'Idle1_Base' if arr else 'Run_Haste',t*24)
        h=V((58.5,64,7.6)); L=pose_axe(TIR,h,h.lerp(k+V((0,0,.6)),seg(t,42.55,42.72)+.02)); TIR.scale=(1,1,L)
camd=bpy.data.cameras.new('cam'); cam=O.new('cam',camd); col.link(cam); sc.camera=cam; camd.sensor_fit='VERTICAL'; camd.clip_start=.02; camd.clip_end=900; cam.rotation_mode='QUATERNION'
def vise(t):
    p,q,f,r=camera(t); cam.location=p; cam.rotation_quaternion=(q-p).to_track_quat('-Z','Y')@Quaternion((0,0,1),r); camd.angle_y=math.radians(f)
KT=[0.]
for i in range(1000):  # on ralentit devant chaque panneau pour le lire
    k=KT[-1]; KT.append(k+1/(1+sum(3.4*math.exp(-((k-(q-.055))/.032)**2) for q in PK)))
    KT[-1]=k+(KT[-1]-k)/1000
KM=KT[-1]
r=sc.render; r.engine='BLENDER_WORKBENCH'; r.resolution_x,r.resolution_y=LW,LH; r.resolution_percentage=100; r.image_settings.file_format='PNG'; r.image_settings.compression=15; r.film_transparent=True; r.image_settings.color_mode='RGBA'; r.compositor_device='CPU'; r.use_persistent_data=True
d=sc.display; d.render_aa='5'; d.shading.light='STUDIO'; d.shading.color_type='TEXTURE'; d.shading.show_cavity=False; d.shading.show_object_outline=False; d.shading.show_specular_highlight=False; sc.view_settings.view_transform='Standard'
NET=[o for o in O if o.type in('MESH','CURVE') and not o.name.startswith('carte')]
for o in O:
    if o.name.startswith('carte'): o.color=(0,0,0,1)
def masque(f):  # vert : objet net ; rouge : sa distance, pour la brume
    cp=cam.location
    for o in NET:
        if not o.hide_render: c=o.parent.matrix_world.translation if o.parent else o.matrix_world.translation; o.color=(0,1,0,1) if o.type=='CURVE' else (min(1,(c-cp).length/200),1,0,1)
    sh=d.shading; sh.light='FLAT'; sh.color_type='OBJECT'; r.filepath=f; sc.view_settings.view_transform='Raw'; bpy.ops.render.render(write_still=True); sc.view_settings.view_transform='Standard'; sh.light='STUDIO'; sh.color_type='TEXTURE'
J={}; lst=[int(x) for x in a0[1:].split(',')] if a0[0]=='@' else list(range(int(a0),int(a1),pas)); t0=time.time()
for i in lst:
    t=i/FPS; etat(t); vise(t); bpy.context.view_layer.update(); r.filepath=f'{out}/{i:04d}.png'; bpy.ops.render.render(write_still=True)
    if t>=4: masque(f'{out}/m{i:04d}.png')
    J[i]={'m':[list(x) for x in cam.matrix_world],'f':camd.angle_y}
json.dump(J,open(f'{out}/cam_{lst[0]:04d}.json','w')); json.dump({k:[list(p) for p in v] for k,v in TR.items()},open(f'{out}/fils.json','w')); print('FAIT',len(lst),'images',round((time.time()-t0)/len(lst),2),'s/image')
