# Casque CoachGG en métal (Blender/Cycles) : python metal.py <sortie.png> [taille] [échantillons]
import bpy,sys,math
out=sys.argv[1];ALPHA=out.endswith("detoure.png");N=int(sys.argv[2]) if len(sys.argv)>2 else 900;SPP=int(sys.argv[3]) if len(sys.argv)>3 else 48
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
P=[(48,3),(21,12),(8,36),(10,77),(39,107),(46,97),(46,57),(27,57),(27,67),(35,67),(35,86),(21,71),(20,41),(25,32),(48,43)]
def mat(n,c,r,coat):
    m=bpy.data.materials.new(n);m.use_nodes=True;t=m.node_tree;b=t.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value=(*c,1);b.inputs["Metallic"].default_value=1;b.inputs["Coat Weight"].default_value=coat;b.inputs["Coat Roughness"].default_value=.06
    co=t.nodes.new("ShaderNodeTexCoord");mp=t.nodes.new("ShaderNodeMapping");mp.inputs["Scale"].default_value=(1,38,1);mp.inputs["Rotation"].default_value=(0,0,.5)
    no=t.nodes.new("ShaderNodeTexNoise");no.inputs["Scale"].default_value=5;no.inputs["Detail"].default_value=8
    wr=t.nodes.new("ShaderNodeTexNoise");wr.inputs["Scale"].default_value=2.2;wr.inputs["Detail"].default_value=7
    mr=t.nodes.new("ShaderNodeMapRange");mr.inputs["To Min"].default_value=r-.09;mr.inputs["To Max"].default_value=r+.16
    bu=t.nodes.new("ShaderNodeBump");bu.inputs["Strength"].default_value=.07;bu.inputs["Distance"].default_value=.02
    l=t.links.new;l(co.outputs["Object"],mp.inputs[0]);l(mp.outputs[0],no.inputs["Vector"]);l(co.outputs["Object"],wr.inputs["Vector"]);l(wr.outputs[0],mr.inputs["Value"]);l(mr.outputs[0],b.inputs["Roughness"]);l(no.outputs[0],bu.inputs["Height"]);l(bu.outputs[0],b.inputs["Normal"])
    return m
def half(sg,m):
    c=bpy.data.curves.new("h","CURVE");c.dimensions="2D";c.fill_mode="BOTH";c.extrude=.13;c.bevel_depth=.045;c.bevel_resolution=3;c.offset=-.03
    s=c.splines.new("POLY");s.points.add(len(P)-1);s.use_cyclic_u=True
    for q,(x,y) in zip(s.points,P): q.co=(sg*(x-50)/30,(55-y)/30,0,1)
    o=bpy.data.objects.new("h",c);sc.collection.objects.link(o);c.materials.append(m);o.rotation_euler=(math.pi/2,0,0);return o
piv=bpy.data.objects.new("p",None);sc.collection.objects.link(piv)
for sg,m in((1,mat("acier",(.78,.76,.84),.2,.25)),(-1,mat("violet",(.48,.03,.78),.2,.8))):
    o=half(sg,m);o.parent=piv;o.rotation_euler[2]=sg*-.16
piv.rotation_euler=(0,0,.28)
bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,-1.86));f=bpy.context.object
m=bpy.data.materials.new("sol");m.use_nodes=True;b=m.node_tree.nodes["Principled BSDF"];b.inputs["Base Color"].default_value=(.006,.005,.014,1);b.inputs["Roughness"].default_value=.17;f.data.materials.append(m)
def area(loc,tgt,e,sz,c,szy=None):
    l=bpy.data.lights.new("a","AREA");l.energy=e;l.color=c;l.size=sz
    if szy:l.shape="RECTANGLE";l.size_y=szy
    o=bpy.data.objects.new("a",l);o.location=loc;sc.collection.objects.link(o)
    from mathutils import Vector
    o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat("-Z","Y").to_euler()
area((-3.6,-3.4,3.6),(0,0,.2),330,1.1,(1,.95,.9),3.2);area((4.2,-1.5,1.6),(0,0,0),260,.5,(.95,.7,1),4);area((1.5,4,3.2),(0,0,.3),620,2.4,(.75,.3,1));area((0,-5,-.9),(0,0,0),40,3,(.6,.7,1),.4);area((-4,2.5,.8),(0,0,0),260,.4,(.4,.75,1),4)
w=bpy.data.worlds.new("w");sc.world=w;w.use_nodes=True;w.node_tree.nodes["Background"].inputs[0].default_value=(.012,.008,.03,1)
cam=bpy.data.cameras.new("c");cam.lens=80;cam.dof.use_dof=True;cam.dof.focus_object=piv;cam.dof.aperture_fstop=2.8
co=bpy.data.objects.new("c",cam);co.location=(0,-11.4,.45);co.rotation_euler=(math.radians(88.6),0,0);sc.collection.objects.link(co);sc.camera=co
sc.render.engine="CYCLES";sc.cycles.device="CPU";sc.cycles.samples=SPP;sc.cycles.use_denoising=True
sc.view_settings.view_transform="AgX";sc.view_settings.look="AgX - High Contrast";sc.view_settings.exposure=.3
sc.render.film_transparent=ALPHA
if ALPHA: f.hide_render=True
sc.render.resolution_x=sc.render.resolution_y=N;sc.render.filepath=out;bpy.ops.render.render(write_still=True)
