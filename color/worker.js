// Colour grading, on the device: decode (WebCodecs) -> grade (WebGL) -> encode (WebCodecs).
// The result is an MP4 with the new picture and the untouched original audio; the
// converter in conv/ then handles it like any other clip.
'use strict';
let S=null;
const fail=c=>{throw new Error(c)};
const post=(m,t)=>postMessage(m,t||[]);

/* ---------- reading the MP4 ---------- */
const u8=(a,b)=>new Uint8Array(a,b);
const cc=(d,o)=>String.fromCharCode(d.getUint8(o),d.getUint8(o+1),d.getUint8(o+2),d.getUint8(o+3));
function kids(d,o,e){
 const r=[];
 while(o+8<=e){
  let sz=d.getUint32(o),hd=8;const t=cc(d,o+4);
  if(sz===1){sz=Number(d.getBigUint64(o+8));hd=16}
  if(sz===0)sz=e-o;
  if(sz<hd||o+sz>e)break;
  r.push({t,o,p:o+hd,e:o+sz});o+=sz;
 }
 return r;
}
const one=(d,b,t)=>b&&kids(d,b.p,b.e).find(x=>x.t===t);
const raw=(d,b)=>new Uint8Array(d.buffer.slice(b.o,b.e));

function tables(d,stbl){
 const z=one(d,stbl,'stsz'),c=one(d,stbl,'stsc'),o32=one(d,stbl,'stco'),o64=one(d,stbl,'co64');
 if(!z||!c||!(o32||o64))fail('fmt');
 const fix=d.getUint32(z.p+4),n=d.getUint32(z.p+8);
 if(!n)fail('fmt');
 if(!fix&&z.p+12+n*4>z.e)fail('fmt');
 const sz=i=>fix||d.getUint32(z.p+12+i*4);
 const ob=o32||o64,nc=d.getUint32(ob.p+4),off=i=>o32?d.getUint32(ob.p+8+i*4):Number(d.getBigUint64(ob.p+8+i*8));
 const ns=d.getUint32(c.p+4),chunks=[];let s=0;
 for(let k=0,q=0;k<nc&&s<n;k++){
  while(q+1<ns&&d.getUint32(c.p+8+(q+1)*12)<=k+1)q++;
  const cnt=Math.min(d.getUint32(c.p+12+q*12),n-s);
  chunks.push({off:off(k),first:s,cnt});s+=cnt;
 }
 if(s<n)fail('fmt');
 return {n,sz,chunks};
}

