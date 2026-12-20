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
  $('#cvGrid').addEventListener('click', (e) => {
    const t = e.target.closest('.cv-tile');
    if (!t) return;
    if (e.target.closest('.ck') || e.ctrlKey || e.shiftKey || cv.sel.size) cvToggle(t.dataset.id);
    else cvPreview(t.dataset.id);
  });

