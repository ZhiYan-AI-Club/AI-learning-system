const $ = (s, parent=document) => parent.querySelector(s);
const $$ = (s, parent=document) => [...parent.querySelectorAll(s)];
const icon = name => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#${name}"/></svg>`;
const drawing = (name, box='0 0 150 145') => `<svg class="pic pic-${name}" viewBox="${box}" aria-hidden="true"><use href="#${name}"/></svg>`;
const label = t => `<span class="tag ${t.status==='已知限制'||t.status==='开放问题'?'warm':''}">${t.status}</span>`;
const part = (mode, text, symbol) => `<button class="link-btn" data-partner="${mode}" aria-haspopup="dialog">${icon(symbol)}${text}</button>`;
const main = $('#main');
const reading = {condition:-1, filter:-1, query:'', topic:'R02', extra:new Set()};
function heading(title, right='') {
  return `<div class="section-head"><h2>${title}</h2>${right}</div>`;
}
function topicCards() {
  return [['R03','fork','解法和标准答案不同，<br>就是缺步吗？'],['R04','idea','知道方法，为什么<br>还是做不出？'],['R12','plane','为什么最后要<br>减少 AI 提示？']].map(([id,pic,title],i)=>`
      <a class="feature f${i}" href="#${id}">
        <span class="feature-group"><i></i>${groups[i]}</span>
        <h3>${title}</h3>
        <span class="feature-arrow">${icon('arr')}</span>${drawing(pic)}
      </a>`).join('');
}
function home() {
  return `
    <section class="hero wrap" aria-labelledby="hero-title">
      <div class="lead-copy">
        <div class="kicker"><span class="kicker-line"></span>本期问题<span class="split"></span><span class="issue">R02</span>作答证据</div>
        <h1 id="hero-title">做对了，<br>就<span class="marked">真的会${drawing('sweep','0 0 245 24')}</span>了吗？</h1>
        <p>同一道题，两份完全一样的正确解答。<br>只看卷面，你能判断谁是独立完成的吗？</p>
        <div class="hero-ctas"><a href="#R02" class="btn">看一组对照 ${icon('arr')}</a><a href="#topics" class="btn outline">${icon('book')}浏览研究主题</a></div>
      </div>
      <figure class="hero-art" aria-label="方格笔记本上的一道方程，放大镜圈出相同的答案 x 等于 4。">${drawing('notebook','0 0 620 490')}</figure>
    </section>
    <section class="wrap more">
      ${heading('探索更多问题',`<a class="more-link" href="#topics">全部主题 <span class="num">12</span>${icon('arr')}</a>`)}
      <div class="feature-grid">${topicCards()}</div>
    </section>
    <section class="wrap about">
      <div class="about-left"><div class="kicker"><span class="kicker-line"></span>关于这项研究</div>
        <h2>离开 AI 之后，<br>我们能学得更好吗？</h2>
        <p>我们是一个研究个性化学习的学生社团。在校使用电子设备的时间有限，所以我们想知道：短暂的帮助，能不能让下一次独立学习更有效？</p>
        <a class="more-link" href="#records">查看研究记录 ${icon('arr')}</a>
      </div>
      ${progress()}
    </section>
    <section class="wrap feedback-strip"><div><h2>有哪句话，你不太同意？</h2><p>一个反例就能帮我们把问题想得更清楚。</p></div><button data-partner="draft" class="btn outline">${icon('pen')}写下我的看法</button></section>`;
}