function parse(d,mv){
 const out={mvhd:null,video:null,audio:[],extra:[]};
 for(const b of kids(d,mv.p,mv.e)){
  if(b.t==='mvhd')out.mvhd=raw(d,b);
  else if(b.t==='udta'||b.t==='meta')out.extra.push(raw(d,b));
  else if(b.t==='trak'){
   const md=one(d,b,'mdia'),hd=one(d,md,'hdlr'),st=one(d,one(d,md,'minf'),'stbl');
   if(!hd||!st)continue;
   const type=cc(d,hd.p+8);
   if(type==='soun'){const t=tables(d,st);out.audio.push({b,t})}
   else if(type==='vide'){
    const th=one(d,b,'tkhd'),area=d.getUint32(th.e-8)/65536*(d.getUint32(th.e-4)/65536);
    if(!out.video||area>out.video.area)out.video={b,md,st,th,area};
   }
  }
 }
 if(!out.video||!out.mvhd)fail('fmt');
 const v=out.video,mh=one(d,v.md,'mdhd');
 v.ts=d.getUint32(mh.p+(d.getUint8(mh.p)?20:12));
 const t=tables(d,v.st);v.n=t.n;
 v.size=new Float64Array(t.n);v.off=new Float64Array(t.n);v.cts=new Float64Array(t.n);v.key=new Uint8Array(t.n);
 for(const c of t.chunks){let p=c.off;for(let i=c.first;i<c.first+c.cnt;i++){v.off[i]=p;v.size[i]=t.sz(i);p+=v.size[i]}}
 const tt=one(d,v.st,'stts');let i=0,dts=0;v.last=1;
 for(let k=0,m=d.getUint32(tt.p+4);k<m;k++){const c=d.getUint32(tt.p+8+k*8),x=d.getUint32(tt.p+12+k*8);for(let j=0;j<c&&i<t.n;j++){v.cts[i++]=dts;dts+=x;v.last=x||1}}
 v.dur=dts;
 const ct=one(d,v.st,'ctts');i=0;
 if(ct)for(let k=0,m=d.getUint32(ct.p+4);k<m;k++){const c=d.getUint32(ct.p+8+k*8),x=d.getInt32(ct.p+12+k*8);for(let j=0;j<c&&i<t.n;j++)v.cts[i++]+=x}
 const ss=one(d,v.st,'stss');
 if(ss)for(let k=0,m=d.getUint32(ss.p+4);k<m;k++){const x=d.getUint32(ss.p+8+k*4)-1;if(x<t.n)v.key[x]=1}else v.key.fill(1);
 v.fps=v.dur?v.n*v.ts/v.dur:30;
 let bytes=0;for(const x of v.size)bytes+=x;v.rate=v.dur?bytes*8*v.ts/v.dur:0;
 // sample description
 const sd=one(d,v.st,'stsd');if(d.getUint32(sd.p+4)!==1)fail('fmt');
 const en=kids(d,sd.p+8,sd.e)[0];v.w=d.getUint16(en.p+24);v.h=d.getUint16(en.p+26);
 const sub=kids(d,en.p+78,en.e),cfg=sub.find(x=>x.t==='avcC'||x.t==='hvcC');
 if(!cfg)fail('codec');
 const c=u8(d.buffer.slice(cfg.p,cfg.e)),hex=x=>x.toString(16).padStart(2,'0');
 if(cfg.t==='avcC')v.codec='avc1.'+hex(c[1])+hex(c[2])+hex(c[3]);
 else{
  let f=(c[2]<<24|c[3]<<16|c[4]<<8|c[5])>>>0,r=0;for(let k=0;k<32;k++){r=(r<<1|f&1)>>>0;f>>>=1}
  let con=[...c.slice(6,12)];while(con.length&&!con[con.length-1])con.pop();
  v.codec=(en.t==='hev1'?'hev1.':'hvc1.')+['','A','B','C'][c[1]>>6]+(c[1]&31)+'.'+r.toString(16)+'.'+(c[1]&32?'H':'L')+c[12]+con.map(x=>'.'+x.toString(16)).join('');
 }
 v.desc=c;
 const pa=sub.find(x=>x.t==='pasp');v.pasp=pa?raw(d,pa):null;
 const co=sub.find(x=>x.t==='colr');
 if(co&&/^ncl[xc]$/.test(cc(d,co.p))){const tr=d.getUint16(co.p+6);if(tr===16||tr===18)fail('hdr')}
 if(sub.some(x=>x.t==='dvcC'||x.t==='dvvC'))fail('hdr');
 v.rot=(Math.round(Math.atan2(d.getInt32(v.th.e-40),d.getInt32(v.th.e-44))*2/Math.PI)+4)%4;
 return out;
}

