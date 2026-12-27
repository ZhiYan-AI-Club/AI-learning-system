"""python3 理论展馆V5/build.py  |  只组合本地素材，不需要网络或打包器。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re, sys, html
base=Path(__file__).resolve().parent
ext=base/'extensions'
partial='--preview' in sys.argv
parts=['opening','model','decision','atlas','study']
css=['opening','model','v5','exhibit'];js=['opening','model','decision','research']
def piece(n,suffix):
    p=ext/(n+'.'+suffix)
    if partial and n=='model':return ''
    return p.read_text()
s=(base/'shell.html').read_text().replace('<!-- scenes -->','\n'.join(piece(i,'html') for i in parts)).replace('<!-- LEDGER -->',piece('ledger','html')).replace('<!-- end -->',piece('end','html'))
chapters=[part.strip().split('\n\n') for part in (base/'写给第一次来的人.md').read_text().strip().split('\n## ')]
used=[]
def passage(m):
    i=int(m[1]);chapter=chapters[i];first=int(m[2] or 1);last=int(m[3] or len(chapter)-1)
    assert 1<=first<=last<len(chapter)
    used.extend((i,n) for n in range(first,last+1))
    paras=''.join('<p>'+html.escape(t)+'</p>' for t in chapter[first:last+1])
    return '<div class="essay-copy" data-chapter="'+html.escape(chapter[0].lstrip('# '))+'">'+paras+'</div>'
s=re.sub(r'\{\{text:(\d+)(?::(\d+)-(\d+))?\}\}',passage,s)
if not partial:
    assert used==[(i,n) for i,c in enumerate(chapters) for n in range(1,len(c))], '讲稿有遗漏、重复或乱序'
s=s.replace('<!-- styles -->','\n'.join(f'<link rel="stylesheet" href="extensions/{n}.css">' for n in css if piece(n,'css')))
s=s.replace('<!-- scripts -->','\n'.join(f'<script src="extensions/{n}.js"></script>' for n in js if piece(n,'js')))
if partial:
    (base/'preview.html').write_text(s);sys.exit()
assert 'journey' not in s and '指南针' not in s
assets=re.findall(r'(?:src|href)="((?:extensions/)?[\w.-]+\.(?:css|js))"',s)
assert all((base/f).is_file() for f in assets)
(base/'index.html').write_text(s)
archive=base.parent/'理论展馆V5-离线版.zip'
with ZipFile(archive,'w',ZIP_DEFLATED) as z:
    for name in ['index.html']+assets:z.write(base/name,'理论展馆V5/'+name)
with ZipFile(archive) as z:
    assert not z.testzip() and all(z.read('理论展馆V5/'+n)==(base/n).read_bytes() for n in ['index.html']+assets)
print('V5 · verified',len(assets)+1,'files')
