import assert from 'node:assert/strict';
export default async({run,wait,shot,click,w})=>{
 const go=async s=>{await run(`document.querySelector('${s}').scrollIntoView({block:'center',behavior:'instant'})`);await wait(530)};
 const hit=async s=>{await go(s);await click(...await run(`(()=>{let b=document.querySelector('${s}').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`));await wait(400)};
 await hit('.op-pages button:first-child');assert.ok(await run(`document.querySelector('.op-note').innerText.includes('分母')`));await hit('#op-directions button:nth-child(6)');assert.ok(await run(`document.querySelector('#op-growth-title').innerText==='自主成长'`));await hit('#op-seats button:nth-child(14)');await shot('class');assert.ok(await run(`document.querySelector('#op-student').innerText==='阿远'`));
 for(const [k,t] of [0,.33,.61,.9].entries()){
 await run(`(()=>{let s=document.querySelector('#op-stream');scrollTo({top:s.getBoundingClientRect().top+scrollY-65+(s.offsetHeight-document.querySelector('.op-stage').offsetHeight)*${t},behavior:'instant'})})()`);await wait(1080);assert.equal(await run(`document.querySelector('.op-stage').dataset.phase`),String(k));if(k===3||k===1)await shot('stream'+k)}
 await hit('.op-ai>.op-modes button:last-child');await hit('#op-roles button:nth-child(4)');await shot('ai');assert.ok(await run(`document.querySelector('#op-query').textContent.includes('三次') && document.querySelector('#op-role-copy').textContent.includes('铃响')`));console.log('opening passed',w,await run('document.documentElement.scrollWidth'));
}