function progress() {
  const entries = [
    ['tick','已完成','盘点了一份个人学习记录，试着在已知得分的情况下核对解答过程。'],
    ['clock','正在准备','设计隐藏得分的独立复核，检验 AI 能否区分真正的缺步和正确的不同解法。'],
    ['question','尚未证实','五维模型是否有效、AI 能否准确定位问题，以及这些帮助能否提高成绩。']
  ];
  return `<ul class="progress">${entries.map(([ico,title,content])=>`<li>${icon(ico)}<div><strong>${title}</strong><p>${content}</p></div></li>`).join('')}</ul>`;
}
function catalogue() {
  return `<section class="wrap inner listing">
    <div class="kicker"><span class="kicker-line"></span>问题索引<span class="split"></span>12 个主题</div>
    <h1>研究主题</h1><p class="deck">从一个你遇到过的问题开始。每个主题都有案例、反例和目前的证据。</p>
    <div class="catalog-controls">
      <div class="filters" role="group" aria-label="按主题分类筛选">${['全部',...groups].map((name,i)=>`<button class="chip" data-filter="${i-1}" aria-pressed="${i-1===reading.filter}">${name}</button>`).join('')}</div>
      <label class="search">${icon('glass')}<input id="topicSearch" type="search" placeholder="搜索问题或编号" maxlength="55" aria-label="搜索问题或主题编号"></label>
    </div>
    <span class="sr" id="count" role="status"></span><div id="resultList"></div>
  </section>`;
}
function renderTopics() {
  const search = reading.query.toLowerCase().trim();
  const matches = Object.keys(topics).filter(id=>{
    const t = topics[id];
    return (reading.filter===-1 || t.group===reading.filter) && [id,groups[t.group],t.title,t.short,t.status,t.theory,t.lead].some(s=>s.toLowerCase().includes(search));
  });
  $('#count').textContent = `找到 ${matches.length} 个主题`;
  $('#resultList').innerHTML = matches.length ? groups.map((group,i)=>{
    const ids=matches.filter(id=>topics[id].group===i);
    if (!ids.length) return '';
    return `<section class="catalog-section"><h2 class="group-name f${i}"><i></i>${group}<span>${ids.length}</span></h2>${ids.map(topicRow).join('')}</section>`;
  }).join('') : `<div class="empty"><p>这一组里没找到相符的主题。</p><button class="more-link" data-reset>清空筛选 ${icon('redo')}</button></div>`;
}
function topicRow(id) {
  const t=topics[id];
  return `<a class="topic-row" href="#${id}"><small class="ref">${id}</small><span>${t.title}</span>${label(t)}${icon('next')}</a>`;
}
function sheet(name,info) {
  return `<div class="sheet">
    <div class="sheet-top"><strong>作答${name}</strong><span>${icon('check')}计算正确</span></div>
    <div class="math" aria-label="2 x 加 3 等于 11，2 x 等于 8，x 等于 4"><div>2<i>x</i> + 3 = 11</div><div>2<i>x</i> = 8</div><div><span><i>x</i> = 4</span></div></div>
    ${info?`<div class="note-condition"><strong>${info[0]}</strong><p>${info[1]}</p></div>`:''}
  </div>`;
}
function compare() {
  const c=conditions[reading.condition];
  return `<div class="case-title"><span>对照案例</span><small>虚构情境 · 不计分</small></div>
    ${c?`<div class="filters conditions" role="group" aria-label="切换作答条件">${conditions.map((o,i)=>`<button class="chip" data-cond="${i}" aria-pressed="${i===reading.condition}">${o.label}</button>`).join('')}</div>`:''}
    <div class="sheets">${sheet('甲',c?.a)}${sheet('乙',c?.b)}</div>
    ${c?`<div class="condition-result" tabindex="-1"><h3>${c.title}</h3><p>${c.text}</p></div>
        <div class="case-actions"><button data-cond="-1" class="link-btn">${icon('redo')}只看卷面</button><button class="more-link" data-cond="${(reading.condition+1)%conditions.length}">换一种条件 ${icon('arr')}</button></div>`:
      `<div class="reveal"><button class="btn" data-cond="0">${icon('eye')}揭开作答条件</button><p>先想一想，再看看他们当时是怎么做的。</p></div>`}`;
}
function miniCase(id,t) {
  const isShown=reading.extra.has(id);
  return `<div class="case-title"><span>想一想</span><small>虚构情境 · 不计分</small></div>
    <div class="scenario"><h2>${t.scene[0]}</h2><p>${t.scene[1]}</p><p>${t.scene[2]}</p></div>
    <button class="link-btn" data-extra="${id}" aria-expanded="${isShown}" aria-controls="extra">${icon(isShown?'redo':'eye')}${isShown?'收起补充情境':'换个角度看'}</button>
    <div id="extra" class="condition-result" ${isShown?'':'hidden'}><p>${t.another}</p></div>`;
}
function fold(name,title,body,symbol,opened=false) {
  return `<details id="${name}" ${opened?'open':''}><summary>${icon(symbol)}${title}${icon('plus')}</summary><div class="deep">${body}</div></details>`;
}
function sourceEntry(key) {
  const [title,kind,summary,url]=sources[key];
  return `<div class="source"><span class="source-type">${kind}</span><h4>${title}</h4><p>${summary}</p>${url?`<a class="more-link" rel="noreferrer noopener" target="_blank" href="${url}">查看外部原文（需联网）${icon('diagonal')}</a>`:''}</div>`;
}
function viewChange(change) {
  return `<dl class="revision"><dt>原先</dt><dd>${change.was}</dd><dt>为什么改</dt><dd>${change.why}</dd><dt>现在</dt><dd>${change.now}</dd></dl>`;
}
function detail(id,section) {
  const t=topics[id],special=id==='R02',ch=changes.find(c=>c.id===id);
  const hasFormula=t.formula || special;
  return `<article class="wrap inner article">
    <div class="crumb"><a href="#topics">${icon('back')}全部主题</a><span>/</span>${groups[t.group]}<span>/</span>${id}</div>
    <header class="article-title">${label(t)}<h1>${t.title}</h1><p class="deck">${t.lead}</p></header>
    <section class="case" id="case" aria-label="互动案例">${special?compare():miniCase(id,t)}</section>
    <span class="sr" role="status" id="caseStatus"></span>
    <div class="reading-width">
      <section class="judgment"><h2>${special?'只看卷面，能说到哪一步？':'这段经历，能说明什么？'}</h2>
        <div class="boundary">${icon('tick')}<div><h3>能说明</h3><p>${t.yes}</p></div></div>
        <div class="boundary unknown">${icon('question')}<div><h3>还不能说明</h3><p>${t.no}</p></div></div>
      </section>
      <section class="deep-reads"><h2>再往深处看</h2>
        ${fold('theory',special?'这与 K 和 A 有什么关系？':hasFormula?'理论与候选公式':'背后的理论',`<p>${t.theory}</p>${t.formula?`<p class="formula">${t.formula}</p>`:''}${special?`<a class="more-link" href="#R04/theory">查看识别与提取的区别 ${icon('arr')}</a>`:''}`,'book',section==='theory')}
        ${fold('counter','有没有反例？',`<p>${t.challenge}</p><button class="more-link" data-partner="draft">我也有一个反例 ${icon('pen')}</button>`,'chat',section==='counter')}
        ${fold('evidence','还缺什么证据？',`<p>${t.need}</p><blockquote>${t.question}</blockquote>`,'glass',section==='evidence')}
        ${fold('sources','查依据与出处',`${t.refs.map(sourceEntry).join('')}<p class="fine">以上为研究组 v0.1 摘要，基于 2026.12.23 的研究现状核对稿。原始个人材料不在此公开。</p>`,'mark',section==='sources')}
        ${fold('changes','研究记录与版本',`${ch?viewChange(ch):`<p>2026.12.23 · 研究组将“${t.short}”整理为${t.status}，本版还没有足以改变这一判断的新证据。</p>`}<p class="fine">${revision} · v0.1 网页样稿 · 增加自编情境与追问，未增加实证结果。</p><a href="#records" class="more-link">查看研究记录 ${icon('arr')}</a>`,'clock',section==='changes')}
      </section>
      <p class="edition">${id} · v0.1 讨论稿　/　更新于 ${revision}</p>
      <section class="ask-box"><h2>你怎么看？</h2><p>这是我们目前的判断。你的反例，可能会改变它。</p>
        <div>${part('explain',special?'为什么不能判断？':'用简单的话解释','twinkle')}${part('question',special?'这影响哪个模型？':'帮我找个反例','chat')}${part('draft','我有不同情况','pen')}</div>
      </section>
      <section class="related"><h2>接着读</h2>${t.related.map(topicRow).join('')}</section>
    </div>
  </article>`;
}
function records() {
  return `<section class="wrap inner records"><div class="kicker"><span class="kicker-line"></span>研究档案<span class="split"></span>v0.1 讨论稿</div>
    <h1>研究记录</h1><p class="deck">我们改过哪些看法，又为什么改？这里保留判断变化的来由。</p>
    <div class="overview"><h2>目前走到了哪一步？</h2>${progress()}</div>
    <div class="reading-width"><h2>三处重要修订</h2><p class="fine">2026.12.23 · 研究现状复核</p>
      <div class="time-line">${changes.map(c=>`<section class="entry"><span class="ref">${c.id}　/　${topics[c.id].short}</span><h3>${c.name}</h3>${viewChange(c)}<a class="more-link" href="#${c.id}/sources">查看主题和依据 ${icon('arr')}</a></section>`).join('')}</div>
      <h2>怎样读这些说法？</h2>
      <p class="reading-note">原则说明我们选择怎样做；观察只对注明的材料成立；候选模型和假设仍要检验；已知限制圈出当前不能说的话；开放问题欢迎提出不同解释。外部研究只能帮助我们设计方法。</p>
      ${fold('references','可核查的外部资料',['palazzo','ecd','ai'].map(sourceEntry).join(''),'book')}
      <p class="edition">${revision} · 发布本地阅读样稿，不代表完成新实验。</p>
      <a class="btn" href="#topics">浏览全部主题 ${icon('arr')}</a>
    </div></section>`;
}

