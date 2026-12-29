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

let src=null,job=null,pick=0;

// What the page shows: 'idle' (pick a clip), 'work' (converting) or 'done'.
const TXT={idle:[$('ttl').textContent,$('sub').textContent],
 work:['نجهّز مقطعك','ما ينرفع لأي مكان، كله داخل جوالك.'],done:['مقطعك جاهز','احفظه، ثم شاركه من الصور لتيك توك.'],
 look:['شوف الألوان','اضغط الصورة وقارن، وإذا عجبتك طبّقها.'],color:['نلوّن مقطعك','خلّ الصفحة مفتوحة والشاشة شغالة لين يخلص.'],
 saved:['تم','الحين افتح الصور وشاركه لتيك توك.'],low:['مقطعك مو 60 فريم','']};
const TICK='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/></svg>';
const IDLE=$('ttl').innerHTML;
function show(st){
 document.body.classList.toggle('on',st!=='idle');
 $('pickL').classList.toggle('hidden',st!=='idle');$('info').classList.toggle('hidden',st==='idle');
 $('noShare').classList.toggle('hidden',['idle','work','look','color'].includes(st));$('fx').classList.toggle('hidden',st==='idle'||st==='work');
 document.body.classList.toggle('look',st==='look'||st==='color');document.body.classList.toggle('again',st==='saved');$('goT').textContent=st==='saved'?'احفظ مرة ثانية':st==='look'||st==='color'?'طبّق الألوان':'احفظ المقطع';
 if(st==='idle')$('ttl').innerHTML=IDLE;else $('ttl').textContent=TXT[st][0];
 if(st==='saved')$('ttl').insertAdjacentHTML('beforeend',TICK);
 $('sub').textContent=TXT[st][1];
 document.documentElement.style.setProperty('--p',st==='done'||st==='saved'?1:0);
}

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
  if(sz<hd)break; // damaged box: stop, never loop
  r.push({t,o,p:o+hd,e:o+sz});o+=sz;
 }
 return r;
}
const one=(d,b,t)=>kids(d,b.p,b.e).find(x=>x.t===t);

function dur(d,at,v){return v?Number(d.getBigUint64(at)):d.getUint32(at)}

function analyse(d,moov){
 const info={w:0,h:0,fps:0,sec:0,video:false};
 const mv=one(d,moov,'mvhd'),mts=mv?d.getUint32(mv.p+(d.getUint8(mv.p)?20:12)):0;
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
  // A clip trimmed in Photos still holds the cut part: show the length that really plays.
  const tv=d.getUint8(th.p),shown=mts?dur(d,th.p+(tv?28:20),tv)/mts:0;
  if(shown>0&&shown<info.sec)info.sec=shown;
 }
 if(!info.video)throw new Error('novideo');
 return info;
}

