// Photographs 32 people from the Crayon Humans editor for crowd.py: `node crowd.cjs <out> [person,...]`.
// Needs Playwright and the editor of https://github.com/hyp3rclaw/crayon-humans on port 8090. Cells already on disk are kept.
// People, clothes and moves: Made with Crayon Humans by Crayon, CC BY 4.0.
const fs = require('fs');
const { chromium } = require('playwright');
// person, move, second of the move, top, trousers
const C = [
  ["Survivor-male", "sitting-idle", 1, "tee", "jeans"],
  ["Agent-male", "rb-m-sit-chair-idle-relaxed-01", 5, "shirt", "chinos"],
  ["Survivor-female", "rb-f-sit-chair-idle-neutral-01", 4, "boxy", "slim"],
  ["Agent-female", "rb-f-sit-chair-idle-relaxed-01", 9, "rollneck", "wide"],
  ["Mechanic-male", "sitting-talking", 1.5, "hoodie", "cargos"],
  ["Athlete-male", "rb-m-sit-chair-idle-neutral-01", 12, "sweatshirt", "joggers"],
  ["Athlete-female", "rb-f-sit-chair-idle-neutral-01", 20, "hoodie", "jeans"],
  ["Mechanic-female", "rb-f-sit-chair-idle-relaxed-01", 25, "shirt", "baggy"],
  ["Agent-male", "cm-b-look-through-binoculars", 1.8, "shirt", "pleated"],
  ["Survivor-male", "idle-foldarms", 2, "jumper", "jeans"],
  ["Agent-female", "idle-calm-woman", 4, "resort", "chinos"],
  ["Mechanic-male", "rb-m-claphands-01", 2, "longsleeve", "jeans"],
  ["Survivor-female", "rb-f-claphands-01", 3, "tee", "jeans"],
  ["Athlete-female", "rb-f-cell-phone-textmessage", 6, "sweatshirt", "slim"],
  ["Athlete-male", "idle-calm", 3, "tee", "chinos"],
  ["Mechanic-female", "idle-long-wait", 1.5, "boxy", "skirt"],
  ["Survivor-male", "cheer-two-arms", 0.9, "hoodie", "jeans"],
  ["Agent-male", "rb-m-cheer-05", 2, "shirt", "chinos"],
  ["Mechanic-male", "rb-m-cheer-03", 2, "tee", "cargos"],
  ["Athlete-male", "rb-m-cheer-01", 5, "sweatshirt", "jeans"],
  ["Survivor-male", "rb-m-cheer-01", 12, "longsleeve", "chinos"],
  ["Agent-male", "rb-m-cheer-02", 6, "jumper", "jeans"],
  ["Athlete-male", "rb-m-cheer-04", 3, "tee", "shorts"],
  ["Mechanic-male", "cheer-one-arms", 1, "shirt", "jeans"],
  ["Survivor-female", "rb-f-cheer-01", 4, "longsleeve", "jeans"],
  ["Agent-female", "rb-f-cheer-01", 9, "shirt", "slim"],
  ["Athlete-female", "rb-f-cheer-03", 1.5, "tee", "jeans"],
  ["Mechanic-female", "rb-f-cheer-04", 3, "hoodie", "jeans"],
  ["Survivor-female", "rb-f-cheer-05", 3, "jumper", "skirt"],
  ["Agent-female", "rb-f-cheer-05", 5, "tee", "wide"],
  ["Athlete-male", "victory-fist-pump", 1.2, "longsleeve", "jeans"],
  ["Mechanic-male", "rb-m-wave-02", 3, "tee", "jeans"],
];
const OUT = process.argv[2];
const who = (process.argv[3] ?? 'male,female').split(',');
const todo=C.map((c,i)=>[i,...c]).filter(c=>who.some(w=>c[1].endsWith(w))&&!fs.existsSync(`${OUT}/${c[0]}_m.png`)).sort((a,b)=>a[1]<b[1]?-1:1);
const run = async (f) => {const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({bypassCSP:true,viewport:{width:360,height:300}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:8090');await p.waitForFunction('window.builder',null,{timeout:60000,polling:300});await p.evaluate(()=>builder.ready());
try{await f(p)}catch(e){console.log('FAIL',e.message)}await b.close()};

run(async p=>{
await p.evaluate(()=>{const R=__app.R,r=R.render.bind(R);window.S=null;R.render=(s,c)=>{let n=0;s.traverse(o=>{if(o.isSkinnedMesh)n++});if(n>4)window.S=s;r(s,c)};window.R0=r;});
for(const [i,person,move,t,top,bottom] of todo){const T0=Date.now();
 const o=await p.evaluate(async([person,move,t,top,bottom])=>{const notes=[];const d=async x=>{const r=await builder.do(x);if(r?.notes?.length)notes.push(x+':'+r.notes)};
  if(window.P!==person){await d('person:'+person);window.P=person}
  await d('top:'+top);await d('bottom:'+bottom);const fr=async n=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r))};await d('move:'+move);await fr(3);await CrayonMoves.stop(t);await new Promise(r=>setTimeout(r,900));await fr(4);__app.draw?.();
  const T=__app.THREE,R=__app.R,W=384,H=768;let pel;S.traverse(o=>{if(o.isBone&&o.name==='pelvis')pel??=o});S.updateMatrixWorld(true);const c=new T.Vector3().setFromMatrixPosition(pel.matrixWorld);
  const cam=new T.OrthographicCamera(-.5,.5,2,0,.1,20);cam.position.set(c.x,0,c.z+6);cam.rotation.set(0,0,0);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();
  const rt=new T.WebGLRenderTarget(W,H,{type:T.HalfFloatType,samples:4});const hid=[],cl=[];
  S.traverse(o=>{if(!o.isMesh||!o.visible)return;const n=[].concat(o.material).map(m=>m.customProgramCacheKey()).join();if(o.name==='backdrop'||(!o.isSkinnedMesh&&!/simcloth/.test(n)&&!/Beard|Strands/.test(o.name))){hid.push(o);o.visible=false}else cl.push([o,n,o.material])});
  const read=()=>{const a=new Uint16Array(W*H*4);R.readRenderTargetPixels(rt,0,0,W,H,a);return Array.from(a)};
  const cc=new T.Color();R.getClearColor(cc);const ca=R.getClearAlpha(),bg=S.background;S.background=null;R.setClearColor(0,0);R.setRenderTarget(rt);R.clear();R0(S,cam);const beauty=read();
  const mk=h=>new T.MeshBasicMaterial({color:h,side:2,toneMapped:false,fog:false});
  const cloth=cl.filter(([o,n])=>/simcloth|cloth/.test(n)).map(x=>{const b=new T.Box3().setFromObject(x[0]);return [x,(b.min.y+b.max.y)/2]}).sort((a,b)=>b[1]-a[1]);
  const info=cl.map(([o,n])=>n.slice(0,20)+':'+o.geometry.index?.count);
  for(const [o,n,m] of cl){const k=cloth.findIndex(x=>x[0][0]===o);if(o.name==='Strands'||o.name==='Beard'){o.visible=false;continue}
   const h=k===0?0xff0000:k>0?0x00ff00:/skin|eye|cornea/.test(n)?0x0000ff:0x000000;o.material=Array.isArray(m)?m.map(()=>mk(h)):mk(h)}
  R.clear();R0(S,cam);const mask=read();
  for(const [o,n,m] of cl){o.material=m;o.visible=true}for(const o of hid)o.visible=true;S.background=bg;R.setRenderTarget(null);R.setClearColor(cc,ca);rt.dispose();
  const f=T.DataUtils.fromHalfFloat;const enc=(a,g)=>{const k=document.createElement('canvas');k.width=W;k.height=H;const x=k.getContext('2d'),d=x.createImageData(W,H);for(let y=0;y<H;y++)for(let i=0;i<W;i++){const s=((H-1-y)*W+i)*4,q=(y*W+i)*4,al=f(a[s+3]);for(let j=0;j<3;j++)d.data[q+j]=255*Math.min(1,Math.max(0,f(a[s+j])/(al||1)))**g;d.data[q+3]=255*Math.min(1,al)}x.putImageData(d,0,0);return k.toDataURL('image/png')};
  return {b:enc(beauty,1/2.2),m:enc(mask,1),notes,n:cloth.length,info}},[person,move,t,top,bottom]);
 for(const k of 'bm')fs.writeFileSync(`${OUT}/${i}_${k}.png`,Buffer.from(o[k].split(',')[1],'base64'));console.log(i,person,move,o.n,o.notes.join(';').slice(0,200),Date.now()-T0)}
})
