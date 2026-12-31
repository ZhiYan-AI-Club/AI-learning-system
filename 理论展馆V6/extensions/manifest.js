// 共享一份全文数据，展厅和总目录可独立翻页。只对项目编译的可信 HTML 使用 innerHTML。
(() => {
  const book = window.THEORY_BOOK;
  const api = window.TheoryHall;
  const labels = ['导读','愿景','成长与时间','全景地图','学习结构','过程观察','能力模型','问题定位','时间优化','自主成长','AI 的角色','运行与检验','研究缺口','阶段评价','37 条出处','A/U 公式'];
  function reader(start) {
    return root => {
      let index = start, back = [];
      root.classList.add('folio');
      root.innerHTML = `<div class="folio-nav"><select aria-label="切换原文章节">${labels.map((l,i)=>`<option value="${i}">${l}</option>`).join('')}</select><button data-page="14">查出处</button><button data-page="15">看公式</button></div><div class="folio-text"></div><div class="folio-end"><button data-prev>上一章</button><button data-return>回到引用处</button><button data-next>下一章</button></div>`;
      const text=root.querySelector('.folio-text'),select=root.querySelector('select'),prev=root.querySelector('[data-prev]'),next=root.querySelector('[data-next]'),ret=root.querySelector('[data-return]');
      function show(i, target, scroll=true) {
        index=i; select.value=String(i);prev.disabled=i===0;next.disabled=i===book.length-1;ret.hidden=!back.length;
        text.dataset.bookTitle=book[i].title;
        const content=book[i].html.replace(/id="source-(\d+)"/g,'data-ref="$1"').replace(/〔(\d\d)([–、\d]*)〕/g,'<button class="cite" data-source="$1">〔$1$2〕</button>');
        const note=i===2?'V5 阅读提示：下面保留底稿标题。提高时间收益是帮助人全面、自主成长的一种手段；不能为了今天做得快，牺牲今后独立判断的机会。':i===14?'↗ 为站外公开原稿，点击后才访问。内部索引只标注资料位置，不公开原始档案。':i===15?'展厅的双环使用 0–100 示意刻度和简化开关；此处保留历史模型的 λ 坐标、期望曲线和更新条件。两者数值不能直接比较。':'';
        text.innerHTML=`<h3>${book[i].title}</h3>${note?'<blockquote>'+note+'</blockquote>':''}${content}`;
        if(scroll){const dest=target&&text.querySelector(target);(dest||root).scrollIntoView({block:dest?'center':'start',behavior:'instant'});if(dest){dest.classList.add('ref-focus');if(target.startsWith('[data-ref')){const jump=ret.cloneNode(true);jump.removeAttribute('data-return');jump.hidden=false;jump.onclick=()=>ret.click();dest.lastElementChild.append(document.createElement('br'),jump);}}}
      }
      select.onchange=()=>{back=[];show(+select.value)};
      root.onclick=e=>{
        const b=e.target.closest('button'); if(!b)return;
        if(b===ret){const [i,anchor]=back.pop();show(i,anchor);return;}
        if(b===prev||b===next){back=[];show(index+(b===prev?-1:1));return;}
        const ref=b.dataset.source;
        if(ref||b.dataset.page){const page=ref?14:+b.dataset.page;if(page!==index)back.push([index,ref?`[data-source="${ref}"]`:null]);show(page,ref?`[data-ref="${ref}"]`:null);}
      };
      show(start,null,false);
    };
  }
  api.registerExtension({id:'research-book',homeSections:[{id:'full',title:'研究底稿 · 全文与出处',mount:reader(0)}],roomSections:Array.from({length:6},(_,i)=>({module:'m'+(i+1),id:'read-'+i,title:'深入研读 · 原文与证据',mount:reader(i+4)}))});
  // 本地构造可编辑提问，复制由读者主动触发，网页不会将选文送往模型。
  const section=document.createElement('details');section.className='ask-copy';
  section.innerHTML='<summary>带上原文，向 AI 提问</summary><p>本页不连接模型。选择问题并核对草稿，复制到你信任的 AI。请勿包含个人信息。</p><div><button>通俗解释</button><button>举例</button><button>找反例</button><button>解释公式</button></div><textarea rows="6" aria-label="可编辑的 AI 问题"></textarea><button class="copy-ask">复制提问</button> <span role="status"></span>';
  document.querySelector('#partnerReading .partner-section').after(section);
  const area=section.querySelector('textarea'),status=section.querySelector('[role=status]');
  const prompts=['请先用日常语言解释，再指出它与相关概念的不同。','请用一个学习情境和一个对照例说明。','请提出最强的反例，并说明还需什么证据区分两种解释。','请解释每个变量、单位、适用条件，并演示一次计算。'];
  for(const [label,prompt] of [['高中例题','用高中课内例题解释，并给一个容易误解的地方。'],['正式定义','结合上下文解释理论定义、假设和适用范围。'],['数学推导','写清符号、单位和前提，逐步推导；若缺必要条件请明确指出。']]){
    const b=document.createElement('button');b.type='button';b.textContent=label;section.querySelector('div').append(b);prompts.push(prompt);
  }
  function fill(i){status.textContent='';area.value=document.querySelector('#partnerWhere').textContent+'\n'+document.querySelector('#partnerContext').textContent+'\n选段：'+document.querySelector('#partnerQuote').textContent+'\n'+prompts[i]+'请区分观察、假设和已验证结果；材料不足时明确说明，不推断个人能力。'}
  section.querySelectorAll('div button').forEach((b,i)=>b.onclick=()=>fill(i));
  api.on('partneropen',()=>{section.open=false;queueMicrotask(()=>fill(0))});
  section.querySelector('.copy-ask').onclick=async()=>{try{await navigator.clipboard.writeText(area.value);status.textContent='已复制，未发送'}catch{area.select();status.textContent='请手动复制选中的提问'}};
})();
