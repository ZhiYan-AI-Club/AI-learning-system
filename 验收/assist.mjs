import assert from 'node:assert/strict';
export default async({run,wait,call,click,shot})=>{
 const pos=async sel=>await run(`(()=>{const b=document.querySelector('${sel}').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
 await run(`document.querySelector('#bridge .v5-intro p:last-child').scrollIntoView({block:'center',behavior:'instant'})`);await wait(1200);
 const [x,y]=await run(`(()=>{let el=document.querySelector('#bridge .v5-intro p:last-child');const r=document.createRange();r.selectNodeContents(el);let b=r.getClientRects()[0];return [b.x+2,b.y+b.height/2]})()`);
 for(let [type,p] of [['mousePressed',x],['mouseMoved',x+166],['mouseReleased',x+166]])await call('Input.dispatchMouseEvent',{type,x:p,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});await wait(600);await shot('selection');
 assert.ok(await run(`!selectionCue.hidden`));await click(...await pos('[data-v5-mode="2"]'));await wait(800);await shot('assistant');assert.ok(await run(`TheoryHall.getState().partnerOpen && document.querySelector('.ask-copy').open && document.querySelector('.ask-copy textarea').value.includes('最强的反例')`));
 await run(`partnerDoubt.value='不一定是这个原因';document.querySelector('#v5-preview').open=true`);await wait(200);assert.ok(await run(`document.querySelector('#v5-preview p').textContent.includes('不一定是这个原因')`));await run(`document.querySelector('#v5-preview button:last-child').click()`);assert.ok(await run(`partnerDoubt.value===''&&TheoryHall.getState().notes===0`));console.log('selection, counterexample, preview and cancellation verified')}