/* ---------- grading ---------- */
// The look, in CapCut "Adjust" units. How strongly each unit acts is an estimate (K).
const ADJ={contrast:-6,brilliance:-40,sharpen:40,clarity:50};
const K={contrast:.35,brilliance:.30,sharpen:1.2,clarity:.7};
const f1=x=>x.toFixed(6);
const TONE=`const vec3 L=vec3(.2126,.7152,.0722);
float tone(float y){y*=1.+${f1(ADJ.brilliance/50*K.brilliance)}*pow(max(1.-y,0.),1.2);return .5+(y-.5)*${f1(1+ADJ.contrast/50*K.contrast)};}`;
// Small copy of the toned brightness, then blurred both ways: the surroundings clarity compares with.
const SMALL=`precision highp float;uniform sampler2D t;uniform vec2 px;varying vec2 uv;
${TONE}
void main(){float s=0.;for(int j=0;j<4;j++)for(int i=0;i<4;i++)s+=tone(dot(texture2D(t,vec2(uv.x,1.-uv.y)+(vec2(float(i),float(j))-1.5)*px*2.).rgb,L));gl_FragColor=vec4(vec3(s/16.),1.);}`;
const BLUR=`precision highp float;uniform sampler2D t;uniform vec2 dir;uniform float sig;varying vec2 uv;
void main(){vec2 q=vec2(uv.x,1.-uv.y);float s=0.,w=0.;for(int i=-12;i<=12;i++){float x=float(i),g=exp(-x*x/(2.*sig*sig));s+=g*texture2D(t,q+dir*x).r;w+=g;}gl_FragColor=vec4(vec3(s/w),1.);}`;
const FS=`precision highp float;uniform sampler2D t,wide;uniform vec2 px;uniform float amount;varying vec2 uv;
${TONE}
float at(float x,float y){return tone(dot(texture2D(t,uv+px*vec2(x,y)).rgb,L));}
void main(){
 vec3 o=texture2D(t,uv).rgb,c=o;
 if(amount>0.){
  float y=dot(o,L),a=tone(y),d=1.25;
  float fine=.1319*a+.1156*(at(d,0.)+at(-d,0.)+at(0.,d)+at(0.,-d))+.1014*(at(d,d)+at(-d,d)+at(d,-d)+at(-d,-d));
  float mid=clamp(4.*a*(1.-a),0.,1.)*${f1(ADJ.clarity/100*K.clarity)};
  float z=a+mid*(a-texture2D(wide,uv).r)+${f1(ADJ.sharpen/100*K.sharpen)}*(1.+mid)*(a-fine);
  c=clamp(mix(o,o*clamp(z/max(y,.001),0.,3.),amount),0.,1.);
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
 }
 gl_FragColor=vec4(c,1.);
}`;
// RGB -> NV12, BT.709 video range (what phones and CapCut write). Done here rather than by
// the browser, because browsers differ in which range and matrix they pick.
const PACK=`precision highp float;
uniform sampler2D t;uniform vec2 sz;
vec3 at(float x,float y){return texture2D(t,vec2(x/sz.x,1.-y/sz.y)).rgb;}
float Y(vec3 c){return dot(c,vec3(.18258588,.61423059,.06200706))+.0627451;}
vec2 C(float x,float y){vec3 c=(at(x,y)+at(x+1.,y))*.5;
 return vec2(dot(c,vec3(-.10064373,-.33857195,.43921569)),dot(c,vec3(.43921569,-.39894216,-.04027352)))+.5019608;}
void main(){
 float x=floor(gl_FragCoord.x)*4.,r=floor(gl_FragCoord.y);
 if(r<sz.y)gl_FragColor=vec4(Y(at(x+.5,r+.5)),Y(at(x+1.5,r+.5)),Y(at(x+2.5,r+.5)),Y(at(x+3.5,r+.5)));
 else{float y=(r-sz.y)*2.+1.;gl_FragColor=vec4(C(x,y),C(x+2.,y));}
}`;
const VS='attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
function Grader(w,h,out){
 const cv=new OffscreenCanvas(w,h),gl=cv.getContext('webgl',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
 if(!gl)fail('support');
 const prog=fs=>{
  const pr=gl.createProgram();
  for(const [k,s] of [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,fs]]){const x=gl.createShader(k);gl.shaderSource(x,s);gl.compileShader(x);gl.attachShader(pr,x)}
  gl.bindAttribLocation(pr,0,'p');gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))fail('support');
  return pr;
 };
 const tex=(tw,th)=>{
  const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,x);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  if(!tw)return {x};
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,tw,th,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,x,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)fail('memory');
  return {x,fb};
 };
 const pr=prog(FS);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 const pw=Math.ceil(w/4),ph=h*3/2;
 const pack=out?{pr:prog(PACK),mid:tex(w,h),end:tex(pw,ph),buf:new Uint8Array(pw*4*ph),tight:pw*4===w?null:new Uint8Array(w*ph)}:null;
 if(pack){gl.useProgram(pack.pr);gl.uniform2f(gl.getUniformLocation(pack.pr,'sz'),w,h)}
 const inp=tex();let two=null,first=true;
 const sw=Math.max(8,Math.round(w/8)),sh=Math.max(8,Math.round(h/8)),A=tex(sw,sh),B=tex(sw,sh);
 const small=prog(SMALL),blur=prog(BLUR),U=(p,n)=>gl.getUniformLocation(p,n);
 gl.useProgram(small);gl.uniform2f(U(small,'px'),1/w,1/h);
 gl.useProgram(blur);gl.uniform1f(U(blur,'sig'),Math.max(w,h)*.012/8);const dir=U(blur,'dir');
 gl.useProgram(pr);gl.uniform2f(U(pr,'px'),1/w,1/h);gl.uniform1i(U(pr,'wide'),1);
 const pass=(p,to,from)=>{gl.useProgram(p);gl.bindFramebuffer(gl.FRAMEBUFFER,to.fb);gl.viewport(0,0,sw,sh);gl.bindTexture(gl.TEXTURE_2D,from.x)};
 const go=()=>gl.drawArrays(gl.TRIANGLES,0,3);
 return {cv,
  amount(x){gl.useProgram(pr);gl.uniform1f(U(pr,'amount'),x)},
  draw(img){
   gl.bindTexture(gl.TEXTURE_2D,inp.x);
   if(!two){try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);if(first&&gl.getError())throw 0}catch(e){two=new OffscreenCanvas(w,h).getContext('2d')}}
   first=false;
   if(two){two.drawImage(img,0,0,w,h);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,two.canvas)}
   pass(small,A,inp);go();
   pass(blur,B,A);gl.uniform2f(dir,1/sw,0);go();
   pass(blur,A,B);gl.uniform2f(dir,0,1/sh);go();
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,A.x);gl.activeTexture(gl.TEXTURE0);
   gl.useProgram(pr);gl.bindFramebuffer(gl.FRAMEBUFFER,pack?pack.mid.fb:null);gl.viewport(0,0,w,h);gl.bindTexture(gl.TEXTURE_2D,inp.x);go();
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
   if(pack){
    gl.useProgram(pack.pr);gl.bindFramebuffer(gl.FRAMEBUFFER,pack.end.fb);gl.viewport(0,0,pw,ph);gl.bindTexture(gl.TEXTURE_2D,pack.mid.x);
    gl.drawArrays(gl.TRIANGLES,0,3);gl.readPixels(0,0,pw,ph,gl.RGBA,gl.UNSIGNED_BYTE,pack.buf);
   }
   if(gl.isContextLost())fail('memory');
   if(!pack||!pack.tight)return pack&&pack.buf;
   // Rows must follow each other with no padding: Safari ignores the "layout" that describes it,
   // and every row of the picture ends up shifted.
   for(let r=0;r<ph;r++)pack.tight.set(pack.buf.subarray(r*pw*4,r*pw*4+w),r*w);
   return pack.tight;
  }};
}

