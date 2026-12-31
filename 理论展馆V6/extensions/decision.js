(() => {
  const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)], put=(id,t)=>$(id).textContent=t;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  function swap(el){if(!reduce.matches)el.animate([{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:330,easing:'ease-out'})}
  function group(sel,fn,initial=0){const bs=all(sel+' button');function choose(i){bs.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));fn(i,bs[i])}bs.forEach((b,i)=>b.onclick=()=>choose(i));if(initial>=0)choose(initial);return choose}
  const evidence=[
    ['你当时是怎么检查答案的？','卷面没有写出检查过程。你可能没想到验根，也可能在草稿上代错了数，或是铃响了没来得及。','先找出草稿。若还不清楚，拿一道类似的新题独立试试。'],
    ['换个题型，你还会想到验根吗？','一提醒就做对，说明这次在帮助下能完成。也许困难在于何时想到用这个方法，也可能只是提醒让你多看了一眼。','可以先花五分钟试一组不标明题型的题。若每次都能自己想到，就该换个解释。'],
    ['你能指出代入时哪一行变了吗？','你已经主动验根了，反复提醒“记得检查”可能帮不上忙。现在更值得看的是执行这一步时发生了什么。','把负号和括号保留下来，逐行对照原式。再换一题，看看同样的错误还出现吗？'],
    ['提示出现之前，你已经做到了哪一步？','撤回“你独立想到了验根”的判断。提示前的步骤仍然可以核对，后面的步骤不能证明你一定会或一定不会。','先不据此排训练计划。另找一道不带提示的题，确认你能独立完成哪些步骤。']
  ];
  group('#v5-evidence',i=>{['#v5-ask','#v5-reason','#v5-advice'].forEach((s,n)=>put(s,evidence[i][n]));swap($('.v5-report'))});
  const scenarios=[
    ['明天考基础题',[10,30,20],'先把会做的题做稳？','如果错误总出在取值范围，单练计算未必能解决。','明天看同类失误有没有减少，再看用时。'],
    ['下周要参加竞赛',[35,10,15],'给难题一次完整的尝试。','目标换了，值得花时间摸索新方法。也别忘了给复盘留一点时间。','换一道结构相近的题，试试能否找到入口。'],
    ['几个基础步骤还没掌握',[5,40,15],'先找出第一个不会的步骤。','只练有困难的那一步，比重复抄一整页解析更容易查出原因。','稍后合上例题，独立完成那一步。'],
    ['不同章节反复漏掉同一条件',[10,10,40],'翻出做对和做错的各两题。','先看什么时候会想到这个条件；如果只是某次赶时间，别把它当成长期问题。','换到另一章，在没有提示时再试。'],
    ['完整攻克难题需要几周',[15,20,25],'今天只试着找到一种思路。','长期挑战可以分段完成。若近期目标更紧迫，也可以暂缓。','一周后再看有多少步骤能自己接着走。'],
    ['手头的记录互相矛盾',[15,15,30],'先留五分钟，弄清你到底卡在哪。','给出方法后能做完吗？先试一次，再决定余下时间。现在的分配只是暂定。','如果新证据和猜想相反，就改掉计划。']
  ];
  let picked,active;
  const picks=all('#v5-budget [data-pick]');
  function plan(i){active=i;const [title,mins,tip,alt,test]=scenarios[i];put('#v5-scenario',title);put('#v5-consider',tip);put('#v5-alternative',alt);put('#v5-check','怎么检查：'+test);put('#v5-first','你的初选：'+picks[picked].textContent);
    const box=$('#v5-allocation');box.replaceChildren();const values=[...mins];
    const rows=picks.map((b,k)=>{const label=document.createElement('label');label.innerHTML='<span>'+b.textContent+'</span><output></output><input type="range" min="0" max="60" step="5" aria-label="'+b.textContent+'分钟">';box.append(label);const input=label.querySelector('input');input.oninput=()=>{const a=(k+1)%3,c=(k+2)%3;values[k]=+input.value;values[a]=Math.min(values[a],60-values[k]);values[c]=60-values[k]-values[a];paint()};return label});
    function paint(){rows.forEach((l,j)=>{l.querySelector('output').textContent=values[j]+' 分钟';const r=l.querySelector('input');r.value=values[j];r.style.setProperty('--amount',values[j]/.6+'%')});
      all('#budget6 i').forEach((bar,j)=>bar.style.width=values[j]/.6+'%');
      const time=values[picked],reason=['尝试一种新思路','确认熟悉的步骤能否做稳','查清这几次失分究竟像不像'][picked];
      const mainTask=[1,0,1,2,0,2][i];
      put('#v5-consider',values[mainTask]===0?`这次没有安排「${picks[mainTask].textContent}」。`:tip);
      put('#v5-check',values[mainTask]===0?'你把时间让给了另外两项。下次复查时，记得看看暂缓这一项有没有代价。':'怎么检查：'+test);
      put('#v5-first',`你先选了「${picks[picked].textContent}」 · 这份安排留了 ${time} 分钟`);
      put('#v5-alternative',alt+' '+(time===0?`今天暂时放下了原来的选择。你打算什么时候再来${reason}？`:time===60?`这一小时全用来${reason}，另两件事就要留到下次了。`:`你准备用这 ${time} 分钟${reason}。剩下的 ${60-time} 分钟，哪件事值得接着做？`));
    }paint();swap($('#v5-board .v5-split'))
  }
  const change=group('#v5-budget .v5-scenarios',plan,-1);
  group('#v5-budget .v5-choices',i=>{picked=i;$('#v5-board').hidden=false;change(active??0)},-1);
  const week=$('#v5-week'), tasks=['发现问题','解释原因','选择练法','评价结果'];
  $('#v5-tasks').innerHTML=tasks.map(t=>`<div><span>${t}</span><i></i><b>AI</b></div>`).join('');
  function transfer(){const n=+week.value;put('#v5-when',['第一天','第三天','一周后','两周后','一个月后'][n]);all('#v5-tasks div').forEach((d,j)=>{d.classList.toggle('mine',j<n);d.querySelector('b').textContent=j<n?'我':'AI'});put('#v5-left',['AI 圈出漏掉的条件。','AI 解释为什么不能取 2。','AI 说你要混合练习。','AI 替你挑出五道题。','AI 告诉你练习结束了。'][n]);put('#v5-right',['AI 圈出同一处，问你发现了什么。','你翻到草稿，自己发现最后没验根。','你比较两次作答，猜测自己过于依赖题型提示。','你挑几道题打乱顺序，请 AI 只保留题干。','你检查一周后的独立作答，发现仍有问题，决定改练法。'][n]);swap($('.v5-compare'))}week.oninput=transfer;transfer();
  group('#v5-beyond .v5-scenarios',i=>{put('#v5-beyond-copy',['你拿两版作文请同学盲读，再决定哪一段论据值得保留。','你听回上周的录音，挑一句总说不顺的话，明天在真实对话中试一次。','你发现结果与猜想相反，先检查测量方法，再找一个能排除其他解释的对照。','一首练习曲总在同一处停下。你先分开练左右手，再听录音判断有没有改善。','第一次组织活动，你列出最不确定的环节，找有经验的人问清楚，再自己试排。','一个月后翻看计划，你发现真正感兴趣的问题变了。你决定重新分配时间，并约定下次复查的日期。'][i]);swap($('#v5-beyond-copy'))});
  group('#v5-outcomes',i=>{put('#v5-outcome',['换了题、没有提示仍能识别条件。减少这类练习，再留一道更陌生的题复查。进步也可能来自额外练习，不能单凭这个例子归功于 AI。','检查是不是把计算问题当成了识别问题。把题量减下来，先比较有无时间压力的两次作答。','很可能还记得当晚的提示。把复查间隔拉长，换一批表达不同的题，暂不说已经学会。','把和 AI 沟通、整理、纠错的时间都加回来。下轮限定相同总时间，与更简单的办法比较。','撤回独立完成的判断，保留提示前的步骤。没有新的独立材料前，结论暂时空着。'][i]);swap($('#v5-outcome'))});
})();
