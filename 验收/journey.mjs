export default async({run,click,wait,shot,w})=>{
const hit=async sel=>{const pt=await run(`(()=>{const el=document.querySelector('${sel}');let r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);await click(...pt)};
await hit('.hero-actions a');await wait(1800);await shot('route');
await run(`document.querySelector('.journey-example').scrollIntoView({block:'center',behavior:'instant'})`);await wait(320);
for(let i=2;i<=7;i++){await hit('.jnControls button:last-child');await wait(400);if(!await run(`document.querySelector('.journey-track li:nth-child(${i}) button').ariaPressed==='true'`))throw Error('step '+i);if(i===3||i===7){await wait(700);await shot('step'+i)}}
console.log(await run(`[document.documentElement.scrollWidth,document.querySelector('.jnStory').innerText]`));await hit('.jnControls button:last-child');await wait(1100);console.log(await run('location.hash'))}