const size=b=>b>=1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(b<10485760?1:0)+' MB';
const busy=t=>{$('prog').classList.remove('hidden');$('prog').classList.add('busy');$('progT').textContent='';$('progD').textContent=t}; // working, but nothing to count yet
const prog=v=>{$('prog').classList.remove('busy');$('prog').classList.toggle('hidden',v<0);if(v<0)$('progD').textContent='';if(v>=0){const p=Math.round(v*100);$('progF').style.width=p+'%';document.documentElement.style.setProperty('--p',v);$('progT').textContent=p+'%'}};
const fmt=s=>{s=Math.round(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const ERR={cut:'المقطع ناقص، ما اكتمل تحميله أو نسخه. نزّله أو صدّره من جديد واختره هنا.',novideo:'ما لقيت فيديو داخل هذا الملف.',bad:'الملف تالف أو ليس فيديو MP4/MOV.'};

const NOLOAD='المحوّل ما اشتغل. تأكد من النت، حدّث الصفحة وجرّب مرة ثانية.';

// The converter runs only while a clip is being prepared, then it is closed so the
// page keeps almost no memory (iOS reloads pages that use a lot in the background).
const V='39';
// Started while the clip is being chosen, so it is ready by then.
let warm=null,warmT=0;
const cool=()=>{clearTimeout(warmT);if(warm){warm.terminate();warm=null}};
function heat(){
 if(warm)return;
 const w=warm=new Worker('conv/worker.js?v='+V);w.onmessage=({data:r})=>{if(r.ready)w.up=true;else if(warm===w)cool()};
 w.onerror=()=>{if(warm===w)cool()};warmT=setTimeout(cool,180000);
}
let wk=null;
const stopWorker=()=>{if(wk){wk.terminate();wk=null}};
const outName=f=>f.name.replace(/\.[^.]+$/,'')+'_60fps.mp4';
function convert(file,name,onprog){
 stopWorker();const w=wk=warm||new Worker('conv/worker.js?v='+V);clearTimeout(warmT);warm=null;
 if(w.up)onprog(0);
 return new Promise((ok,no)=>{
  w.onmessage=({data:r})=>{
   if(r.ready){onprog(0);return}
   if(r.progress!==undefined){onprog(r.progress);return}
   if(wk===w)stopWorker();
   r.error?no(new Error(r.error==='load'?'load':'convert')):ok(new File([r.blob],name,{type:'video/mp4'}));
  };
  w.onerror=()=>{if(wk===w)stopWorker();no(new Error('load'))};
  w.postMessage({file});
 });
}

/* ---------- colours, off unless switched on: color/worker.js ---------- */
const FX_ERR={hdr:'مقطعك HDR، والألوان تشتغل على المقاطع العادية (SDR) بس. احفظه بدونها.',
 support:'جهازك ما يدعم الألوان. تحتاج iOS 17 أو أحدث. احفظ المقطع بدونها.',
 codec:'جهازك ما يقدر يقرأ ترميز هذا المقطع عشان يلوّنه. احفظه بدونها.',
 fmt:'الألوان ما تدعم هذا النوع من الملفات. احفظ المقطع بدونها.',
 bad:'الألوان ما طلعت صح على جهازك، فما حفظناها. احفظ المقطع بدون ألوان.',
 other:'ما اكتمل التلوين. قفل التطبيقات الثانية وجرّب مرة ثانية، أو احفظ المقطع بدون ألوان.'};
const FX_OK=typeof VideoDecoder==='function'&&typeof VideoEncoder==='function'&&typeof OffscreenCanvas==='function';
let fx=null,plain=null,lock=null; // fx: {w,before,after,rot,side,running}; plain: the clip without colours
const unlock=()=>{if(lock){lock.release().catch(()=>{});lock=null}};
const awake=()=>{if(navigator.wakeLock&&fx&&fx.running&&!lock){const my=fx;navigator.wakeLock.request('screen').then(l=>{
 if(fx!==my||!my.running||lock){l.release();return}
 lock=l;l.addEventListener('release',()=>{if(lock===l)lock=null})}).catch(()=>{})}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)awake()});
