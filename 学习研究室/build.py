"""Build the portable page with Python 3. No network or third-party packages."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
page = (SRC / 'shell.html').read_text(encoding='utf-8')
for name in ['design.css', 'art.svg', 'topics.js', 'reader.js', 'partner.js']:
    slot = '<!-- ' + name + ' -->'
    assert page.count(slot) == 1, name
    page = page.replace(slot, (SRC / name).read_text(encoding='utf-8'))
(ROOT / 'index.html').write_text(page, encoding='utf-8')
print('Built index.html:', len(page.encode('utf-8')), 'bytes')
