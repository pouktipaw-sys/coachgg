# Planches des trois pistes. Avant : npm i @fontsource-variable/{archivo,schibsted-grotesk,onest,hanken-grotesk} ; puis python3 gen.py && node shot.cjs 2
import math
F="node_modules/@fontsource-variable"
def marker(cx,cy,rx,ry,w,rot=-4,seed=0):
    """Cercle au feutre : ellipse ouverte qui se recouvre, épaisseur variable."""
    o,i=[],[]
    N=90
    for k in range(N+1):
        t=k/N; a=math.radians(-160+ t*405)
        g=1+.09*(t-.5)+.018*math.sin(5*t+seed)
        x,y=rx*g*math.cos(a),ry*g*math.sin(a)*(1+.05*math.sin(3*t+1))
        ww=w*(.35+.65*math.sin(math.pi*min(1,max(0,t*1.02+.06)))**.45)*(1+.1*math.sin(11*t))/2
        nx,ny=math.cos(a)/rx,math.sin(a)/ry; n=math.hypot(nx,ny); nx/=n;ny/=n
        r=math.radians(rot)
        for L,s in((o,1),(i,-1)):
            X,Y=x+s*nx*ww,y+s*ny*ww
            L.append((cx+X*math.cos(r)-Y*math.sin(r),cy+X*math.sin(r)+Y*math.cos(r)))
    return "M"+"L".join(f"{x:.1f} {y:.1f}" for x,y in o+i[::-1])+"Z"
def G(dx,c,w=9):
    return f'<path d="M{41+dx} 4 L{11+dx} 34 L{41+dx} 64 V37 H{26+dx}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linejoin="miter" stroke-miterlimit="6"/>'
def rewind(c,c2=None,s=64): return f'<svg viewBox="0 0 92 68" height="{s}">{G(0,c)}{G(42,c2 or c)}</svg>'
def spot(c,d,s=64):
    R,w=25,13; a=math.radians(-38)
    def p(t,r=R): return 34+r*math.cos(math.radians(t)),34+r*math.sin(math.radians(t))
    x1,y1=p(8);x2,y2=p(-84)
    X,Y=p(-38,R+3)
    return f'<svg viewBox="0 0 68 68" height="{s}"><path d="M{x1:.2f} {y1:.2f} A{R} {R} 0 1 1 {x2:.2f} {y2:.2f}" fill="none" stroke="{c}" stroke-width="{w}"/><circle cx="{X:.2f}" cy="{Y:.2f}" r="7.6" fill="{d}"/></svg>'
def circled(c,m,s=64):
    return f'<svg viewBox="0 0 100 68" height="{s}"><text x="50" y="47" text-anchor="middle" font-family="Schib" font-weight="900" font-size="38" letter-spacing="-2" fill="{c}">GG</text><path d="{marker(50,34,40,25,5.2)}" fill="{m}"/></svg>'
T=[dict(k="a",n="1 · Le rembobinage",idea="« GG », c’est ce qu’on écrit quand la partie est finie. CoachGG commence là : il revient en arrière. Les deux G forment le signe « retour rapide ».",
  bg="#1f2bff",fg="#ffffff",ui="#0c0d12",pan="#16181f",line="#2a2d38",mut="#9a9fb0",ac="#4a57ff",act="#fff",font="Arch",css="font-stretch:125%;font-weight:800;letter-spacing:-.035em",
  mark=lambda c,s:rewind(c,None,s),name="Coach",iconbg="#1f2bff",iconfg="#fff",r="4px"),
 dict(k="b",n="2 · Le feutre du coach",idea="Un vrai coach arrête l’image et entoure l’erreur au feutre. Ce geste devient le logo, puis tout le langage du site et des vidéos : un trait fait main sur une image arrêtée.",
  bg="#f3f1ec",fg="#141414",ui="#131313",pan="#1d1d1c",line="#333230",mut="#a3a09a",ac="#ff5a1f",act="#141414",font="Schib",css="font-weight:900;letter-spacing:-.04em;word-spacing:.1em",
  mark=lambda c,s:circled(c,"#ff5a1f",s),name="Coach",iconbg="#f3f1ec",iconfg="#141414",r="10px"),
 dict(k="c",n="3 · L’angle mort",idea="Le C est un regard. Le point, c’est ce que tu n’as pas vu, juste en dehors de ton champ de vision. Le signe le plus simple et le plus facile à animer en 3D.",
  bg="#123c36",fg="#f4f1e6",ui="#0b1f1c",pan="#12302b",line="#21463f",mut="#94aea7",ac="#f6c945",act="#0b1f1c",font="Onest",css="font-weight:800;letter-spacing:-.045em",
  mark=lambda c,s:spot(c,"#f6c945" if c!="#0b1f1c" else "#0b1f1c",s),name="Coach",iconbg="#123c36",iconfg="#f4f1e6",r="999px")]