// iOS can stop the video hardware (e.g. after leaving Safari) without reporting it: if nothing
// moves for 25 s while the page is on screen, say so instead of waiting forever.
setInterval(()=>{if(fx&&fx.w&&!document.hidden&&(fx.running||!fx.after)&&++fx.idle>25)fxFail('other')},1000);
const stopFx=()=>{if(fx){if(fx.w)fx.w.terminate();if(fx.running)stopWorker();fx=null}unlock()};
function paint(){
 const b=fx&&(fx.side?fx.after:fx.before);if(!b)return;
 const c=$('cv'),t=fx.rot%2,x=c.getContext('2d');
 c.width=t?b.height:b.width;c.height=t?b.width:b.height;
 x.translate(c.width/2,c.height/2);x.rotate(fx.rot*Math.PI/2);x.drawImage(b,-b.width/2,-b.height/2);
 $('vTag').textContent=fx.side?'بعد':'قبل';$('view').classList.remove('hidden');
}
// The clip without colours is ready since the start, so switching off is instant.
function fxOff(){
 stopFx();prog(-1);$('fxOn').checked=false;$('view').classList.add('hidden');job=plain;$('go').disabled=!job;ready();
}
function fxFail(code){fxOff();msg(FX_ERR[code]||FX_ERR.other,'warn')}
function ready(){
 const f=src.info.fps,low=f&&(f<50||f>70);show(low?'low':'done');
 if(low)$('sub').textContent='هذا '+Math.round(f)+' فريم. صدّره من جديد بـ 60 واختره هنا.';
 msg(low?$('ttl').textContent+'. '+$('sub').textContent:'جاهز.','ok');
 return !low;
}
$('fxOn').addEventListener('change',e=>{
 if(!src||!plain){e.target.checked=false;return}
 if(!e.target.checked){fxOff();return}
 if(!FX_OK){fxFail('support');return}
 stopFx();job=null;show('look');$('go').disabled=true;busy('نجهّز المعاينة…');msg('أجهّز المعاينة…','ok');
 const me=src,w=new Worker('color/worker.js?v='+V);
 fx={w,before:null,after:null,rot:0,side:true,running:false,idle:0,t0:0};const my=fx;
 w.onerror=()=>{if(fx===my)fxFail('other')};
 w.onmessage=async({data:r})=>{
  if(fx!==my)return;
  my.idle=0;
  if(r.error){fxFail(r.error);return}
  if(r.open){my.before=r.before;my.after=r.after;my.rot=r.rot;paint();prog(-1);$('go').disabled=false;msg('المعاينة جاهزة.','ok');return}
  if(r.progress!==undefined){
   prog(r.progress*.97);const t=(Date.now()-my.t0)/1000,left=t*(r.of/r.n-1);
   $('progD').textContent='لوّنّا '+r.n+' من '+r.of+' فريم'+(t>3?' · باقي '+(left<60?many(Math.max(1,Math.round(left)),['ثانية','ثانيتين','ثواني']):Math.floor(left/60)+':'+String(Math.floor(left%60)).padStart(2,'0')+' دقيقة')+' تقريباً':'');return}
  if(r.checking){$('progD').textContent='نتأكد إن الألوان طلعت صح…';return}
  if(!r.done)return;
  w.terminate();my.w=null; // frees the memory before the last step
  try{
   const out=await convert(new File([r.done],'in.mp4',{type:'video/mp4'}),outName(me.f),p=>{if(fx===my)prog(.97+p*.03)});
   if(fx!==my)return;
   my.running=false;unlock();job=out;prog(-1);$('go').disabled=false;ready();
  }catch(x){if(fx===my)fxFail('other')}
 };
 w.postMessage({open:{file:me.f,moov:me.moov,hd:me.hd}});
});
$('view').addEventListener('click',()=>{if(fx){fx.side=!fx.side;paint()}});
function applyFx(){
 if(!fx.after||fx.running)return;
 fx.running=true;show('color');$('go').disabled=true;msg('ألوّن المقطع…','ok');busy('نشغّل التلوين…');fx.idle=0;fx.t0=Date.now();awake();
 fx.w.postMessage({run:{amount:1}});
}

$('file').addEventListener('click',e=>{e.target.value='';heat()});
$('file').addEventListener('cancel',cool);
$('file').addEventListener('change',async e=>{
 const f=e.target.files[0];
 // Leave no file in the field: Safari saves it with the tab, and when Safari is closed and
 // opened again it tries to restore a file it may no longer read, which can crash the page.
 e.target.value='';
 const mine=++pick; // a newer choice cancels this one
 stopFx();stopWorker();job=plain=src=null;$('fxOn').checked=false;$('view').classList.add('hidden');show('idle');prog(-1);
 if(!f){cool();return}
 $('fName').textContent=f.name;$('fSize').textContent='\u2066'+size(f.size)+'\u2069';msg('أقرأ المقطع…','ok');
 let info,moov,hd;
 try{
  const boxes=await topBoxes(f);const mb=boxes.find(b=>b.t==='moov');
  if(boxes.some(b=>b.t==='mdat'&&b.o+b.sz>f.size))throw new Error('cut');
  if(!mb||mb.sz>268435456)throw new Error('bad');
  moov=(await bytes(f,mb.o,mb.o+mb.sz)).buffer;hd=mb.hd;const d=new DataView(moov);
  info=analyse(d,{t:'moov',o:0,p:mb.hd,e:mb.sz});
 }catch(err){if(mine===pick)msg(ERR[err.message]||'ما قدرت أقرأ هذا الملف. تأكد إنه فيديو MP4 أو MOV.','err');return}
 if(mine!==pick)return;
 src={f,info,moov,hd};
 $('sRes').textContent=info.w+'×'+info.h;
 $('sFps').textContent=info.fps?Math.round(info.fps):'–';
 $('sDur').textContent=info.sec?fmt(info.sec):'–';
 $('sOut').textContent=info.sec?fmt(info.sec*2):'–';
 show('work');
 $('go').disabled=true;
 msg('أجهّز المقطع…','ok');busy('نشغّل المحوّل…');
 const me=src;
 try{
  const mb=f.size/1048576,out=await convert(f,outName(f),p=>{if(src!==me)return;prog(p);
   $('progD').textContent='نقرأ المقطع: '+(mb<10?(p*mb).toFixed(1):Math.round(p*mb))+' من '+(mb<10?mb.toFixed(1):Math.round(mb))+' ميجا'});
  if(src!==me)return;
  job=plain=out;prog(-1);$('go').disabled=false;
  if(ready())stats(true);
 }catch(err){
  if(src!==me)return;
  prog(-1);show('idle');msg(err.message==='load'?NOLOAD:'ما قدرت أحوّل هذا المقطع. جرّب المقطع الأصلي من الكاميرا.','err');
 }
});

