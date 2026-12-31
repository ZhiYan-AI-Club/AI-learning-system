(() => {
  const outcomes = [
    '先看乙组多做的检查是否正确。如果只是多写了几行，正确排除无效根的次数没有增加，就还不能说这二十分钟解决了问题。',
    '这次没有观察到额外好处。两组是否一开始就都会？题是否太少、太容易？在区分这些可能之前，不能断言两种练法完全等效。',
    '你已经能自己决定何时检查，却仍在代入时出错。把“能想到”和“能做对”分开记，下一次试着只练容易出错的那一步。'
  ];
  const buttons = [...document.querySelectorAll('.trial6 button')];
  function choose(i) {
    buttons.forEach((b,j) => b.setAttribute('aria-pressed', String(i===j)));
    document.querySelector('#verdict6').textContent = outcomes[i];
    document.querySelector('.fork6 figcaption').textContent = ['乙组更常主动检查。那正确率呢？','两组的独立表现相近。','乙组主动检查更多，却在代入时出错。'][i];
  }
  buttons.forEach((b,i)=>b.addEventListener('click',()=>choose(i)));
  choose(0);
})();
