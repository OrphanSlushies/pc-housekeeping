p = '/home/user/pc-housekeeping/app/ui/app.js'
s = open(p).read()
s = s.replace("""  function renderJunk() {
    const L = state.junk.list, S = state.junk.sel;""", """  state.junk.sort = JSON.parse(localStorage.getItem('hk-junk-sort') || '{"key":"size","dir":-1}');
  function renderJunk() {
    const S = state.junk.sel, so = state.junk.sort;
    const val = { name: (x) => x.name.toLowerCase(), files: (x) => x.files, size: (x) => x.size }[so.key] || (() => 0);
    const L = [...state.junk.list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * so.dir; });
    const th = (k, label, cls = '') => `<th class="sort ${cls}" data-k="${k}">${label}${so.key === k ? `<span class="arr">${so.dir === 1 ? '↑' : '↓'}</span>` : ''}</th>`;""")
s = s.replace("""<th>What</th><th class="num">Files</th><th class="num">Size</th></tr></thead><tbody>${""",
              """${th('name', 'What')}${th('files', 'Files', 'num')}${th('size', 'Size', 'num')}</tr></thead><tbody>${""")
s = s.replace("""    $('#junkAll').addEventListener('change', (e) => { state.junk.sel""", """    $$('#junkList th.sort').forEach((h) => h.addEventListener('click', () => {
      const k = h.dataset.k;
      state.junk.sort = so.key === k ? { key: k, dir: -so.dir } : { key: k, dir: k === 'name' ? 1 : -1 };
      localStorage.setItem('hk-junk-sort', JSON.stringify(state.junk.sort)); renderJunk();
    }));
    $('#junkAll').addEventListener('change', (e) => { state.junk.sel""")
s = s.replace("""    if (!L.length) { $('#wuList').innerHTML = `<div class="empty">${icon('check')}<div class="big">Windows is up to date</div>""",
              """    L.sort((a, b) => (b.size || 0) - (a.size || 0));
    if (!L.length) { $('#wuList').innerHTML = `<div class="empty">${icon('check')}<div class="big">Windows is up to date</div>""")
open(p, 'w').write(s)
print('sort' , s.count("hk-junk-sort"))

p = '/home/user/pc-housekeeping/app/ui/app.css'
c = open(p).read()
c = c.replace(".main { flex: 1; min-width: 0; overflow-y: auto; padding: 2px 4px 30px 2px; scrollbar-gutter: stable; }",
              ".main { flex: 1; min-width: 0; overflow-y: auto; padding: 2px 14px 30px 2px; margin-right: -6px; scrollbar-gutter: stable; }")
c = c.replace(".main::-webkit-scrollbar { width: 10px; }", ".main::-webkit-scrollbar { width: 8px; } .main::-webkit-scrollbar-track { margin: 6px 0 14px; }")
open(p, 'w').write(c)
print('css', '14px 30px' in c)

import shutil
from PIL import Image
kit = '/home/user/pc-housekeeping/dev/kit/'
for size in (16, 32, 48, 64, 128, 256, 512):
    shutil.copy(kit + 'tile%d.png' % size, '/home/user/pc-housekeeping/app/ui/icons/icon%d.png' % size)
Image.open(kit + 'tile256.png').save('/home/user/pc-housekeeping/build/icon.ico',
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('icons ok')
