{
const $=id=>document.getElementById(id);
const msg=(t,k)=>{const m=$('msg');m.textContent=t;m.className='msg show '+k};
const dlg=$('req');
$('reqBtn').addEventListener('click',()=>{if(dlg.showModal)dlg.showModal()});
$('reqOk').addEventListener('click',()=>dlg.close());
let seen=false;try{seen=localStorage.getItem('balereon_req_seen')==='1'}catch(e){}
if(!seen&&dlg.showModal)dlg.showModal();
dlg.addEventListener('close',()=>{try{localStorage.setItem('balereon_req_seen','1')}catch(e){}});

// In-app browsers (Instagram, TikTok, Snapchat, Facebook...) have a broken file
// picker and no "Save Video" in the share sheet: ask to open the page in the browser.
const UA=navigator.userAgent||'';
const IOS=/iPhone|iPad|iPod/.test(UA),OTHER=/CriOS|FxiOS|EdgiOS|OPiOS/.test(UA);
const inApp=/Instagram|FBAN|FBAV|FB_IAB|FBIOS|Snapchat|musical_ly|trill_|BytedanceWebview|ByteLocale|ByteFullLocale|TikTok|Twitter|LinkedInApp|Line\/|GSA\//i.test(UA)
 // Any app's built-in browser on iPhone lacks the "Safari/" token; on Android it has "; wv)".
 ||(IOS&&!OTHER&&!/Safari\//.test(UA))||/Android/.test(UA)&&/; wv\)/.test(UA);
if(inApp){
 // Apps like TikTok block links that open another app, so copy the link instead.
 const url='https://balereoncodm.github.io/balereon/',b=$('copyUrl');
 const br=IOS?'Safari':'Chrome';
 if(!IOS)for(const e of $('inapp').querySelectorAll('b,small'))e.textContent=e.textContent.replace('Safari',br);
 const done=()=>{b.textContent='تم النسخ ✓ الصقه في '+br};
 b.onclick=()=>{
  const old=()=>{const t=document.createElement('textarea');t.value=url;t.readOnly=true;t.style.cssText='position:fixed;top:0;opacity:0';
   document.body.appendChild(t);t.select();t.setSelectionRange(0,url.length);let ok=false;try{ok=document.execCommand('copy')}catch(e){}t.remove();
   ok?done():b.textContent=url};
  navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(url).then(done,old):old();
 };
 $('inapp').classList.remove('hidden');
}

let src=null,job=null;

async function bytes(f,a,b){return new Uint8Array(await f.slice(a,b).arrayBuffer())}

async function topBoxes(f){
 const out=[];let o=0;
 while(o+8<=f.size){
  if(out.length>=10000)throw new Error('bad');
  const h=await bytes(f,o,o+16),v=new DataView(h.buffer);
  let sz=v.getUint32(0),hd=8;const t=String.fromCharCode(...h.slice(4,8));
  if(sz===1){sz=Number(v.getBigUint64(8));hd=16}
  if(sz===0)sz=f.size-o;
  if(sz<hd)throw new Error('bad');
  out.push({t,o,sz,hd});o+=sz;
 }
 return out;
}

function kids(d,o,e){
 const r=[];
 while(o+8<=e){
  let sz=d.getUint32(o),hd=8;const t=String.fromCharCode(d.getUint8(o+4),d.getUint8(o+5),d.getUint8(o+6),d.getUint8(o+7));
  if(sz===1){sz=Number(d.getBigUint64(o+8));hd=16}
  if(sz===0)sz=e-o;
  r.push({t,o,p:o+hd,e:o+sz});o+=sz;
 }
 return r;
}
const one=(d,b,t)=>kids(d,b.p,b.e).find(x=>x.t===t);

function dur(d,at,v){return v?Number(d.getBigUint64(at)):d.getUint32(at)}

function analyse(d,moov){
 const info={w:0,h:0,fps:0,sec:0,video:false};
 for(const tk of kids(d,moov.p,moov.e).filter(x=>x.t==='trak')){
  const md=one(d,tk,'mdia');const hd=one(d,md,'hdlr');const type=String.fromCharCode(...new Uint8Array(d.buffer,hd.p+8,4));
  if(type!=='vide'||info.video)continue;
  const mh=one(d,md,'mdhd'),v=d.getUint8(mh.p);
  const ts=d.getUint32(mh.p+(v?20:12)),du=dur(d,mh.p+(v?24:16),v);
  const stsz=one(d,one(d,one(d,md,'minf'),'stbl'),'stsz');const n=d.getUint32(stsz.p+8);
  const th=one(d,tk,'tkhd');
  info.w=Math.round(d.getUint32(th.e-8)/65536);info.h=Math.round(d.getUint32(th.e-4)/65536);
  if(d.getInt32(th.e-44)===0&&d.getInt32(th.e-40)!==0)[info.w,info.h]=[info.h,info.w];
  info.sec=ts?du/ts:0;info.fps=info.sec&&n?n/info.sec:0;info.video=true;
 }
 if(!info.video)throw new Error('novideo');
 return info;
}

const size=b=>b>=1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(b<10485760?1:0)+' MB';
const prog=v=>{$('prog').classList.toggle('hidden',v<0);if(v>=0){const p=Math.round(v*100);$('progF').style.width=p+'%';$('progT').textContent=p+'%'}};
const fmt=s=>{s=Math.round(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const ERR={novideo:'ما لقيت فيديو داخل هذا الملف.',bad:'الملف تالف أو ليس فيديو MP4/MOV.'};

// The converter runs only while a clip is being prepared, then it is closed so the
// page keeps almost no memory (iOS reloads pages that use a lot in the background).
const V='21';
let wk=null;
const stopWorker=()=>{if(wk){wk.terminate();wk=null}};

// Same result as before for any file: resolves with the converted File.
function convert(file,name,onprog){
 stopWorker();const w=wk=new Worker('conv/worker.js?v='+V);
 return new Promise((ok,no)=>{
  w.onmessage=({data:r})=>{
   if(r.progress!==undefined){onprog(r.progress);return}
   if(wk===w)stopWorker();
   r.error?no(new Error('convert')):ok(new File([r.blob],name,{type:'video/mp4'}));
  };
  w.onerror=()=>{if(wk===w)stopWorker();no(new Error('worker'))};
  w.postMessage({file});
 });
}
const label=t=>{$('goT').textContent=t};
const SAVE='حوّل واحفظ',APPLY='طبّق الألوان',SAVE2='احفظ المقطع';

/* ---------- colours (optional): color/worker.js ---------- */
const FX_ERR={hdr:'مقطعك HDR، والألوان التلقائية تشتغل على المقاطع العادية (SDR) بس. تقدر تحوّله بدونها.',
 support:'جهازك ما يدعم الألوان التلقائية. تحتاج iOS 17 أو أحدث. تقدر تحوّل المقطع بدونها.',
 codec:'جهازك ما يقدر يقرأ ترميز هذا المقطع عشان يعدّل ألوانه. تقدر تحوّله بدونها.',
 fmt:'الألوان التلقائية ما تدعم هذا النوع من الملفات. صدّره من كاب كت أول، أو حوّله بدونها.',
 lost:'ما اكتمل تعديل الألوان. قفل التطبيقات الثانية وجرّب مرة ثانية.',
 other:'ما اكتمل تعديل الألوان. قفل التطبيقات الثانية وجرّب مرة ثانية.'};
const FX_OK=typeof VideoDecoder==='function'&&typeof VideoEncoder==='function'&&typeof OffscreenCanvas==='function';
let fx=null; // {w,before,after,rot,busy,next,id,side}
let plain=null,running=false,lock=null;
const pickLook=()=>({look:document.querySelector('#looks [aria-pressed=true]').dataset.look,amount:$('amt').value/100});
const stopFx=()=>{if(fx){fx.w.terminate();fx=null}running=false;if(lock){lock.release().catch(()=>{});lock=null}};

function paint(){
 const b=fx&&(fx.side&&fx.after?fx.after:fx.before);if(!b)return;
 const c=$('cv'),t=fx.rot%2,x=c.getContext('2d');
 c.width=t?b.height:b.width;c.height=t?b.width:b.height;
 x.translate(c.width/2,c.height/2);x.rotate(fx.rot*Math.PI/2);x.drawImage(b,-b.width/2,-b.height/2);
 $('vTag').textContent=fx.side&&fx.after?'بعد':'قبل';
}
function refresh(){ // one preview at a time; the newest choice wins
 if(!fx||!fx.before)return;
 if(fx.busy){fx.next=true;return}
 fx.busy=true;fx.w.postMessage({preview:{id:++fx.id,...pickLook()}});
}
function fxFail(code){
 stopFx();prog(-1);$('fxOn').checked=false;fxOff();msg(FX_ERR[code]||FX_ERR.other,'warn');
}
function fxOff(){
 stopFx();prog(-1);$('fxB').classList.add('hidden');job=plain;label(SAVE);$('go').disabled=!job;
}
function openFx(){
 stopFx();
 const me=src,w=new Worker('color/worker.js?v='+V);
 fx={w,before:null,after:null,rot:0,busy:false,next:false,id:0,side:true};
 w.onerror=()=>{if(fx&&fx.w===w)fxFail('other')};
 w.onmessage=async({data:r})=>{
  if(!fx||fx.w!==w)return;
  if(r.error){fxFail(r.error);return}
  if(r.open){fx.before=r.before;fx.rot=r.rot;paint();refresh();return}
  if(r.preview){fx.busy=false;fx.after=r.after;paint();if(fx.next){fx.next=false;refresh()}else if(!running&&!job){$('go').disabled=false}return}
  if(r.progress!==undefined){prog(r.progress*.97);return}
  if(r.done){
   w.terminate(); // frees the memory before the last step
   try{
    const out=await convert(new File([r.done],'in.mp4',{type:'video/mp4'}),outName(me.f),p=>prog(.97+p*.03));
    if(src!==me||!fx||fx.w!==w)return;
    const keep=fx;stopFx();fx={w:{terminate(){},postMessage(){}},done:true,before:keep.before,after:keep.after,rot:keep.rot,side:keep.side};
    job=out;prog(-1);label(SAVE2);$('go').disabled=false;msg('جاهز بالألوان الجديدة. اضغط "'+SAVE2+'".','ok');
   }catch(e){if(src===me&&fx&&fx.w===w)fxFail('other')}
  }
 };
 w.postMessage({open:{file:me.f,moov:me.moov,hd:me.hd}});
}
const outName=f=>f.name.replace(/\.[^.]+$/,'')+'_60fps.mp4';

$('fxOn').addEventListener('change',e=>{
 if(!src||!plain){e.target.checked=false;return}
 if(!e.target.checked){fxOff();msg('جاهز.','ok');return}
 if(!FX_OK){fxFail('support');return}
 job=null;label(APPLY);$('go').disabled=true;$('fxB').classList.remove('hidden');$('vTag').textContent='…';
 const c=$('cv');c.width=16;c.height=9;
 msg('اختر النمط اللي يعجبك، ثم اضغط "'+APPLY+'".','ok');openFx();
});
function changed(){ // a new choice after (or during) a run starts over
 if(!fx)return;
 if(job||running||fx.done){job=null;prog(-1);label(APPLY);$('go').disabled=true;msg('تغيّر النمط. اضغط "'+APPLY+'" من جديد.','ok');openFx()}
 else refresh();
}
$('looks').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.getAttribute('aria-pressed')==='true')return;
 for(const x of $('looks').children)x.setAttribute('aria-pressed',x===b);
 if(fx)fx.side=true;changed();
});
$('amt').addEventListener('input',()=>{$('amtV').textContent=$('amt').value+'%';if(fx)fx.side=true;if(!job&&!running&&fx&&!fx.done)refresh()});
$('amt').addEventListener('change',()=>{if(job||running||(fx&&fx.done))changed()});
$('view').addEventListener('click',()=>{if(fx&&fx.after){fx.side=!fx.side;paint()}});
function applyFx(){
 if(!fx||!fx.after||running)return;
 running=true;$('go').disabled=true;prog(0);
 msg('أعدّل الألوان… خلّ الصفحة مفتوحة والشاشة شغالة لين يخلص.','ok');
 if(navigator.wakeLock)navigator.wakeLock.request('screen').then(l=>{if(running)lock=l;else l.release()}).catch(()=>{});
 fx.w.postMessage({run:pickLook()});
}

$('file').addEventListener('click',e=>{e.target.value=''});
$('file').addEventListener('change',async e=>{
 const f=e.target.files[0];stopWorker();stopFx();job=plain=src=null;$('fxOn').checked=false;$('fxOn').disabled=true;$('fxB').classList.add('hidden');label(SAVE);$('info').classList.add('hidden');prog(-1);
 if(!f)return;
 $('pickL').classList.add('has');$('fName').textContent=f.name;$('fSize').textContent='\u2066'+size(f.size)+'\u2069';msg('أقرأ المقطع…','ok');
 let info,moov,hd;
 try{
  const boxes=await topBoxes(f);const mb=boxes.find(b=>b.t==='moov');
  if(!mb||mb.sz>268435456)throw new Error('bad');
  moov=(await bytes(f,mb.o,mb.o+mb.sz)).buffer;hd=mb.hd;const d=new DataView(moov);
  info=analyse(d,{t:'moov',o:0,p:mb.hd,e:mb.sz});
 }catch(err){msg(ERR[err.message]||'ما قدرت أقرأ هذا الملف. تأكد إنه فيديو MP4 أو MOV.','err');return}
 if($('file').files[0]!==f)return;
 src={f,info,moov,hd};
 $('sRes').textContent=info.w+'×'+info.h;
 $('sFps').textContent=info.fps?Math.round(info.fps):'–';
 $('sDur').textContent=info.sec?fmt(info.sec):'–';
 $('sOut').textContent=info.sec?fmt(info.sec*2):'–';
 $('info').classList.remove('hidden');
 $('go').disabled=true;
 msg('أجهّز المقطع…','ok');prog(0);
 const me=src;
 try{
  const out=await convert(f,outName(f),p=>{if(src===me)prog(p)});
  if(src!==me)return;
  job=plain=out;prog(-1);$('go').disabled=false;$('fxOn').disabled=false;
  if(info.fps&&info.fps<50)msg('مقطعك '+Math.round(info.fps)+' إطار. الفائدة تجي من مقطع 60 إطار.','warn');
  else msg('جاهز.','ok');
 }catch(err){
  if(src!==me)return;
  prog(-1);msg(err.message==='worker'?'صار خطأ أثناء التحويل. حدّث الصفحة وجرّب مرة ثانية.':'ما قدرت أحوّل هذا المقطع. جرّب المقطع الأصلي من الكاميرا.','err');
 }
});

$('go').addEventListener('click',async()=>{
 if(!src)return;
 if(!job&&fx){applyFx();return}
 if(!job){msg('لحظة، المقطع يتجهّز…','ok');return}
 if(!(navigator.canShare&&navigator.canShare({files:[job]}))){msg('متصفحك ما يدعم الحفظ. افتح الموقع في Safari على الآيفون.','err');return}
 try{await navigator.share({files:[job]});msg('تم ✓','ok')}
 catch(e){msg(e.name==='AbortError'?'ما انحفظ. اضغط "'+$('goT').textContent+'" مرة ثانية. إذا ما طلع لك "حفظ الفيديو"، فضّي مساحة في جوالك.':'ما قدر يحفظ. فضّي مساحة في جوالك وجرّب مرة ثانية.','warn')}
});
}