let saving=false;
async function save(){
 if(saving)return;
 const me=job;saving=true;
 try{await navigator.share({files:[me]});if(job===me){show('saved');msg('تم ✓','ok')}}
 catch(e){if(job===me)msg(e.name==='AbortError'?'ما انحفظ. اضغط زر الحفظ مرة ثانية. إذا ما طلع لك "حفظ الفيديو"، فضّي مساحة في جوالك.':'ما قدر يحفظ. فضّي مساحة في جوالك وجرّب مرة ثانية.','warn')}
 saving=false;
}
// Uploaded from inside TikTok, the saved clip gets a sound added and is spoiled; shared to
// TikTok from Photos it does not. Explain that before the first save.
const how=$('how');let told=false;try{told=localStorage.getItem('balereon_publish_seen')==='1'}catch(e){}
$('howOk').addEventListener('click',()=>{told=true;try{localStorage.setItem('balereon_publish_seen','1')}catch(e){}how.close();if(job)save()});
how.addEventListener('click',e=>{if(e.target===how)how.close()});
$('go').addEventListener('click',()=>{
 if(!src)return;
 if(!job&&fx){applyFx();return}
 if(!job){msg('لحظة، المقطع يتجهّز…','ok');return}
 if(!(navigator.canShare&&navigator.canShare({files:[job]}))){msg('متصفحك ما يدعم الحفظ. افتح الموقع في Safari على الآيفون.','err');return}
 if(!told&&how.showModal){how.showModal();return}
 save();
});

// Site counter (see counter/): a converted clip sends "+1" and nothing else about it.
// If the counter cannot be reached the section stays hidden and converting is not affected.
const COUNTER='https://balereon-counter.balereon.workers.dev';
const num=n=>n.toLocaleString('en-US');
const many=(n,a)=>n===1?a[0]:n===2?a[1]:n<=10?n+' '+a[2]:n+' '+a[0];
let stat=null,statAt=0,asked=0,askedAt=0;
function ago(){
 const s=Math.max(0,(stat.now-stat.last+Date.now()-statAt)/1000),e=$('nLast');
 e.classList.toggle('hidden',!stat.last);e.classList.toggle('old',s>=3600);
 e.textContent='آخر مقطع تحوّل '+(s<60?'الحين':'قبل '+(s<3600?many(Math.floor(s/60),['دقيقة','دقيقتين','دقائق']):
  s<86400?many(Math.floor(s/3600),['ساعة','ساعتين','ساعات']):many(Math.floor(s/86400),['يوم','يومين','أيام'])));
}
async function stats(add){
 const mine=++asked;askedAt=Date.now();
 try{
  const r=await fetch(COUNTER+(add?'/hit':'/'),{method:add?'POST':'GET',credentials:'omit',cache:'no-store',keepalive:!!add});
  if(!r.ok)return;
  const d=await r.json();if(mine<asked)return; // a newer answer is coming
  if(!Number.isFinite(d.total)||!Array.isArray(d.days)||d.days.length!==7)return;
  stat=d;statAt=Date.now();
  $('nTot').textContent=num(d.total);$('nDay').textContent=num(d.today);$('nSeven').textContent=num(d.days.reduce((a,b)=>a+b,0));
  const top=Math.max(1,...d.days),names=['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'];
  const wd=new Date(d.now+10800000).getUTCDay(); // days change at midnight in Riyadh
  $('nWeek').replaceChildren(...d.days.map((n,i)=>{
   const c=document.createElement('div'),b=document.createElement('i');b.style.height=Math.max(4,Math.round(n/top*90))+'px';
   if(i===6)c.className='t';c.append(b,i===6?'اليوم':names[(wd+i+1)%7]);return c}));
  ago();$('stats').classList.remove('hidden');
 }catch(e){}
}
stats();
const tick=()=>{if(document.hidden)return;if(Date.now()-askedAt>110000)stats();else if(stat)ago()};
setInterval(tick,30000);document.addEventListener('visibilitychange',tick);

// Saved copy of the site: see sw.js
if('serviceWorker' in navigator)addEventListener('load',()=>{navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{})});
}