/* ---------- decoding ---------- */
const us=i=>Math.round(S.v.cts[i]*1e6/S.v.ts);
const chunk=(i,data)=>new EncodedVideoChunk({type:S.v.key[i]?'key':'delta',timestamp:us(i),data});
async function decoder(output,error){
 const v=S.v,c={codec:v.codec,codedWidth:v.w,codedHeight:v.h,description:v.desc};
 let ok=false;try{ok=(await VideoDecoder.isConfigSupported(c)).supported}catch(e){}
 if(!ok)fail('codec');
 const d=new VideoDecoder({output,error});d.configure(c);return d;
}
async function still(i){
 let f=null,err=null;const d=await decoder(x=>{if(f)x.close();else f=x},e=>{err=e});
 d.decode(chunk(i,await S.file.slice(S.v.off[i],S.v.off[i]+S.v.size[i]).arrayBuffer()));
 try{await d.flush()}catch(e){err=e}
 if(d.state!=='closed')d.close();
 if(!f)throw err||new Error('codec');
 return f;
}

async function open(m){
 const d=new DataView(m.moov),p=parse(d,{p:m.hd,e:m.moov.byteLength});
 S={file:m.file,d,p,v:p.video};const v=S.v;
 const keys=[];for(let i=0;i<v.n;i++)if(v.key[i])keys.push(i);
 if(!keys.length)fail('fmt');
 const N=Math.min(10,keys.length),pick=[...new Set(Array.from({length:N},(_,k)=>keys[Math.floor((k+.5)*keys.length/N)]))];
 const sc=Math.min(1,960/Math.max(v.w,v.h)),pw=Math.max(2,Math.round(v.w*sc)),ph=Math.max(2,Math.round(v.h*sc));
 const sm=new OffscreenCanvas(160,90).getContext('2d',{willReadFrequently:true});
 const big=new OffscreenCanvas(pw,ph),bc=big.getContext('2d');
 // The preview uses the most typical frame: middle of the clip, unless it is nearly black.
 let best=-1;
 for(let k=0;k<pick.length;k++){
  const f=await still(pick[k]);
  sm.drawImage(f,0,0,160,90);const a=sm.getImageData(0,0,160,90).data;
  let y=0;for(let i=0;i<a.length;i+=4)y+=a[i+1];y/=a.length/4;
  const sco=(y>25?10:0)-Math.abs(k-pick.length/2)/pick.length;
  if(sco>best||k===0){best=sco;bc.drawImage(f,0,0,pw,ph)}
  f.close();
 }
 const g=Grader(pw,ph);g.amount(1);g.draw(big);
 const before=await createImageBitmap(big),after=await createImageBitmap(g.cv);
 post({open:true,rot:v.rot,before,after},[before,after]);
}
/* ---------- writing the MP4 ---------- */
const enc=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
function join(a){let n=0;for(const x of a)n+=x.length;const r=new Uint8Array(n);n=0;for(const x of a){r.set(x,n);n+=x.length}return r}
const w32=(...a)=>l32(a); // long lists go to l32: Safari allows 65536 arguments in a call
const l32=a=>{const r=new Uint8Array(a.length*4),d=new DataView(r.buffer);a.forEach((x,i)=>d.setUint32(i*4,x>>>0));return r};
const w16=(...a)=>{const r=new Uint8Array(a.length*2),d=new DataView(r.buffer);a.forEach((x,i)=>d.setUint16(i*2,x));return r};
const box=(t,...a)=>{const b=join(a);return join([w32(b.length+8),enc(t),b])};
const runs=a=>{const r=[];for(const x of a){if(r.length&&r[r.length-1]===x)r[r.length-2]++;else r.push(1,x)}return r};
const stcoBox=o=>o.some(x=>x>4294967295)?box('co64',w32(0,o.length),l32(o.flatMap(x=>[Math.floor(x/4294967296),x%4294967296]))):box('stco',w32(0,o.length),l32(o));

