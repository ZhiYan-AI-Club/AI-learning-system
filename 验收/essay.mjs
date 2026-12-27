import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
export default async({run,wait,shot,w})=>{
 const paras=readFileSync('理论展馆V5/写给第一次来的人.md','utf8').trim().split('\n\n').filter(s=>!s.startsWith('#'));
 assert.deepEqual(await run(`Array.from(document.querySelectorAll('main .essay-copy>p'),p=>p.textContent)`),paras);
 for(const [sel,tag] of [['#structure .mx-head .essay-copy','example'],['.mx-band-loop .essay-copy','explain'],['#agency .essay-copy','agency2'],['#limits .essay-copy','closing']]){
 await run(`document.querySelector('${sel}').scrollIntoView({block:'center',behavior:'instant'})`);await wait(1150);await shot(tag)}
 assert.equal(await run(`document.documentElement.scrollWidth`),w);console.log(paras.length,'paragraphs match, in order',w)
}
