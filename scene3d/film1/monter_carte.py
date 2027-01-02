"""Assemble la Faille dans Blender : python monter_carte.py carte.pkl textures/ sortie.blend [apercu.png]  (1 unité Blender = 100 unités de jeu)"""
import bpy,sys,pickle,json,os,numpy as np
pk,tex,out=sys.argv[1:4]; ms=pickle.load(open(pk,'rb')); T=json.load(open(pk+'.json'))
bpy.ops.wm.read_factory_settings(use_empty=True); mats={}
def mat(n):
    if n in mats: return mats[n]
    m=bpy.data.materials.new(n.split('/')[-1][:60]); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.85
    t=T.get(n,{}); p=t.get('DiffuseTexture') or next((x for x in t.values() if x),None); f=p and os.path.join(tex,p.lower().split('/')[-1].rsplit('.',1)[0]+'.png')
    if f and os.path.exists(f):
        i=nt.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f,check_existing=True); nt.links.new(i.outputs[0],b.inputs['Base Color']); nt.links.new(i.outputs[1],b.inputs['Alpha']); nt.nodes.active=i
    mats[n]=m; return m
keep=[m for m in ms if m['layer']&1 and m['pos'].shape[0]]
for k,m in enumerate(keep):
    P=(np.c_[m['pos'],np.ones(len(m['pos']))]@m['mat'])[:,:3]/100; P=np.c_[P[:,0],P[:,2],P[:,1]]
    F=m['idx'].reshape(-1,3)[:,::-1].astype('i4'); me=bpy.data.meshes.new(f'carte{k}'); me.vertices.add(len(P)); me.vertices.foreach_set('co',P.astype('f4').ravel())
    me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,3,dtype='i4'))
    if 'uv' in m:
        uv=m['uv'][F.ravel()][:,:2].copy(); uv[:,1]=1-uv[:,1]; me.uv_layers.new(name='UV').data.foreach_set('uv',uv.astype('f4').ravel())
    mi=np.zeros(len(F),'i4')
    for j,(n,_,st,ct,a,b) in enumerate([(s[0],0,s[1],s[2],s[3],s[4]) for s in m['sub']]): me.materials.append(mat(n)); mi[st//3:(st+ct)//3]=j
    me.polygons.foreach_set('material_index',mi); me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=bpy.data.objects.new(f'carte{k}',me); o['vis']=str(m.get('vis')); o['layer']=m['layer']; o['bush']=bool(m['bush']); bpy.context.scene.collection.objects.link(o)
print(len(keep),'objets gardés'); s=bpy.context.scene; s.render.compositor_device='CPU'; bpy.ops.wm.save_as_mainfile(filepath=out)
if len(sys.argv)>4:
    c=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); s.collection.objects.link(c); s.camera=c; c.data.type='ORTHO'; c.data.ortho_scale=165; c.location=(74,74,200); c.data.clip_end=1000
    s.render.engine='BLENDER_WORKBENCH'; s.display.shading.color_type='TEXTURE'; s.display.shading.light='FLAT'; s.render.resolution_x=s.render.resolution_y=1000; s.render.filepath=sys.argv[4]; bpy.ops.render.render(write_still=True)
