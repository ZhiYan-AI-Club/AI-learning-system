(() => {
  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const text = (s,value) => $(s).textContent = value;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function buttons(selector, render, initial=0) {
    const list = all(selector);
    function select(index) {
      list.forEach((button,i) => button.setAttribute('aria-pressed', String(index===i)));
      render(index);
    }
    list.forEach((button,i) => button.addEventListener('click', () => select(i)));
    select(initial);
    return select;
  }
  function add(parent, name) {
    const el = document.createElement('button');
    el.type = 'button'; el.textContent = name; $(parent).append(el);
  }
  function reveal(el) {
    if (!reduce.matches && el.animate) el.animate([{opacity:.4,translate:'0 8px'},{opacity:1,translate:'0 0'}],{duration:320});
  }
  buttons('.lin-dates button',i => all('.lin-sheet').forEach((page,j) => {
    page.hidden = j!==i;
    if(i===j) reveal(page);
  }),1);
  const examples = [
    ['知道为什么','你能解释为什么分母不能为零，也知道去分母后得到的数可能不是原方程的解。','同桌弄懂了两个近义词在语气上的区别。'],
    ['合上书也能做','这回没有例题放在旁边，你自己解完方程，代回去排除了增根。','同桌不照着范文，也能把一件事写清楚。'],
    ['换个地方还会用','做行程题时，算出两个答案。你想到还要看看哪个时间符合实际。','同桌把课文里学到的转折用在了演讲稿里。'],
    ['不只偶尔做对','以前一计时就容易漏。最近几次同样限时、难度相近的练习，你每次都留出了检查的时间。','同桌连写几封信，动词时态都用得很稳。'],
    ['说得清哪里没把握','“提醒我验根，我就会。几种题混在一起时，我不确定自己能不能想起来。”','同桌发现，能认出来的词，未必能用在自己的句子里。'],
    ['自己安排下一步','你想了个办法：隔两天把不同章节的题混起来做，再看哪些步骤还要靠提示。','同桌决定先写信再查词典，把没能想起来的词留到下次用。'],
    ['看得见的成果','几次难度相近的测验里，你因为遗漏条件丢的分少了，总分也提高了。','同桌收到了回信。对方读懂了邀请，还约好了见面的时间。']
  ];
  TheoryHallLogic.GROWTH_DIRECTIONS.forEach(g => add('#op-directions',g.name));
  buttons('#op-directions button', i => {
    text('#op-count',`成长的七个方向　/　0${i+1}`);
    ['#op-growth-title','#op-growth-copy','#op-growth-more'].forEach((s,j) => text(s,examples[i][j]));
    reveal($('.lin-growth article'));
  });
  const classmates = [
    ['小宁','“方法我会，就是右边忘了乘。”','先在等号两边逐项做标记，看看还会不会漏乘。'],
    ['阿远','“我能背出公式，可这道题该用哪一个？”','拿两道看起来很像的题，先只说选哪种方法、为什么。'],
    ['小禾','“分开我都会。把函数和方程放在一起，我就乱了。”','试着把函数的限制写在方程旁边，看看两处怎样接上。'],
    ['方方','“分母为什么不能是零？”','先试试找一个数，乘以零能得到三吗？'],
    ['安安','“十道题我都会，还能试点新的么？”','给自己出一道去分母后有答案、代回原式却不成立的题。']
  ];
  for (let i=0;i<40;i++) {
    const j=[2,13,17,27,38].indexOf(i);
    if(j>=0) add('#op-seats',classmates[j][0]);
    else $('#op-seats').append(document.createElement('i'));
  }
  buttons('#op-seats button',i => {
    ['#op-student','#op-confession','#op-class-idea'].forEach((s,j) => text(s,classmates[i][j]));
    reveal($('.lin-class article'));
  });
  const files=$('#op-files'), scenes=all('.lin-scenes > div');
  for (let i=0;i<40;i++) {
    const page=document.createElement('span');
    page.textContent=['11 / 21\n小测　×','09 / 12\n函数　✓','10 / 18\n订正'][i] || `${i+1}`;
    page.style.setProperty('--r',`${(i*31)%23-11}deg`);
    page.style.setProperty('--x',`${(i%8+.5)*12.5}%`);
    page.style.setProperty('--y',`${(Math.floor(i/8)+.5)*20}%`);
    files.append(page);
  }
  let pending=false;
  function frame() {
    pending=false;
    const current=scenes.filter(scene => scene.getBoundingClientRect().top<innerHeight*.57).length;
    const visible=String(Math.max(0,current-1));
    if(files.dataset.scene!==visible) files.dataset.scene=visible;
  }
  function queueFrame() {
    if(!pending) {pending=true; requestAnimationFrame(frame);}
  }
  addEventListener('scroll',queueFrame,{passive:true});
  addEventListener('resize',queueFrame); frame();
  buttons('.lin-modes button',i=>{
    text('#op-query',i?'“把我给你的三页放在一起，哪里一样？哪里不一样？”':'“这道方程怎么解？”');
    text('#op-reply',i?'AI：三页都涉及分母不能为零。九月你写对了，十一月却留下了不成立的答案。做对的那次，有人提醒过你吗？':'AI：原式要求 x ≠ 2。去分母得 x = 2，它不符合原式的要求，所以方程无解。');
    reveal($('.lin-chat'));
  });
  const readings=[
    ['','','没写验根','十一月的答卷写到 x = 2 就结束了。我没看到验根的步骤。只凭卷面，还不知道你当时想了什么。','找回另外两页'],
    ['课堂笔记','错题本','数学小测','按“分母不能为零”找，九月的函数笔记也在其中。它上面是一个对勾，只翻错题本就会错过。','把三次作答并排放'],
    ['排除了 2','验过了','留下了 2','九月排除了 2；十月订正时把 5 代了回去；十一月却把 2 留作答案。同一个限制，三次处理不同。','看看有哪些可能'],
    ['独立完成？','订正时','为何漏掉？','一种猜测：九月你已经能独立发现限制，这次可能只因时间紧才漏了。也可能之前有人提醒，换到方程里你没想起要检查。九月那个对勾是怎么来的？','补充：九月老师提醒过我'],
    ['老师提醒过','订正时','仍需追问','你：“九月老师先说了，看分母。” AI：“那我撤回‘九月已能独立发现限制’的判断。能确认的是，你在提醒后做对了。十一月为什么漏掉，还得听你说。要不要试一道没有提示的新题？”','从卷面重新看']
  ];
  const next=$('.lin-next'); let active=0;
  const step=buttons('.lin-steps button',i=>{
    active=i; $('.lin-proof').dataset.step=i;
    all('.lin-proof > div').forEach((page,j)=>{
      page.setAttribute('aria-hidden',String(i===0 && j!==2));
      page.querySelector('em').textContent=readings[i][j];
    });
    text('#op-role-copy',readings[i][3]); next.textContent=readings[i][4]+'　→';
    reveal($('#op-role-copy'));
  });
  next.addEventListener('click',()=>step((active+1)%readings.length));
})();
