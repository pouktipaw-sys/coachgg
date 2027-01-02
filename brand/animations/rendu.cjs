// node rendu.cjs <dossier> <largeur> <hauteur> [images séparées par des virgules]
const {chromium}=require("playwright"),fs=require("fs"),path=require("path");
(async()=>{const[,,dir,w,h,only]=process.argv,fps=60;fs.mkdirSync(dir,{recursive:true});const b=await chromium.launch({args:["--allow-file-access-from-files"]});
const list=only?only.split(",").map(Number):Array.from({length:168},(_,i)=>i);
await Promise.all([0,1,2].map(async k=>{const p=await b.newPage();p.on("pageerror",e=>console.log(e.message));await p.goto("file://"+path.join(__dirname,"clip.html"));await p.evaluate(async([w,h])=>{await document.fonts.load("800 80px M");init(w,h)},[+w,+h]);
for(let j=k;j<list.length;j+=3){const i=list[j];fs.writeFileSync(`${dir}/${String(i).padStart(4,"0")}.png`,Buffer.from(await p.evaluate(([i,f])=>frame(i,f),[i,fps]),"base64"))}}));await b.close()})();