// Copies a box tree, replacing or dropping the children that fn answers for.
function rebuild(d,b,fn){
 const q=[];
 for(const k of kids(d,b.p,b.e)){const r=fn(k);if(r===null)continue;q.push(r===undefined?raw(d,k):r)}
 return box(b.t,...q);
}
function elst(d,b,add){ // media times move by "add"
 const r=raw(d,b),v=new DataView(r.buffer),h=b.p-b.o,ver=r[h],n=v.getUint32(h+4);
 for(let i=0;i<n;i++){
  if(ver){const p=h+8+i*20+8,x=v.getBigInt64(p);if(x>=0n)v.setBigInt64(p,x+BigInt(add))}
  else{const p=h+8+i*12+4,x=v.getInt32(p);if(x>=0)v.setInt32(p,x+add)}
 }
 return r;
}
function minEdit(d,b){
 if(!b)return 0;const v=d.getUint8(b.p),n=d.getUint32(b.p+4);let m=Infinity;
 for(let i=0;i<n;i++){const x=v?Number(d.getBigInt64(b.p+8+i*20+8)):d.getInt32(b.p+8+i*12+4);if(x>=0)m=Math.min(m,x)}
 return m===Infinity?0:m;
}
// The sound of a clip lies in thousands of small pieces between the pictures. They are gathered
// into a few blobs, as a file made of very many pieces slows the browser down.
async function gather(list){
 const {file}=S,out=[];let buf=[],n=0;
 for(let i=0;i<list.length;){
  const a=list[i].off;let e=a+list[i].len,j=i+1;
  while(j<list.length&&list[j].off>=e&&list[j].off-e<262144&&list[j].off+list[j].len-a<=4194304){e=list[j].off+list[j].len;j++}
  if(e>file.size)fail('fmt');
  const data=new Uint8Array(await file.slice(a,e).arrayBuffer());
  if(data.length<e-a)fail('fmt');
  for(;i<j;i++){const x=list[i].off-a;buf.push(data.slice(x,x+list[i].len));n+=list[i].len}
  if(n>4194304){out.push(new Blob(buf));buf=[];n=0}
 }
 if(n)out.push(new Blob(buf));
 return out;
}
async function mux(o){
 const {d,p,v,file}=S,n=o.size.length;
 const ord=[...o.pts].sort((a,b)=>a-b),base=ord[0],dts=ord.map(x=>x-base);
 let sh=0;for(let i=0;i<n;i++)sh=Math.max(sh,dts[i]-o.pts[i]);
 let ct=o.pts.map((x,i)=>x-dts[i]+sh);
 const ed=one(d,v.b,'edts'),el=one(d,ed,'elst'),cut=el?Math.min(minEdit(d,el)+sh,ct.reduce((a,b)=>Math.min(a,b))):0;
 ct=ct.map(x=>x-cut);
 const dl=dts.map((x,i)=>i+1<n?dts[i+1]-x:v.last);
 // file layout: ftyp, mdat (video, then audio), moov
 const ftyp=box('ftyp',enc('isom'),w32(512),enc('isomiso2avc1mp41'));
 let at=ftyp.length+16;const parts=[...o.parts],vAt=at;at+=o.bytes;
 const aud=[];
 for(const a of p.audio){
  const list=a.t.chunks.map(c=>{let len=0;for(let i=c.first;i<c.first+c.cnt;i++)len+=a.t.sz(i);return {off:c.off,len}});
  aud.push(list.map(c=>{const r=at;at+=c.len;return r}));
  parts.push(...await gather(list));
 }
 const len=at-ftyp.length,mh=join([w32(1),enc('mdat'),w32(Math.floor(len/4294967296),len%4294967296)]);
 const colr=box('colr',enc('nclx'),w16(1,1,1),new Uint8Array(1));
 const ent=box('avc1',new Uint8Array(6),w16(1),new Uint8Array(16),w16(o.w,o.h),w32(0x480000,0x480000,0),w16(1),new Uint8Array(32),w16(24,65535),box('avcC',o.desc),colr,...(v.pasp?[v.pasp]:[]));
 const st=runs(dl),cr=runs(ct),keys=[];o.key.forEach((k,i)=>{if(k)keys.push(i+1)});
 const stbl=box('stbl',box('stsd',w32(0,1),ent),box('stts',w32(0,st.length/2),l32(st)),box('stss',w32(0,keys.length),l32(keys)),
  ...(ct.some(x=>x)?[box('ctts',w32(0,cr.length/2),l32(cr))]:[]),
  box('stsc',w32(0,1,1,n,1)),box('stsz',w32(0,0,n),l32(o.size)),stcoBox([vAt]));
 const vt=rebuild(d,v.b,k=>k.t==='tref'?null:k.t==='edts'&&el?box('edts',elst(d,el,sh-cut)):k.t==='mdia'?rebuild(d,k,m=>m.t==='minf'?rebuild(d,m,x=>x.t==='stbl'?stbl:undefined):undefined):undefined);
 const at2=p.audio.map((a,i)=>rebuild(d,a.b,k=>k.t==='tref'?null:k.t==='mdia'?rebuild(d,k,m=>m.t==='minf'?rebuild(d,m,x=>x.t==='stbl'?rebuild(d,x,y=>y.t==='stco'||y.t==='co64'?stcoBox(aud[i]):undefined):undefined):undefined):undefined));
 return new Blob([ftyp,mh,...parts,box('moov',p.mvhd,vt,...at2,...p.extra)],{type:'video/mp4'});
}

