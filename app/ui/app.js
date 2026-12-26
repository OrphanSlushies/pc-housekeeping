/* PC Housekeeping — window logic */
(() => {
  const hk = window.hk;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="i"><use href="#i-${id}"/></svg>`;
  const fmtBytes = (b) => {
    if (b == null || isNaN(b)) return '—';
    if (b < 1024) return `${b} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
    return `${b >= 100 ? b.toFixed(0) : b >= 10 ? b.toFixed(1) : b.toFixed(2)} ${u[i]}`;
  };
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  const fmtDate = (d) => {
    if (!d) return '';
    const m = String(d).match(/^(\d{4})(\d{2})(\d{2})$/);
    const m2 = String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dt = m ? new Date(+m[1], +m[2] - 1, +m[3]) : m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3]) : new Date(d);
    return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  let toastT;
  const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4000); };
  const busy = (btn, on) => { if (!btn) return; btn.disabled = on; btn.classList.toggle('busy', on); };
  const loading = (msg) => `<div class="loading"><div class="spinner"></div>${esc(msg)}</div>`;
  const errBox = (msg) => `<div class="empty"><div class="big bad">Something went wrong</div><div>${esc(msg)}</div></div>`;
  const setTile = (id, v, s, cls) => { const el = $('#t' + id); el.textContent = v; el.className = 'v ' + (cls || ''); $('#t' + id + 'S').textContent = s; };
  const setBadge = (id, n, warn) => { const el = $('#n' + id); el.textContent = n ? String(n) : ''; el.classList.toggle('warn', !!warn); };

  /* ── name + icon from App Icon Kit (1.2.8) ── */
  const paintBrand = (b) => {
    if (!b) return;
    document.title = b.name;
    $('#tbName').textContent = b.name;
    document.querySelectorAll('.brand-name').forEach((e) => (e.textContent = b.name));
    $('#tbIcon').src = b.icon || 'icons/icon64.png';
  };
  if (hk.brand) { hk.brand.get().then(paintBrand).catch(() => {}); hk.brand.onChange(paintBrand); }

  /* ── window buttons ── */
  const maxIcon = (m) => ($('#wcMax').innerHTML = m
    ? '<svg viewBox="0 0 10 10"><path d="M2.5 2.5V.5h7v7h-2"/><rect x=".5" y="2.5" width="7" height="7"/></svg>'
    : '<svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9"/></svg>', $('#wcMax').title = m ? 'Restore' : 'Maximize');
  $('#wcMin').addEventListener('click', () => hk.win('min'));
  $('#wcMax').addEventListener('click', async () => maxIcon(await hk.win('max')));
  $('#wcClose').addEventListener('click', () => hk.win('close'));
  hk.onMax(maxIcon);
  $('.titlebar').addEventListener('dblclick', (e) => { if (!e.target.closest('.wc')) hk.win('max').then(maxIcon); });

  /* ── layout: each page = pinned top (title + search/filter bars) and a list that scrolls under it ── */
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

  /* ── dropdowns: glass menus in place of Windows' plain ones (1.3.1) ── */
  let ddOpen = null;
  function ddClose() { if (!ddOpen) return; ddOpen.menu.remove(); ddOpen.btn.classList.remove('open'); ddOpen.btn.setAttribute('aria-expanded', 'false'); ddOpen = null; }
  function enhanceSelect(sel) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'dd'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="dd-label"></span><svg class="dd-caret" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    sel.classList.add('dd-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.after(btn);
    const sync = () => { const o = sel.options[sel.selectedIndex]; $('.dd-label', btn).textContent = o ? o.textContent : ''; btn.disabled = sel.disabled; };
    // keep the button's text right when code sets .value or rebuilds the options
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true });
    const pick = (v) => { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } ddClose(); btn.focus(); };
    const open = () => {
      if (ddOpen && ddOpen.btn === btn) return ddClose();
      ddClose();
      const menu = document.createElement('div');
      menu.className = 'dd-menu'; menu.setAttribute('role', 'listbox');
      menu.innerHTML = [...sel.options].map((o, i) => `<div class="dd-opt${o.selected ? ' on' : ''}" role="option" data-i="${i}" aria-selected="${o.selected}"><svg class="dd-check" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg><span>${esc(o.textContent)}</span></div>`).join('');
      document.body.appendChild(menu);
      const r = btn.getBoundingClientRect();
      menu.style.minWidth = r.width + 'px';
      const h = Math.min(menu.scrollHeight, 320);
      const below = window.innerHeight - r.bottom - 12;
      menu.style.left = Math.min(r.left, window.innerWidth - menu.offsetWidth - 10) + 'px';
      menu.style.top = (below >= h || below > r.top ? r.bottom + 6 : r.top - 6 - h) + 'px';
      menu.style.maxHeight = Math.max(120, Math.min(320, below >= h || below > r.top ? below : r.top - 12)) + 'px';
      let hi = sel.selectedIndex;
      const mark = () => $$('.dd-opt', menu).forEach((el, i) => { el.classList.toggle('hi', i === hi); if (i === hi) el.scrollIntoView({ block: 'nearest' }); });
      mark();
      menu.addEventListener('mousedown', (e) => e.preventDefault());
      menu.addEventListener('click', (e) => { const o = e.target.closest('.dd-opt'); if (o) pick(sel.options[+o.dataset.i].value); });
      menu.addEventListener('mousemove', (e) => { const o = e.target.closest('.dd-opt'); if (o && +o.dataset.i !== hi) { hi = +o.dataset.i; $$('.dd-opt', menu).forEach((el, i) => el.classList.toggle('hi', i === hi)); } });
      btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
      ddOpen = { btn, menu, key: (e) => {
        const n = sel.options.length;
        if (e.key === 'ArrowDown') { hi = Math.min(n - 1, hi + 1); mark(); }
        else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); mark(); }
        else if (e.key === 'Home') { hi = 0; mark(); }
        else if (e.key === 'End') { hi = n - 1; mark(); }
        else if (e.key === 'Enter' || e.key === ' ') { if (hi >= 0) pick(sel.options[hi].value); }
        else if (e.key === 'Escape' || e.key === 'Tab') { ddClose(); }
        else return;
        e.preventDefault();
      } };
    };
    btn.addEventListener('click', open);
    btn.addEventListener('keydown', (e) => {
      if (ddOpen && ddOpen.btn === btn) return ddOpen.key(e);
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); }
    });
    sync();
  }
  $$('select').forEach(enhanceSelect);
  document.addEventListener('mousedown', (e) => { if (ddOpen && !ddOpen.menu.contains(e.target) && !ddOpen.btn.contains(e.target)) ddClose(); });
  window.addEventListener('resize', ddClose);
  document.addEventListener('scroll', (e) => { if (ddOpen && !ddOpen.menu.contains(e.target)) ddClose(); }, true);

  /* ── navigation ── */
  function show(view) {
    $$('.nav[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + view));
    scroller().scrollTop = 0;
    if ((view === 'apps' || view === 'wg') && !state.apps.loaded && !state.apps.loading) loadApps();
    if (view === 'clean' && !state.clean.scanned) scanClean();
    if (view === 'startup' && !state.st.loaded) loadStartup();
    if (view === 'drv' && !state.drv.loaded) loadDrivers();
    if (view === 'cache' && !cv.loaded && !cv.scanning) scanCache();
    if (view === 'disk' && !ds.drives.length) loadDrives();
  }
  $$('.nav[data-view]').forEach((b) => { b.title = b.childNodes[1] ? b.childNodes[1].textContent.trim() : ''; b.addEventListener('click', () => show(b.dataset.view)); });
  $$('.tile[data-go]').forEach((t) => t.addEventListener('click', (e) => { if (!e.target.closest('button')) show(t.dataset.go); }));

  /* ── drawer / modal ── */
  const scrim = $('#scrim');
  const openPanel = (el) => { el.classList.add('open'); scrim.classList.add('on'); };
  const closePanels = () => { if (state.apps.running) return; $$('.drawer.open, .modal.open').forEach((e) => e.classList.remove('open')); scrim.classList.remove('on'); };
  scrim.addEventListener('click', closePanels);
  $$('[data-close]').forEach((b) => b.addEventListener('click', closePanels));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanels(); });
  $('#settingsBtn').addEventListener('click', () => openPanel($('#settings')));

  /* ── settings ── */
  function paintLook() {
    const t = window.HK_theme.get();
    $$('#uiSel button').forEach((b) => b.classList.toggle('on', b.dataset.ui === t.ui));
    $$('#modeSel button').forEach((b) => b.classList.toggle('on', b.dataset.m === t.mode));
    $('#modeRow').classList.toggle('hidden', t.ui !== 'clean');
  }
  $$('#uiSel button').forEach((b) => b.addEventListener('click', () => { window.HK_theme.set({ ui: b.dataset.ui }); paintLook(); }));
  $$('#modeSel button').forEach((b) => b.addEventListener('click', () => { window.HK_theme.set({ mode: b.dataset.m }); paintLook(); }));
  paintLook();
  const optAuto = $('#optAuto');
  optAuto.checked = localStorage.getItem('hk-auto') !== '0';
  optAuto.addEventListener('change', () => localStorage.setItem('hk-auto', optAuto.checked ? '1' : '0'));

  const state = {
    wu: { list: [], sel: new Set() },
    wg: { list: [], sel: new Set(), status: {} },
    apps: { list: [], sel: new Set(), sizes: {}, icons: {}, sort: { key: 'name', dir: 1 }, loaded: false, loading: false, running: false },
    clean: { scanned: false },
  };

  /* ── Windows Update ── */
  async function checkWu() {
    const btn = $('#wuCheck'); busy(btn, true);
    $('#wuList').innerHTML = loading('Asking Windows Update… this can take a minute.');
    setTile('Wu', '…', 'Checking…');
    try {
      const r = await hk.wu.list();
      state.wu.list = r.updates || []; state.wu.checked = true;
      state.wu.sel = new Set(state.wu.list.map((u) => u.id));
      $('#wuReboot').classList.toggle('hidden', !r.rebootPending);
      renderWu();
      const n = state.wu.list.length;
      setTile('Wu', n ? plural(n, 'update') : 'Up to date', n ? fmtBytes(state.wu.list.reduce((a, u) => a + (u.size || 0), 0)) + ' to download' + (r.rebootPending ? ' · restart pending' : '') : r.rebootPending ? 'Restart pending to finish updates' : 'Nothing to install', n ? 'warn' : 'good');
      setBadge('Wu', n);
      renderDrvUpdates();
    } catch (e) {
      $('#wuList').innerHTML = errBox(e.message);
      state.wu.checked = true; renderDrvUpdates();
      setTile('Wu', 'Error', e.message.slice(0, 80), 'bad');
    }
    busy(btn, false);
  }
  function renderWu() {
    const L = state.wu.list;
    $('#wuInstall').disabled = !state.wu.sel.size;
    L.sort((a, b) => (b.size || 0) - (a.size || 0));
    if (!L.length) { $('#wuList').innerHTML = `<div class="empty">${icon('check')}<div class="big">Windows is up to date</div><div>No updates waiting.</div></div>`; return; }
    $('#wuList').innerHTML = `<table class="tbl"><thead><tr><th class="ck"><input type="checkbox" id="wuAll" ${state.wu.sel.size === L.length ? 'checked' : ''}></th><th>Update</th><th>Type</th><th class="num">Size</th></tr></thead><tbody>${
      L.map((u) => `<tr data-id="${esc(u.id)}" class="${state.wu.sel.has(u.id) ? 'sel' : ''}"><td class="ck"><input type="checkbox" ${state.wu.sel.has(u.id) ? 'checked' : ''}></td>
        <td><div class="nm">${esc(u.title)}</div><div class="pub">${u.kb ? 'KB' + esc(u.kb) + ' · ' : ''}${esc(u.date || '')}${u.downloaded ? ' · downloaded' : ''}</div></td>
        <td class="nowrap">${u.driver ? '<span class="badge acc">Driver</span>' : `<span class="badge">${esc(u.category || 'Update')}</span>`} ${u.severity ? `<span class="badge ${u.severity === 'Critical' ? 'bad' : 'warn'}">${esc(u.severity)}</span>` : ''}</td>
        <td class="num">${u.size ? fmtBytes(u.size) : ''}</td></tr>`).join('')}</tbody></table>`;
    $('#wuAll').addEventListener('change', (e) => { state.wu.sel = new Set(e.target.checked ? L.map((u) => u.id) : []); renderWu(); });
    $$('#wuList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      const id = tr.dataset.id; state.wu.sel.has(id) ? state.wu.sel.delete(id) : state.wu.sel.add(id); renderWu();
    }));
  }
  $('#wuCheck').addEventListener('click', checkWu);
  $('#wuOpen').addEventListener('click', () => hk.open('ms-settings:windowsupdate'));
  $('#wuInstall').addEventListener('click', async () => {
    const ids = [...state.wu.sel]; if (!ids.length) return;
    const prog = $('#wuProg'); prog.classList.remove('hidden');
    $('.line', prog).textContent = 'Starting…'; $('.nums', prog).textContent = plural(ids.length, 'update');
    busy($('#wuInstall'), true); busy($('#wuCheck'), true);
    const off = hk.wu.onProgress((line) => { $('.line', prog).textContent = line; });
    try {
      const r = await hk.wu.install(ids);
      const ok = (r.results || []).filter((x) => x.ok).length, bad = (r.results || []).length - ok;
      toast(`${plural(ok, 'update')} installed${bad ? `, ${bad} failed` : ''}${r.reboot ? '. Restart to finish.' : '.'}`);
    } catch (e) { toast('Install failed: ' + e.message); }
    off(); prog.classList.add('hidden'); busy($('#wuInstall'), false); busy($('#wuCheck'), false);
    checkWu();
  });

  /* ── NVIDIA ── */
  async function checkNv() {
    const btn = $('#nvCheck'); busy(btn, true);
    $('#nvBox').innerHTML = loading('Checking your graphics card and NVIDIA\'s latest driver…');
    setTile('Nv', '…', 'Checking…');
    try {
      const r = await hk.nv.check();
      state.nv = r;
      renderNv();
      if (!r.found) { setTile('Nv', 'No NVIDIA GPU', 'No NVIDIA graphics card found'); setBadge('Nv', 0); }
      else if (r.error) { setTile('Nv', r.installed || '?', r.error, 'warn'); setBadge('Nv', 0); }
      else if (r.newer) { setTile('Nv', r.latest + ' ready', `You have ${r.installed} · released ${r.date}`, 'warn'); setBadge('Nv', 1); }
      else { setTile('Nv', 'Up to date', `${r.installed} on ${r.gpu.replace(/^NVIDIA\s+/i, '')}`, 'good'); setBadge('Nv', 0); }
    } catch (e) { $('#nvBox').innerHTML = errBox(e.message); setTile('Nv', 'Error', e.message.slice(0, 80), 'bad'); }
    busy(btn, false);
  }
  function renderNv() {
    const r = state.nv;
    if (!r.found) { $('#nvBox').innerHTML = `<div class="empty"><div class="big">No NVIDIA graphics card found</div><div>This PC doesn't seem to have an NVIDIA GPU.</div></div>`; return; }
    $('#nvBox').innerHTML = `<div class="gpu">
      <div class="name"><div class="logo">${icon('gpu')}</div><div><h2>${esc(r.gpu)}</h2><div class="muted small">${r.newer ? 'A newer Game Ready driver is out' : r.error ? '' : 'You have the latest Game Ready driver'}</div></div></div>
      <div class="ver-box"><div class="k">Installed</div><div class="v">${esc(r.installed || '?')}</div></div>
      <div class="ver-box ${r.newer ? 'new' : ''}"><div class="k">Latest Game Ready</div><div class="v">${esc(r.latest || '—')}</div><div class="muted small">${r.latest ? `${esc(r.date)} · ${esc(r.size)}` : ''}</div></div>
      ${r.error ? `<div class="acts"><span class="warn">${esc(r.error)}</span></div>` : `<div class="acts">
        ${r.newer ? `<button class="btn primary" id="nvGet">${icon('down')}Download &amp; install ${esc(r.latest)}</button>` : `<button class="btn" id="nvGet">${icon('down')}Reinstall ${esc(r.latest)}</button>`}
        ${r.details ? `<button class="btn ghost" id="nvNotes">${icon('ext')}Release notes</button>` : ''}
      </div>`}</div>`;
    const get = $('#nvGet'); if (get) get.addEventListener('click', () => downloadNv(get));
    const notes = $('#nvNotes'); if (notes) notes.addEventListener('click', () => hk.open(r.details));
  }
  async function downloadNv(btn) {
    const r = state.nv; busy(btn, true);
    const prog = $('#nvProg'); prog.classList.remove('hidden');
    const off = hk.nv.onProgress(({ got, total }) => {
      $('.fill', prog).style.width = total ? `${(got / total) * 100}%` : '20%';
      $('.nums', prog).textContent = `${fmtBytes(got)}${total ? ' of ' + fmtBytes(total) : ''}`;
    });
    try { await hk.nv.download(r.url, r.latest); toast("NVIDIA's installer is open. Follow its steps to finish."); }
    catch (e) { toast('Download failed: ' + e.message); }
    off(); busy(btn, false);
    setTimeout(() => prog.classList.add('hidden'), 3000);
  }
  $('#nvCheck').addEventListener('click', checkNv);

  /* ── winget ── */
  async function checkWg() {
    const btn = $('#wgCheck'); busy(btn, true);
    $('#wgList').innerHTML = loading('Asking winget which apps have updates…');
    setTile('Wg', '…', 'Checking…');
    try {
      const r = await hk.wg.list();
      if (r.missing) {
        $('#wgList').innerHTML = `<div class="empty"><div class="big">winget isn't installed</div><div>Install <a id="getWinget">App Installer from the Microsoft Store</a>, then check again.</div></div>`;
        $('#getWinget').addEventListener('click', () => hk.open('https://apps.microsoft.com/detail/9NBLGGH4NNS1'));
        setTile('Wg', 'winget missing', 'Install App Installer to check app updates', 'warn');
      } else {
        state.wg.list = r.apps; state.wg.status = {}; state.wg.loaded = true;
        state.wg.sel = new Set(r.apps.filter((a) => !a.explicit).map((a) => a.id));
        renderWg();
        const n = r.apps.length;
        setTile('Wg', n ? plural(n, 'update') : 'All up to date', n ? r.apps.slice(0, 3).map((a) => a.name).join(', ') + (n > 3 ? '…' : '') : 'Every app winget knows is current', n ? 'warn' : 'good');
        setBadge('Wg', n);
      }
    } catch (e) { $('#wgList').innerHTML = errBox(e.message); setTile('Wg', 'Error', e.message.slice(0, 80), 'bad'); }
    busy(btn, false);
  }
  function renderWg() {
    const L = state.wg.list, S = state.wg.sel, st = state.wg.status;
    $('#wgUpdate').disabled = !S.size || state.wg.running;
    $('#wgAll').disabled = !L.length || state.wg.running;
    if (!L.length) { $('#wgList').innerHTML = `<div class="empty">${icon('check')}<div class="big">All your apps are up to date</div><div>Nothing for winget to update.</div></div>`; return; }
    const stCell = (id) => {
      const s = st[id];
      if (!s) return '';
      if (s === 'busy') return '<span class="badge acc"><span class="dot busy"></span>Updating</span>';
      if (s === 'wait') return '<span class="badge">Queued</span>';
      if (s.ok) return '<span class="badge good">Updated</span>';
      return `<span class="badge bad" title="${esc(s.message || '')}">Failed</span>`;
    };
    $('#wgList').innerHTML = `<table class="tbl"><thead><tr><th class="ck"><input type="checkbox" id="wgAllCk" ${S.size === L.length ? 'checked' : ''}></th><th>App</th><th>Version</th><th></th></tr></thead><tbody>${
      L.map((a) => `<tr data-id="${esc(a.id)}" class="${S.has(a.id) ? 'sel' : ''}"><td class="ck"><input type="checkbox" ${S.has(a.id) ? 'checked' : ''}></td>
        <td><div class="appcell">${letterIco(a.name, wgAppKey(a))}<div class="txt"><div class="nm">${esc(a.name)}</div><div class="pub mono">${esc(a.id)}${a.explicit ? ' · pinned, only updates when picked' : ''}</div></div></div></td>
        <td class="ver">${esc(a.version)} → <b>${esc(a.available)}</b></td><td class="num">${stCell(a.id)}</td></tr>`).join('')}</tbody></table>`;
    $('#wgAllCk').addEventListener('change', (e) => { state.wg.sel = new Set(e.target.checked ? L.map((a) => a.id) : []); renderWg(); });
    $$('#wgList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      if (state.wg.running) return;
      const id = tr.dataset.id; S.has(id) ? S.delete(id) : S.add(id); renderWg();
    }));
  }
  async function runWg(ids) {
    if (!ids.length) return;
    state.wg.running = true;
    ids.forEach((id) => (state.wg.status[id] = 'wait')); renderWg();
    const prog = $('#wgProg'); prog.classList.remove('hidden');
    const off = hk.wg.onProgress(({ id, index, total, line }) => {
      ids.slice(0, index).forEach((x) => { if (state.wg.status[x] === 'busy') state.wg.status[x] = { ok: true }; });
      if (state.wg.status[id] !== 'busy') { state.wg.status[id] = 'busy'; renderWg(); }
      $('.nums', prog).textContent = `${index + 1} of ${total}`;
      $('.fill', prog).style.width = `${(index / total) * 100}%`;
      const a = state.wg.list.find((x) => x.id === id);
      $('.line', prog).textContent = `${a ? a.name : id}: ${line}`;
    });
    let res = [];
    try { res = await hk.wg.upgrade(ids); } catch (e) { toast('Update failed: ' + e.message); }
    off();
    res.forEach((r) => (state.wg.status[r.id] = r));
    $('.fill', prog).style.width = '100%';
    state.wg.running = false;
    const ok = res.filter((r) => r.ok).length;
    toast(`${plural(ok, 'app')} updated${res.length - ok ? `, ${res.length - ok} failed (hover "Failed" for why)` : ''}.`);
    state.wg.list = state.wg.list.filter((a) => !(state.wg.status[a.id] && state.wg.status[a.id].ok));
    ids.forEach((id) => { if (state.wg.status[id] && state.wg.status[id].ok) state.wg.sel.delete(id); });
    renderWg(); setBadge('Wg', state.wg.list.length);
    setTile('Wg', state.wg.list.length ? plural(state.wg.list.length, 'update') : 'All up to date', state.wg.list.length ? 'Some updates still waiting' : 'Every app winget knows is current', state.wg.list.length ? 'warn' : 'good');
    setTimeout(() => prog.classList.add('hidden'), 2500);
  }
  $('#wgCheck').addEventListener('click', checkWg);
  $('#wgUpdate').addEventListener('click', () => runWg([...state.wg.sel]));
  $('#wgAll').addEventListener('click', () => runWg(state.wg.list.map((a) => a.id)));

  /* ── installed apps ── */
  const SYS_RX = /^(Microsoft (Visual C\+\+|\.NET|Windows Desktop Runtime|ASP\.NET|Edge WebView2|Update Health|GameInput|Windows SDK)|Windows (SDK|Software Development Kit|Driver Package)|NVIDIA (PhysX|Graphics Driver|HD Audio|FrameView|USBC|Install Application|Container|Display)|Realtek|Intel\(R\)|AMD (Chipset|Software)|Vulkan Run|DirectX)/i;
  const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  function letterIco(name, key) {
    if (key && state.apps.icons[key]) return `<span class="ico img"><img src="${state.apps.icons[key]}" alt=""></span>`;
    const h = hue(name || '?');
    return `<span class="ico letter" style="--c1:hsl(${h} 75% 60%);--c2:hsl(${(h + 40) % 360} 70% 48%)">${esc((String(name || '?').match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase())}</span>`;
  }
  // match a winget update to its Installed apps entry, so it can borrow that app's icon
  const wgKeyCache = {};
  function wgAppKey(w) {
    if (!state.apps.loaded) return null;
    if (w.id in wgKeyCache) return wgKeyCache[w.id];
    const low = (t) => String(t || '').toLowerCase().replace(/[…]|\.{3}$/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
    const wn = low(w.name), idTail = low(String(w.id).split('.').slice(1).join(' '));
    const arp = String(w.id).match(/^ARP\\[^\\]+\\[^\\]+\\(.+)$/);
    let best = null, bestScore = 0;
    for (const a of state.apps.list) {
      if (arp && a.code && a.code.toLowerCase() === arp[1].toLowerCase()) { best = a; break; }
      const an = low(a.name);
      let sc = 0;
      if (an === wn) sc = 100;
      else if (wn.length > 3 && (an.startsWith(wn) || wn.startsWith(an))) sc = 80 - Math.abs(an.length - wn.length) / 10;
      else if (idTail && idTail.length > 3 && an.replace(/ /g, '').includes(idTail.replace(/ /g, ''))) sc = 50;
      if (sc > bestScore) { bestScore = sc; best = a; }
    }
    const k = best ? best.key : null;
    if (Object.keys(state.apps.icons).length) wgKeyCache[w.id] = k; // cache once icons exist
    return k;
  }
  const appSize = (a) => state.apps.sizes[a.key] ?? (a.estSize ? a.estSize * 1024 : null);

  async function loadApps() {
    state.apps.loading = true;
    const btn = $('#appsRefresh'); busy(btn, true);
    $('#appsList').innerHTML = loading('Reading installed apps…');
    setTile('Apps', '…', 'Reading…');
    try {
      state.apps.list = await hk.apps.list();
      state.apps.loaded = true;
      state.apps.sel.clear();
      renderApps();
      updateAppsTile();
      hk.apps.sizes().then(() => { renderApps(); updateAppsTile(); });
      loadIcons();
    } catch (e) { $('#appsList').innerHTML = errBox(e.message); setTile('Apps', 'Error', e.message.slice(0, 80), 'bad'); }
    state.apps.loading = false; busy(btn, false);
  }
  function updateAppsTile() {
    const L = state.apps.list;
    const total = L.reduce((n, a) => n + (appSize(a) || 0), 0);
    setTile('Apps', plural(L.length, 'app'), total ? `About ${fmtBytes(total)} on disk` : 'Measuring sizes…');
  }
  async function loadIcons() {
    const keys = state.apps.list.map((a) => a.key);
    let i = 0, dirty = false;
    const worker = async () => {
      while (i < keys.length) {
        const k = keys[i++];
        try { const d = await hk.apps.icon(k); if (d) { state.apps.icons[k] = d; dirty = true; } } catch {}
      }
    };
    const tick = setInterval(() => { if (dirty) { dirty = false; renderApps(); if (state.wg.loaded) renderWg(); } }, 400);
    await Promise.all([worker(), worker(), worker()]);
    clearInterval(tick); renderApps(); if (state.wg.loaded) renderWg();
  }
  let sizeT;
  hk.apps.onSize(({ key, size }) => {
    state.apps.sizes[key] = size;
    clearTimeout(sizeT); sizeT = setTimeout(() => { renderApps(); updateAppsTile(); }, 250);
  });

  function visibleApps() {
    const q = $('#appsQ').value.trim().toLowerCase();
    const hide = $('#appsHideSys').checked;
    let L = state.apps.list.filter((a) => (!hide || !SYS_RX.test(a.name)) && (!q || (a.name + ' ' + a.publisher).toLowerCase().includes(q)));
    const { key, dir } = state.apps.sort;
    const val = { name: (a) => a.name.toLowerCase(), publisher: (a) => (a.publisher || '~').toLowerCase(), size: (a) => -(appSize(a) || 0), date: (a) => -(+a.date || 0) }[key];
    L.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || a.name.localeCompare(b.name); });
    return L;
  }
  function renderApps() {
    if (!state.apps.loaded) return;
    const L = visibleApps(), S = state.apps.sel;
    const scroll = scroller().scrollTop;
    $('#appsCount').textContent = `${L.length} of ${state.apps.list.length} shown`;
    const sortKey = state.apps.sort.key;
    const th = (k, label, cls = '') => `<th class="sort ${cls}" data-k="${k}">${label}${sortKey === k ? `<span class="arr">${state.apps.sort.dir === 1 ? '↓' : '↑'}</span>` : ''}</th>`;
    const allOn = L.length && L.every((a) => S.has(a.key));
    $('#appsList').innerHTML = !L.length ? `<div class="empty"><div class="big">No apps match</div><div>Try a different search.</div></div>` :
      `<table class="tbl tbl-apps"><thead><tr><th class="ck"><input type="checkbox" id="appsAll" ${allOn ? 'checked' : ''}></th>${th('name', 'Name', 'c-name')}${th('publisher', 'Publisher', 'c-pub')}<th class="c-ver">Version</th>${th('date', 'Installed', 'c-date')}${th('size', 'Size', 'num c-size')}</tr></thead><tbody>${
      L.map((a) => {
        const sz = appSize(a);
        return `<tr data-k="${esc(a.key)}" class="${S.has(a.key) ? 'sel' : ''}"><td class="ck"><input type="checkbox" ${S.has(a.key) ? 'checked' : ''}></td>
        <td><div class="appcell">${letterIco(a.name, a.key)}<div class="txt"><div class="nm" title="${esc(a.name)}">${esc(a.name)}</div><div class="pub sub2">${[a.publisher, a.version].filter(Boolean).map(esc).join(' · ')}</div>${a.user ? '<div class="pub">Just for you</div>' : ''}</div></div></td>
        <td class="pub c-pub" title="${esc(a.publisher)}">${esc(a.publisher)}</td><td class="ver c-ver" title="${esc(a.version)}">${esc(a.version)}</td><td class="nowrap pub c-date">${fmtDate(a.date)}</td>
        <td class="num">${sz ? fmtBytes(sz) : '<span class="muted">—</span>'}</td></tr>`;
      }).join('')}</tbody></table>`;
    scroller().scrollTop = scroll;
    const all = $('#appsAll');
    if (all) all.addEventListener('change', (e) => { L.forEach((a) => (e.target.checked ? S.add(a.key) : S.delete(a.key))); renderApps(); });
    $$('#appsList th.sort').forEach((h) => h.addEventListener('click', () => {
      const k = h.dataset.k; const s = state.apps.sort;
      if (s.key === k) s.dir *= -1; else { s.key = k; s.dir = 1; }
      $('#appsSort').value = k; renderApps();
    }));
    $$('#appsList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      const k = tr.dataset.k; S.has(k) ? S.delete(k) : S.add(k); renderApps();
    }));
    const selApps = state.apps.list.filter((a) => S.has(a.key));
    $('#appsSel').classList.toggle('hidden', !selApps.length);
    const selSize = selApps.reduce((n, a) => n + (appSize(a) || 0), 0);
    $('#appsSelTxt').innerHTML = `<b>${plural(selApps.length, 'app')}</b> selected${selSize ? ` · about ${fmtBytes(selSize)}` : ''}`;
  }
  $('#appsQ').addEventListener('input', renderApps);
  $('#appsHideSys').addEventListener('change', renderApps);
  $('#appsSort').addEventListener('change', (e) => { state.apps.sort = { key: e.target.value, dir: 1 }; renderApps(); });
  $('#appsRefresh').addEventListener('click', loadApps);
  $('#appsSelClear').addEventListener('click', () => { state.apps.sel.clear(); renderApps(); });

  /* uninstall flow */
  let plan = [];
  $('#appsUninstall').addEventListener('click', async () => {
    const keys = [...state.apps.sel]; if (!keys.length) return;
    const btn = $('#appsUninstall'); busy(btn, true);
    $('#unTitle').textContent = `Uninstall ${plural(keys.length, 'app')}`;
    $('#unBody').innerHTML = loading('Looking for each app\'s folders…'); $('#unFoot').innerHTML = '';
    openPanel($('#unModal'));
    try { plan = await hk.apps.plan(keys); } catch (e) { $('#unBody').innerHTML = errBox(e.message); busy(btn, false); return; }
    busy(btn, false);
    renderPlan();
  });
  function renderPlan() {
    const total = () => plan.reduce((n, p) => n + p.folders.filter((f) => f.checked).reduce((m, f) => m + (f.size || 0), 0), 0);
    $('#unBody').innerHTML = `<div class="muted small">Each app's own uninstaller runs first. Then the folders you tick below are deleted for good.</div>` +
      plan.map((p, i) => `<div class="plan" data-i="${i}">
        <div class="ph">${letterIco(p.name, p.key)}<div class="grow"><div class="nm">${esc(p.name)}</div><div class="pub">${esc(p.publisher || '')}</div></div><span class="badge ${/silent/i.test(p.method) ? 'good' : 'warn'}">${esc(p.method)}</span></div>
        ${p.folders.length ? p.folders.map((f, j) => `<label class="folder"><input type="checkbox" data-j="${j}" ${f.checked ? 'checked' : ''}><span class="p" title="${esc(f.path)}">${esc(f.path)}</span><span class="badge kind">${esc(f.kind)}</span><span class="sz">${fmtBytes(f.size)}</span></label>`).join('')
          : '<div class="folder muted">No leftover folders found</div>'}
      </div>`).join('') +
      `<label class="tog"><input type="checkbox" id="unForce"><span></span>If an uninstaller fails, delete the ticked folders anyway</label>`;
    $('#unFoot').innerHTML = `<span class="grow muted" id="unTotal"></span><button class="btn ghost" data-cancel>Cancel</button><button class="btn bad" id="unGo">${icon('bin')}Uninstall ${plural(plan.length, 'app')}</button>`;
    const paintTotal = () => ($('#unTotal').textContent = total() ? `Frees about ${fmtBytes(total())} of folders` : '');
    paintTotal();
    $$('#unBody .plan input[data-j]').forEach((c) => c.addEventListener('change', () => {
      plan[+c.closest('.plan').dataset.i].folders[+c.dataset.j].checked = c.checked; paintTotal();
    }));
    $('[data-cancel]', $('#unFoot')).addEventListener('click', closePanels);
    $('#unGo').addEventListener('click', runUninstall);
  }
  async function runUninstall() {
    const force = $('#unForce').checked;
    const items = plan.map((p) => ({ key: p.key, folders: p.folders.filter((f) => f.checked).map((f) => f.path) }));
    state.apps.running = true;
    $('#unTitle').textContent = 'Uninstalling…';
    const row = (p) => `<div class="plan" id="up-${plan.indexOf(p)}"><div class="ph">${letterIco(p.name, p.key)}<div class="grow"><div class="nm">${esc(p.name)}</div><div class="status-line muted" data-st>Waiting</div></div></div></div>`;
    $('#unBody').innerHTML = `<div class="glass prog" style="box-shadow:none"><div class="top"><span class="lbl" id="unLbl">Starting…</span><span class="nums" id="unNums"></span></div><div class="bar"><div class="fill" id="unFill"></div></div></div>` + plan.map(row).join('');
    $('#unFoot').innerHTML = `<span class="grow muted small" id="unHint">Some apps show their own uninstall window. Follow its steps.</span>`;
    const setSt = (i, html) => { const el = $(`#up-${i} [data-st]`); if (el) el.innerHTML = html; };
    const off = hk.apps.onProgress(({ key, name, index, total, stage, method, ok }) => {
      const i = plan.findIndex((p) => p.key === key);
      $('#unNums').textContent = `${index + 1} of ${total}`;
      $('#unFill').style.width = `${((index + (stage === 'done' ? 1 : 0.4)) / total) * 100}%`;
      if (stage === 'uninstalling') { $('#unLbl').textContent = `Uninstalling ${name}`; setSt(i, `<span class="dot busy"></span>Running uninstaller · ${esc(method)}`); }
      if (stage === 'waiting') {
        setSt(i, `<span class="dot busy"></span>Waiting for the uninstaller window to finish… <a data-w="done">It's done</a> · <a data-w="skip">Skip</a>`);
        $$(`#up-${i} [data-w]`).forEach((a) => a.addEventListener('click', () => hk.apps.wait(a.dataset.w)));
      }
      if (stage === 'cleaning') setSt(i, '<span class="dot busy"></span>Deleting leftover folders…');
      if (stage === 'done' && !ok) setSt(i, '<span class="dot warn"></span>Not finished');
    });
    let res = [];
    try { res = await hk.apps.uninstall(items, { force }); } catch (e) { toast('Uninstall failed: ' + e.message); }
    off();
    state.apps.running = false;
    let freed = 0, removed = 0;
    res.forEach((r) => {
      const i = plan.findIndex((p) => p.key === r.key);
      freed += r.freed || 0; if (r.ok) removed++;
      const fails = (r.folders || []).filter((f) => !f.ok);
      setSt(i, `<span class="dot ${r.ok ? 'good' : 'warn'}"></span>${esc(r.message)}${r.freed ? ` · freed ${fmtBytes(r.freed)}` : ''}${fails.length ? ` · ${fails.length} folder${fails.length > 1 ? 's' : ''} not deleted (${esc(fails[0].error)})` : ''}`);
    });
    $('#unFill').style.width = '100%';
    $('#unTitle').textContent = 'Done';
    $('#unLbl').textContent = `${plural(removed, 'app')} removed${freed ? ` · ${fmtBytes(freed)} of folders freed` : ''}`;
    $('#unFoot').innerHTML = `<span class="grow"></span><button class="btn primary" data-close2>Close</button>`;
    $('[data-close2]').addEventListener('click', () => { closePanels(); loadApps(); });
  }

  /* ── clean up (junk + recycle bin) ── */
  state.junk = { list: [], sel: new Set(JSON.parse(localStorage.getItem('hk-junk-sel') || 'null') || []), res: {}, first: !localStorage.getItem('hk-junk-sel') };
  const saveJunkSel = () => localStorage.setItem('hk-junk-sel', JSON.stringify([...state.junk.sel]));
  async function scanClean() {
    state.clean.scanned = true;
    busy($('#cleanScan'), true);
    await Promise.all([scanTemp(), scanRb()]);
    busy($('#cleanScan'), false);
  }
  async function scanTemp() {
    $('#junkList').innerHTML = loading('Measuring junk files…');
    setTile('Temp', '…', 'Scanning…');
    try {
      const L = await hk.junk.scan();
      state.junk.list = L;
      if (state.junk.first) { state.junk.sel = new Set(L.filter((x) => x.on).map((x) => x.id)); state.junk.first = false; saveJunkSel(); }
      renderJunk();
    } catch (e) { $('#junkList').innerHTML = errBox(e.message); setTile('Temp', 'Error', e.message.slice(0, 80), 'bad'); }
  }
  function junkTotal() { return state.junk.list.filter((x) => state.junk.sel.has(x.id)).reduce((n, x) => n + x.size, 0); }
  state.junk.sort = JSON.parse(localStorage.getItem('hk-junk-sort') || '{"key":"size","dir":-1}');
  function renderJunk() {
    const S = state.junk.sel, so = state.junk.sort;
    const val = { name: (x) => x.name.toLowerCase(), files: (x) => x.files, size: (x) => x.size }[so.key] || (() => 0);
    const L = [...state.junk.list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * so.dir; });
    const th = (k, label, cls = '') => `<th class="sort ${cls}" data-k="${k}">${label}${so.key === k ? `<span class="arr">${so.dir === 1 ? '↑' : '↓'}</span>` : ''}</th>`;
    const total = junkTotal();
    setTile('Temp', fmtBytes(total), `${plural(S.size, 'category', )} picked in Clean up`.replace('categorys', 'categories'), total > 1 << 30 ? 'warn' : '');
    $('#junkClean').disabled = !S.size || state.junk.running;
    $('#junkClean').innerHTML = `${icon('broom')}Clean ${total ? fmtBytes(total) : 'selected'}`;
    $('#junkList').innerHTML = `<table class="tbl"><thead><tr><th class="ck"><input type="checkbox" id="junkAll" ${L.every((x) => S.has(x.id)) ? 'checked' : ''}></th>${th('name', 'What')}${th('files', 'Files', 'num')}${th('size', 'Size', 'num')}</tr></thead><tbody>${
      L.map((x) => { const r = state.junk.res[x.id]; return `<tr class="junk-row ${S.has(x.id) ? 'sel' : ''}" data-id="${esc(x.id)}"><td class="ck"><input type="checkbox" ${S.has(x.id) ? 'checked' : ''}></td>
        <td><div class="nm">${esc(x.name)} ${x.running ? '<span class="badge warn">Open now: close it for a full clean</span>' : ''}</div><div class="pub">${esc(x.desc)}</div>
        ${r ? `<div class="res good">Freed ${fmtBytes(r.freed)}${r.skipped ? ` · ${r.skipped.toLocaleString()} in use, skipped` : ''}</div>` : ''}</td>
        <td class="num pub">${x.files.toLocaleString()}</td><td class="num">${fmtBytes(x.size)}</td></tr>`; }).join('')}</tbody></table>`;
    $$('#junkList th.sort').forEach((h) => h.addEventListener('click', () => {
      const k = h.dataset.k;
      state.junk.sort = so.key === k ? { key: k, dir: -so.dir } : { key: k, dir: k === 'name' ? 1 : -1 };
      localStorage.setItem('hk-junk-sort', JSON.stringify(state.junk.sort)); renderJunk();
    }));
    $('#junkAll').addEventListener('change', (e) => { state.junk.sel = new Set(e.target.checked ? L.map((x) => x.id) : []); saveJunkSel(); renderJunk(); });
    $$('#junkList tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      if (state.junk.running) return;
      const id = tr.dataset.id; S.has(id) ? S.delete(id) : S.add(id); saveJunkSel(); renderJunk();
    }));
  }
  async function cleanJunk(btn) {
    const ids = [...state.junk.sel]; if (!ids.length) return;
    state.junk.running = true; busy(btn, true); busy($('#junkClean'), true);
    const prog = $('#junkProg'); prog.classList.remove('hidden');
    let k = 0;
    const off = hk.junk.onProgress(({ name }) => { k++; $('.lbl', prog).textContent = `Cleaning ${name}`; $('.nums', prog).textContent = `${k} of ${ids.length}`; $('.fill', prog).style.width = `${(k / ids.length) * 100}%`; });
    try {
      const res = await hk.junk.clean(ids);
      state.junk.res = {}; res.forEach((r) => (state.junk.res[r.id] = r));
      const freed = res.reduce((n, r) => n + r.freed, 0), skipped = res.reduce((n, r) => n + r.skipped, 0);
      toast(`Freed ${fmtBytes(freed)}${skipped ? ` · ${skipped.toLocaleString()} files in use were skipped` : ''}`);
    } catch (e) { toast('Clean up failed: ' + e.message); }
    off(); state.junk.running = false; busy(btn, false); busy($('#junkClean'), false);
    setTimeout(() => prog.classList.add('hidden'), 1500);
    const keep = state.junk.res; await scanTemp(); state.junk.res = keep; renderJunk();
  }
  async function scanRb() {
    $('#rbItems').textContent = 'Scanning…';
    setTile('Rb', '…', 'Scanning…');
    try {
      const r = await hk.rb.query();
      $('#rbSize').textContent = r.items ? fmtBytes(r.size) : 'Empty';
      $('#rbItems').textContent = r.items ? plural(r.items, 'item') : 'Nothing in it';
      $('#rbEmpty').disabled = !r.items;
      setTile('Rb', r.items ? fmtBytes(r.size) : 'Empty', r.items ? plural(r.items, 'item') : 'Nothing to delete');
    } catch (e) { $('#rbItems').textContent = e.message; setTile('Rb', 'Error', e.message.slice(0, 80), 'bad'); }
  }
  async function emptyRb(btn) {
    busy(btn, true); busy($('#rbEmpty'), true);
    try {
      const r = await hk.rb.empty();
      const msg = r.items ? `Recycle Bin emptied · freed ${fmtBytes(r.freed)}` : 'Recycle Bin was already empty';
      $('#rbRes').innerHTML = `<span class="good">${esc(msg)}</span>`; toast(msg);
    } catch (e) { $('#rbRes').innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
    busy(btn, false); busy($('#rbEmpty'), false);
    scanRb();
  }
  $('#cleanScan').addEventListener('click', scanClean);
  $('#junkClean').addEventListener('click', (e) => cleanJunk(e.currentTarget));
  $('#rbEmpty').addEventListener('click', (e) => emptyRb(e.currentTarget));
  $('[data-quick="temp"]').addEventListener('click', async (e) => { if (!state.junk.list.length) await scanTemp(); cleanJunk(e.currentTarget); });
  $('[data-quick="rb"]').addEventListener('click', (e) => emptyRb(e.currentTarget));

  /* ── disk space (WinDirStat-style) ── */
  const ds = { drives: [], scanned: null, cur: null, view: null, scanning: false, sort: 'size', hover: null, liveT: null };
  const DS_COLORS = ['#6ea8ff', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#22d3ee', '#fb923c', '#a3e635', '#f87171', '#818cf8', '#2dd4bf', '#e879f9'];
  const dsColor = (i, lvl) => { const c = DS_COLORS[i % DS_COLORS.length]; return lvl <= 1 ? c : `color-mix(in srgb, ${c} ${Math.max(35, 100 - (lvl - 1) * 22)}%, #0b1020)`; };
  const pct = (a, b) => (b ? (a / b) * 100 : 0);
  const fmtPct = (p) => (p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p > 0 ? '<1' : '0') + '%';

  function donut(used, total, size = 64) {
    const r = size / 2 - 6, c = 2 * Math.PI * r, p = total ? used / total : 0;
    const col = p > 0.9 ? 'var(--bad)' : p > 0.75 ? 'var(--warn)' : 'var(--accent)';
    return `<svg class="ds-donut" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="9"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
      <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" class="ds-donut-t">${Math.round(p * 100)}%</text></svg>`;
  }

  async function loadDrives() {
    $('#dsDrives').innerHTML = loading('Reading your drives…');
    try {
      ds.drives = await hk.disk.drives();
      renderDrives();
    } catch (e) { $('#dsDrives').innerHTML = errBox(e.message); }
  }
  function renderDrives() {
    $('#dsDrives').innerHTML = ds.drives.map((d) => {
      const used = d.size - d.free;
      const on = ds.scanned && ds.scanned.toLowerCase().startsWith(d.id.toLowerCase());
      return `<div class="glass ds-drive${on ? ' on' : ''}" data-d="${esc(d.id)}">${donut(used, d.size)}
        <div class="grow"><div class="nm">${esc(d.label || (d.removable ? 'USB drive' : 'Local Disk'))} (${esc(d.id)})</div>
        <div class="muted small">${fmtBytes(d.free)} free of ${fmtBytes(d.size)}</div>
        <div class="ds-meter"><span style="width:${pct(used, d.size).toFixed(1)}%"></span></div></div>
        <button class="btn sm${on ? '' : ' primary'}" data-scan="${esc(d.id)}\\">${on ? 'Rescan' : 'Scan'}</button></div>`;
    }).join('');
    $$('#dsDrives [data-scan]').forEach((b) => b.addEventListener('click', () => scanDisk(b.dataset.scan)));
  }

  async function scanDisk(p) {
    if (ds.scanning) await hk.disk.cancel();
    ds.scanning = true; ds.scanned = p; ds.cur = p; ds.view = null;
    renderDrives();
    $('#dsStop').classList.remove('hidden');
    const prog = $('#dsProg'); prog.classList.remove('hidden');
    $('.lbl', prog).textContent = `Scanning ${p}`;
    $('.nums', prog).textContent = '';
    $('.line', prog).textContent = 'Starting…';
    $('#dsSub').textContent = `Scanning ${p}… you can browse while it runs`;
    const off = hk.disk.onProgress((pr) => {
      $('.nums', prog).textContent = `${pr.files.toLocaleString()} files · ${fmtBytes(pr.bytes)}`;
      $('.line', prog).textContent = pr.current || '';
    });
    clearInterval(ds.liveT);
    ds.liveT = setInterval(() => refreshDisk(true), 1500);
    try {
      const r = await hk.disk.scan(p);
      if (r && !r.cancelled) {
        $('#dsSub').textContent = `${p} · ${fmtBytes(r.size)} in ${r.files.toLocaleString()} files and ${r.dirs.toLocaleString()} folders · scanned in ${r.seconds}s`;
        loadTypes();
      }
    } catch (e) { toast(e.message); $('#dsSub').textContent = e.message; }
    off(); clearInterval(ds.liveT);
    ds.scanning = false;
    prog.classList.add('hidden'); $('#dsStop').classList.add('hidden');
    refreshDisk();
  }

  async function refreshDisk(live) {
    if (!ds.cur) return;
    try {
      const v = await hk.disk.view(ds.cur, 3);
      if (!v) { if (!live) { ds.cur = ds.scanned; } return; }
      ds.view = v; renderDisk();
    } catch (e) { if (!live) toast(e.message); }
  }
  function goDisk(p) { ds.cur = p; ds.hover = null; refreshDisk(); scroller().scrollTop = 0; }

  async function loadTypes() {
    try {
      const T = await hk.disk.types();
      const max = T.length ? T[0].size : 1;
      $('#dsTypes').classList.toggle('hidden', !T.length);
      $('#dsTypes').innerHTML = `<div class="ds-h">File types <span class="muted small">largest first, whole scan</span></div>${T.map((t, i) =>
        `<div class="ds-type"><span class="ext"><i style="background:${DS_COLORS[i % DS_COLORS.length]}"></i>${t.ext ? '.' + esc(t.ext) : 'no extension'}</span>
        <span class="bar"><span style="width:${pct(t.size, max).toFixed(1)}%;background:${DS_COLORS[i % DS_COLORS.length]}"></span></span>
        <span class="num">${fmtBytes(t.size)}</span><span class="num muted">${t.files.toLocaleString()} files</span></div>`).join('')}`;
    } catch { /* not important */ }
  }

  /* rings: the current folder in the middle, then up to 3 levels of what's inside */
  function arc(cx, cy, r0, r1, a0, a1) {
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const p = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)},${(cy - r * Math.cos(a)).toFixed(2)}`;
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    return `M${p(r0, a0)}L${p(r1, a0)}A${r1},${r1} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
  }
  function sunburst(v) {
    const S = 380, cx = S / 2, cy = S / 2, R0 = 62, W = 38, segs = [];
    const walk = (list, total, a0, span, lvl, colorIdx) => {
      if (!list || lvl > 3 || total <= 0) return;
      let a = a0;
      list.forEach((c, i) => {
        const w = span * (c.size / total);
        if (w < 0.004) { a += w; return; }
        const ci = lvl === 1 ? i : colorIdx;
        segs.push({ c, lvl, a0: a, a1: a + w, ci });
        if (c.dir && c.children) walk(c.children, c.size, a, w, lvl + 1, ci);
        a += w;
      });
    };
    walk(v.children, v.size, 0, Math.PI * 2, 1, 0);
    const paths = segs.map((g, k) => `<path class="ds-seg${g.c.dir ? ' dir' : ''}${g.c.small ? ' small' : ''}" data-k="${k}" d="${arc(cx, cy, R0 + (g.lvl - 1) * W + 1, R0 + g.lvl * W - 1, g.a0 + 0.003, g.a1 - 0.003)}" fill="${g.c.small ? 'rgba(255,255,255,.14)' : g.c.dir ? dsColor(g.ci, g.lvl) : `color-mix(in srgb, ${DS_COLORS[g.ci % DS_COLORS.length]} 45%, #9aa4c0)`}"/>`).join('');
    return { segs, html: `<svg class="ds-sun" viewBox="0 0 ${S} ${S}">${paths}
      <circle class="ds-center" cx="${cx}" cy="${cy}" r="${R0 - 4}"/>
      <text class="ds-c1" x="${cx}" y="${cy - 8}" text-anchor="middle">${esc(fmtBytes(v.size))}</text>
      <text class="ds-c2" x="${cx}" y="${cy + 14}" text-anchor="middle">${v.path === v.root ? 'whole scan' : '▲ up a folder'}</text></svg>` };
  }

  function crumbs(v) {
    const root = v.root.replace(/[\\/]+$/, '');
    const rel = v.path.replace(/[\\/]+$/, '').slice(root.length).split('\\').filter(Boolean);
    let acc = v.root;
    const parts = [`<button class="crumb" data-p="${esc(v.root)}">${esc(root || v.root)}</button>`];
    rel.forEach((r) => { acc = acc.replace(/[\\/]+$/, '') + '\\' + r; parts.push(`<span class="sep">›</span><button class="crumb" data-p="${esc(acc)}">${esc(r)}</button>`); });
    return parts.join('');
  }

  function renderDisk() {
    const v = ds.view;
    const box = $('#dsMain');
    if (!v) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('#dsCrumbs').innerHTML = crumbs(v);
    $$('#dsCrumbs .crumb').forEach((b) => b.addEventListener('click', () => goDisk(b.dataset.p)));
    $('#dsUp').disabled = v.path === v.root;
    const L = v.children.slice();
    if (ds.sort === 'name') L.sort((a, b) => a.name.localeCompare(b.name));
    if (ds.sort === 'files') L.sort((a, b) => (b.files || 1) - (a.files || 1));
    const sb = sunburst(v);
    const colorOf = new Map(v.children.map((c, i) => [c.path + '|' + c.name, i]));
    $('#dsChart').innerHTML = sb.html + `<div class="ds-tip hidden" id="dsTip"></div>`;
    $('#dsList').innerHTML = `<table class="tbl ds-tbl"><thead><tr><th>Name</th><th class="c-bar">Share</th><th class="num">Size</th><th class="num c-files">Files</th><th class="num"></th></tr></thead><tbody>${
      L.map((c) => {
        const i = colorOf.get(c.path + '|' + c.name) ?? 0;
        const share = pct(c.size, v.size);
        return `<tr data-p="${esc(c.path)}" data-dir="${c.dir ? 1 : 0}" data-small="${c.small ? 1 : 0}" data-size="${c.size}" data-files="${c.files || 1}" class="${c.dir ? 'dir' : ''}">
          <td><div class="ds-name"><i style="background:${c.small ? 'rgba(255,255,255,.25)' : c.dir ? DS_COLORS[i % DS_COLORS.length] : `color-mix(in srgb, ${DS_COLORS[i % DS_COLORS.length]} 45%, #9aa4c0)`}"></i>${icon(c.dir ? 'folder' : 'temp')}<span class="nm" title="${esc(c.path)}">${esc(c.name)}</span></div></td>
          <td class="c-bar"><span class="ds-bar"><span style="width:${Math.max(share, 0.5).toFixed(1)}%"></span></span><span class="muted small">${fmtPct(share)}</span></td>
          <td class="num">${fmtBytes(c.size)}</td><td class="num c-files muted">${c.dir || c.small ? (c.files || 0).toLocaleString() : ''}</td>
          <td class="num"><div class="ds-acts">${c.small ? '' : `<button class="btn sm ghost" data-a="show" title="Show in File Explorer">${icon('folder')}</button><button class="btn sm ghost" data-a="del" title="Move to Recycle Bin">${icon('bin')}</button>`}</div></td></tr>`;
      }).join('')}</tbody></table>`;

    // chart interactions
    const tip = $('#dsTip');
    $$('#dsChart .ds-seg').forEach((el) => {
      const g = sb.segs[+el.dataset.k];
      el.addEventListener('mouseenter', () => {
        tip.innerHTML = `<b>${esc(g.c.name)}</b><span>${fmtBytes(g.c.size)} · ${fmtPct(pct(g.c.size, v.size))} of this folder</span>`;
        tip.classList.remove('hidden');
        const row = $(`#dsList tr[data-p="${CSS.escape(g.c.path)}"]`); if (row) row.classList.add('hl');
      });
      el.addEventListener('mousemove', (e) => { const r = $('#dsChart').getBoundingClientRect(); tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 10) + 'px'; });
      el.addEventListener('mouseleave', () => { tip.classList.add('hidden'); $$('#dsList tr.hl').forEach((r) => r.classList.remove('hl')); });
      el.addEventListener('click', () => { if (g.c.dir) goDisk(g.c.path); });
    });
    $('#dsChart .ds-center').addEventListener('click', () => { if (v.path !== v.root) goDisk(parentOf(v.path)); });
    // list interactions
    $$('#dsList tbody tr').forEach((tr) => {
      tr.addEventListener('mouseenter', () => $$('#dsChart .ds-seg').forEach((el) => { const g = sb.segs[+el.dataset.k]; el.classList.toggle('dim', g.lvl === 1 && g.c.path !== tr.dataset.p); }));
      tr.addEventListener('mouseleave', () => $$('#dsChart .ds-seg.dim').forEach((el) => el.classList.remove('dim')));
      tr.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]');
        if (a && a.dataset.a === 'show') return hk.disk.reveal(tr.dataset.p);
        if (a && a.dataset.a === 'del') return dsDelete(tr.dataset.p, +tr.dataset.size, +tr.dataset.files, tr.dataset.dir === '1');
        if (tr.dataset.dir === '1') goDisk(tr.dataset.p);
        else if (tr.dataset.small !== '1') hk.disk.reveal(tr.dataset.p);
      });
    });
  }
  const parentOf = (p) => { const s = p.replace(/[\\/]+$/, ''); const i = s.lastIndexOf('\\'); return i <= 2 ? s.slice(0, 3) : s.slice(0, i); };

  async function dsDelete(p, size, files, isDir) {
    if (!confirm(`Move ${isDir ? 'this folder' : 'this file'} to the Recycle Bin?\n\n${p}\n${fmtBytes(size)}${isDir ? ` in ${files.toLocaleString()} files` : ''}\n\nIf it belongs to an installed app, uninstall the app from Installed apps instead.`)) return;
    try { await hk.disk.trash(p, size, files); toast(`Moved to the Recycle Bin · ${fmtBytes(size)}`); refreshDisk(); }
    catch (e) { toast(e.message); }
  }

  $('#dsPick').addEventListener('click', async () => { const p = await hk.disk.pick(); if (p) scanDisk(p); });
  $('#dsStop').addEventListener('click', async () => { await hk.disk.cancel(); toast('Scan stopped. What was found so far stays on screen.'); });
  $('#dsUp').addEventListener('click', () => { if (ds.view && ds.view.path !== ds.view.root) goDisk(parentOf(ds.view.path)); });
  $('#dsSort').addEventListener('change', (e) => { ds.sort = e.target.value; renderDisk(); });

  /* ── cache viewer (CacheMonkey-style) ── */
  const cv = { loaded: false, scanning: false, sources: [], items: [], sel: new Set(), kind: '', shown: 240, last: null };
  const cvUrl = (id) => `hkc://f/${encodeURIComponent(id)}`;
  const cvFmtTime = (ms) => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const cvSrcName = (id) => (cv.sources.find((s) => s.id === id) || {}).name || '';

  function cvVisible() {
    const src = $('#cvSrc').value, min = +$('#cvMin').value, sort = $('#cvSort').value;
    const L = cv.items.filter((x) => (!src || x.src === src) && (!cv.kind || x.kind === cv.kind) && x.size >= min);
    const by = { new: (a, b) => b.mtime - a.mtime, old: (a, b) => a.mtime - b.mtime, big: (a, b) => b.size - a.size, small: (a, b) => a.size - b.size }[sort];
    return L.sort(by);
  }

  async function scanCache() {
    if (cv.scanning) return;
    cv.scanning = true;
    const btn = $('#cvScan'); busy(btn, true);
    const prog = $('#cvProg'); prog.classList.remove('hidden');
    $('.fill', prog).style.width = '0%';
    $('#cvGrid').innerHTML = '';
    $('#cvSources').innerHTML = loading('Looking for app caches…');
    const off = hk.cache.onProgress(({ index, total, name }) => {
      $('.nums', prog).textContent = `${index + 1} of ${total}`;
      $('.fill', prog).style.width = `${(index / total) * 100}%`;
      $('.line', prog).textContent = name;
    });
    try {
      const r = await hk.cache.scan();
      cv.sources = r.sources; cv.items = r.items; cv.sel.clear(); cv.loaded = true; cv.shown = 240;
      const cur = $('#cvSrc').value;
      $('#cvSrc').innerHTML = '<option value="">All apps</option>' + cv.sources.filter((s) => s.media).sort((a, b) => b.media - a.media)
        .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${s.media.toLocaleString()})</option>`).join('');
      if ([...$('#cvSrc').options].some((o) => o.value === cur)) $('#cvSrc').value = cur;
      renderCacheSources(); renderCache();
    } catch (e) { $('#cvSources').innerHTML = errBox(e.message); }
    off(); prog.classList.add('hidden');
    cv.scanning = false; busy(btn, false);
  }

  function renderCacheSources() {
    const S = cv.sources;
    const total = S.reduce((n, s) => n + s.size, 0), media = S.reduce((n, s) => n + s.media, 0);
    $('#cvSub').textContent = S.length ? `${plural(media, 'media file')} found in ${plural(S.length, 'app cache')} · ${fmtBytes(total)} of cache in all` : 'No app caches found. Use Add folder to look somewhere else.';
    if (!S.length) { $('#cvSources').innerHTML = ''; $('#cvSources').classList.add('hidden'); return; }
    $('#cvSources').classList.remove('hidden');
    const open = $('#cvSources details') ? $('#cvSources details').open : false;
    $('#cvSources').innerHTML = `<details class="cv-details" ${open ? 'open' : ''}><summary>${icon('folder')}App caches <span class="muted small">${plural(S.length, 'cache')} · ${fmtBytes(total)}</span></summary>
      <table class="tbl cv-src"><thead><tr><th>App</th><th class="num">Media</th><th class="num">Cache size</th><th class="num"></th></tr></thead><tbody>${
      S.slice().sort((a, b) => b.size - a.size).map((s) => `<tr data-s="${esc(s.id)}"><td><div class="nm">${esc(s.name)}${s.running ? ' <span class="badge warn">Open now</span>' : ''}</div><div class="pub mono" title="${esc(s.dir)}">${esc(s.dir)}</div></td>
        <td class="num">${s.media.toLocaleString()}</td><td class="num">${fmtBytes(s.size)}</td>
        <td class="num"><div class="acts"><button class="btn sm ghost" data-a="open">Open</button>${s.custom ? '<button class="btn sm ghost" data-a="rm">Remove</button>' : `<button class="btn sm" data-a="clear" ${s.size ? '' : 'disabled'}>Clear</button>`}</div></td></tr>`).join('')}</tbody></table></details>`;
    $$('#cvSources [data-a]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const s = cv.sources.find((x) => x.id === b.closest('tr').dataset.s);
      if (!s) return;
      if (b.dataset.a === 'open') return hk.cache.openDir(s.id);
      if (b.dataset.a === 'rm') { await hk.cache.removeDir(s.dir); return scanCache(); }
      if (!confirm(`Clear the ${s.name} cache (${fmtBytes(s.size)})?\n\nThe app downloads what it needs again. Anything you haven't saved from it here will be gone.`)) return;
      busy(b, true);
      try { const r = await hk.cache.clear(s.id); toast(`Cleared ${fmtBytes(r.freed)} from ${s.name}${r.skipped ? ` · ${plural(r.skipped, 'file')} in use were skipped` : ''}`); scanCache(); }
      catch (err) { toast(err.message); busy(b, false); }
    }));
  }

  function tileHtml(x) {
    const sel = cv.sel.has(x.id) ? ' sel' : '';
    let media;
    if (x.kind === 'image' || x.kind === 'gif') media = `<img loading="lazy" decoding="async" src="${cvUrl(x.id)}" alt="">`;
    else if (x.kind === 'video') media = `<video preload="metadata" muted src="${cvUrl(x.id)}#t=0.5"></video><div class="play">${icon('play')}</div>`;
    else media = `<div class="ph">${icon(x.kind === 'audio' ? 'music' : 'temp')}</div>`;
    return `<div class="cv-tile${sel}" data-id="${esc(x.id)}" title="${esc(cvSrcName(x.src))} · ${esc(cvFmtTime(x.mtime))}">${media}
      <span class="ck"><input type="checkbox" tabindex="-1" ${sel ? 'checked' : ''}></span>
      <div class="tag"><b>${esc(x.ext)}</b><span>${fmtBytes(x.size)}</span></div></div>`;
  }

  function renderCache() {
    if (!cv.loaded) return;
    const L = cvVisible();
    cv.last = L;
    const selSize = cv.items.filter((x) => cv.sel.has(x.id)).reduce((n, x) => n + x.size, 0);
    $('#cvCount').textContent = cv.sel.size ? `${cv.sel.size.toLocaleString()} selected · ${fmtBytes(selSize)}` : `${plural(L.length, 'file')} · ${fmtBytes(L.reduce((n, x) => n + x.size, 0))}`;
    $('#cvSave').disabled = !cv.sel.size; $('#cvDel').disabled = !cv.sel.size;
    $('#cvAll').checked = L.length > 0 && L.every((x) => cv.sel.has(x.id));
    const grid = $('#cvGrid');
    grid.classList.toggle('selecting', cv.sel.size > 0);
    if (!L.length) {
      grid.innerHTML = `<div class="glass empty" style="grid-column:1/-1">${icon('image')}<div class="big">Nothing here</div><div>${cv.items.length ? 'Try another app, type or size.' : 'No cached images or videos were found.'}</div></div>`;
      $('#cvMoreWrap').classList.add('hidden'); return;
    }
    const scroll = scroller().scrollTop;
    grid.innerHTML = L.slice(0, cv.shown).map(tileHtml).join('');
    scroller().scrollTop = scroll;
    $('#cvMoreWrap').classList.toggle('hidden', L.length <= cv.shown);
    $('#cvMore').textContent = `Show more (${(L.length - cv.shown).toLocaleString()} left)`;
  }

  function cvToggle(id) { cv.sel.has(id) ? cv.sel.delete(id) : cv.sel.add(id); const t = $(`.cv-tile[data-id="${CSS.escape(id)}"]`); if (t) { t.classList.toggle('sel', cv.sel.has(id)); $('input', t).checked = cv.sel.has(id); } renderCacheCounts(); }
  function renderCacheCounts() {
    const L = cv.last || [];
    const selSize = cv.items.filter((x) => cv.sel.has(x.id)).reduce((n, x) => n + x.size, 0);
    $('#cvCount').textContent = cv.sel.size ? `${cv.sel.size.toLocaleString()} selected · ${fmtBytes(selSize)}` : `${plural(L.length, 'file')} · ${fmtBytes(L.reduce((n, x) => n + x.size, 0))}`;
    $('#cvSave').disabled = !cv.sel.size; $('#cvDel').disabled = !cv.sel.size;
    $('#cvAll').checked = L.length > 0 && L.every((x) => cv.sel.has(x.id));
    $('#cvGrid').classList.toggle('selecting', cv.sel.size > 0);
  }

  function cvPreview(id) {
    const L = cv.last || [];
    const i = L.findIndex((x) => x.id === id);
    const x = L[i];
    if (!x) return;
    $('#cvPTitle').textContent = `${cvSrcName(x.src)} · ${x.ext.toUpperCase()} · ${fmtBytes(x.size)}`;
    const u = cvUrl(x.id);
    $('#cvPBody').innerHTML = x.kind === 'video' ? `<video src="${u}" controls autoplay></video>` : x.kind === 'audio' ? `<audio src="${u}" controls autoplay></audio>`
      : x.kind === 'other' ? `<div class="empty">${icon('temp')}<div>No preview for ${esc(x.ext.toUpperCase())} files. Save it to open it.</div></div>` : `<img src="${u}" alt="">`;
    $('#cvPFoot').innerHTML = `<div class="cv-meta">${esc(cvFmtTime(x.mtime))}${x.url ? ` · ${esc(x.url)}` : ''}</div>
      <button class="btn sm ghost" id="cvPPrev" ${i > 0 ? '' : 'disabled'}>‹ Prev</button><button class="btn sm ghost" id="cvPNext" ${i < L.length - 1 ? '' : 'disabled'}>Next ›</button>
      <button class="btn sm ghost" id="cvPShow">${icon('folder')}Show file</button><button class="btn sm" id="cvPDel">${icon('bin')}Delete</button><button class="btn sm primary" id="cvPSave">${icon('save')}Save</button>`;
    $('#cvPPrev').onclick = () => cvPreview(L[i - 1].id);
    $('#cvPNext').onclick = () => cvPreview(L[i + 1].id);
    $('#cvPShow').onclick = () => hk.cache.reveal(x.id);
    $('#cvPSave').onclick = () => cvSave([x.id], false);
    $('#cvPDel').onclick = async () => { const ok = await cvDelete([x.id]); if (ok) { const n = L[i + 1] || L[i - 1]; n && n.id !== x.id ? cvPreview(n.id) : closeCvModal(); } };
    openPanel($('#cvModal'));
  }
  function closeCvModal() { closePanels(); }
  const cvObs = new MutationObserver(() => { if (!$('#cvModal').classList.contains('open')) $('#cvPBody').innerHTML = ''; });
  cvObs.observe($('#cvModal'), { attributes: true, attributeFilter: ['class'] });

  async function cvSave(ids, pick) {
    try {
      const r = await hk.cache.save(ids, pick);
      if (r) toast(`Saved ${plural(r.saved, 'file')} to ${r.dir}${r.failed ? ` · ${r.failed} couldn't be read` : ''}`);
    } catch (e) { toast(e.message); }
  }
  async function cvDelete(ids) {
    if (!confirm(`Delete ${plural(ids.length, 'file')} from the app caches? This can't be undone.`)) return false;
    try {
      const r = await hk.cache.del(ids);
      const gone = new Set(r.ids || []);
      cv.items = cv.items.filter((x) => !gone.has(x.id));
      ids.forEach((id) => cv.sel.delete(id));
      toast(`Deleted ${plural(r.deleted, 'file')} · ${fmtBytes(r.freed)} freed${r.skipped ? ` · ${r.skipped} skipped because their app is open or the file is in use (Scan again to see them)` : ''}`);
      renderCache();
      return true;
    } catch (e) { toast(e.message); return false; }
  }

  $('#cvScan').addEventListener('click', scanCache);
  $('#cvAdd').addEventListener('click', async () => { const d = await hk.cache.addDir(); if (d) { toast(`Added ${d}`); scanCache(); } });
  ['#cvSrc', '#cvSort', '#cvMin'].forEach((s) => $(s).addEventListener('change', () => { cv.shown = 240; renderCache(); }));
  $$('#cvKind button').forEach((b) => b.addEventListener('click', () => { cv.kind = b.dataset.k; $$('#cvKind button').forEach((x) => x.classList.toggle('on', x === b)); cv.shown = 240; renderCache(); }));
  $('#cvAll').addEventListener('change', (e) => { (cv.last || []).forEach((x) => (e.target.checked ? cv.sel.add(x.id) : cv.sel.delete(x.id))); renderCache(); });
  $('#cvMore').addEventListener('click', () => { cv.shown += 240; renderCache(); });
  $('#cvSave').addEventListener('click', (e) => cvSave([...cv.sel], e.shiftKey));
  $('#cvSave').title = 'Saves to Pictures\\Cache Finds. Shift+click to pick a folder.';
  $('#cvDel').addEventListener('click', () => cvDelete([...cv.sel]));
  $('#cvGrid').addEventListener('error', (e) => { // a file that can't be shown (cut short, or a format Windows can't draw)
    const m = e.target; if (!/^(IMG|VIDEO)$/.test(m.tagName)) return;
    const ph = document.createElement('div'); ph.className = 'ph'; ph.innerHTML = icon('image'); m.replaceWith(ph);
  }, true);
  $('#cvGrid').addEventListener('click', (e) => {
    const t = e.target.closest('.cv-tile');
    if (!t) return;
    if (e.target.closest('.ck') || e.ctrlKey || e.shiftKey || cv.sel.size) cvToggle(t.dataset.id);
    else cvPreview(t.dataset.id);
  });

  /* ── startup apps ── */
  state.st = { list: [], loaded: false };
  async function loadStartup() {
    const btn = $('#stRefresh'); busy(btn, true);
    $('#stList').innerHTML = loading('Reading startup apps…');
    try { state.st.list = await hk.startup.list(); state.st.loaded = true; renderStartup(); }
    catch (e) { $('#stList').innerHTML = errBox(e.message); }
    busy(btn, false);
  }
  function renderStartup() {
    const L = [...state.st.list].sort((a, b) => (b.enabled - a.enabled) || a.name.localeCompare(b.name));
    if (!L.length) { $('#stList').innerHTML = `<div class="empty">${icon('check')}<div class="big">Nothing starts with Windows</div></div>`; return; }
    $('#stList').innerHTML = `<table class="tbl"><thead><tr><th>App</th><th>Where it's set</th><th class="num">Starts with Windows</th></tr></thead><tbody>${
      L.map((a) => { const i = state.st.list.indexOf(a); return `<tr><td><div class="appcell">${letterIco(a.name)}<div class="txt"><div class="nm">${esc(a.name)}</div><div class="pub" title="${esc(a.command)}">${esc(a.publisher || a.command)}</div></div></div></td>
        <td class="pub nowrap">${esc(a.where)}</td>
        <td class="num"><label class="tog"><input type="checkbox" data-i="${i}" ${a.enabled ? 'checked' : ''}><span></span></label></td></tr>`; }).join('')}</tbody></table>`;
    $$('#stList input[data-i]').forEach((c) => c.addEventListener('change', async () => {
      const a = state.st.list[+c.dataset.i];
      c.disabled = true;
      try { await hk.startup.set(a, c.checked); a.enabled = c.checked; toast(`${a.name} ${c.checked ? 'will start' : "won't start"} with Windows`); }
      catch (e) { c.checked = !c.checked; toast("Couldn't change it: " + e.message); }
      c.disabled = false;
    }));
  }
  $('#stRefresh').addEventListener('click', loadStartup);

  /* ── drivers ── */
  state.drv = { list: [], loaded: false, dsa: false, intel: false };
  const MAIN_CLS = /^(DISPLAY|NET|MEDIA|BLUETOOTH|SYSTEM|HDC|USB|BIOMETRIC|CAMERA|IMAGE|SENSOR|SOFTWAREDEVICE|EXTENSION|FIRMWARE|AUDIOPROCESSINGOBJECT|HIDCLASS|MOUSE|KEYBOARD)$/i;
  async function loadDrivers() {
    const btn = $('#drvRefresh'); busy(btn, true);
    $('#drvList').innerHTML = loading('Reading your drivers…');
    try {
      const r = await hk.drv.list();
      const seen = new Set();
      state.drv.list = (r.drivers || []).filter((d) => { const k = d.name + '|' + d.version; if (seen.has(k)) return false; seen.add(k); return true; });
      state.drv.dsa = r.dsa; state.drv.intel = r.intel; state.drv.loaded = true;
      renderDrivers();
    } catch (e) { $('#drvList').innerHTML = errBox(e.message); }
    busy(btn, false);
    if (!state.wu.checked) checkWu(); else renderDrvUpdates();
  }
  // Intel chipset/INF-only drivers are stamped 1968-07-18 on purpose, and Windows' built-in drivers 2006-06-21: neither is a real release date.
  const placeholderDate = (d) => /^(1968-07-1[0-9]|2006-06-2[01])$/.test(d || '');
  const ageYears = (d) => d && !placeholderDate(d) ? (Date.now() - new Date(d + 'T12:00:00')) / (365.25 * 864e5) : 0;
  function renderDrivers() {
    const q = $('#drvQ').value.trim().toLowerCase(), main = $('#drvMain').checked;
    const L = state.drv.list.filter((d) => (!main || MAIN_CLS.test(d.cls || '')) && (!q || (d.name + ' ' + d.provider + ' ' + d.maker).toLowerCase().includes(q)))
      .sort((a, b) => (a.cls || '').localeCompare(b.cls || '') || a.name.localeCompare(b.name));
    $('#drvCount').textContent = `${L.length} drivers`;
    $('#drvList').innerHTML = !L.length ? '<div class="empty"><div class="big">No drivers match</div></div>' : `<table class="tbl"><thead><tr><th>Device</th><th>Type</th><th>Version</th><th>Driver date</th></tr></thead><tbody>${
      L.map((d) => { const y = ageYears(d.date); return `<tr><td><div class="nm">${esc(d.name)}</div><div class="pub">${esc(d.provider)}${d.maker && d.maker !== d.provider ? ' · ' + esc(d.maker) : ''}</div></td>
        <td class="pub nowrap">${esc((d.cls || '').toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</td><td class="ver">${esc(d.version)}</td>
        <td class="nowrap ${y > 4 ? 'age-ancient' : y > 2 ? 'age-old' : 'pub'}" ${placeholderDate(d.date) ? 'title="Intel chipset files and Windows built-in drivers use a fixed placeholder date, not their real release date."' : ''}>${placeholderDate(d.date) ? (d.date.startsWith('1968') ? 'No date (Intel chipset file)' : 'No date (Windows built-in)') : fmtDate(d.date)}${y > 2 ? ` · ${Math.floor(y)} yrs old` : ''}</td></tr>`; }).join('')}</tbody></table>`;
    const b = $('#drvIntel');
    b.innerHTML = `<div class="badgeico" style="width:36px;height:36px;border-radius:10px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#0ea5e9,#0068b5)">${icon('chip')}</div>
      <div class="grow"><b>Intel Driver &amp; Support Assistant</b><div class="muted small">${state.drv.intel ? 'This PC has Intel hardware. ' : ''}Intel's own tool finds the newest Intel drivers, including ones Windows Update doesn't have.</div></div>
      ${state.drv.dsa ? `<button class="btn" id="dsaOpen">${icon('ext')}Scan with Intel DSA</button>` : `<button class="btn" id="dsaGet">${icon('down')}Install Intel DSA</button>`}`;
    const o = $('#dsaOpen'); if (o) o.addEventListener('click', () => hk.open('https://www.intel.com/content/www/us/en/support/detect.html'));
    const g = $('#dsaGet'); if (g) g.addEventListener('click', async () => {
      busy(g, true); g.innerHTML = `${icon('down')}Installing…`;
      try { await hk.drv.installIntel(); toast('Intel DSA installed'); state.drv.dsa = true; renderDrivers(); }
      catch (e) { toast('Install failed: ' + e.message); busy(g, false); g.innerHTML = `${icon('down')}Install Intel DSA`; }
    });
  }
  function renderDrvUpdates() {
    const D = state.wu.list.filter((u) => u.driver);
    setBadge('Drv', D.length);
    $('#drvUpd').innerHTML = !state.wu.checked ? loading('Asking Windows Update for driver updates…') : !D.length
      ? `<div class="empty" style="padding:22px">${icon('check')}<div class="big">No driver updates waiting</div><div>Windows Update has nothing newer for your hardware.</div></div>`
      : `<table class="tbl"><thead><tr><th>Driver update from Windows Update</th><th class="num">Size</th><th class="num"></th></tr></thead><tbody>${
        D.map((u) => `<tr><td><div class="nm">${esc(u.title)}</div><div class="pub">${esc(u.date || '')}</div></td><td class="num">${u.size ? fmtBytes(u.size) : ''}</td>
          <td class="num"><button class="btn sm primary" data-wid="${esc(u.id)}">Install</button></td></tr>`).join('')}</tbody></table>`;
    $$('#drvUpd [data-wid]').forEach((b) => b.addEventListener('click', async () => {
      busy(b, true); b.textContent = 'Installing…';
      try { const r = await hk.wu.install([b.dataset.wid]); toast((r.results || []).some((x) => x.ok) ? `Driver installed${r.reboot ? '. Restart to finish.' : '.'}` : 'The driver didn\'t install.'); }
      catch (e) { toast('Install failed: ' + e.message); }
      checkWu();
    }));
  }
  $('#drvRefresh').addEventListener('click', () => { loadDrivers(); checkWu(); });
  $('#drvQ').addEventListener('input', renderDrivers);
  $('#drvMain').addEventListener('change', renderDrivers);

  /* ── overview ── */
  async function checkAll() {
    const btn = $('#checkAll'); busy(btn, true);
    $('#ovSub').textContent = 'Checking… Windows Update can take a minute.';
    state.clean.scanned = true;
    await Promise.allSettled([checkWu(), checkNv(), checkWg(), state.apps.loading ? null : loadApps(), scanTemp(), scanRb()]);
    $('#ovSub').textContent = `Last checked ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    busy(btn, false);
  }
  $('#checkAll').addEventListener('click', checkAll);

  /* ── self-update ── */
  let upd = null;
  const updBar = $('#updateBar');
  hk.update.onAvailable((u) => {
    upd = u;
    $('#updVer').textContent = u.version;
    $('#updNotes').textContent = (u.notes || '').trim();
    $('#updNotesBtn').classList.toggle('hidden', !(u.notes || '').trim());
    $('#updState').textContent = `Version ${u.version} is ready to install`;
    updBar.classList.remove('hidden');
  });
  $('#updNotesBtn').addEventListener('click', () => $('#updNotes').classList.toggle('hidden'));
  $('#updLater').addEventListener('click', () => updBar.classList.add('hidden'));
  $('#updBtn').addEventListener('click', async () => {
    if (!upd) return;
    busy($('#updBtn'), true);
    $('#updBtn').textContent = 'Installing… the app will restart';
    try { await hk.update.install(upd.file); } catch (e) { toast(e.message); busy($('#updBtn'), false); $('#updBtn').textContent = 'Install update'; }
  });
  async function paintUpdFolder() { try { const f = await hk.update.folder(); $('#updDir').textContent = f.dir; } catch {} }
  $('#updPick').addEventListener('click', async () => { const f = await hk.update.pick(); $('#updDir').textContent = f.dir; });
  $('#updOpen').addEventListener('click', () => hk.update.openFolder());
  $('#updCheck').addEventListener('click', async () => {
    busy($('#updCheck'), true);
    try {
      const r = await hk.update.check();
      if (!r.found) $('#updState').textContent = r.missingDir ? "Can't find that folder" : `Up to date (checked ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`;
    } catch (e) { $('#updState').textContent = e.message; }
    busy($('#updCheck'), false);
  });
  paintUpdFolder();

  /* ── start ── */
  (async () => {
    try {
      const info = await hk.info();
      $('#verFoot').textContent = `Version ${info.version}`;
      $('#aboutVer').textContent = info.version;
      $('#aboutAdmin').textContent = info.admin ? 'Yes' : 'No';
      const b = $('#adminBadge');
      b.classList.remove('hidden');
      b.className = 'badge ' + (info.admin ? 'good' : 'warn');
      b.innerHTML = info.admin ? `${icon('shield')}Administrator` : `${icon('shield')}Not admin: some actions may fail`;
      $('.badge svg.i', document) && ($('#adminBadge svg').style.cssText = 'width:12px;height:12px');
      const h = new Date().getHours();
      $('#ovTitle').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}${info.user ? ', ' + info.user : ''}`;
    } catch {}
    if (optAuto.checked) checkAll();
  })();
})();
