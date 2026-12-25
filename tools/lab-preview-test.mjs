// Standalone smoke test for the offline build. Node 22+, a new temporary headless Chromium profile.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,realpath,mkdir} from 'node:fs/promises';
import {join,dirname,basename,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const url=pathToFileURL(join(base,'学习研究室','index.html')).href;
const output=join(base,'研究入口预览');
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
  await size(1440,1024);
  await call('Page.navigate',{url});
  await eventually(()=>run(`document.readyState==='complete'&&!!document.querySelector('#main h1')`),'offline landing page');
  await shot('01-首页');
  console.log('Home',await run(`({title:document.title,nav:document.querySelector('h1').innerText,cards:document.querySelectorAll('.feature').length})`));
  await click('.hero-ctas a');
  await eventually(()=>run(`!!document.querySelector('.reveal')`),'case navigation');
  assert.equal(await run(`document.querySelectorAll('.sheet').length`),2);
  const math=await run(`[...document.querySelectorAll('.math')].map(n=>n.innerText)`);
  assert.equal(math[0],math[1]);
  await click('[data-cond="0"]');
  await shot('02-揭开作答条件');
  for(const i of [1,2,0]){
    await click(`button[data-cond="${i}"]`);
    assert.deepEqual(await run(`Array.from(document.querySelectorAll('.math'),n=>n.innerText)`),math);
    assert.equal(await run(`document.querySelector('.chip[aria-pressed=true]').dataset.cond`),String(i));
  }
  const position=await run('scrollY');
  await click('.ask-box [data-partner=explain]');
  assert.equal(await run(`document.querySelector('#prompt').value`),'为什么不能判断？');
  assert.equal(await run(`document.querySelectorAll('.turn').length`),0);
  await click('[data-do=send]');
  await shot('03-研究伙伴');
  await click('[data-mode=challenge]');
  await click('[data-prompt="0"]');
  await click('[data-do=send]');
  assert.ok(await run(`document.querySelector('.turn:last-child .sample-reply p').innerText.includes('赶时间')`));
  await click('[data-copy="1"]');
  assert.equal(await run(`document.querySelector('#words').value`),'帮我找个反例');
  await fill('#words','如果只是最后一步看了提示呢？');
  await click('[data-do=suggest]');
  await click('[data-do=preview]');
  assert.equal(await run(`document.querySelector('#view-words').textContent`),'如果只是最后一步看了提示呢？');
  assert.ok(await run(`document.querySelector('#view-suggestion').textContent.includes('最后一步')`));
  await click('[data-do=edit]');
  await click('[data-do=unsuggest]');
  await click('[data-do=preview]');
  assert.equal(await run(`document.querySelector('#view-suggestion').parentElement.hidden`),true);
  await click('[data-do=confirm]');
  assert.ok(await run(`document.querySelector('.end-demo').innerText.includes('未发送')`));
  await click('.close-panel');
  assert.equal(await run('scrollY'),position);
  await click('.header-actions [data-partner=explain]');
  await click('.citation');
  assert.ok(await run(`document.querySelector('#sources').open`));
  await click('.header-actions [data-partner=explain]');
  await fill('#prompt','可以');
  await click('[data-do=send]');
  assert.ok(await run(`document.querySelector('.turn:last-child .sample-reply p').textContent.includes('没有收录')`));
  assert.ok(await run(`!document.querySelector('[data-do=confirm]')`));
  await click('.close-panel');
  await click('nav [data-page=topics]');
  assert.equal(await run(`document.querySelectorAll('.topic-row').length`),12);
  await click('[data-filter="1"]');
  assert.equal(await run(`document.querySelectorAll('.topic-row').length`),7);
  await fill('#topicSearch','R04');
  assert.equal(await run(`document.querySelectorAll('.topic-row').length`),1);
  await fill('#topicSearch','不存在的问题');
  await click('[data-reset]');
  assert.equal(await run(`document.querySelectorAll('.topic-row').length`),12);
  await size(390,844);
  for(let i=1;i<=12;i++){
    const id='R'+String(i).padStart(2,'0');
    await route('#'+id);
    assert.equal(await run(`document.querySelectorAll('.deep-reads details').length`),5,id);
    if(i!==2)await click('[data-extra]');
    await run(`document.querySelectorAll('.deep-reads details').forEach(e=>e.open=true)`);
    await widths(id);
    assert.ok(await run(`document.querySelectorAll('#sources .source').length>=2`),id);
    if(i===4){
      await click('.header-actions [data-partner=draft]');
      await click('[data-do=preview]');
      assert.ok(await run(`!!document.querySelector('#draftError').textContent`));
      const opinion='只是一句看法。<em>保留原话</em>';
      await fill('#words',opinion);
      await click('[data-do=preview]');
      assert.equal(await run(`document.querySelector('#view-words').textContent`),opinion);
      assert.equal(await run(`document.querySelector('#view-words').childElementCount`),0);
      await shot('06-手机意见预览');
      await click('[data-do=cancel]');
      assert.ok(await run(`!document.querySelector('dialog').open`));
      await click('.header-actions [data-partner=draft]');
      assert.equal(await run(`document.querySelector('#words').value`),opinion);
      await click('.close-panel');
    }
  }
  for (const w of [320,360,390,430,540,720,768,820,1024,1280,1440]){
    await size(w,w<=480?844:900);
    for(const to of ['home','topics','records','R02']) {
      await route('#'+to);
      await widths(to);
      if(w===390 && to==='home')await shot('04-手机首页');
      if(w===540 && to==='home')await shot('07-小平板首页');
      if(w===1280 && to==='topics')await shot('08-研究主题');
      if(w===390 && to==='R02'){
        await shot('05-手机对照');
        await click('.header-actions [data-partner=explain]');
        await widths('phone:partner');
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
        await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
        await tick();
        assert.ok(await run(`!document.querySelector('dialog').open`),'Escape closes panel');
      }
    }
  }
  assert.deepEqual(events.filter(e=>e.method==='Runtime.exceptionThrown'),[]);
  assert.deepEqual(events.filter(e=>e.method==='Log.entryAdded'&&e.params.entry.level==='error'),[]);
  assert.deepEqual(events.filter(e=>e.method==='Network.requestWillBeSent'&&/^https?:/.test(e.params.request.url)),[]);
  console.log('PASS: 12 topics, 3 conditions, 11 widths, offline Q&A, editing, preview, cancel, keyboard and no external requests.');
} finally {
  if(conn?.readyState===1){await send('Browser.close').catch(()=>{});conn.close()}
  if (!closed)await Promise.race([exited,wait(1600)]);
  if (!closed){browser.kill();await exited}
  const real=await realpath(profile);
  if(real===profile && dirname(real)===work && /^\.lab-chrome-[\da-z]{6}$/i.test(basename(real))){
    await rm(real,{force:true,recursive:true,maxRetries:4,retryDelay:200});
  }
}