function renderPage() {
  if (panel.open) panel.close();
  const [route,section] = location.hash.slice(1).split('/');
  const isTopic=Object.hasOwn(topics,route);
  const page=isTopic?'topics':['topics','records'].includes(route)?route:'home';
  reading.topic=isTopic?route:'R02';
  const title=isTopic?topics[route].title:({home:'个性化学习研究',topics:'研究主题',records:'研究记录'})[page];
  document.title=title+' · 学习研究室';
  $$('.main-nav a').forEach(a=>a.dataset.page===page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  main.innerHTML=isTopic?detail(route,section):page==='topics'?catalogue():page==='records'?records():home();
  if ($('#topicSearch')) {$('#topicSearch').value=reading.query; renderTopics()}
  main.focus({preventScroll:true});
  const focusPart=isTopic && $$('details',main).find(el=>el.id===section);
  if(focusPart){focusPart.scrollIntoView({block:'start'});$('summary',focusPart).focus({preventScroll:true})}
  else window.scrollTo(0,0);
}
if('scrollRestoration' in history) history.scrollRestoration='manual';
window.addEventListener('hashchange',renderPage);
document.addEventListener('click',e=>{
  const a=e.target.closest('a');
  if(a?.classList.contains('skip')) {e.preventDefault(); main.focus();return}
  if(a && a.hash===location.hash && a.hash && !a.target && !e.ctrlKey && !e.metaKey) {e.preventDefault();renderPage()}
});
main.addEventListener('input',e=>{
  if(e.target.id==='topicSearch'){reading.query=e.target.value;renderTopics()}
});
main.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if('cond' in d){
    reading.condition=Number(d.cond);
    const box=$('#case');
    box.innerHTML=compare();
    const c=conditions[reading.condition];
    $('#caseStatus').textContent=c?`${c.a[0]}，${c.b[0]}。${c.text}`:'已收起作答条件。';
    const target=c?$('.conditions [aria-pressed=true]',box):$('[data-cond]',box);
    target.focus({preventScroll:true});
    const rect=box.getBoundingClientRect();
    if(rect.top<10 || rect.bottom>innerHeight-10) box.scrollIntoView({block:'start'});
  }
  if('extra' in d){
    const shown=!reading.extra.has(d.extra);
    if(shown)reading.extra.add(d.extra);else reading.extra.delete(d.extra);
    b.setAttribute('aria-expanded',String(shown));
    b.innerHTML=shown?`${icon('redo')}收起补充情境`:`${icon('eye')}换个角度看`;
    $('#extra').hidden=!shown;
    if(shown)$('#extra').scrollIntoView({block:'nearest'});
  }
  if('filter' in d || 'reset' in d){
    reading.filter=Number(d.filter??-1);
    if('reset' in d){reading.query='';$('#topicSearch').value='';$('#topicSearch').focus()}
    $$('[data-filter]').forEach(c=>c.setAttribute('aria-pressed',String(Number(c.dataset.filter)===reading.filter)));
    renderTopics();
  }
});
