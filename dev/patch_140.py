import os
os.chdir('/home/user/pc-housekeeping/app/ui')
h = open('index.html').read()
h = h.replace("""    <symbol id="i-folder" viewBox""", """    <symbol id="i-pie" viewBox="0 0 24 24"><path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></symbol>
    <symbol id="i-folder" viewBox""", 1)
h = h.replace("""      <button class="nav" data-view="cache">""", """      <button class="nav" data-view="disk"><svg class="i"><use href="#i-pie"/></svg>Disk space</button>
      <button class="nav" data-view="cache">""", 1)
view = """      <!-- Disk space (WinDirStat-style) -->
      <section class="view" id="v-disk">
        <div class="glass head">
          <div class="titles"><h1>Disk space</h1><span class="sub" id="dsSub">Pick a drive to see what's using the space</span></div>
          <div class="grow"></div>
          <button class="btn hidden" id="dsStop"><svg class="i"><use href="#i-x"/></svg>Stop</button>
          <button class="btn" id="dsPick"><svg class="i"><use href="#i-folder"/></svg>Scan a folder</button>
        </div>
        <div class="glass toolbar ds-bar">
          <button class="btn sm ghost" id="dsUp" disabled title="Up a folder">▲ Up</button>
          <div class="ds-crumbs" id="dsCrumbs"><span class="muted small">Nothing scanned yet</span></div>
          <div class="grow"></div>
          <select id="dsSort"><option value="size">Biggest first</option><option value="name">By name</option><option value="files">Most files</option></select>
        </div>
        <div class="ds-drives" id="dsDrives"></div>
        <div class="glass prog hidden" id="dsProg"><div class="top"><span class="lbl">Scanning</span><span class="nums"></span></div><div class="bar indet"><div class="fill"></div></div><div class="line"></div></div>
        <div class="glass card ds-main hidden" id="dsMain"><div class="ds-chart" id="dsChart"></div><div class="ds-list" id="dsList"></div></div>
        <div class="glass ds-types hidden" id="dsTypes"></div>
      </section>

      <!-- Cache viewer (CacheMonkey-style) -->"""
h = h.replace("""      <!-- Cache viewer (CacheMonkey-style) -->""", view, 1)
assert 'v-disk' in h
open('index.html', 'w').write(h)

c = open('app.css').read()
c += """
/* Disk space (1.4.0) */
.ds-bar .ds-crumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; min-width: 0; }
.ds-crumbs .crumb { background: none; border: 0; color: var(--text); font: inherit; font-weight: 600; padding: 4px 6px; border-radius: 8px; cursor: pointer; }
.ds-crumbs .crumb:hover { background: var(--hover, rgba(255,255,255,.08)); }
.ds-crumbs .crumb:last-child { color: var(--accent); }
.ds-crumbs .sep { color: var(--muted); }
.ds-drives { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.ds-drive { display: flex; align-items: center; gap: 14px; padding: 14px 16px; }
.ds-drive.on { border-color: var(--accent); }
.ds-drive .grow { flex: 1; min-width: 0; }
.ds-drive .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-donut { flex: none; }
.ds-donut-t { fill: var(--text); font-size: 13px; font-weight: 700; }
.ds-meter { height: 5px; border-radius: 99px; background: rgba(255,255,255,.1); margin-top: 7px; overflow: hidden; }
.ds-meter span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2, #a78bfa)); }
.ds-main { display: grid; grid-template-columns: minmax(260px, 400px) 1fr; align-items: start; }
@container (max-width: 820px) { .ds-main { grid-template-columns: 1fr; } .ds-chart { max-width: 380px; margin: 0 auto; } }
.ds-chart { position: relative; padding: 14px; }
.ds-sun { width: 100%; height: auto; display: block; }
.ds-seg { stroke: rgba(11,16,32,.55); stroke-width: 1; transition: opacity .12s, filter .12s; }
.ds-seg.dir { cursor: pointer; }
.ds-seg:hover { filter: brightness(1.25); }
.ds-seg.dim { opacity: .35; }
.ds-center { fill: rgba(255,255,255,.06); stroke: var(--stroke); cursor: pointer; }
.ds-center:hover { fill: rgba(255,255,255,.1); }
.ds-c1 { fill: var(--text); font-size: 17px; font-weight: 700; pointer-events: none; }
.ds-c2 { fill: var(--muted); font-size: 11px; pointer-events: none; }
.ds-tip { position: absolute; z-index: 5; pointer-events: none; display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 10px; background: var(--solid); border: 1px solid var(--stroke); box-shadow: 0 8px 24px rgba(0,0,0,.35); font-size: 12px; max-width: 260px; }
.ds-tip b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-tip span { color: var(--muted); }
.ds-list { min-width: 0; border-left: 1px solid var(--line); }
@container (max-width: 820px) { .ds-list { border-left: 0; border-top: 1px solid var(--line); } }
.ds-tbl { table-layout: fixed; }
.ds-tbl th:nth-child(2) { width: 24%; } .ds-tbl th:nth-child(3) { width: 90px; } .ds-tbl th:nth-child(4) { width: 80px; } .ds-tbl th:nth-child(5) { width: 84px; }
.ds-tbl tbody tr { cursor: pointer; }
.ds-tbl tbody tr.hl { background: var(--hover, rgba(255,255,255,.08)); }
.ds-name { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ds-name i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
.ds-name svg.i { width: 16px; height: 16px; color: var(--muted); }
.ds-name .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-tbl tr:not(.dir) .nm { font-weight: 500; }
.c-bar { white-space: nowrap; }
.ds-bar { display: inline-block; width: calc(100% - 44px); height: 6px; border-radius: 99px; background: rgba(255,255,255,.08); vertical-align: middle; margin-right: 6px; overflow: hidden; }
.ds-bar span { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.ds-acts { display: flex; gap: 2px; justify-content: flex-end; opacity: 0; transition: opacity .12s; }
.ds-tbl tr:hover .ds-acts { opacity: 1; }
.ds-acts .btn { padding: 5px 7px; }
@container (max-width: 640px) { .ds-tbl .c-bar, .ds-tbl .c-files, .ds-tbl th:nth-child(2), .ds-tbl th:nth-child(4) { display: none; } }
.ds-types { padding: 14px 16px; display: flex; flex-direction: column; gap: 7px; }
.ds-h { font-weight: 600; margin-bottom: 4px; }
.ds-type { display: grid; grid-template-columns: 140px 1fr 90px 110px; align-items: center; gap: 10px; font-size: 13px; }
.ds-type .ext { display: flex; align-items: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-type .ext i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
.ds-type .bar { height: 8px; border-radius: 99px; background: rgba(255,255,255,.08); overflow: hidden; }
.ds-type .bar span { display: block; height: 100%; border-radius: inherit; }
.ds-type .num { text-align: right; font-variant-numeric: tabular-nums; }
"""
open('app.css', 'w').write(c)

