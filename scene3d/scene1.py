"""Scène 1 : le bureau du joueur, la nuit, sous la pluie. Plan-séquence vertical 9:16.

python scene1.py still 110 out.png [largeur] [échantillons]   une image
python scene1.py anim 1 120 dossier [largeur] [échantillons]  une plage d'images (reprend là où elle s'est arrêtée)
python scene1.py save scene1.blend                            le fichier Blender, textures incluses
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
A, SCREEN = f"{HERE}/assets", f"{HERE}/build/screen"
FRAMES = 120
VIOLET, MAGENTA, CYAN = (.25, .03, 1, 1), (.75, .06, 1, 1), (.06, .6, 1, 1)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------- outils ----------
def link(ob):
    scene.collection.objects.link(ob)
    return ob


def mesh(name, verts, faces, mat=None, smooth=True, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.shade_smooth()
    if mat:
        me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    return ob


def rings(name, loops, mat, close_ends=True, closed=False, **k):
    """Surface tendue entre des boucles de même nombre de points."""
    n = len(loops[0])
    v = [p for l in loops for p in l]
    m = len(loops)
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) % m * n + (j + 1) % n, (i + 1) % m * n + j)
         for i in range(m if closed else m - 1) for j in range(n)]
    if close_ends and not closed:
        f += [tuple(range(n)), tuple(range((m - 1) * n, m * n))]
    return mesh(name, v, f, mat, **k)


def lathe(name, profile, mat, n=128, **k):
    return rings(name, [[(r * math.cos(a), r * math.sin(a), z) for a in (2 * math.pi * j / n for j in range(n))]
                        for r, z in profile], mat, **k)


def box(name, size, loc, mat, bevel=.002, rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    ob = mesh(name, [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)],
              [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, loc=loc)
    ob.rotation_euler = rot
    if bevel:
        b = ob.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.harden_normals = bevel, 5, True
    return ob


def rounded(w, h, r, seg=8):
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


class Mat:
    """Petit constructeur de matériaux à nœuds."""

    def __init__(self, name, **inputs):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = self.t.nodes["Principled BSDF"]
        for k, v in inputs.items():
            self.b.inputs[k.replace("_", " ")].default_value = v

    def n(self, kind, inputs=None, **props):
        x = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(x, k, v)
        for k, v in (inputs or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, x.inputs[k])
            else:
                x.inputs[k].default_value = v
        return x

    def to(self, out, name):
        self.t.links.new(out, self.b.inputs[name])

    def image(self, path, vec, color=False):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = "sRGB" if color else "Non-Color"
        return self.n("ShaderNodeTexImage", {"Vector": vec}, image=im, projection="BOX", projection_blend=.25).outputs["Color"]

    def noise_bump(self, scale, strength, dist=.0004, detail=6, vec=None):
        co = vec or self.n("ShaderNodeTexCoord").outputs["Object"]
        h = self.n("ShaderNodeTexNoise", {"Vector": co, "Scale": scale, "Detail": detail}).outputs["Fac"]
        self.to(self.n("ShaderNodeBump", {"Height": h, "Strength": strength, "Distance": dist}).outputs["Normal"], "Normal")

    def smudges(self, lo, hi, scale=9):
        """Carte de rugosité procédurale : traces de doigts et usure."""
        co = self.n("ShaderNodeTexCoord").outputs["Object"]
        h = self.n("ShaderNodeTexNoise", {"Vector": co, "Scale": scale, "Detail": 9, "Roughness": .65, "Distortion": .6}).outputs["Fac"]
        self.to(self.n("ShaderNodeMapRange", {"Value": h, "From Min": .35, "From Max": .68, "To Min": lo, "To Max": hi}).outputs["Result"], "Roughness")


def pbr(name, folder, scale, normal=1., tint=None, rough=(0, 1), rot=0, disp=0., **inputs):
    """Matière photoscannée : couleur × occlusion, rugosité, normal map, displacement."""
    m = Mat(name, **inputs)
    vec = m.n("ShaderNodeMapping", {"Vector": m.n("ShaderNodeTexCoord").outputs["Object"], "Scale": (scale,) * 3, "Rotation": (0, 0, rot)}).outputs["Vector"]
    d = f"{A}/{folder}"
    col = m.image(f"{d}/Diffuse.jpg", vec, True) if os.path.exists(f"{d}/Diffuse.jpg") else m.n("ShaderNodeRGB").outputs[0]
    if not os.path.exists(f"{d}/Diffuse.jpg"):
        col.default_value = (.6, .6, .6, 1)
    if os.path.exists(f"{d}/AO.jpg"):
        col = m.n("ShaderNodeVectorMath", {0: col, 1: m.image(f"{d}/AO.jpg", vec)}, operation="MULTIPLY").outputs[0]
    if tint:
        col = m.n("ShaderNodeVectorMath", {0: col, 1: tint}, operation="MULTIPLY").outputs[0]
    m.to(col, "Base Color")
    m.to(m.n("ShaderNodeMapRange", {"Value": m.image(f"{d}/Rough.jpg", vec), "To Min": rough[0], "To Max": rough[1]}).outputs["Result"], "Roughness")
    m.to(m.n("ShaderNodeNormalMap", {"Color": m.image(f"{d}/nor_gl.jpg", vec), "Strength": normal}).outputs["Normal"], "Normal")
    if disp:
        h = m.n("ShaderNodeDisplacement", {"Height": m.image(f"{d}/Displacement.jpg", vec), "Midlevel": .5, "Scale": disp})
        m.t.links.new(h.outputs[0], m.t.nodes["Material Output"].inputs["Displacement"])
        m.m.displacement_method = "BOTH"
    return m.m


def emit(name, color, strength):
    return Mat(name, Base_Color=(0, 0, 0, 1), Emission_Color=color, Emission_Strength=strength).m


def grid(name, w, h, nx, ny, mat, **k):
    v = [(w * (i / nx - .5), h * (j / ny - .5), 0) for j in range(ny + 1) for i in range(nx + 1)]
    f = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    return mesh(name, v, f, mat, **k)


def light(name, kind, loc, energy, color, target=None, **props):
    l = bpy.data.lights.new(name, kind)
    l.energy, l.color = energy, color
    for k, v in props.items():
        setattr(l, k, v)
    ob = link(bpy.data.objects.new(name, l))
    ob.location = loc
    if target:
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


def gltf(asset):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{A}/{asset}/{asset}.gltf")
    return [o for o in bpy.data.objects if o not in before]


def place(objs, loc, rot=0., scale=1.):
    bpy.context.view_layer.update()
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Scale(scale, 4)
    for o in objs:
        if o.parent not in objs:
            o.matrix_world = m @ o.matrix_world


# ---------- matières ----------
plastic = Mat("plastique noir", Base_Color=(.012, .012, .014, 1), Roughness=.42)
plastic.noise_bump(2600, .25, .00015)
plastic.smudges(.34, .55)
keyplastic = Mat("PBT", Base_Color=(.016, .015, .02, 1), Subsurface_Weight=.08, Subsurface_Scale=.002)
keyplastic.noise_bump(3200, .35, .00012)
keyplastic.smudges(.33, .6, 60)
alu = Mat("aluminium brossé", Base_Color=(.09, .09, .1, 1), Metallic=1, Anisotropic=.6)
alu.smudges(.24, .42, 14)
leather = pbr("similicuir", "fabric_leather_02", 7, tint=(.16, .15, .17), rough=(.1, .75))
mat_pad = pbr("tapis", "fabric_pattern_05", 9, tint=(.1, .09, .13), rough=(.55, 1), Sheen_Weight=.25)
wood = pbr("bois verni", "wood_table_001", 1.1, rot=math.pi / 2, tint=(.62, .55, .52), rough=(.02, .75), disp=.0006, Coat_Weight=.35, Coat_Roughness=.12)
wall = pbr("brique", "dark_brick_wall", .75, normal=1.3, disp=.018)
plaster = pbr("plâtre", "grey_plaster_02", .5, tint=(.3, .28, .36))
ceramic = Mat("céramique", Base_Color=(.05, .025, .11, 1), Subsurface_Weight=.15, Subsurface_Scale=.004, Coat_Weight=1, Coat_Roughness=.04)
ceramic.smudges(.12, .3, 25)
ceramic.noise_bump(55, .12, .001)

# ---------- décor ----------
desk = grid("bureau", 2, .84, 240, 100, wood, loc=(0, .1, 0))
box("chant du bureau", (2, .84, .034), (0, .1, -.0185), wood, .003)
grid("mur brique", 1.6, 2.8, 420, 700, wall, loc=(-1.13, .6, .7)).rotation_euler = (math.pi / 2, 0, 0)
for n, s, l in (("plafond", (4, 4.2, .1), (0, -1.45, 2.15)), ("sol", (4, 4.2, .1), (0, -1.45, -.8)), ("mur gauche", (.1, 4.2, 3), (-1.95, -1.45, .7)),
                ("mur droit", (.1, 4.2, 3), (1.95, -1.45, .7)), ("mur du fond", (4, .1, 3), (0, -3.55, .7)), ("allège", (2.4, .1, .76), (.87, .66, -.42)),
                ("linteau", (2.4, .1, .5), (.87, .66, 1.9))):
    box(n, s, l, plaster, 0)
for x in (-.33, .5, 1.33):
    box("montant", (.045, .07, 1.72), (x, .63, .8), alu.m, .004)
for z in (-.035, 1.64):
    box("traverse", (1.75, .09, .045), (.5, .62, z), alu.m, .004)

# Vitre : transparente, avec reflets de Fresnel
g = Mat("vitre")
fres = g.n("ShaderNodeFresnel", {"IOR": 1.45}).outputs[0]
mix = g.n("ShaderNodeMixShader", {0: fres, 1: g.n("ShaderNodeBsdfTransparent", {"Color": (.9, .94, .95, 1)}).outputs[0], 2: g.n("ShaderNodeBsdfGlossy", {"Roughness": .01}).outputs[0]})
g.t.links.new(mix.outputs[0], g.t.nodes["Material Output"].inputs["Surface"])
glass = grid("vitre", 1.66, 1.68, 1, 1, g.m, loc=(.5, .635, .8))
glass.rotation_euler = (math.pi / 2, 0, 0)

# Gouttes : instanciation procédurale (Geometry Nodes)
water = Mat("eau", Transmission_Weight=1, Roughness=0, IOR=1.33, Base_Color=(1, 1, 1, 1))
drops = bpy.data.collections.new("formes de gouttes")
for i in range(6):
    sag, wob = .15 + .13 * i, [random.uniform(.88, 1.12) for _ in range(5)]
    loops = []
    for a in range(1, 13):
        r = math.sin(a / 12 * math.pi / 2)
        z = math.cos(a / 12 * math.pi / 2) * .5
        loops.append([(r * math.cos(t) * (1 - .25 * sag * max(0, math.sin(t))) * (1 + .1 * math.sin(3 * t + i) * (wob[i % 5] - .9)),
                       r * math.sin(t) * (1 + sag * (math.sin(t) > 0)), z) for t in (2 * math.pi * j / 32 for j in range(32))])
    o = rings(f"goutte {i}", loops, water.m)
    scene.collection.objects.unlink(o)
    drops.objects.link(o)


def scatter(target, coll, density, lo, hi, seed, power=3.):
    ng = bpy.data.node_groups.new("dispersion", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes.new, ng.links.new
    gi, go = N("NodeGroupInput"), N("NodeGroupOutput")
    pts = N("GeometryNodeDistributePointsOnFaces")
    pts.inputs["Density"].default_value, pts.inputs["Seed"].default_value = density, seed
    inst, info, join = N("GeometryNodeInstanceOnPoints"), N("GeometryNodeCollectionInfo"), N("GeometryNodeJoinGeometry")
    info.inputs["Collection"].default_value = coll
    info.inputs["Separate Children"].default_value = True
    info.inputs["Reset Children"].default_value = True
    inst.inputs["Pick Instance"].default_value = True
    rnd, pw, mr = N("FunctionNodeRandomValue"), N("ShaderNodeMath"), N("ShaderNodeMapRange")
    pw.operation = "POWER"
    pw.inputs[1].default_value = power
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = lo, hi
    L(gi.outputs[0], pts.inputs["Mesh"])
    L(pts.outputs["Points"], inst.inputs["Points"])
    L(info.outputs[0], inst.inputs["Instance"])
    L([s for s in rnd.outputs if s.type == "VALUE"][0], pw.inputs[0])
    L(pw.outputs[0], mr.inputs["Value"])
    L(mr.outputs["Result"], inst.inputs["Scale"])
    L(inst.outputs[0], join.inputs[0])
    L(gi.outputs[0], join.inputs[0])
    L(join.outputs[0], go.inputs[0])
    target.modifiers.new("dispersion", "NODES").node_group = ng


scatter(glass, drops, 5200, .0007, .0055, 3, 5)
for i in range(16):  # gouttes qui glissent
    x, z, v = random.uniform(-.28, .55), random.uniform(.45, 1.5), random.uniform(.12, .5)
    o = link(bpy.data.objects.new("goutte qui glisse", drops.objects[i % 6].data))
    o.rotation_euler, o.scale = (math.pi / 2, 0, 0), (.0038, .0055, .0038)
    for f in range(0, FRAMES + 2, 6):
        o.location = (x + .004 * math.sin(f * .13 + i), .6335, z - v * (f / 24) * (1 + .5 * math.sin(f * .09 + i)))
        o.keyframe_insert("location", frame=f)

# ---------- moniteur ----------
MX, MY, MZ = 0, .25, .325
box("dalle", (.622, .016, .362), (MX, MY + .0105, MZ), plastic.m, .004)
box("capot arrière", (.34, .04, .22), (MX, MY + .035, MZ), plastic.m, .015)
box("pied", (.05, .018, .31), (MX, MY + .064, .16), alu.m, .004)
box("socle", (.25, .2, .009), (MX, MY + .02, .0055), alu.m, .003)
scr = Mat("écran", Base_Color=(.002, .002, .003, 1), Roughness=.22, Coat_Weight=.4, Coat_Roughness=.08)
im = bpy.data.images.load(f"{SCREEN}/0001.png")
im.source = "SEQUENCE"
tx = scr.n("ShaderNodeTexImage", {"Vector": scr.n("ShaderNodeTexCoord").outputs["UV"]}, image=im)
tx.image_user.frame_duration, tx.image_user.frame_start, tx.image_user.use_auto_refresh = FRAMES, 1, True
scr.to(tx.outputs["Color"], "Emission Color")
scr.b.inputs["Emission Strength"].default_value = 3.2
sc = grid("image", .6, .3375, 1, 1, scr.m, loc=(MX, MY + .0018, MZ + .003), smooth=False)
sc.rotation_euler = (math.pi / 2, 0, 0)
uv = sc.data.uv_layers.new()
for l in sc.data.loops:
    c = sc.data.vertices[l.vertex_index].co
    uv.data[l.index].uv = (c.x / .6 + .5, c.y / .3375 + .5)
box("lisière", (.604, .002, .0008), (MX, MY + .0016, MZ - .1672), emit("led", VIOLET, 2), 0)

# ---------- clavier ----------
U = .01905
KB = Matrix.Translation((-.035, -.135, .0035)) @ Matrix.Rotation(math.radians(4), 4, "Z") @ Matrix.Rotation(math.radians(4), 4, "X")
ROWS = [
    [("échap", 1), ("F1", 1), ("F2", 1), ("F3", 1), ("F4", 1), ("F5", 1), ("F6", 1), ("F7", 1), ("F8", 1), ("F9", 1), ("F10", 1), ("F11", 1), ("F12", 1), ("impr", 1), ("suppr", 1), ("début", 1)],
    [("²", 1), ("1", 1), ("2", 1), ("3", 1), ("4", 1), ("5", 1), ("6", 1), ("7", 1), ("8", 1), ("9", 1), ("0", 1), (")", 1), ("=", 1), ("retour", 2), ("pg haut", 1)],
    [("tab", 1.5), *[(c, 1) for c in "AZERTYUIOP"], ("^", 1), ("$", 1), ("entrée", 1.5), ("pg bas", 1)],
    [("verr maj", 1.75), *[(c, 1) for c in "QSDFGHJKLM"], ("ù", 1), ("*", 1), ("", 1.25), ("fin", 1)],
    [("maj", 1.25), ("<", 1), *[(c, 1) for c in "WXCVBN"], (",", 1), (";", 1), (":", 1), ("!", 1), ("maj", 1.75), ("↑", 1), ("ins", 1)],
    [("ctrl", 1.25), ("win", 1.25), ("alt", 1.25), ("", 6.25), ("alt gr", 1), ("fn", 1), ("ctrl", 1), ("←", 1), ("↓", 1), ("→", 1)],
]
legend = emit("légende", (.72, .5, 1, 1), 5)
hot = emit("légende QSDR", CYAN, 9)
fbold = bpy.data.fonts.load("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf")
caps = {}


def cap(u):
    """Touche haute définition : flancs inclinés, arêtes adoucies, dessus creusé. Un seul maillage par largeur."""
    if u not in caps:
        w, loops = u * U - .0009, []
        for k, z in ((0, 0), (.0004, .0006), (.0018, .004), (.0034, .0076)):
            loops.append([(x, y, z) for x, y in rounded(w - k, U - .0009 - k, .0016 + k * .2)])
        W, D = w - .0034, U - .0043
        for a in range(1, 7):
            t = a / 6 * math.pi / 2
            loops.append([(x, y, .0076 + .0012 * math.sin(t)) for x, y in rounded(W - .0024 * (1 - math.cos(t)), D - .0024 * (1 - math.cos(t)), .0026)])
        for s in (.85, .65, .45, .25, .08):
            loops.append([(x * s, y * s, .0088 - .0009 * (1 - s * s)) for x, y in rounded(W - .0024, D - .0024, .0026)])
        o = rings("touche", loops, keyplastic.m)
        caps[u] = o.data
        bpy.data.objects.remove(o)
    return caps[u]


def kb(ob, m):
    ob.matrix_world = KB @ m
    return ob


kw, kh = 16 * U + .012, 6 * U + .016
kb(box("châssis", (kw, kh, .016), (0, 0, 0), alu.m, .004), Matrix.Translation((0, 0, .012)))
glow = Mat("rétroéclairage", Base_Color=(0, 0, 0, 1), Emission_Strength=7)
ramp = glow.n("ShaderNodeValToRGB", {"Fac": glow.n("ShaderNodeSeparateXYZ", {0: glow.n("ShaderNodeTexCoord").outputs["Generated"]}).outputs[0]})
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = CYAN, MAGENTA
ramp.color_ramp.elements.new(.45).color = VIOLET
glow.to(ramp.outputs[0], "Emission Color")
kb(grid("plaque lumineuse", 16 * U, 6 * U, 1, 1, glow.m), Matrix.Translation((0, 0, .0203)))
for r, row in enumerate(ROWS):
    x, y = -8 * U, (2.5 - r) * U
    for name, u in row:
        m = Matrix.Translation((x + u * U / 2, y, .0235 + (.0012 if r in (0, 5) else 0) + random.uniform(-.00008, .00008))) @ Matrix.Rotation(random.uniform(-.006, .006), 4, "Z")
        kb(link(bpy.data.objects.new("touche", cap(u))), m)
        if name:
            c = bpy.data.curves.new(name, "FONT")
            c.body, c.font, c.align_x, c.align_y = name, fbold, "CENTER", "CENTER"
            c.size = .0068 if len(name) == 1 else .0032
            c.extrude = .00004
            c.materials.append(hot if name in tuple("AZER") else legend)
            kb(link(bpy.data.objects.new(name, c)), m @ Matrix.Translation((0, 0, .0081)))
        x += u * U

# ---------- tapis et souris ----------
pad = rings("tapis", [[(x, y, z) for x, y in rounded(w, h, .012)] for w, h, z in ((.86, .36, 0), (.862, .362, .0015), (.86, .36, .003))], mat_pad, loc=(.06, -.115, .0005))


def superell(name, a, b, c, mat, e=.75, n=160, floor=-.2):
    sp = lambda t, f: math.copysign(abs(f(t)) ** e, f(t))
    loops = []
    for i in range(1, n // 2):
        p = -math.pi / 2 + math.pi * i / (n // 2)
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            x, y, z = a * sp(p, math.cos) * sp(t, math.cos), b * sp(p, math.cos) * sp(t, math.sin), c * sp(p, math.sin)
            k = y / b
            x *= 1 - .1 * math.exp(-((k - .1) / .35) ** 2)          # taille pincée
            if z > 0:
                z *= 1 - .38 * max(0, k) ** 1.6 - .12 * max(0, -k) ** 3  # dos bombé, nez bas
                if k > .05:
                    z -= .0016 * math.exp(-(x / .0011) ** 2)          # fente entre les boutons
            row.append((x, y, max(z, floor * c)))
        loops.append(row)
    return rings(name, loops, mat)


mouse = superell("souris", .031, .061, .031, plastic.m)
MM = Matrix.Translation((.225, -.15, .0105)) @ Matrix.Rotation(math.radians(9), 4, "Z")
mouse.matrix_world = MM
ring = lambda R, r, n=96, k=24, rib=0: [[((R + r * math.cos(b) + rib * (i % 3 == 0)) * math.cos(a), (R + r * math.cos(b) + rib * (i % 3 == 0)) * math.sin(a), r * math.sin(b)) for b in (2 * math.pi * q / k for q in range(k))] for i, a in enumerate(2 * math.pi * p / n for p in range(n))]
wheel = rings("molette", ring(.0075, .0032, rib=.0004), leather, closed=True)
wheel.matrix_world = MM @ Matrix.Translation((0, .034, .0205)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
strip = rings("liseré souris", [[(x * s, y * s, z) for x, y in rounded(.058, .116, .027, 16)] for s, z in ((1, -.0066), (1.012, -.0055), (1, -.0045))], emit("led souris", MAGENTA, 6), closed=True)
strip.matrix_world = MM

# ---------- tasse et café ----------
CUP = (-.245, .075, .0005)
lathe("tasse", [(.001, .004), (.030, .004), (.031, 0), (.034, 0), (.037, .004), (.0395, .02), (.041, .05), (.0415, .088), (.0412, .0905), (.0400, .0915), (.0388, .0905), (.0382, .088), (.0375, .05), (.036, .02), (.030, .009), (.001, .008)], ceramic.m, loc=CUP)
h = bpy.data.curves.new("anse", "CURVE")
h.dimensions, h.bevel_depth, h.bevel_resolution, h.resolution_u = "3D", .0052, 8, 24
s = h.splines.new("BEZIER")
s.bezier_points.add(2)
for p, c in zip(s.bezier_points, ((-.039, 0, .074), (-.067, 0, .048), (-.038, 0, .02))):
    p.co, p.handle_left_type, p.handle_right_type = c, "AUTO", "AUTO"
h.materials.append(ceramic.m)
o = link(bpy.data.objects.new("anse", h))
o.location, o.rotation_euler = CUP, (0, 0, .5)
coffee = Mat("café", Base_Color=(.018, .006, .002, 1), Roughness=.03, Subsurface_Weight=.3, Subsurface_Scale=.003)
coffee.noise_bump(60, .05, .001, 2)
lathe("café", [(.0384, .0765), (.037, .0757), (.02, .0755), (.001, .0755)], coffee.m, loc=CUP)

# ---------- casque ----------
HS = Matrix.Translation((.245, .1, .0005)) @ Matrix.Rotation(math.radians(-32), 4, "Z")
for sgn in (-1, 1):
    base = HS @ Matrix.Translation((sgn * .078, 0, .051)) @ Matrix.Rotation(sgn * math.radians(90), 4, "Y") @ Matrix.Scale(1.18, 4, (1, 0, 0))
    lathe("coque", [(.001, .022), (.02, .022), (.0285, .0205), (.030, .0195), (.0305, .0195), (.032, .0185), (.039, .012), (.0415, .004), (.0415, -.004), (.038, -.007), (.001, -.007)], plastic.m).matrix_world = base
    rings("coussinet", ring(.0285, .0125, 128, 32), leather, closed=True).matrix_world = base @ Matrix.Translation((0, 0, -.015))
    rings("anneau lumineux", ring(.0293, .0007, 96, 12), emit("led casque", VIOLET, 14), closed=True).matrix_world = base @ Matrix.Translation((0, 0, .0205))
for w, t, r0, mt in ((.026, .0022, .0, alu.m), (.034, .0065, -.007, leather)):
    loops, lim = [], (0 if not r0 else .55)
    for i in range(97):
        a = lim + (math.pi - 2 * lim) * i / 96
        cx, cz = (.088 + r0) * math.cos(a), .075 + (.118 + r0) * math.sin(a)
        loops.append([(cx + q * math.cos(a), p, cz + q * math.sin(a)) for p, q in rounded(w, t * 2, t * .95, 5)])
    rings("arceau", loops, mt).matrix_world = HS

# ---------- objets photoscannés ----------
lamp = gltf("desk_lamp_arm_01")
plant = gltf("potted_plant_02")
for m in bpy.data.materials:
    if m.name.startswith("potted_plant_02_leaves") or "leaves" in m.name:
        b = m.node_tree.nodes.get("Principled BSDF")
        if b:
            b.inputs["Subsurface Weight"].default_value = .25
            b.inputs["Subsurface Scale"].default_value = .01
if "info" in sys.argv:
    bpy.context.view_layer.update()
    for o in lamp + plant:
        if o.type == "MESH":
            p = [o.matrix_world @ Vector(c) for c in o.bound_box]
            print(o.name, [tuple(round(f(q[i] for q in p), 3) for i in range(3)) for f in (min, max)], len(o.data.polygons), [m.name for m in o.data.materials])
    sys.exit()
place(lamp, (-.43, .33, 0), math.radians(-60))
place(plant, (.5, .42, 0), .6, .62)

# ---------- lumières ----------
bpy.context.view_layer.update()
lob = next(o for o in lamp if o.type == "MESH")
bi = next(i for i, m in enumerate(lob.data.materials) if "light" in m.name)
bulb = [p for p in lob.data.polygons if p.material_index == bi]
LAMP = lob.matrix_world @ (sum((p.center for p in bulb), Vector()) / len(bulb))
print("AMPOULE", LAMP)
bb = lob.data.materials[bi].node_tree.nodes["Principled BSDF"]
bb.inputs["Emission Color"].default_value, bb.inputs["Emission Strength"].default_value = (1, .5, .2, 1), 45
world = bpy.data.worlds.new("ciel HDRI")
scene.world = world
world.use_nodes = True
wt = world.node_tree
env, mp, co = (wt.nodes.new(k) for k in ("ShaderNodeTexEnvironment", "ShaderNodeMapping", "ShaderNodeTexCoord"))
env.image = bpy.data.images.load(f"{A}/shanghai_bund.hdr")
mp.inputs["Rotation"].default_value = (math.radians(-6), 0, math.radians(float(os.environ.get("HDRI", -90))))
wt.links.new(co.outputs["Generated"], mp.inputs["Vector"])
wt.links.new(mp.outputs[0], env.inputs["Vector"])
wt.links.new(env.outputs[0], wt.nodes["Background"].inputs["Color"])
wt.nodes["Background"].inputs["Strength"].default_value = .9
light("lune (directionnelle)", "SUN", (2, 4, 4), .5, (.55, .7, 1), (0, 0, 0), angle=math.radians(3))
light("ampoule", "SPOT", LAMP + Vector((.12, -.1, -.4)).normalized() * .1, 14, (1, .56, .24), LAMP + Vector((.12, -.1, -.4)), spot_size=math.radians(105), spot_blend=.5, shadow_soft_size=.028)
light("bandeau violet", "AREA", (1.3, -1.2, 1.5), 7, (.5, .16, 1), (.1, 0, .1), shape="RECTANGLE", size=.3, size_y=1.6)
light("contre-jour cyan", "AREA", (-1.2, -.5, .9), 1.6, (.2, .6, 1), (0, 0, .1), size=.5)

# Brouillard volumétrique
fog = Mat("brume")
vol = fog.n("ShaderNodeVolumePrincipled", {"Density": .07, "Anisotropy": .45, "Color": (.9, .92, 1, 1)})
fog.t.nodes.remove(fog.b)
fog.t.links.new(vol.outputs[0], fog.t.nodes["Material Output"].inputs["Volume"])
box("volume de brume", (3.7, 3.9, 2.8), (0, -1.38, .64), fog.m, 0)

# ---------- caméra : plan-séquence ----------
cam = bpy.data.cameras.new("caméra")
cob = link(bpy.data.objects.new("caméra", cam))
scene.camera = cob
cam.sensor_fit, cam.sensor_height, cam.lens = "VERTICAL", 36, 38
cam.clip_start = .01
cam.dof.use_dof = True
cam.dof.aperture_blades, cam.dof.aperture_ratio = 9, 1.25
cob.rotation_mode = "QUATERNION"
PATH = [  # temps, position, cible, mise au point, ouverture
    (0.00, (-.155, -.255, .085), (-.100, -.085, .030), (-.105, -.10, .032), 5.6),
    (0.30, (-.100, -.400, .150), (-.040, -.030, .090), (-.070, -.09, .032), 4.5),
    (0.72, (.130, -1.060, .400), (.010, .200, .262), (.000, .25, .325), 2.5),
    (1.00, (.095, -1.000, .400), (.008, .210, .275), (.000, .25, .325), 2.5),
]


def along(t):
    """Interpolation d'Hermite monotone en temps : mouvement continu, sans à-coup."""
    i = max(j for j in range(len(PATH) - 1) if t >= PATH[j][0] - 1e-9)
    a, b = PATH[i], PATH[i + 1]
    u = (t - a[0]) / (b[0] - a[0])
    flat = lambda k: [c for p in k[1:4] for c in p] + [k[4]]

    def slope(j):
        if j in (0, len(PATH) - 1):
            return [0] * 10
        p, q = PATH[j - 1], PATH[j + 1]
        return [(y - x) / (q[0] - p[0]) for x, y in zip(flat(p), flat(q))]
    h = b[0] - a[0]
    return [(2 * u ** 3 - 3 * u * u + 1) * p + (u ** 3 - 2 * u * u + u) * h * m + (3 * u * u - 2 * u ** 3) * q + (u ** 3 - u * u) * h * n
            for p, q, m, n in zip(flat(a), flat(b), slope(i), slope(i + 1))]


