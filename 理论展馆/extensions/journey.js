(() => {
  const root=document.querySelector('#journey');
  const steps=[...root.querySelectorAll('li button')];
  const story=root.querySelector('.jnStory');
  const [prev,next]=root.querySelectorAll('.jnControls button');
  const examples=[
    [story.querySelector('h3').textContent,story.querySelector('p').textContent],
    ['一页你早忘了的作业。','上个月那道函数题，你第一行就写了“分母不能为零”。老师很难替全班每个人翻旧卷子，AI 却有机会把这两页找出来，让你自己核对。'],
    ['同桌练计算，你练什么？','同桌漏乘了一项。你算得没错，只是没有验根。过去你们都要再做一页计算，现在你想换个练法。'],
    ['“我好像只在求定义域时才想得起来。”','你决定把不同章节的题混在一起，先不算答案，只标出哪些值不能取。这样就能试试自己的猜想。'],
    ['同样二十分钟，哪一种练法更值？','多算十道，还是挑三道练判断？如果一周后换道新题，你能独立发现限制，这二十分钟就帮你解决了原来的困难。'],
    ['一周后，你改了自己的计划。','这次没人提醒，你也记得验根了。倒是去分母时漏乘了一项。你翻出草稿，决定接下来专门查一查这一步。'],
    ['以后遇到别的问题呢？','写作文时，你也可以对照两份旧稿，找出哪种写法更能说服人，再请同学试读。能自己定目标、找帮助、试办法、根据结果改主意，这份本事能带去更远的地方。']
  ];
  let current=0;
  function show(i){
    if(i<0||i>=steps.length)return;
    current=i;
    root.style.setProperty('--progress',i/6);
    root.style.setProperty('--angle',(-66+i*16)+'deg');
    root.dataset.stage=i===0?'start':i<3?'compare':i<5?'choose':'own';
    steps.forEach((b,n)=>{b.setAttribute('aria-pressed',String(n===i));b.classList.toggle('passed',n<i)});
    root.querySelector('output').textContent=`0${i+1} / 07`;
    story.querySelector('h3').textContent=examples[i][0];story.querySelector('p').textContent=examples[i][1];
    prev.disabled=!i;next.textContent=i===6?'为什么学习 ↓':'下一步 →';
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)story.animate([{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:340,easing:'ease-out'});
  }
  steps.forEach((b,i)=>b.onclick=()=>{show(i);const panel=root.querySelector('.journey-example');if(panel.getBoundingClientRect().bottom>innerHeight && innerWidth<850)panel.scrollIntoView({block:'nearest'})});
  prev.onclick=()=>show(current-1);next.onclick=()=>{if(current===6)location.hash='why';else show(current+1)};
  show(0);
  const observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){root.classList.add('arrived');observer.disconnect()}});
  observer.observe(root);
})();
