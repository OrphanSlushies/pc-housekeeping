/* PC Housekeeping — look switcher. Loaded in <head> so the right look shows before the page paints.
 * "glass" = liquid glass look. "clean" = Clean UI Kit v1.0.0 (Light / System / Dark). */
(() => {
  const root = document.documentElement;
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  let ui = localStorage.getItem('hk-ui') || 'glass';
  let mode = localStorage.getItem('hk-mode') || 'system';
  const overlay = () => {
    const m = root.dataset.mode;
    const o = ui === 'glass' ? { color: '#0b1020', symbol: '#eef2ff' } : m === 'dark' ? { color: '#26262A', symbol: '#ECECEE' } : { color: '#F6F6F7', symbol: '#1D1D1F' };
    if (window.hk && window.hk.overlay) window.hk.overlay(o).catch(() => {});
  };
  function paint() {
    root.dataset.ui = ui;
    root.dataset.mode = mode === 'system' ? (dark.matches ? 'dark' : 'light') : mode;
    overlay();
  }
  dark.addEventListener('change', paint);
  window.HK_theme = {
    get: () => ({ ui, mode }),
    set(next) {
      if (next.ui) ui = next.ui;
      if (next.mode) mode = next.mode;
      localStorage.setItem('hk-ui', ui);
      localStorage.setItem('hk-mode', mode);
      paint();
    },
  };
  paint();
})();
