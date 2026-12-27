// Keeps a copy of the site on the device, so it opens at once even when the connection
// is stuck (e.g. Safari reloading the page after coming back from the background).
const V='23',NAME='balereon-'+V;
const FILES=['./','app.js?v='+V,'conv/worker.js?v='+V,'conv/remux.js?v='+V,'conv/remux.wasm?v='+V,'fonts/fonts.css',
 'fonts/IBMPlexSansArabic-arabic-6fbb1d.woff2','fonts/IBMPlexSansArabic-arabic-d381fd.woff2','fonts/IBMPlexSansArabic-arabic-dbd757.woff2','fonts/IBMPlexSansArabic-latin-a2f8e3.woff2','fonts/IBMPlexSansArabic-latin-d6eeed.woff2','fonts/IBMPlexSansArabic-latin-eda814.woff2','fonts/Sora-latin-29535c.woff2'];
self.addEventListener('install',e=>{
 e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
 e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('balereon-')&&x!==NAME).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});
const saved=r=>caches.open(NAME).then(c=>c.match(r));
// The page itself: newest version from the network, or the saved copy if that takes over 1.5 s.
async function page(req){
 const copy=await saved('./');
 const net=fetch(req.url,{cache:'no-cache'}).then(r=>r.ok||!copy?r:copy);
 if(!copy)return net;
 return Promise.race([net.catch(()=>copy),new Promise(ok=>setTimeout(ok,1500,copy))]);
}
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url),home=new URL('./',self.location).pathname;
 if(r.method!=='GET'||u.origin!==self.location.origin)return;
 if(r.mode==='navigate'){if(u.pathname===home||u.pathname===home+'index.html')e.respondWith(page(r));return}
 e.respondWith(saved(r).then(c=>c||fetch(r)));
});
