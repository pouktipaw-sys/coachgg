# Planche des logos : python3 gen.py  → planche.html + un SVG par logo
import os,re
W,V,D="#f5f2ff","#922eff","#5b16b0"; L,P="#c48bff","#d9c2ff"
H="M48 3 21 12 8 36l2 41 29 30 7-10V57H27v10h8v19L21 71 20 41l5-9 23 11Z"
def p(d,c,x=""): return f'<path fill="{c}" d="{d}" {x}/>'
def R(d,c,x=""): return f'<g transform="matrix(-1 0 0 1 100 0)">{p(d,c,x)}</g>'
def duo(d,a=W,b=V): return p(d,a)+R(d,b)
def at(s,k,x,y): return f'<g transform="translate({x} {y}) scale({k})">{s}</g>'
casque=duo(H)
# ---- déclinaisons
corne="M18 12 L4 24 L-9 9 L-13 -24 L0 0 Z"
cornes=casque+duo(corne)
aile=["M4 30 L-14 18 L-52 -14 L-40 20 L-16 40 L4 44 Z","M5 48 L-14 44 L-40 28 L-30 50 L-11 60 L5 61 Z","M6 65 L-9 64 L-27 55 L-18 71 L-4 77 L7 78 Z"]
ailes=casque+"".join(duo(a) for a in aile)
def epee(a,b):
    return f'<g>{p("M50 -48 L57 -36 L57 84 L50 84 Z",b)}{p("M50 -48 L43 -36 L43 84 L50 84 Z",a)}{p("M30 84 H70 L64 93 H36 Z",b)}{p("M46 95 H54 V118 L50 124 L46 118 Z",a)}</g>'
duel=f'<g transform="translate(50 58) rotate(40) scale(1.35) translate(-50 -38)">{epee(W,L)}</g><g transform="translate(50 58) rotate(-40) scale(1.35) translate(-50 -38)">{epee(W,L)}</g>'+f'<path d="{H}" fill="#0d0b1a" stroke="#0d0b1a" stroke-width="13" stroke-linejoin="round"/><g transform="matrix(-1 0 0 1 100 0)"><path d="{H}" fill="#0d0b1a" stroke="#0d0b1a" stroke-width="13" stroke-linejoin="round"/></g>'+p("M20 30H80V80L50 100 20 80Z","#0d0b1a")+casque
# cristal : facettes, une lumière en haut à gauche
fac=[("M48 3 21 12 25 32Z",0),("M48 3 25 32 48 43Z",1),("M21 12 8 36 20 41 25 32Z",2),("M8 36 10 77 21 71 20 41Z",3),("M10 77 39 107 35 86 21 71Z",4),("M39 107 46 97 46 57 35 67 35 86Z",2),("M46 57H27V67H35Z",1)]
ca=["#ffffff","#e9dfff","#cdb6ff","#b294f5","#8f6be0"];cb=["#b98aff","#8f3bff","#7420e0","#5b16b0","#43108a"]
cristal="".join(p(d,ca[i],f'stroke="{ca[i]}" stroke-width=".4"') for d,i in fac)+"".join(R(d,cb[i],f'stroke="{cb[i]}" stroke-width=".4"') for d,i in fac)
def plume(a0,a1,r0,r1):
    import math
    q=lambda a,r:f"{50-r*math.cos(math.radians(a)):.1f} {52-r*1.02*math.sin(math.radians(a)):.1f}"
    m=(a0+a1)/2
    return f"M{q(a0,r0)} L{q(a0-1,r1-6)} L{q(m+2,r1)} L{q(a1,r1-3)} L{q(a1,r0)} Z"