def word(t,c,px):
    if t["k"]=="b":
        w=px*2.3;h=px*1.4
        gg=f'<span style="position:relative;margin-left:.42em;margin-right:.35em">GG<svg viewBox="0 0 164 100" style="position:absolute;left:-.44em;top:-.2em;width:{w}px;height:{h}px;overflow:visible"><path d="{marker(79,50,72,41,6.4)}" fill="#ff5a1f"/></svg></span>'
        return f'<span class="w" style="font-size:{px}px;color:{c};font-family:{t["font"]};{t["css"]}">Coach{gg}</span>'
    return f'<span class="w" style="font-size:{px}px;color:{c};font-family:{t["font"]};{t["css"]}">{t["mark"](c,px*.86)}<span style="margin-left:.28em">CoachGG</span></span>'
def small(s):
    return f'<svg viewBox="0 0 64 64" height="{s*.86}"><text x="32" y="45" text-anchor="middle" font-family="Schib" font-weight="900" font-size="36" fill="#141414">G</text><path d="{marker(32,32,26,24,7)}" fill="#ff5a1f"/></svg>'
def board(t):
    disp=f'font-family:{t["font"]};{t["css"]}'
    hl="Découvre pourquoi<br>tu perds."
    if t["k"]=="b": hl='Découvre pourquoi<br>tu <span style="position:relative;margin-left:.16em">perds.<svg viewBox="0 0 220 100" preserveAspectRatio="none" style="position:absolute;left:-12%;top:-6%;width:126%;height:132%;overflow:visible"><path d="@@" fill="#ff5a1f"/></svg></span>'.replace("@@",marker(110,50,100,42,6,-2,2))
    def icon(s): return f'<div style="width:{s}px;height:{s}px;border-radius:{s*.22}px;background:{t["iconbg"]};display:grid;place-items:center">{t["mark"](t["iconfg"],s*(.5 if t["k"]!="b" else .6)) if t["k"]!="b" or s>40 else small(s)}</div>'
    btn=lambda x:f'<span class="btn" style="background:{t["ac"]};color:{t["act"]};border-radius:{t["r"]}">{x}</span>'
    m="M30 210 C90 160 120 150 150 130 S210 110 232 74"; g="M150 130 C140 90 150 60 120 34"
    err=f'<circle cx="232" cy="74" r="17" fill="none" stroke="#f2555a" stroke-width="5"/>' if t["k"]!="b" else f'<path d="{marker(232,74,27,22,5)}" fill="#ff5a1f"/>'
    replay=f'<svg viewBox="0 0 300 240" style="width:100%;display:block;background:{t["ui"]};border-radius:6px"><g stroke="{t["line"]}" stroke-width="16" fill="none"><path d="M34 26H266A8 8 0 0 1 274 34V206A8 8 0 0 1 266 214H34A8 8 0 0 1 26 206V34A8 8 0 0 1 34 26Z"/><path d="M26 214L274 26"/><path d="M60 52L240 188" stroke-width="22" opacity=".45"/></g><g fill="{t["mut"]}" opacity=".75">{"".join(f"<rect x={x-5} y={y-5} width=10 height=10 transform='rotate(45 {x} {y})'/>" for x,y in((26,150),(26,90),(90,166),(122,142),(110,214),(190,214),(90,26),(180,26),(274,80),(274,150),(178,99),(210,75)))}</g><path d="{m}" fill="none" stroke="#f2555a" stroke-width="5"/><path d="{g}" fill="none" stroke="{t["fg"] if t["k"]!="b" else "#f3f1ec"}" stroke-width="5" stroke-dasharray="1 11" stroke-linecap="round"/><circle cx="30" cy="210" r="8" fill="#fbbf24"/>{err}</svg>'
    return f'''<section id="{t["k"]}">
<div class="hero" style="background:{t["bg"]};color:{t["fg"]}"><div class="ttl">{t["n"]}</div><div class="logo">{word(t,t["fg"],150)}</div><p>{t["idea"]}</p></div>
<div class="row" style="background:{t["ui"]};color:#f4f4f2">
 <div class="site" style="background:{t["ui"]};border-color:{t["line"]}">
  <header>{word(t,"#f4f4f2",25)}<nav style="color:{t["mut"]}"><span>Comment ça marche</span><span>Connexion</span>{btn("Analyser mes games")}</nav></header>
  <div class="in"><div><h1 style="{disp}">{hl}</h1><p style="color:{t["mut"]}">CoachGG revoit tes games et te montre l’erreur qui t’a coûté la victoire. Et quoi faire à la place.</p>{btn("Analyser mes games · gratuit")}</div>
  <div class="rep" style="background:{t["pan"]};border-color:{t["line"]}">{replay}<b>Mort à 6:22 · seul contre 3</b><span style="color:{t["mut"]}">Il fallait reculer sous ta tour.</span></div></div>
 </div>
 <div class="phone" style="background:{t["ui"]};border-color:{t["line"]}">
  <div style="display:flex;justify-content:space-between;align-items:center">{word(t,"#f4f4f2",21)}<i style="width:28px;height:28px;border-radius:99px;background:{t["line"]}"></i></div>
  <small style="color:{t["mut"]}">Ta dernière game</small><h2 style="{disp}">Défaite</h2><div style="color:{t["mut"]};font-size:14px">2 / 7 / 4 · 31 min · Note 4,1/10</div>
  <div class="card" style="background:{t["bg"]};color:{t["fg"]}"><small>Ton erreur n°1</small><h3 style="{disp}">Trop de morts</h3><p><b>La prochaine fois :</b> avant d’avancer, demande-toi où est le jungler adverse. Si tu ne sais pas, recule d’un pas.</p></div>
  {btn("Rejouer ma mort autrement")}
  <div style="margin-top:14px">{replay}</div>
 </div>
 <div class="icons">{icon(150)}<div style="display:flex;gap:18px;align-items:end">{icon(64)}{icon(32)}{icon(18)}</div>
 <div class="end" style="background:{t["bg"]};color:{t["fg"]}"><b style="{disp};font-size:{23 if t["k"]=="a" else 27}px">Arrête de perdre sans comprendre.</b>{word(t,t["fg"],{"a":23,"b":29,"c":29}[t["k"]])}</div></div>
</div></section>'''
html=f'''<meta charset=utf8><style>
@font-face{{font-family:Arch;src:url({F}/archivo/files/archivo-latin-standard-normal.woff2);font-weight:100 900;font-stretch:62% 125%}}
@font-face{{font-family:Schib;src:url({F}/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2);font-weight:400 900}}
@font-face{{font-family:Onest;src:url({F}/onest/files/onest-latin-wght-normal.woff2);font-weight:100 900}}
@font-face{{font-family:Hank;src:url({F}/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2);font-weight:100 900}}
*{{box-sizing:border-box;margin:0}}body{{font:16px/1.5 Hank;width:1600px}}section{{width:1600px}}
.hero{{padding:56px 72px 60px;height:470px;display:flex;flex-direction:column;justify-content:space-between}}.ttl{{font-weight:700;font-size:20px}}.hero p{{font-size:23px;line-height:1.4;max-width:1020px}}
.w{{display:inline-flex;align-items:center;line-height:1;white-space:nowrap}}.row{{display:flex;gap:32px;padding:44px 48px 52px;align-items:stretch}}
.site{{flex:1;border:1px solid;border-radius:10px;padding:26px 34px;display:flex;flex-direction:column}}header{{display:flex;justify-content:space-between;align-items:center}}nav{{display:flex;gap:22px;align-items:center;font-size:15px}}
.btn{{display:inline-block;padding:11px 18px;font-weight:700;font-size:15px;text-align:center}}.in{{display:grid;grid-template-columns:1fr;gap:34px;align-content:space-between;padding-top:46px;align-items:center;flex:1}}h1{{font-size:70px;line-height:1.02;margin-bottom:22px;white-space:nowrap}}.in p{{font-size:18px;margin-bottom:26px;max-width:620px}}
.rep{{border:1px solid;border-radius:10px;padding:18px;display:grid;grid-template-columns:360px 1fr;column-gap:30px;font-size:18px}}.rep svg{{grid-row:1/3}}.rep b{{font-size:24px;align-self:end;line-height:1.2}}
.phone{{width:330px;border:1px solid;border-radius:34px;padding:26px 22px;display:flex;flex-direction:column}}small{{font-size:13px;font-weight:600;margin-top:20px}}h2{{font-size:44px;line-height:1.1}}.card{{border-radius:12px;padding:16px;margin:16px 0 14px}}.card small{{margin:0}}h3{{font-size:25px;line-height:1.15;margin:2px 0 8px}}.card p{{font-size:14px;line-height:1.4}}
.icons{{width:210px;display:flex;flex-direction:column;gap:24px;align-items:flex-start}}.end{{flex:1;width:100%;border-radius:10px;padding:20px;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start}}.end b{{font-size:27px;line-height:1.08}}
</style>'''+"".join(board(t) for t in T)
open("id.html","w").write(html)