for f in range(0, FRAMES + 2):
    v = along(min(1, max(0, (f - 1) / (FRAMES - 1))))
    s = .0006
    pos = Vector(v[:3]) + Vector((math.sin(f * .11), math.sin(f * .083 + 1), math.sin(f * .097 + 2))) * s * (1 + 2 * f / FRAMES)
    d = Vector(v[3:6]) - pos
    cob.location = pos
    cob.rotation_quaternion = d.to_track_quat("-Z", "Y")
    cam.dof.focus_distance = (Vector(v[6:9]) - pos).dot(d.normalized())
    cam.dof.aperture_fstop = v[9]
    cob.keyframe_insert("location", frame=f)
    cob.keyframe_insert("rotation_quaternion", frame=f)
    cam.dof.keyframe_insert("focus_distance", frame=f)
    cam.dof.keyframe_insert("aperture_fstop", frame=f)

# ---------- rendu, bloom, tone mapping ----------
mode = sys.argv[1]
nums = [int(a) for a in sys.argv[2:] if a.isdigit()]
rd = scene.render
rd.engine = "CYCLES"
cy = scene.cycles
extra = nums[1:] if mode == "still" else nums[2:]
width = extra[0] if extra else 1080
spp = extra[1] if len(extra) > 1 else 96
rd.resolution_x, rd.resolution_y, rd.resolution_percentage = width, width * 16 // 9, 100
rd.fps, scene.frame_start, scene.frame_end = 24, 1, FRAMES
rd.use_motion_blur, rd.motion_blur_shutter = True, .5
rd.use_persistent_data = True
cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = spp, True, .02
cy.use_denoising, cy.denoiser = True, "OPENIMAGEDENOISE"
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces, cy.volume_bounces, cy.transparent_max_bounces = 8, 3, 4, 6, 0, 12
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 4
cy.use_light_tree = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = float(os.environ.get("EXPO", .35))

