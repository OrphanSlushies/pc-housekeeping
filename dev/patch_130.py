import os
os.chdir('/home/user/pc-housekeeping/app/ui')
h = open('index.html').read()

h = h.replace("img-src 'self' data:;", "img-src 'self' data: hkc:; media-src 'self' hkc:;")
assert 'hkc:' in h

h = h.replace("""    <symbol id="i-folder" viewBox""", """    <symbol id="i-image" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></symbol>
    <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></symbol>
    <symbol id="i-music" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></symbol>
    <symbol id="i-save" viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14"/></symbol>
    <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
    <symbol id="i-folder" viewBox""", 1)

h = h.replace("""      <button class="nav" data-view="clean"><svg class="i"><use href="#i-broom"/></svg>Clean up</button>""",
"""      <button class="nav" data-view="clean"><svg class="i"><use href="#i-broom"/></svg>Clean up</button>
      <button class="nav" data-view="cache"><svg class="i"><use href="#i-image"/></svg>Cache viewer</button>""")

view = """      <!-- Cache viewer (CacheMonkey-style) -->
      <section class="view" id="v-cache">
        <div class="glass head">
          <div class="titles"><h1>Cache viewer</h1><span class="sub" id="cvSub">Images, GIFs, videos and audio that apps keep in their caches, including ones deleted in the app</span></div>
          <div class="grow"></div>
          <button class="btn" id="cvAdd"><svg class="i"><use href="#i-plus"/></svg>Add folder</button>
          <button class="btn" id="cvScan"><svg class="i"><use href="#i-refresh"/></svg>Scan</button>
        </div>
        <div class="glass toolbar cv-bar">
          <label class="ckall" title="Select all shown"><input type="checkbox" id="cvAll"></label>
          <select id="cvSrc"><option value="">All apps</option></select>
          <div class="seg" id="cvKind"><button type="button" data-k="" class="on">All</button><button type="button" data-k="image">Images</button><button type="button" data-k="gif">GIFs</button><button type="button" data-k="video">Videos</button><button type="button" data-k="audio">Audio</button></div>
          <select id="cvSort"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="big">Largest first</option><option value="small">Smallest first</option></select>
          <select id="cvMin"><option value="0">Any size</option><option value="10240">Over 10 KB</option><option value="102400">Over 100 KB</option><option value="1048576">Over 1 MB</option></select>
          <span class="muted small" id="cvCount"></span>
          <div class="grow"></div>
          <button class="btn sm" id="cvSave" disabled><svg class="i"><use href="#i-save"/></svg>Save</button>
          <button class="btn sm" id="cvDel" disabled><svg class="i"><use href="#i-bin"/></svg>Delete</button>
        </div>
        <div class="glass prog hidden" id="cvProg"><div class="top"><span class="lbl">Scanning caches</span><span class="nums"></span></div><div class="bar"><div class="fill"></div></div><div class="line"></div></div>
        <div class="glass card" id="cvSources"></div>
        <div class="cv-grid" id="cvGrid"></div>
        <div class="cv-more hidden" id="cvMoreWrap"><button class="btn" id="cvMore">Show more</button></div>
      </section>

      <!-- Startup apps -->
      <section class="view" id="v-startup">"""
h = h.replace("""      <!-- Startup apps -->
      <section class="view" id="v-startup">""", view, 1)
assert 'v-cache' in h

modal = """  <!-- Cache preview -->
  <div class="glass modal cv-modal" id="cvModal">
    <div class="modal-head"><h2 id="cvPTitle">Preview</h2><button class="btn ghost sm" data-close><svg class="i"><use href="#i-x"/></svg></button></div>
    <div class="modal-body" id="cvPBody"></div>
    <div class="modal-foot" id="cvPFoot"></div>
  </div>

  <div class="toast" id="toast"></div>"""
h = h.replace("""  <div class="toast" id="toast"></div>""", modal, 1)
open('index.html', 'w').write(h)

c = open('app.css').read()
c += """
/* Cache viewer (1.3.0) */
.cv-bar select { max-width: 220px; }
.cv-bar .ckall { display: inline-flex; padding: 0 4px; }
.cv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.cv-tile { position: relative; aspect-ratio: 1; border-radius: 14px; overflow: hidden; border: 1px solid var(--stroke); background: rgba(255,255,255,.05); cursor: pointer; transition: transform .12s, border-color .12s; }
.cv-tile:hover { transform: translateY(-2px); border-color: var(--stroke-2, rgba(255,255,255,.3)); }
.cv-tile.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent) inset; }
.cv-tile img, .cv-tile video { width: 100%; height: 100%; object-fit: cover; display: block; background: repeating-conic-gradient(rgba(255,255,255,.06) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
.cv-tile .ph { width: 100%; height: 100%; display: grid; place-items: center; color: var(--muted); }
.cv-tile .ph svg.i { width: 34px; height: 34px; }
.cv-tile .ck { position: absolute; top: 8px; left: 8px; width: 20px; height: 20px; border-radius: 6px; background: rgba(0,0,0,.45); display: grid; place-items: center; opacity: 0; transition: opacity .12s; }
.cv-tile:hover .ck, .cv-tile.sel .ck, .cv-grid.selecting .ck { opacity: 1; }
.cv-tile .tag { position: absolute; left: 6px; right: 6px; bottom: 6px; display: flex; justify-content: space-between; gap: 6px; font-size: 11px; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.8); pointer-events: none; }
.cv-tile .tag b { background: rgba(0,0,0,.5); border-radius: 6px; padding: 1px 6px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
.cv-tile .tag span { background: rgba(0,0,0,.5); border-radius: 6px; padding: 1px 6px; }
.cv-tile .play { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.cv-tile .play svg.i { width: 34px; height: 34px; fill: rgba(255,255,255,.9); stroke: none; filter: drop-shadow(0 2px 6px rgba(0,0,0,.6)); }
.cv-more { display: flex; justify-content: center; padding: 6px; }
.cv-modal { width: min(980px, calc(100vw - 40px)); }
.cv-modal .modal-body { display: grid; place-items: center; min-height: 240px; }
.cv-modal .modal-body img, .cv-modal .modal-body video { max-width: 100%; max-height: calc(100vh - 260px); border-radius: 10px; }
.cv-modal .modal-body audio { width: 100%; }
.cv-meta { font-size: 12px; color: var(--muted); word-break: break-all; margin-right: auto; }
.cv-src td { vertical-align: middle; }
.cv-src .acts { display: flex; gap: 6px; justify-content: flex-end; }
details.cv-details > summary { cursor: pointer; list-style: none; padding: 12px 16px; display: flex; align-items: center; gap: 8px; font-weight: 600; }
details.cv-details > summary::-webkit-details-marker { display: none; }
details.cv-details > summary .muted { font-weight: 400; }
details.cv-details > summary::after { content: '▾'; margin-left: auto; color: var(--muted); transition: transform .15s; }
details.cv-details:not([open]) > summary::after { transform: rotate(-90deg); }
"""
open('app.css', 'w').write(c)
print('ok')
