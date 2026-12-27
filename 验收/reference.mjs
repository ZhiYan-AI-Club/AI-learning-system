export default async({run,wait,click,shot})=>{
await run(`document.querySelector('#chain').scrollIntoView({block:'center',behavior:'instant'})`);await wait(150);console.log(await run(`document.getAnimations().map(a=>a.effect.getTiming().duration).slice(0,12)`));await wait(1050);
for(const selector of ['#chain .step:nth-child(3)','[data-au=u]','[data-au=a]']){
 const pos=await run(`(()=>{let e=document.querySelector('${selector}');if(!e)return null;e.scrollIntoView({block:'center',behavior:'instant'});let r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);if(!pos)continue;await wait(900);await click(...pos);await wait(140);console.log(await run(`[document.querySelector('#chainDetail b').textContent, document.querySelector('#auChart').getAttribute('class'),document.getAnimations().map(a=>a.effect.getTiming().duration).slice(0,8)]`));await wait(600)
}}
