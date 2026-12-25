// A transparent, offline walk-through, not an AI service. No fetch, upload or storage.
const panel = $('#partner');
const sessions = new Map();
let activeId, mode, current, openTrigger;
const emptyDraft = () => ({words:'',suggestion:'',clue:''});
const conversation = id => {
  if (!sessions.has(id)) sessions.set(id,{turns:[],input:'',draft:emptyDraft()});
  return sessions.get(id);
};
const modeNames = {explain:'讲解',challenge:'质疑',draft:'提意见'};
const quick = (id,kind) => kind==='challenge' ? ['帮我找个反例','还有哪些解释？','还缺什么证据？'] :
  id==='R02'?['为什么不能判断？','照着写就一定不会吗？','这影响哪个模型？']:['用简单的话解释','这里的理论是什么？','有什么依据？'];
function togglePanel(kind,trigger) {
  activeId=reading.topic;
  current=conversation(activeId);
  openTrigger=trigger;
  if(kind==='question') {
    if(!current.input) current.input=activeId==='R02'?'这影响哪个模型？':'帮我找个反例';
    mode=activeId==='R02'?'explain':'challenge';
  } else {
    mode=kind;
    if(trigger.closest('.ask-box') && kind==='explain' && !current.input) current.input=quick(activeId,kind)[0];
  }
  drawPanel();
  panel.showModal();
  if(kind==='draft') $('#words').focus({preventScroll:true});
}
// Only prewritten explanations are used. Unsupported questions never get a fabricated answer.
function response(id,query) {
  const t=topics[id];
  const q=query.trim().replace(/[，。？、！\s?]/g,'');
  if(/姓名|联系方式|电话|密码|账号|学校名|[0-9]{7,}/.test(q)) return '请不要输入个人或他人信息。可以改用虚构条件来说明问题。';
  if(/提分|准确率|84%|诊断|排名|我有多|给我打分|测一测/.test(q)) return '现有材料没有证明提分效果或独立诊断准确率，也不能用来评价个人。可以到研究记录查看修订原因。';
  if(/^(还缺什么证据|还需要哪些证据|怎么验证|怎么确认|还缺什么)$/.test(q)) return t.need;
  if(/^(我不同意|不认同|我有不同情况|我不赞成)$/.test(q)) return `可以保留你的原话，不必先证明它有多普遍。想一想：这个例子在哪一步与页面的判断不同？本主题还在追问：${t.question}`;
  if(/^(帮我找个反例|有反例吗|有没有反例|有什么例外)$/.test(q)) return t.challenge;
  if(/^(还有哪些解释|其他解释|还有什么可能|有别的解释吗)$/.test(q)) return `${t.no} ${t.challenge}`;
  if(/^(这会?影响哪个模型|这里的理论是什么|背后的理论是什么|解释一下理论|理论|公式)$/.test(q)) return t.theory;
  if(/^(有什么依据|依据|来源在哪|出处|参考资料)$/.test(q)) return sources[t.refs[0]][2];
  if(id==='R02') {
    if(/一半|中途|前半|最后一步|看了提示/.test(q)) return conditions[2].text;
    if(/来源未知|来源不清楚|不知道来源|没有记录/.test(q)) return conditions[1].text;
    if(/照着写|照着答案写|照录|一定不会|肯定不会/.test(q)) return t.challenge;
    if(/^(K|A|K和A)是什么$/i.test(q)) return t.theory;
    if(/^(为什么不能判断|怎么判断谁是独立完成的|做对了就说明真的会了吗|做对了就一定会吗|用简单的话解释|看不懂|没看懂)$/.test(q)) {
      const shown=reading.topic==='R02'?conditions[reading.condition]:null;
      return `卷面只记录了写下的步骤，没有记录这些步骤是怎么来的。${shown?shown.text:'比如，一个人自己算出了答案，另一个人照着写，纸上却可以一模一样。仅凭卷面分不出两者。'}`;
    }
  }
  if(/^(用简单的话解释|不明白|看不懂|没看懂|通俗一点|说人话)$/.test(q)||query===t.title) return `${t.yes} ${t.no}`;
  return '当前离线资料没有收录这个问题的对应回答。可以试试下方的预设追问，或把自己的想法原样留在意见草稿中。';
}
function drawPanel() {
  const t=topics[activeId], chat=mode==='explain'||mode==='challenge';
  panel.innerHTML=`<div class="panel-layout">
    <div class="panel-head">
      <div class="panel-top"><h2 class="panel-title" id="partner-heading">${icon('twinkle')}研究伙伴<span>离线演示</span></h2><button class="close-panel" data-do="close" aria-label="关闭，返回原文">${icon('close')}</button></div>
      <button class="return-link" data-do="close">${icon('back')}返回原文</button>
      <label class="topic-choice"><span>当前主题 · v0.1</span><select aria-label="当前主题" id="chooseTopic">${Object.entries(topics).map(([id,t])=>`<option value="${id}" ${id===activeId?'selected':''}>${id}　${t.short}</option>`).join('')}</select></label>
      <div class="mode-switch" role="group" aria-label="选择模式">${Object.entries(modeNames).map(([key,name])=>`<button data-mode="${key}" aria-pressed="${mode===key||(key==='draft'&&!chat)}">${name}</button>`).join('')}</div>
    </div>
    <div class="panel-content" id="panelContent" tabindex="-1">
      ${chat?`<div class="answer-intro">${label(t)}<h3>${t.title}</h3><p>${mode==='challenge'?t.challenge:t.lead}</p><button class="more-link" data-do="source">${mode==='challenge'?'看看现有依据':'查看主题与出处'} ${icon('arr')}</button></div>
        <div class="turns" role="log" aria-label="离线问答记录"></div>`:draftContent()}
    </div>
    ${chat?`<div class="composer">
      <div class="suggestions">${quick(activeId,mode).map((q,i)=>`<button data-prompt="${i}">${q}</button>`).join('')}</div>
      <div class="input-row"><textarea id="prompt" placeholder="写下问题，或选择上方的追问…" aria-label="输入问题" maxlength="420" rows="2"></textarea>
      <button class="send" aria-label="查看预写回答" title="查看预写回答" data-do="send">${icon('send')}</button></div>
      <p class="panel-note">只匹配预写回答，不调用 AI、不外发，刷新即清空。请勿输入姓名、账号、个人成绩、原卷或他人信息。</p>
    </div>`:''}
    </div>`;
  if(chat){
    $('#prompt').value=current.input;
    $('[data-do=send]',panel).disabled=!current.input.trim();
    current.turns.forEach((turn,i)=>showTurn(turn,i));
    if(current.turns.length) bottom();
  } else if(mode==='draft') {
    for(const key of Object.keys(current.draft)) document.getElementById(key).value=current.draft[key];
  } else if(mode==='preview') {
    for(const key of Object.keys(current.draft)){
      const value=current.draft[key];
      const p=document.getElementById('view-'+key);
      if(value.trim())p.textContent=value;
      else p.parentElement.hidden=true;
    }
  }
}
function showTurn(turn,i) {
  const t=topics[activeId], el=document.createElement('div');
  el.className='turn';
  el.innerHTML=`<p class="speech"></p><div class="sample-reply"><strong>预写回应</strong><p></p><button data-do="source" class="citation">${activeId} · ${t.status}　查依据 ${icon('diagonal')}</button></div><button class="link-btn turn-action" data-copy="${i}">${icon('pen')}把这句提问整理成意见</button>`;
  $('.speech',el).textContent=turn.user;
  $('.sample-reply p',el).textContent=turn.text;
  $('.turns').appendChild(el);
}
function bottom(){ const slot=$('#panelContent');slot.scrollTop=slot.scrollHeight }
function ask(){
  const input=$('#prompt');
  const text=input?.value;
  if(!text?.trim())return;
  const turn={user:text,text:response(activeId,text)};
  current.turns.push(turn);
  showTurn(turn,current.turns.length-1);
  current.input='';input.value='';
  $('[data-do=send]',panel).disabled=true;
  bottom();input.focus({preventScroll:true});
}
function draftContent(){
  const recipient=`<div class="recipient"><strong>拟接收方 · 社团研究组指定审核人</strong><p>仅用于审阅研究线索，不公开原话、不评价个人。不附带问答记录。当前没有接入收件服务。</p></div>`;
  if(mode==='preview') return `<div class="draft"><h3>核对意见预览</h3><p class="fine">${activeId} · ${topics[activeId].short} · v0.1</p>
    <div class="field"><strong>我的原话</strong><p class="verbatim" id="view-words"></p></div>
    <div class="field"><strong>建议追问</strong><p class="verbatim" id="view-suggestion"></p></div>
    <div class="field"><strong>补充线索</strong><p class="verbatim" id="view-clue"></p></div>${recipient}
    <div class="draft-actions"><button class="btn compact outline" data-do="edit">返回修改</button><button class="btn compact" data-do="confirm">模拟确认提交</button></div>
    <button class="link-btn cancel" data-do="cancel">取消，不发送</button><p class="retention">取消后可继续修改，刷新页面会清空草稿。</p></div>`;
  if(mode==='done')return `<div class="end-demo">${icon('book')}<h3>演示结束，意见未发送</h3><p>没有连接研究组收件箱，也没有生成回执。草稿只在本页暂存，刷新后清空。</p><button class="btn compact" data-do="edit">继续编辑</button><button data-do="close" class="link-btn">返回原文 ${icon('arr')}</button></div>`;
  return `<div class="draft"><h3>我有不同看法</h3><p class="fine">只写一句话也可以。请勿填写姓名、账号、个人成绩、原卷或他人信息。取消后可继续修改，刷新页面会清空草稿。</p>
    <label class="field" for="words"><strong>我的原话 <span>必填</span></strong><textarea maxlength="1800" id="words" rows="4" required placeholder="我遇到的情况不太一样……"></textarea></label>
    <p class="validation" id="draftError" role="alert"></p>
    <div class="field"><div class="field-row"><label for="suggestion"><strong>建议追问 <span>可选</span></strong></label><button class="link-btn" data-do="suggest">${icon('twinkle')}插入预设追问</button></div>
      <textarea maxlength="700" id="suggestion" rows="2" placeholder="可使用预设问题、自己改写或留空。"></textarea><button class="clear-text" data-do="unsuggest">删除建议</button></div>
    <label class="field" for="clue"><strong>补充线索 <span>可选</span></strong><textarea maxlength="700" id="clue" rows="2" placeholder="虚构情境、可重复的反例或论文题名…"></textarea></label>
    ${recipient}
    <div class="draft-actions"><button class="link-btn cancel" data-do="cancel">取消，不发送</button><button class="btn compact" data-do="preview">预览意见 ${icon('arr')}</button></div></div>`;
}
function switchPanel(which,focus='#panelContent') {
  mode=which;drawPanel();$(focus,panel)?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-partner]');
  if(trigger)togglePanel(trigger.dataset.partner,trigger);
});
panel.addEventListener('close',()=>{
  if(openTrigger?.isConnected) openTrigger.focus({preventScroll:true});
});
panel.addEventListener('change',e=>{
  if(e.target.id!=='chooseTopic')return;
  activeId=e.target.value;current=conversation(activeId);
  switchPanel(mode==='preview'||mode==='done'?'draft':mode,'#chooseTopic');
});
panel.addEventListener('input',e=>{
  const key=e.target.id;
  if(key==='prompt'){
    current.input=e.target.value;
    $('[data-do=send]',panel).disabled=!current.input.trim();
  } else if(Object.hasOwn(current.draft,key)){
    current.draft[key]=e.target.value;
    if(key==='words')$('#draftError').textContent='';
  }
});
panel.addEventListener('keydown',e=>{
  if(e.target.id==='prompt' && e.key==='Enter' && !e.isComposing && !e.shiftKey){e.preventDefault();ask()}
});
panel.addEventListener('click',e=>{
  if(e.target===panel){
    const r=panel.getBoundingClientRect();
    if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)panel.close();
    return;
  }
  const b=e.target.closest('button'); if(!b)return;
  const d=b.dataset;
  if(d.mode) return switchPanel(d.mode,`[data-mode=${d.mode}]`);
  if('prompt' in d){
    const input=$('#prompt');
    current.input=quick(activeId,mode)[Number(d.prompt)];
    input.value=current.input; $('[data-do=send]',panel).disabled=false;input.focus();return;
  }
  if('copy' in d){
    const picked=current.turns[Number(d.copy)].user;
    if(current.draft.words!==picked) current.draft.words=[current.draft.words,picked].filter(Boolean).join('\n');
    return switchPanel('draft','#words');
  }
  switch(d.do){
    case 'close': panel.close();break;
    case 'source': {
      panel.close();
      const dest=`#${activeId}/sources`;
      if(location.hash===dest)renderPage();else location.hash=dest;
      break;
    }
    case 'send':ask();break;
    case 'suggest':
    case 'unsuggest': {
      const example=topics[activeId].question;
      const prior=current.draft.suggestion;
      const v=d.do==='unsuggest'?'':prior.includes(example)?prior:[prior,example].filter(Boolean).join('\n');
      current.draft.suggestion=v;$('#suggestion').value=v;$('#suggestion').focus();break;
    }
    case 'preview':
      if(!current.draft.words.trim()){
        $('#draftError').textContent='请先写下你自己的看法，哪怕只有一句。';$('#words').focus();return;
      }
      switchPanel('preview');break;
    case 'edit':switchPanel('draft','#words');break;
    case 'confirm':switchPanel('done');break;
    case 'cancel':panel.close();break;
  }
});
