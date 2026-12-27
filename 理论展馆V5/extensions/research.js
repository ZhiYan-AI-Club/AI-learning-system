(() => {
 const api=window.TheoryHall,$=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
 const evidence=[
 ['把解题分成几个环节，真的更容易找到困难吗？','有人没说出方法名，却已经把式子配方了。只按口述顺序记录，会把他归到“没识别”里。','请两人独立标记同一份过程，保留分歧。再比较自选方法和给定方法的平行题。',2,4],
 ['卷面上没写，能否断定没做？','如果学生口算完成了验算，或者题目已经把单位印在答题框里，原先的描述就要改。','先还原完整题干和作答条件，遮住得分，让复核者分别判断异解、缺步和信息不足。',1,3],
 ['多列几个维度就比历史成绩有用吗？','同一批题可能同时依赖识别和执行。若简单历史平均预测得同样好，复杂模型就需要给出别的理由。','在相同的未见题上比较简单基线、并列五维和分层解释。预测准也不等于原因解释对。',2,5],
 ['几次相似的错误真有共同原因吗？','这些题也许都恰好在试卷最后，漏写只是因为时间不够。','把题放在开头，不限时再试；保留一份正确反例。若现象消失，优先检查时间压力。',3,5],
 ['按模型挑练习，一定比自己挑好吗？','分析和纠错可能比省下来的时间还长。即使成绩变好，也可能只是练习量增加。','用相同的总时间比较两种方案，换新题并延迟复查，同时记录额外负担。',4,6],
 ['让 AI 少说一句就能更独立吗？','刚接触新概念的人可能更需要完整示范。撤得早只会让他反复碰壁。','比较不同提示强度下的用时、挫败感，以及撤去帮助后主动发现和修正问题的表现。',1,5]
 ];
 const names=['学习结构','过程观察','能力模型','问题定位','时间优化','自主成长'];
 const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className='v5-link';b.onclick=action;return b};
 const open=(selected,where,after='',doubt=false)=>{
   api.openPartner({selected,where:'V5 · '+where,after,before:''});
   if(doubt)requestAnimationFrame(()=>{$('#partnerDoubt').focus({preventScroll:true});$('#partnerDoubt').closest('section').scrollIntoView({block:'center',behavior:'instant'})});
 };
 const stateOf=el=>[...el.querySelectorAll('input[type=range],input[type=checkbox],button[aria-pressed=true],button[aria-selected=true],output')].filter(n=>n.getClientRects().length).map(n=>n.tagName==='INPUT'?((n.getAttribute('aria-label')||n.labels?.[0]?.innerText||n.id)+': '+(n.type==='checkbox'?n.checked:n.value)):n.innerText).join('；').slice(0,450);
 api.on('roomopen',({id})=>{
   const i=Number(id.slice(1))-1, [claim,against,how,a,b]=evidence[i];
   const target=$('#roomInner .room-hero');if(!target)return;
   const d=document.createElement('details');d.className='v5-challenge';d.innerHTML=`<summary>质疑一下：${claim}</summary><p><b>另一种解释：</b>${against}</p><p><b>怎么分辨：</b>${how}</p>`;
   d.append(button('我有反例 ↗',()=>open(claim,names[i],against,true)),button('问当前演示 ↗',()=>open(claim,names[i],stateOf($('#roomInner')))));
   const nav=document.createElement('div');nav.className='v5-research-links';nav.append(button('定义与出处 ↓',()=>$('#roomInner .folio').scrollIntoView({block:'start'})));
   [a,b].forEach(n=>nav.append(button(names[n-1]+' ↗',()=>api.openRoom('m'+n))));
   target.after(nav,d);
 });
 const grid=$('#v5-gaps'),source=document.createElement('div');source.innerHTML=window.THEORY_BOOK[12].html;
 const links=[3,3,2,3,4,5,5,6,6];
 source.querySelectorAll('tbody tr').forEach((row,i)=>{
  const [name,known,task]=[...row.cells].map(c=>c.textContent),n=links[i];
  const d=document.createElement('details');d.innerHTML=`<summary>${name}</summary><p>已经有：${known}</p><p>还不确定：${evidence[n-1][0]}</p><p>可以试试：${task}</p>`;
  d.append(button('去看'+names[n-1]+' ↗',()=>api.openRoom('m'+n)),document.createTextNode('　'),button('补充或反驳 ↗',()=>open(name,'研究缺口 '+(i+1),task,true)));grid.append(d);
 });
 function askVisible(){
   const room=api.getState().roomOpen,root=room?$('#roomInner'):$('#experience');
   const visible=[...root.querySelectorAll('h1,h2,h3,p,blockquote')].filter(el=>{const r=el.getBoundingClientRect();return r.height&&r.top>62&&r.top<innerHeight-32&&el.innerText.trim().length>8});
   const el=visible.find(e=>e.tagName==='P')||visible[0]||root.querySelector('h1,h2');
   const context=el.closest('[data-chapter]')||root;
   open(el.innerText.slice(0,320),room?$('#roomTitle').innerText:context.dataset.chapter||'当前页面',stateOf(context));
 }
 window.v5AskVisible=askVisible;
 document.addEventListener('click',e=>{const b=e.target.closest('[data-v5-question]');if(!b)return;
   if(b.closest('.v5-room-help'))return askVisible();
   const context=b.closest('#v5-board,.v5-report,.v5-transfer,.v5-case-grid,.v5-finale,.v5-intro,.v5-challenge')||b.parentElement;
   open((context.querySelector('h2,h3,label')?.innerText||b.textContent),b.closest('[data-chapter]')?.dataset.chapter||'理论讨论',[...context.querySelectorAll('p')].map(p=>p.innerText).join(' ').slice(0,320)+' '+stateOf(context),true);
 });
 const art=['M4 14L24 5L48 19L27 27ZM4 14L27 27L24 5M4 14H48','M12 2H41V28H12ZM17 9H35M17 15H30M17 21H25M32 21l4 3 9-10','M3 1V29H52M7 5C35 5 15 27 51 25M7 8C42 6 27 28 51 29','M4 4L25 16L4 28M4 16H50M42 10L50 16L42 22','M5 8H50M5 16H50M5 24H50M20 4V12M38 12V20M14 20V28','M5 26H16V18H28V10H42M32 3L44 10L37 19'];
 const doors=all('#atlas button');doors.forEach((b,i)=>b.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 54 32" aria-hidden="true"><path d="${art[i]}"/></svg>`));
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const obs=new IntersectionObserver(([e])=>{if(!e.isIntersecting)return;doors.forEach((b,i)=>{b.animate([{opacity:0,transform:`translate(${i%2?30:-30}px,55px) scale(.82)`},{opacity:1,transform:'none'}],{duration:850,delay:i*95,fill:'backwards',easing:'cubic-bezier(.18,.75,.22,1)'});b.querySelector('path').animate([{strokeDasharray:'200',strokeDashoffset:200},{strokeDasharray:'200',strokeDashoffset:0}],{duration:1500,delay:100*i,fill:'backwards'})});obs.disconnect()},{threshold:.15});obs.observe($('#atlas'));
 }
})();
(() => {
 const $=s=>document.querySelector(s), preview=$('#v5-preview'), note=$('#partnerDoubt');
 function refresh(){preview.querySelector('p').textContent=$('#partnerWhere').textContent+'\n「'+$('#partnerQuote').textContent+'」\n我的看法：'+(note.value.trim()||'还没有填写')+'\n仅在本机预览，未发送。'}
 preview.ontoggle=refresh;note.oninput=refresh;
 preview.querySelector('button').onclick=()=>{preview.open=false;note.focus()};
 preview.querySelector('button:last-child').onclick=()=>{preview.open=false;note.value='';refresh()};
 $('#saveDoubt').addEventListener('click',()=>preview.open=false);
 TheoryHall.on('partneropen',()=>preview.open=false);
 for(const b of document.querySelectorAll('[data-v5-mode]')){
   b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{
    $('#selectionCueBtn').click();queueMicrotask(()=>{const area=$('.ask-copy');area.open=true;area.querySelectorAll('div button')[Number(b.dataset.v5Mode)].click();area.scrollIntoView({block:'center',behavior:'instant'})});
   };
 }
})();
(() => {
 const api=window.TheoryHall;
 for(const [selector,title,reading] of [['[data-mx-au]','这次作答为什么会改变 A？','[data-mx-reading]'],['[data-mx-loop]','还有什么解释能说明这个困难？','[data-mx-verdict]'],['[data-mx-mirror]','这句反馈有什么证据？','[data-mx-mirror-quote]'],['#op-roles','AI 会不会把两次不同的错误混为一谈？','#op-role-copy'],['.v5-ratios','预期和实际收益能否直接比较？','.v5-aside']]){
  const area=document.querySelector(selector);if(!area)continue;
  const b=document.createElement('button');b.type='button';b.className='v5-link';b.textContent='问 AI 助理 · '+title;
  b.onclick=()=>{const state=[...area.querySelectorAll('input[type=range]')].map(e=>`${e.labels?.[0]?.textContent.trim()||e.id}：${e.value}`).join('；');api.openPartner({selected:title,before:'',where:area.closest('[data-chapter]')?.dataset.chapter||'模型演示',after:(area.querySelector(reading)?.textContent||area.innerText).trim().slice(0,380)+' '+state});requestAnimationFrame(()=>{const slot=document.querySelector('.ask-copy');slot.open=true;slot.querySelectorAll('div button')[selector==='[data-mx-au]'?6:2].click();slot.scrollIntoView({block:'center',behavior:'instant'})})};area.after(b);
 }
})();
