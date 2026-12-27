import assert from 'node:assert/strict';
export default async({run,wait,shot,click,call,w})=>{
 const check=async expr=>assert.ok(await run(expr),expr);
 const go=async sel=>{await run(`document.querySelector('${sel}').scrollIntoView({block:'center',behavior:'instant'})`);await wait(700)};
 const hit=async sel=>{await go(sel);const pos=await run(`(()=>{let el=document.querySelector('${sel}'),r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);await click(...pos);await wait(340)};
 await check('document.documentElement.classList.contains("is-ready")');
 console.log('viewport',await run(`[...document.querySelectorAll('main>section')].map(x=>[x.id,x.scrollWidth-innerWidth])`));
 await hit('#v5-evidence button:nth-child(2)');await check('document.querySelector("#v5-reason").innerText.includes("一提醒")');await shot('bridge');
 await hit('#v5-evidence button:nth-child(4)');await check('document.querySelector("#v5-reason").innerText.includes("撤回")');
 await hit('[data-pick="2"]');await hit('#v5-board button:nth-child(2)');
 await check(`document.querySelector('#v5-scenario').innerText.includes('竞赛')`);await run(`(()=>{let a=document.querySelector('#v5-allocation input');a.value=60;a.dispatchEvent(new Event('input'))})()`);await check(`[...document.querySelectorAll('#v5-allocation input')].reduce((s,x)=>s+Number(x.value),0)===60`);
 await hit('#ledgerToggle');await check('ledgerToggle.ariaPressed==="true"');
 await go('#v5-week');await run(`document.querySelector('#v5-week').value=4;document.querySelector('#v5-week').dispatchEvent(new Event('input'))`);await wait(900);await check(`document.querySelectorAll('#v5-tasks .mine').length===4`);await shot('agency');
 await go('#atlas');await wait(900);await shot('atlas');
 for(let i=1;i<=6;i++){await hit('#atlas .m'+i);await check(`TheoryHall.getState().currentRoom==='m${i}'&& !!document.querySelector('#roomInner .v5-challenge')`);console.log(i,await run('roomScroll.scrollWidth-roomScroll.clientWidth'));if(i===3){await hit('#roomInner .v5-challenge summary');await hit('#roomInner .v5-challenge button');await check('TheoryHall.getState().partnerOpen');await run(`partnerDoubt.value='验收用的本机反例'`);await hit('#saveDoubt');await check('TheoryHall.getState().notes===1');await hit('#partnerNotesTab');await hit('#notesList .v5-link');await run(`document.querySelector('#notesList textarea').value='修改后的反例'`);await hit('#notesList .v5-link');await check(`notesList.innerText.includes('修改后的反例')`);await hit('[data-delete-note]');await check('TheoryHall.getState().notes===0');await hit('#partnerClose');}
 await run('TheoryHall.closeRoom()');await wait(550)}
 await hit('#v5-outcomes button:nth-child(5)');await check(`document.querySelector('#v5-outcome').innerText.includes('撤回')`);
 await check(`document.querySelectorAll('#v5-gaps details').length===9`);await hit('#v5-gaps details summary');await hit('#v5-gaps details button:last-child');await check('TheoryHall.getState().partnerOpen');await hit('#partnerClose');
 await go('#limits h2');await shot('limit');await hit('#partnerOpen');await check('TheoryHall.getState().partnerOpen&&partnerQuote.innerText.length>0');await hit('#partnerClose');
 await check('document.documentElement.scrollWidth<=innerWidth');console.log('V5 pass');
}
