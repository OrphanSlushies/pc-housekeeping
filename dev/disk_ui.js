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