/* ---------- checking the result ---------- */
// Browsers differ in how they treat video frames. So the finished picture is opened again and
// compared with the source: the look changes light and detail, but never where things are.
let tc=null;
function thumb(f){
 tc=tc||new OffscreenCanvas(96,96).getContext('2d',{willReadFrequently:true});
 tc.drawImage(f,0,0,96,96);const p=tc.getImageData(0,0,96,96).data,n=9216,y=new Float32Array(n),c=new Float32Array(n*2);
 for(let i=0;i<n;i++){const r=p[i*4],g=p[i*4+1],b=p[i*4+2];y[i]=.2126*r+.7152*g+.0722*b;c[i]=r-g;c[n+i]=b-g}
 return {y,c};
}
function like(a,b){ // correlation, and how much there is to compare
 let ma=0,mb=0,n=a.length;for(let i=0;i<n;i++){ma+=a[i];mb+=b[i]}ma/=n;mb/=n;
 let ab=0,aa=0,bb=0;for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;ab+=x*y;aa+=x*x;bb+=y*y}
 return {r:ab/Math.sqrt(aa*bb||1),sd:Math.sqrt(aa/n)};
}
async function check(o,seen){
 const at=[];let p=0;for(const x of o.size){at.push(p);p+=x}
 const all=new Blob(o.parts),list=[];
 o.key.forEach((k,i)=>{if(k&&seen.has(o.pts[i]))list.push(i)});
 const codec='avc1.'+[...o.desc.slice(1,4)].map(x=>x.toString(16).padStart(2,'0')).join(''); // what was really written
 const pick=[...new Set([0,.25,.5,.75,1].map(q=>list[Math.round(q*(list.length-1))]))].filter(i=>i!==undefined);
 for(const i of pick){
  let t=null,err=null;
  const d=new VideoDecoder({output:f=>{if(!t)t=thumb(f);f.close()},error:e=>{err=e}});
  try{
   d.configure({codec,codedWidth:o.w,codedHeight:o.h,description:o.desc});
   d.decode(new EncodedVideoChunk({type:'key',timestamp:0,data:await all.slice(at[i],at[i]+o.size[i]).arrayBuffer()}));
   await d.flush();
  }catch(e){err=err||e}
  if(d.state!=='closed')d.close();
  if(!t)throw err||new Error('bad');
  const s=seen.get(o.pts[i]),y=like(s.y,t.y),c=like(s.c,t.c);
  if(y.sd>8&&y.r<.85||c.sd>8&&c.r<.75)fail('bad');
 }
}