ct = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
ct.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
rl, gl, ld, out = (ct.nodes.new(k) for k in ("CompositorNodeRLayers", "CompositorNodeGlare", "CompositorNodeLensdist", "NodeGroupOutput"))
gl.inputs["Type"].default_value = "Bloom"
gl.inputs["Quality"].default_value = "High"
gl.inputs["Threshold"].default_value, gl.inputs["Strength"].default_value, gl.inputs["Size"].default_value = 1.2, .35, .55
ld.inputs["Dispersion"].default_value = .006
ct.links.new(rl.outputs["Image"], gl.inputs["Image"])
ct.links.new(gl.outputs["Image"], ld.inputs["Image"])
ct.links.new(ld.outputs["Image"], out.inputs[0])
scene.compositing_node_group = ct
rd.use_compositing, rd.compositor_device = True, "CPU"
rd.image_settings.file_format, rd.image_settings.color_depth = "PNG", "16"


def render(f, path):
    scene.frame_set(f)
    rd.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


if mode == "save":
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[2]), compress=True)
elif mode == "still":
    render(nums[0], sys.argv[3])
elif mode == "anim":
    os.makedirs(sys.argv[4], exist_ok=True)
    for f in range(nums[0], nums[1] + 1):
        p = f"{sys.argv[4]}/{f:04d}.png"
        if not os.path.exists(p):
            render(f, p)
            print("IMAGE", f, flush=True)
