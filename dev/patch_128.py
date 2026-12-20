import os
os.chdir('/home/user/pc-housekeeping/app/ui')
p = 'app.js'
s = open(p).read()
old = """  /* ── navigation ── */
  function show(view) {"""
new = """  /* ── layout: each page = pinned top (title + search/filter bars) and a list that scrolls under it ── */
  $$('.view').forEach((v) => {
    const top = document.createElement('div'); top.className = 'vtop';
    const body = document.createElement('div'); body.className = 'vbody';
    [...v.children].forEach((el) => {
      if (el.classList.contains('head') && !top.children.length) top.appendChild(el);
      else if (el.classList.contains('toolbar') && top.children.length) top.appendChild(el);
      else body.appendChild(el);
    });
    if (top.children.length) v.appendChild(top);
    v.appendChild(body);
  });
  const scroller = () => $('.view.on .vbody') || $('#main');

  /* ── navigation ── */
  function show(view) {"""
assert old in s
s = s.replace(old, new)
s = s.replace("    $('#main').scrollTop = 0;\n    if ((view", "    scroller().scrollTop = 0;\n    if ((view")
s = s.replace("const scroll = $('#main').scrollTop;", "const scroll = scroller().scrollTop;")
s = s.replace("    $('#main').scrollTop = scroll;", "    scroller().scrollTop = scroll;")
assert "$('#main').scrollTop" not in s
open(p, 'w').write(s)

c = open('app.css').read()
i = c.index("/* page header stays put while the page scrolls (1.2.7) */")
c = c[:i] + """/* pinned page tops: title + search/filter bars stay put, the rest scrolls underneath and fades out under them */
.main { overflow: visible; display: flex; flex-direction: column; gap: 12px; padding: 0 0 0 2px; margin-right: 0; min-height: 0; }
.main > .update-bar { flex: none; margin-right: 14px; }
.view.on { flex: 1; min-height: 0; gap: 0; }
.vtop { flex: none; display: flex; flex-direction: column; gap: 12px; margin-right: 14px; position: relative; z-index: 3; }
.vbody { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;
  padding: 12px 18px 30px 14px; margin: 0 -4px 0 -14px; scrollbar-gutter: stable;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 12px); mask-image: linear-gradient(to bottom, transparent 0, #000 12px); }
.vbody > * { flex: none; }
.vbody .glass { box-shadow: 0 6px 18px rgba(0, 0, 0, .22), inset 0 1px 0 rgba(255, 255, 255, .12); }
.vtop .glass { box-shadow: 0 8px 22px rgba(0, 0, 0, .28), inset 0 1px 0 rgba(255, 255, 255, .12); }
.vbody::-webkit-scrollbar { width: 8px; } .vbody::-webkit-scrollbar-track { margin: 14px 0 14px; }
.vbody::-webkit-scrollbar-thumb { background: var(--stroke); border-radius: 99px; border: 2px solid transparent; background-clip: padding-box; }
"""
open('app.css', 'w').write(c)
print('ok')