/* ---------- the full run ---------- */
async function encoderConfig(w,h){
 const v=S.v,fps=Math.max(1,v.fps),mb=Math.ceil(w/16)*Math.ceil(h/16);
 const lv=[[31,3600,108e3],[40,8192,245760],[42,8704,522240],[50,22080,589824],[51,36864,983040],[52,36864,2073600],[60,139264,4177920],[62,139264,16711680]];
 const fit=lv.filter(x=>mb<=x[1]&&mb*fps<=x[2]*1.02).map(x=>x[0].toString(16).padStart(2,'0'));
 // More bits than the source, so encoding again costs as little quality as possible.
 const bitrate=Math.round(Math.min(9e7,Math.max(v.rate*1.35,w*h*fps*.15)));
 for(const pf of ['6400','4d00','4200'])for(const l of fit){
  const c={codec:'avc1.'+pf+l,width:w,height:h,bitrate,framerate:fps,latencyMode:'quality',avc:{format:'avc'}};
  try{if((await VideoEncoder.isConfigSupported(c)).supported)return c}catch(e){}
 }
 fail('support');
}
async function run(m){
 const v=S.v,w=v.w&~1,h=v.h&~1,cfg=await encoderConfig(w,h);
 const g=Grader(w,h,true);g.amount(m.amount);
 const tick=new Map();for(let i=0;i<v.n;i++)tick.set(us(i),v.cts[i]);
 const o={w,h,pts:[],size:[],key:[],parts:[],bytes:0,desc:null},seen=new Map();
 let err=null,buf=[],bl=0,shown=0,lastKey=-Infinity,said=0;
 const spill=()=>{if(bl){o.parts.push(new Blob(buf));buf=[];bl=0}};
 const enc=new VideoEncoder({error:e=>{err=err||e},output:(c,meta)=>{
  const dc=meta&&meta.decoderConfig;
  if(dc&&dc.description&&!o.desc){const x=dc.description;o.desc=ArrayBuffer.isView(x)?new Uint8Array(x.buffer,x.byteOffset,x.byteLength).slice():new Uint8Array(x).slice()}
  const a=new Uint8Array(c.byteLength);c.copyTo(a);buf.push(a);bl+=a.length;o.bytes+=a.length;
  o.pts.push(tick.get(c.timestamp));o.size.push(a.length);o.key.push(c.type==='key');
  if(bl>4194304)spill();
  const t=Date.now();if(t-said>150){said=t;post({progress:Math.min(.99,o.size.length/v.n),n:o.size.length,of:v.n})}
 }});
 enc.configure(cfg);
 let dec=null;
 try{
  dec=await decoder(f=>{
   try{
    if(err||!tick.has(f.timestamp))return;
    const nv=g.draw(f);shown++;
    const x=new VideoFrame(nv,{format:'NV12',codedWidth:w,codedHeight:h,timestamp:f.timestamp,...(f.duration?{duration:f.duration}:{}),
     colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}});
    const k=f.timestamp-lastKey>=1e6;if(k){lastKey=f.timestamp;seen.set(tick.get(f.timestamp),thumb(f))}
    try{enc.encode(x,{keyFrame:k})}finally{x.close()}
   }catch(e){err=err||e}finally{f.close()}
  },e=>{err=err||e});
  let i=0;while(i<v.n&&!v.key[i])i++; // nothing can be decoded before the first key frame
  const nap=()=>new Promise(r=>setTimeout(r,2));
  while(i<v.n){
   // read a run of samples at once
   let a=v.off[i],e=a,j=i;
   while(j<v.n&&v.off[j]>=a&&Math.max(e,v.off[j]+v.size[j])-a<=6291456||j===i){e=Math.max(e,v.off[j]+v.size[j]);j++}
   const data=await S.file.slice(a,e).arrayBuffer();
   if(data.byteLength<e-a)fail('fmt');
   for(;i<j;i++){
    while(!err&&(dec.decodeQueueSize>6||enc.encodeQueueSize>4))await nap();
    if(err)throw err;
    dec.decode(chunk(i,new Uint8Array(data,v.off[i]-a,v.size[i])));
   }
  }
  await dec.flush();await enc.flush();
  if(err)throw err;
  // A clip that comes out with missing frames is worse than no clip.
  if(!o.desc||o.size.length!==shown||shown<v.n*.98||o.pts.some(x=>x===undefined))fail('lost');
  // free the video hardware for the check: phones have little of it
  dec.close();enc.close();
  spill();post({checking:true});await check(o,seen);post({done:await mux(o)});
 }finally{
  for(const c of [dec,enc])try{if(c&&c.state!=='closed')c.close()}catch(e){}
 }
}

let q=Promise.resolve();
onmessage=({data:m})=>{
 q=q.then(async()=>{
  try{
   if(m.open)await open(m.open);
   else if(m.run)await run(m.run);
  }catch(e){post({error:['fmt','codec','hdr','support','memory','lost','bad'].includes(e.message)?e.message:'other',detail:String(e)})}
 });
};