cimier=casque+"".join(duo(plume(a,a+14.5,57,90-k*2)) for k,a in enumerate((73.5,56,38.5,21)))
# ---- autres logos
oeil=p("M4 55 L38 21 H72 L88 37 L75 50 L65 40 H46 L31 55 L46 70 H65 L75 60 L88 73 L72 89 H38 Z",W)+p("M78 55 L92 41 L106 55 L92 69 Z",V)
glame=p("M100 2 L30 5 L6 29 L6 81 L30 105 L74 105 L98 81 L98 47 L50 47 L63 65 L79 65 L79 73 L66 86 L38 86 L25 73 L25 37 L38 24 L74 22 Z",W)+p("M100 2 L74 22 L38 24 L30 5 Z",V)
blason=duo("M44 6 L6 14 L8 62 L24 88 L44 104 L44 84 L36 84 L36 78 L44 78 L44 22 Z")+p("M50 0 L55 9 V76 H64 V84 H55 V104 L50 110 L45 104 V84 H36 V76 H45 V9 Z","#0d0b1a")+p("M50 4 L53 11 V78 H62 V82 H53 V102 L50 106 Z",L)+p("M50 4 L47 11 V78 H38 V82 H47 V102 L50 106 Z",W)
loup=duo("M49 36 L34 28 L12 0 L5 38 L14 62 L30 74 L38 98 L49 108 L49 88 L41 82 L49 79 L49 62 L43 66 L20 50 L24 46 L42 54 L49 52 Z")
phenix=duo("M49 2 L37 16 L41 26 L36 40 L44 62 L49 70 Z")+duo("M33 46 L8 30 L-14 -6 L-12 26 L2 46 L38 62 Z")+duo("M39 67 L8 54 L-9 36 L-4 58 L10 70 L44 78 Z")+duo("M44 83 L16 76 L3 66 L10 82 L24 90 L42 92 Z")+duo("M49 82 L45 96 L34 104 L49 124 Z")+p("M50 14 L45 20 L50 27 L55 20 Z","#0d0b1a")
DECL=[("Démon","Des cornes, comme un masque de démon",cornes,"-20 -30 140 142"),("Ailé","Des ailes pour la montée en rang",ailes,"-58 -22 216 134"),("Duel","Deux épées croisées derrière",duel,"-34 -40 168 196"),("Cristal","Taillé dans une pierre violette",cristal,"0 0 100 110"),("Champion","Un cimier de gladiateur",cimier,"-42 -42 184 152")]
AUT=[("La vision","Un C en forme d’œil et sa balise",oeil,"0 10 110 90"),("La lame","Un G affûté comme une épée",glame,"0 0 104 108"),("Le blason","Une épée au cœur d’un bouclier",blason,"0 0 100 110"),("Le loup","Le chasseur de la jungle",loup,"0 -4 100 114"),("Le phénix","Tu perds, tu renais",phenix,"-18 -8 136 134")]
here=os.path.dirname(os.path.abspath(__file__))
def svg(b,vb): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{b}</svg>'
if __name__=="__main__":
    open(here+"/0-officiel.svg","w").write(svg(casque,"4 0 92 110"))
    def row(T,n0,pre):
        h=""
        for i,(n,t,b,vb) in enumerate(T):
            open(f"{here}/{pre}{i+1}.svg","w").write(svg(b,vb))
            s=svg(b,vb); h+=f'<div class=c><div class=b>{s}</div><div class=r><div class=s>{s}</div><div class=s2>{s}</div><div><b>{n0+i}. {n}</b><p>{t}</p></div></div></div>'
        return f'<div class=g>{h}</div>'
    open(here+"/planche.html","w").write(f'''<meta charset=utf8><style>@font-face{{font-family:M;src:url(../../node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2);font-weight:200 900;font-stretch:75% 125%}}
*{{margin:0;box-sizing:border-box}}body{{width:2000px;background:#080812;color:{W};font:17px/1.35 M;padding:56px}}h1{{font-size:38px;font-stretch:125%;font-weight:800;letter-spacing:-.03em;margin-bottom:26px}}.g{{display:grid;grid-template-columns:repeat(5,1fr);gap:20px;margin-bottom:56px}}.b{{height:330px;background:#0d0b1a;border-radius:18px;display:grid;place-items:center}}.b svg{{width:230px;height:230px}}.r{{display:flex;gap:12px;align-items:center;margin-top:14px}}.s svg{{width:40px;height:40px;display:block}}.s2 svg{{width:20px;height:20px;display:block}}p{{color:#b3abc9;font-size:15px}}b{{font-size:18px}}</style><h1>Ton casque, en 5 déclinaisons</h1>{row(DECL,1,"casque-")}<h1>5 autres logos</h1>{row(AUT,6,"autre-")}''')
