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

