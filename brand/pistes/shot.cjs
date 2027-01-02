const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1600,height:1200},deviceScaleFactor:+process.argv[2]||1});
await p.goto('file://'+__dirname+'/id.html');await p.evaluate(()=>document.fonts.ready);
for(const k of 'abc')await p.locator('#'+k).screenshot({path:`id-${k}.png`});await b.close()})()
