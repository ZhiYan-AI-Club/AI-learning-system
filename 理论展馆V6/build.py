"""python -X utf8 理论展馆V6/build.py  |  仅组合本地素材。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re, sys
base=Path(__file__).resolve().parent
ext=base/'extensions'
partial='--preview' in sys.argv
parts=['opening','model','decision','atlas','study']
css=['opening','model','v5','exhibit','editorial'];js=['opening','model','decision','research','editorial']
def piece(n,suffix):
    p=ext/(n+'.'+suffix)
    if partial and n=='model':return ''
    return p.read_text(encoding='utf-8')
s=(base/'shell.html').read_text(encoding='utf-8').replace('<!-- scenes -->','\n'.join(piece(i,'html') for i in parts)).replace('<!-- LEDGER -->',piece('ledger','html')).replace('<!-- end -->',piece('end','html'))
assert '{{text:' not in s, '存在尚未替换的旧讲稿占位符'
s=s.replace('<!-- styles -->','\n'.join(f'<link rel="stylesheet" href="extensions/{n}.css">' for n in css if piece(n,'css')))
s=s.replace('<!-- scripts -->','\n'.join(f'<script src="extensions/{n}.js"></script>' for n in js if piece(n,'js')))
if partial:
    (base/'preview.html').write_text(s);sys.exit()
assert 'journey' not in s and '指南针' not in s
assets=re.findall(r'(?:src|href)="((?:extensions/)?[\w.-]+\.(?:css|js))"',s)
assert all((base/f).is_file() for f in assets)
(base/'index.html').write_text(s,encoding='utf-8')
archive=base.parent/'理论展馆V6-离线版.zip'
with ZipFile(archive,'w',ZIP_DEFLATED) as z:
    for name in ['index.html']+assets:z.write(base/name,base.name+'/'+name)
with ZipFile(archive) as z:
    assert not z.testzip() and all(z.read(base.name+'/'+n)==(base/n).read_bytes() for n in ['index.html']+assets)
print('V6 · verified',len(assets)+1,'files')
