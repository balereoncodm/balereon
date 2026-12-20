const {chromium}=require('playwright');
const [,,mode]=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files']});
const p=await b.newPage({viewport:{width:720,height:1280},deviceScaleFactor:1.5});
p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>console.log('LOG',m.text()));
await p.goto('file://'+__dirname+'/video.html');await p.evaluate(()=>window.ready);
const fps=30,dur=15;const times=mode==='test'?[2.5,6,12]:[...Array(fps*dur).keys()].map(i=>i/fps);
require('fs').mkdirSync('fr',{recursive:true});let i=0;const t0=Date.now();
for(const t of times){await p.evaluate(t=>renderAt(t),t);await p.screenshot({path:`fr/${mode==='test'?'t':'f'}${String(i++).padStart(4,'0')}.jpg`,type:'jpeg',quality:93});}
console.log('done',i,(Date.now()-t0)/1000+'s');await b.close();})();
