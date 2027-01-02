"""Ajoute les combattants, des tours et des sbires simples à la carte : python acteurs.py carte.blend dossier_modeles sortie.blend"""
import bpy,sys,math
from mathutils import Vector,Matrix
src,d,out=sys.argv[1:4]; bpy.ops.wm.open_mainfile(filepath=src); sc=bpy.context.scene; sc.render.fps=24
import os
for i in bpy.data.images:
    if i.source=='FILE': i.filepath=os.path.join(os.path.dirname(os.path.abspath(src)),'tex',os.path.basename(i.filepath.replace('\\','/')))
def flat(n,c):
    m=bpy.data.materials.new(n); m.use_nodes=True; m.diffuse_color=(*c,1); nt=m.node_tree; i=bpy.data.images.new(n,4,4); i.generated_color=(*c,1); i.pack(); t=nt.nodes.new('ShaderNodeTexImage'); t.image=i; nt.links.new(t.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color']); nt.nodes.active=t; return m
for o in list(bpy.data.objects):
    if o.type=='MESH' and any(m and 'FaeLights' in m.name for m in o.data.materials): bpy.data.objects.remove(o)
    elif o.type=='CAMERA': bpy.data.objects.remove(o)
def charge(n,haut):
    avant=set(bpy.data.objects); aa=set(bpy.data.actions); bpy.ops.import_scene.gltf(filepath=f'{d}/{n}.glb'); new=[o for o in bpy.data.objects if o not in avant]
    for a in list(bpy.data.actions):
        if a not in aa: a.use_fake_user=True; a.name=f'{n}|{a.name}'[:62]
    arm=next(o for o in new if o.type=='ARMATURE'); ms=[o for o in new if o.type=='MESH' and o.find_armature()==arm]
    for o in new:
        if o.type=='MESH' and o not in ms: bpy.data.objects.remove(o)
    import bmesh
    for o in ms:  # accessoires cachés du jeu (danse, blagues, traînées)
        ko={i for i,m in enumerate(o.data.materials) if any(x in m.name for x in('Azakana','Sushi','Fish','Instrument','Smear','Altar'))}; bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index in ko],context='FACES'); bm.to_mesh(o.data); bm.free()
    arm.name=n; arm.animation_data_clear(); bpy.context.view_layer.update()
    h=max((arm.matrix_world@b.tail_local).z for b in arm.data.bones); hd=[b.name for b in arm.data.bones if 'head' in b.name.lower()]; hz=(arm.matrix_world@arm.data.bones[hd[0]].head_local).z if hd else h
    e=bpy.data.objects.new('R_'+n,None); sc.collection.objects.link(e)
    for o in new:
        try:
            if o.parent is None and o is not e: o.parent=e
        except ReferenceError: pass
    k=haut/max(hz,1e-6); arm['k']=k; e.scale=(k,)*3
    print('ACTEUR',n,'tête',hd[:2],round(hz,3),'max',round(h,3),'échelle',round(k,4),[o.name for o in ms]); return e,arm,ms
charge('yone',1.95); _,ka,km=charge('kalista',2.0)
rouge=flat('ombre_rouge',(.20,.015,.03))
for j in(1,2):
    a=ka.copy(); a.data=ka.data; a.name=f'ennemi{j}'; sc.collection.objects.link(a); e=bpy.data.objects.new(f'R_ennemi{j}',None); sc.collection.objects.link(e); e.scale=bpy.data.objects['R_kalista'].scale*1.06; a.parent=e
    for m in km:
        c=m.copy(); c.data=m.data.copy(); c.data.materials.clear(); c.data.materials.append(rouge); sc.collection.objects.link(c); c.parent=a
        for md in c.modifiers:
            if md.type=='ARMATURE': md.object=a
pierre=flat('pierre',(.30,.32,.38)); bleu=flat('cristal_b',(.25,.65,1)); rge=flat('cristal_r',(1,.2,.2)); sb=flat('sbire_b',(.16,.34,.75)); sr=flat('sbire_r',(.65,.14,.14))
def cyl(n,r1,r2,h,z,x,y,m,v=8):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r1,radius2=r2,depth=h,location=(x,y,z+h/2)); o=bpy.context.object; o.name=n; o.data.materials.append(m); return o
T=[(58.5,64,bleu),(50.5,48.1,bleu),(36.5,37,bleu),(105,10.3,bleu),(69.2,14.8,bleu),(42.8,12.3,bleu),(9.8,104.4,bleu),(15.1,66.9,bleu),(89.6,85.1,rge),(97.7,101.1,rge),(138.7,45,rge),(43.2,138.8,rge)]
for i,(x,y,m) in enumerate(T):
    z=.3; cyl(f'tour{i}a',1.9,1.5,1.0,z,x,y,pierre); cyl(f'tour{i}b',1.15,.8,4.2,z+1,x,y,pierre); cyl(f'tour{i}c',.7,1.5,.9,z+5.2,x,y,pierre); cyl(f'tour{i}d',.05,.65,.8,z+6.2,x,y,m,6); cyl(f'tour{i}e',.65,.0,1.0,z+7,x,y,m,6)
for i in range(14):
    b=i<7; x=(96 if b else 110)+(-1 if b else 1)*(i%7)*1.5; y=12.5+((i*37)%5-2)*.5
    bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=.5,radius2=.25,depth=.9,location=(x,y,.95)); o=bpy.context.object; o.name=f'sbire{i}a'; o.data.materials.append(sb if b else sr)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=.33,location=(x,y,1.6)); o=bpy.context.object; o.name=f'sbire{i}b'; o.data.materials.append(sb if b else sr)
dg=bpy.context.evaluated_depsgraph_get()
for x,y in((74,74),(70,70),(64,68),(58.5,61),(98,44),(100,13),(70,38),(25,25),(50,50),(30,30)):
    r=sc.ray_cast(dg,Vector((x,y,40)),Vector((0,0,-1))); print('SOL',x,y,round(r[1].z,2),r[4].name if r[4] else None)
bpy.ops.wm.save_as_mainfile(filepath=out)
