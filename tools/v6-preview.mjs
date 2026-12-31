// Standalone smoke test for the offline build. Node 22+, a new temporary headless Chromium profile.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,realpath,mkdir} from 'node:fs/promises';
import {join,dirname,basename,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const url=pathToFileURL(join(base,'理论展馆V6','index.html')).href;
const output=join(base,'..','展馆V6预览');
const work=await realpath(base);
const profile=await mkdtemp(join(work,'.lab-chrome-'));
const browser=spawn(process.argv[2]||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',[
  '--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
  `--user-data-dir=${profile}`, '--no-first-run','--no-default-browser-check', '--disable-background-networking',
  '--disable-extensions','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter',
  '--disable-features=Translate,MediaRouter','--hide-scrollbars','--force-color-profile=srgb','about:blank'
],{stdio:'inherit',windowsHide:true});
let procError=null,closed=false,conn,seq=0;
const exited=new Promise(r=>{
  browser.once('error',err=>{procError=err;closed=true;r()});
  browser.once('exit',(code)=>{closed=true;r(code)});
});
const events=[],pending=new Map();
function send(method,params={},sessionId){
  return new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{ pending.delete(id);reject(new Error('timed out '+method)) },12000);
    pending.set(id,result=>{
      clearTimeout(timer);
      if(result.error)reject(new Error(JSON.stringify(result.error)));else resolve(result.result);
    });
    conn.send(JSON.stringify({method,params,id,sessionId}));
  });
}
async function eventually(fn,msg){
  const end=Date.now()+15000;
  while(Date.now()<end){
    if(closed) throw procError||new Error('Headless browser exited early: '+browser.exitCode);
    if(await fn()) return;
    await wait(65);
  }
  throw new Error('Timeout: '+msg);
}
try{
  await mkdir(output,{recursive:true});
  let portInfo;
  await eventually(async()=>{
    try {portInfo=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);return portInfo.length===2}
    catch(e){ if(e.code!=='ENOENT') throw e;return false }
  },'headless test browser startup');
  conn=new WebSocket(`ws://127.0.0.1:${portInfo[0]}${portInfo[1]}`);
  await once(conn,'open');
  conn.onmessage=({data})=>{
    const m=JSON.parse(data);
    if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}
    else if(m.method==='Runtime.exceptionThrown'||m.method==='Log.entryAdded'||m.method==='Network.requestWillBeSent'){
      events.push(m);
      if(m.method!=='Network.requestWillBeSent')console.log(m.method,JSON.stringify(m.params).slice(0,600));
    }
  };
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const call=(method,p)=>send(method,p,sessionId);
  for(const d of ['Page','Runtime','Network','Log'])await call(d+'.enable');
  await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  const run=async expression=>{
    const data=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(data.exceptionDetails)throw Error((data.exceptionDetails.exception?.description||data.exceptionDetails.text)+' '+expression);
    return data.result.value;
  };
  const tick=()=>run('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))');
  async function size(width,height){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=480});
    await tick();
  }
  const click=async selector=>{await run(`document.querySelector(${JSON.stringify(selector)}).click()`);await tick()};
  const fill=async (selector,s)=>{await run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(s)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);await tick()};
  const route=async hash=>{
    await run(`location.hash=${JSON.stringify(hash)}`);
    await tick();
  };
  const shot=async name=>{
    await run('Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))).then(()=>true)');
    await tick();
    const {data}=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
    await writeFile(join(output,name+'.png'),Buffer.from(data,'base64'));
  };
  const widths=async tag=>{
    const report=await run(`(()=>{
      const root=document.documentElement;
      const over=[...document.querySelectorAll('#site *, dialog[open] *')].filter(n=>n.clientWidth>0 && n.scrollWidth>n.clientWidth+2&&!n.matches('select,option,.sr,.skip,.feature,.sheet,.marked,svg,*:is(svg *)')).map(n=>[n.tagName,n.className,n.clientWidth,n.scrollWidth]).slice(0,10);
      const hero=document.querySelector('.hero-art');
      const overlap=hero&&[...document.querySelectorAll('.lead-copy h1,.lead-copy p,.hero-ctas a')].some(n=>{
        const r=document.createRange();r.selectNodeContents(n);
        const art=hero.getBoundingClientRect();
        return [...r.getClientRects()].some(t=>t.width>0 && t.right>art.left+1 && t.left<art.right-1 && t.bottom>art.top+1 && t.top<art.bottom-1);
      });
      return {w:root.clientWidth,scroll:root.scrollWidth,over,overlap};
    })()`);
    if(report.over.length||report.scroll>report.w||report.overlap)console.log(tag,report);
    assert.ok(report.scroll<=report.w+1,'horizontal overflow: '+tag);
    assert.ok(!report.overlap,'hero illustration overlaps text');
  };
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await size(1280,800);await call('Page.navigate',{url});
  await eventually(()=>run(`document.readyState==='complete'&&!!document.querySelector('#verdict6')`),'V6');
  for (const w of [1280,390,768,320]) {
    await size(w,w===1280?800:844);
    await run(`scrollTo(0,0)`);await tick();
    const r=await run(`({w:innerWidth,sw:document.documentElement.scrollWidth})`); console.log(r);assert.ok(r.sw<=w+1);
    if(w===320||w===768)continue;
    await shot(w+'-home');
    await click('.lin-steps button:last-child');await click('.trial6 button:last-of-type');
    assert.ok(await run(`document.querySelector('#op-role-copy').textContent.includes('撤回')`));
    assert.equal(await run(`getComputedStyle(document.querySelector('#agency .essay-copy p')).color`),'rgb(32, 61, 51)');
    assert.ok(await run(`document.querySelector('#verdict6').textContent.includes('代入')`));
    await click('[data-pick="2"]');await click('#v5-budget .v5-scenarios button:last-child');
    await run(`(()=>{const s=document.querySelector('#v5-allocation input');s.value=45;s.dispatchEvent(new Event('input'));})()`);
    assert.equal(await run(`[...document.querySelectorAll('#v5-allocation input')].reduce((a,b)=>a+Number(b.value),0)`),60);
    await click('#v5-outcomes button:last-child');
    for(const [name,sel] of [['gap','.fork6'],['agency','.silence6'],['atlas','#atlas'],['desk','#v5-board'],['ai','.lin-steps'],['model','#structure']]){
      await run(`document.querySelector('${sel}').scrollIntoView({block:'center',behavior:'instant'})`);await tick();await shot(w+'-'+name);
    }
    await click('#atlas .m3');await eventually(()=>run(`!!window.TheoryHall.getState().roomOpen`),'room');await run('window.TheoryHall.closeRoom()');await tick();
  }
  assert.deepEqual(events.filter(e=>e.method==='Runtime.exceptionThrown'),[]);
  assert.deepEqual(events.filter(e=>e.method==='Log.entryAdded'&&e.params.entry.level==='error'),[]);
  assert.deepEqual(events.filter(e=>e.method==='Network.requestWillBeSent'&&/^https?:/.test(e.params.request.url)),[]);
  console.log('PASS V6');
} finally {
  if(conn?.readyState===1){await send('Browser.close').catch(()=>{});conn.close()}
  if (!closed)await Promise.race([exited,wait(1600)]);
  if (!closed){browser.kill();await exited}
  const real=await realpath(profile);
  if(real===profile && dirname(real)===work && /^\.lab-chrome-[\da-z]{6}$/i.test(basename(real))){
    await rm(real,{force:true,recursive:true,maxRetries:4,retryDelay:200});
  }
}
