(async () => {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('ui')) HK_theme.set({ ui: p.get('ui'), mode: p.get('mode') || 'system' });
  await new Promise((r) => setTimeout(r, 2500));
  const v = p.get('view'); if (v) document.querySelector(`.nav[data-view="${v}"]`).click();
  await new Promise((r) => setTimeout(r, 1500));
  if (p.get('sel')) { [...document.querySelectorAll('#appsList tbody tr')].slice(0, +p.get('sel')).forEach((tr) => tr.click()); }
  if (p.get('modal')) { document.querySelector('#appsUninstall').click(); }
  if (p.get('settings')) document.querySelector('#settingsBtn').click();
})();
