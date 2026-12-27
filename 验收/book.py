"""从项目根目录运行 python3 验收/book.py [输出目录]。只编译指定理论材料，不读取个人数据。"""
import html, json, re, sys
from pathlib import Path

def typeset(s):
    s=s.replace('s₀λ','s<sub>0λ</sub>').replace('e^{ k(λ_D − m) / s }','e<sup>k(λ_D − m) / s</sup>')
    s=s.replace('1 / (1 + e<sup>k(λ_D − m) / s</sup>)','<span class="ratio"><span>1</span><span>1 + e<sup>k(λ_D − m) / s</sup></span></span>')
    return re.sub(r'([λδαAPDpak])_(norm|low|[λAUDtucd])',r'\1<sub>\2</sub>',s)

def inline(text):
    s=html.escape(text)
    def link(m):
        title,url=m.groups()
        if url.startswith('https://raw.githubusercontent.com/again-q/'):
            return f'<a href="{url}" rel="noreferrer" target="_blank">{title} ↗</a>'
        return title+'（内部索引 '+url.split('#')[-1]+'）'
    s=re.sub(r'\[([^\]]+)\]\(([^)]+)\)',link,s)
    s=re.sub(r'\*\*(.+?)\*\*',r'<strong>\1</strong>',s)
    return typeset(re.sub(r'`([^`]+)`',r'<code>\1</code>',s)) if 'href=' not in s else s

def render(text,refs=False):
    lines=iter(text.splitlines());out=[];table=False
    for raw in lines:
        line=raw.strip()
        if table and not line.startswith('|'):
            out.append('</tbody></table></div>');table=False
        if not line:continue
        if line.startswith('```'):
            block=[]
            for item in lines:
                if item.startswith('```'):break
                block.append(item)
            if any('_' in l for l in block):
                out.append('<div class="math-lines">'+''.join('<div>'+typeset(html.escape(l.strip()))+'</div>' for l in block if l.strip())+'</div>')
            else:
                out.append('<pre>'+html.escape('\n'.join(block))+'</pre>')
        elif line.startswith('|'):
            if re.fullmatch(r'[ |:\-]+',line):continue
            tag='td' if table else 'th'
            if not table:out.append('<div class="book-table" tabindex="0"><table><thead>')
            key=re.match(r'\| (\d\d) ',line) if refs else None
            out.append(('<tr id="source-'+key[1]+'">' if key else '<tr>')+''.join(f'<{tag}>{inline(c.strip())}</{tag}>' for c in line.strip('|').split('|'))+'</tr>')
            if not table:out.append('</thead><tbody>');table=True
        elif line.startswith('### '):out.append('<h3>'+inline(line[4:])+'</h3>')
        elif line.startswith('> '):out.append('<blockquote>'+inline(line[2:])+'</blockquote>')
        elif line.startswith('- '):out.append('<p>• '+inline(line[2:])+'</p>')
        elif line!='---':out.append('<p>'+inline(line)+'</p>')
    if table:out.append('</tbody></table></div>')
    return '\n'.join(out)

src=Path('理论全景-目的组织归纳-v0.1.md').read_text()
book=[]
for i,part in enumerate(src.split('\n## ')):
    title,body=part.split('\n',1)
    book.append(dict(title=title.lstrip('# '),html=render(body,i==14)))
assert len(book)==15 and book[14]['html'].count('id="source-')==37
model=Path('理论现行口径.md').read_text().splitlines()
book.append(dict(title='公式档案｜A 与 U 的历史更新规则',html=render('> 对应出处 18 · 2026-10-06 决策 063 节选。以下是当时的设计与待校准参数，不是已经通过独立验证的能力测量方法。A、U 都是估计量。D 为题目难度，P 为过程分，E 是候选模型的期望过程分；logit(p) = ln(p/(1−p))。\n\n'+'\n'.join(model[107:143]+['']+model[150:162]+['',model[168]]))))
for entry in book:
    assert not re.search(r'\*\*|```|<script|file://',entry['html'])
out=Path(sys.argv[1] if len(sys.argv)>1 else '验收')/'book.js'
out.write_text('window.THEORY_BOOK = '+json.dumps(book,ensure_ascii=False,indent=2)+';\n')
print(out,len(book),'篇，37条索引')