s = open('app.js').read()
ui = open('/home/user/pc-housekeeping/dev/disk_ui.js').read()
mark = "  /* ── cache viewer (CacheMonkey-style) ── */"
assert mark in s
s = s.replace(mark, ui + mark, 1)
s = s.replace("    if (view === 'cache' && !cv.loaded && !cv.scanning) scanCache();",
              "    if (view === 'cache' && !cv.loaded && !cv.scanning) scanCache();\n    if (view === 'disk' && !ds.drives.length) loadDrives();")
assert "loadDrives();" in s
open('app.js', 'w').write(s)

m = open('/home/user/pc-housekeeping/dev/mock.js').read()
m = m.replace("    cache: {", """    disk: (() => {
      const mk = (base, names, depth) => names.map((n, i) => { const size = Math.round(9e10 / Math.pow(i + 1.6, 1.7) / Math.pow(4, depth)); return { name: n, path: base + '\\\\' + n, dir: true, size, files: Math.round(size / 3e6),
        children: depth < 2 ? mk(base + '\\\\' + n, ['Library', 'Cache', 'Games', 'Media', 'Data', 'Logs', 'Temp'].slice(0, 6 - depth), depth + 1) : undefined }; });
      const top = mk('C:', ['Users', 'Program Files', 'Windows', 'ProgramData', 'Program Files (x86)', 'XboxGames', 'hiberfil'], 0);
      top.push({ name: 'pagefile.sys', path: 'C:\\\\pagefile.sys', dir: false, size: 17e9 }, { name: '1,204 smaller files', path: 'C:\\\\', dir: false, small: true, size: 3e8, files: 1204 });
      const size = top.reduce((n, c) => n + c.size, 0);
      return {
        drives: async () => [{ id: 'C:', label: 'Windows', size: 2e12, free: 6.1e11, fs: 'NTFS' }, { id: 'D:', label: 'Games', size: 4e12, free: 3.2e11, fs: 'NTFS' }, { id: 'E:', label: '', size: 1.2e11, free: 1e11, removable: true }],
        scan: async (p) => { await wait(600); return { path: p, size, files: 812345, dirs: 120222, seconds: 48 }; },
        view: async (p) => ({ path: p, root: 'C:\\\\', name: 'C:', size, files: 812345, children: top }),
        types: async () => [['', 4e11], ['dll', 1.2e11], ['mp4', 9e10], ['exe', 6e10], ['pak', 5e10], ['jpg', 2e10], ['log', 9e9]].map(([ext, s], i) => ({ ext, size: s, files: 1000 * (9 - i) })),
        pick: async () => null, cancel: async () => true, reveal: async () => true, open: async () => true, trash: async () => true, onProgress: () => () => {},
      };
    })(),
    cache: {""", 1)
open('/home/user/pc-housekeeping/dev/mock.js', 'w').write(m)
print('ok')
