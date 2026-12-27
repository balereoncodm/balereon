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
 work:['نجهّز مقطعك','ثواني ويصير جاهز.'],done:['مقطعك جاهز','احفظه، ثم شاركه من الصور لتيك توك.'],
 saved:['تم','الحين افتح الصور وشاركه لتيك توك.'],low:['مقطعك مو 60 فريم','']};
const TICK='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/></svg>';
const IDLE=$('ttl').innerHTML;
function show(st){
 document.body.classList.toggle('on',st!=='idle');
 $('pickL').classList.toggle('hidden',st!=='idle');$('info').classList.toggle('hidden',st==='idle');
 $('noShare').classList.toggle('hidden',st==='idle'||st==='work');
 document.body.classList.toggle('again',st==='saved');$('goT').textContent=st==='saved'?'احفظ مرة ثانية':'احفظ المقطع';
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
const prog=v=>{$('prog').classList.toggle('hidden',v<0);if(v>=0){const p=Math.round(v*100);$('progF').style.width=p+'%';document.documentElement.style.setProperty('--p',v);$('progT').textContent=p+'%'}};
const fmt=s=>{s=Math.round(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const ERR={cut:'المقطع ناقص، ما اكتمل تحميله أو نسخه. نزّله أو صدّره من جديد واختره هنا.',novideo:'ما لقيت فيديو داخل هذا الملف.',bad:'الملف تالف أو ليس فيديو MP4/MOV.'};

const NOLOAD='المحوّل ما اشتغل. تأكد من النت، حدّث الصفحة وجرّب مرة ثانية.';

// The converter runs only while a clip is being prepared, then it is closed so the
// page keeps almost no memory (iOS reloads pages that use a lot in the background).
let wk=null;
const stopWorker=()=>{if(wk){wk.terminate();wk=null}};
const newWorker=()=>{stopWorker();wk=new Worker('conv/worker.js?v=33');return wk};

$('file').addEventListener('click',e=>{e.target.value=''});
$('file').addEventListener('change',async e=>{
 const f=e.target.files[0];
 // Leave no file in the field: Safari saves it with the tab, and when Safari is closed and
 // opened again it tries to restore a file it may no longer read, which can crash the page.
 e.target.value='';
 const mine=++pick; // a newer choice cancels this one
 stopWorker();job=null;src=null;show('idle');prog(-1);
 if(!f)return;
 $('fName').textContent=f.name;$('fSize').textContent='\u2066'+size(f.size)+'\u2069';msg('أقرأ المقطع…','ok');
 let info;
 try{
  const boxes=await topBoxes(f);const mb=boxes.find(b=>b.t==='moov');
  if(boxes.some(b=>b.t==='mdat'&&b.o+b.sz>f.size))throw new Error('cut');
  if(!mb||mb.sz>268435456)throw new Error('bad');
  const d=new DataView((await bytes(f,mb.o,mb.o+mb.sz)).buffer);
  info=analyse(d,{t:'moov',o:0,p:mb.hd,e:mb.sz});
 }catch(err){if(mine===pick)msg(ERR[err.message]||'ما قدرت أقرأ هذا الملف. تأكد إنه فيديو MP4 أو MOV.','err');return}
 if(mine!==pick)return;
 src={f,info};
 $('sRes').textContent=info.w+'×'+info.h;
 $('sFps').textContent=info.fps?Math.round(info.fps):'–';
 $('sDur').textContent=info.sec?fmt(info.sec):'–';
 $('sOut').textContent=info.sec?fmt(info.sec*2):'–';
 show('work');
 $('go').disabled=true;
 msg('أجهّز المقطع…','ok');prog(0);
 const me=src,w=newWorker();
 w.onmessage=ev=>{
  if(src!==me)return;
  const r=ev.data;
  if(r.progress!==undefined){prog(r.progress);return}
  stopWorker();prog(-1);
  if(r.error){show('idle');msg(r.error==='load'?NOLOAD:'ما قدرت أحوّل هذا المقطع. جرّب المقطع الأصلي من الكاميرا.','err');return}
  const name=f.name.replace(/\.[^.]+$/,'')+'_60fps.mp4';
  job=new File([r.blob],name,{type:'video/mp4'});
  $('go').disabled=false;const low=info.fps&&(info.fps<50||info.fps>70);show(low?'low':'done');if(!low)stats(true);
  if(low)$('sub').textContent='هذا '+Math.round(info.fps)+' فريم. صدّره من جديد بـ 60 واختره هنا.';
  msg(low?$('ttl').textContent+'. '+$('sub').textContent:'جاهز.','ok');
 };
 w.onerror=()=>{if(src===me){stopWorker();prog(-1);show('idle');msg(NOLOAD,'err')}};
 w.postMessage({file:f});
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
