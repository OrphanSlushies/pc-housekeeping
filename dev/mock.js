// Browser-only fake data for previewing the UI (not shipped).
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const L = {}; const on = (ch) => (fn) => { (L[ch] = L[ch] || []).push(fn); return () => (L[ch] = L[ch].filter((f) => f !== fn)); };
  const emit = (ch, p) => (L[ch] || []).forEach((f) => f(p));
  const apps = [
    ['Steam', 'Valve Corporation', '2.10.91.91', 20241002, 1.2e9], ['Discord', 'Discord Inc.', '1.0.9175', 20241118, 412e6],
    ['Google Chrome', 'Google LLC', '131.0.6778.140', 20240505, 655e6], ['Epic Games Launcher', 'Epic Games, Inc.', '1.3.128', 20230811, 280e6],
    ['NVIDIA App', 'NVIDIA Corporation', '11.0.1.189', 20241112, 410e6], ['Microsoft Visual C++ 2015-2022 Redistributable (x64)', 'Microsoft Corporation', '14.42.34433.0', 20241101, 25e6],
    ['7-Zip 24.08 (x64)', 'Igor Pavlov', '24.08', 20240815, 5.9e6], ['OBS Studio', 'OBS Project', '30.2.3', 20240912, 512e6],
    ['Spotify', 'Spotify AB', '1.2.50.335', 20241201, 380e6], ['VLC media player', 'VideoLAN', '3.0.21', 20240610, 170e6],
    ['Battle.net', 'Blizzard Entertainment', '2.39.0', 20231020, 640e6], ['Call of Duty HQ', 'Activision', '1.62', 20241025, 128e9],
    ['Roblox Player', 'Roblox Corporation', '0.653.0', 20241210, 290e6], ['HandBrake 1.8.2', 'HandBrake Team', '1.8.2', 20240720, 98e6],
    ['Logitech G HUB', 'Logitech', '2024.9.649333', 20240930, 1.1e9], ['Notepad++ (64-bit x64)', 'Notepad++ Team', '8.7.1', 20241005, 15e6],
  ].map(([name, publisher, version, date, size], i) => ({ key: 'HKLM\\X\\' + i, name, publisher, version, date: String(date), estSize: 0, _s: size, user: i === 12 }));
  window.hk = {
    info: async () => ({ version: '1.0.0', admin: true, user: 'Alex' }),
    overlay: async () => true,
    wu: {
      list: async () => { await wait(900); return { rebootPending: false, updates: [
        { id: 'a', title: '2024-12 Cumulative Update for Windows 11 Version 24H2 for x64-based Systems (KB5048667)', kb: '5048667', size: 812e6, severity: 'Critical', category: 'Security Updates', date: '2024-12-10' },
        { id: 'b', title: 'Windows Malicious Software Removal Tool x64 - v5.130 (KB890830)', kb: '890830', size: 78e6, category: 'Update Rollups', date: '2024-12-10' },
        { id: 'c', title: 'Realtek Semiconductor Corp. - Extension - 10.0.26100.1', kb: '', size: 2.1e6, driver: true, date: '2024-11-20' },
      ] }; },
      install: async () => ({ results: [], reboot: true }), onProgress: on('wu'),
    },
    nv: {
      check: async () => { await wait(700); return { found: true, gpu: 'NVIDIA GeForce RTX 4080 SUPER', installed: '566.14', latest: '566.36', newer: true, name: 'GeForce Game Ready Driver', date: 'Thu Dec 05, 2024', size: '684.14 MB', url: 'x', details: 'https://www.nvidia.com/' }; },
      download: async () => { for (let i = 0; i <= 10; i++) { emit('nv', { got: i * 68e6, total: 684e6 }); await wait(150); } return {}; }, onProgress: on('nv'),
    },
    wg: {
      list: async () => { await wait(1100); return { apps: [
        { name: 'Discord', id: 'Discord.Discord', version: '1.0.9170', available: '1.0.9175', source: 'winget' },
        { name: '7-Zip 24.08 (x64)', id: '7zip.7zip', version: '24.08', available: '24.09', source: 'winget' },
        { name: 'OBS Studio', id: 'OBSProject.OBSStudio', version: '30.2.3', available: '31.0.0', source: 'winget' },
        { name: 'Notepad++ (64-bit x64)', id: 'Notepad++.Notepad++', version: '8.7.1', available: '8.7.4', source: 'winget' },
        { name: 'Spotify', id: 'Spotify.Spotify', version: '1.2.50.335', available: '1.2.52.442', source: 'winget', explicit: true },
      ] }; },
      upgrade: async (ids) => { for (let k = 0; k < ids.length; k++) { emit('wg', { id: ids[k], index: k, total: ids.length, line: 'Downloading…' }); await wait(500); } return ids.map((id) => ({ id, ok: true })); },
      onProgress: on('wg'),
    },
    apps: {
      list: async () => { await wait(500); return apps; },
      sizes: async () => { for (const a of apps) { await wait(20); emit('size', { key: a.key, size: a._s }); } return true; },
      icon: async (k) => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#22c55e'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); return c.toDataURL(); },
      plan: async (keys) => { await wait(400); return keys.map((k) => { const a = apps.find((x) => x.key === k); return { key: k, name: a.name, publisher: a.publisher, method: /Steam|Discord/.test(a.name) ? "App's own uninstaller (may need a click)" : 'Silent (Windows Installer)',
        folders: [{ path: `C:\\Program Files\\${a.name}`, kind: 'Program folder', checked: true, size: a._s }, { path: `C:\\Users\\User\\AppData\\Roaming\\${a.name}`, kind: 'Settings & cache', checked: false, size: 48e6 }] }; }); },
      uninstall: async (items) => { const out = []; for (let k = 0; k < items.length; k++) { const a = apps.find((x) => x.key === items[k].key); emit('prog', { key: a.key, name: a.name, index: k, total: items.length, stage: 'uninstalling', method: 'Silent' }); await wait(700); emit('prog', { key: a.key, name: a.name, index: k, total: items.length, stage: 'done', ok: true }); out.push({ key: a.key, name: a.name, ok: true, freed: a._s, message: 'Removed', folders: [] }); } return out; },
      wait: async () => true, reveal: async () => true, onSize: on('size'), onProgress: on('prog'),
    },
    temp: { scan: async () => { await wait(400); return [{ path: 'C:\\Users\\User\\AppData\\Local\\Temp', size: 3.84e9, files: 18342 }]; }, clear: async () => { await wait(900); return { freed: 3.61e9, deleted: 17990, skipped: 352 }; }, open: async () => true, onProgress: on('temp') },
    junk: { scan: async () => { await wait(300); return [
        { id: 'temp', name: 'Temporary files', desc: 'Your %TEMP% folder', on: true, size: 609e6, files: 1260 },
        { id: 'wintemp', name: 'Windows temporary files', desc: 'C:\\Windows\\Temp', on: true, size: 88e6, files: 210 },
        { id: 'br-chrome', name: 'Google Chrome cache', desc: 'Cached web pages and images. History, passwords and sign-ins are kept.', on: true, size: 1.4e9, files: 9800, running: true },
        { id: 'br-edge', name: 'Microsoft Edge cache', desc: 'Cached web pages and images. History, passwords and sign-ins are kept.', on: true, size: 210e6, files: 1900 },
        { id: 'thumbs', name: 'Thumbnail cache', desc: 'Picture previews in File Explorer. Windows rebuilds them.', on: true, size: 120e6, files: 12 },
        { id: 'wu', name: 'Windows Update downloads', desc: 'Update files already installed', on: true, size: 2.1e9, files: 340 },
        { id: 'shader', name: 'Graphics shader caches', desc: 'DirectX, NVIDIA, AMD and Intel shader caches. Games rebuild them, so the first launch after is slower.', on: false, size: 3.2e9, files: 4100 },
      ]; }, clean: async (ids) => ids.map((id) => ({ id, freed: 1e8, skipped: 3 })), onProgress: on('junk') },
    startup: { list: async () => [{ name: 'Discord', command: 'C:\\x\\Update.exe --processStart Discord.exe', where: 'Registry (you)', hive: 'HKCU', sub: 'Run', value: 'Discord', enabled: true, publisher: 'Discord Inc.' },
      { name: 'Steam', command: 'steam.exe -silent', where: 'Registry (you)', hive: 'HKCU', sub: 'Run', value: 'Steam', enabled: false, publisher: 'Valve Corporation' }], set: async () => true },
    drv: { list: async () => ({ dsa: false, intel: true, drivers: [
      { name: 'NVIDIA GeForce RTX 4080 SUPER', provider: 'NVIDIA', maker: 'NVIDIA', version: '32.0.15.6614', date: '2024-11-05', cls: 'DISPLAY' },
      { name: 'Intel(R) Wi-Fi 6E AX211 160MHz', provider: 'Intel', maker: 'Intel Corporation', version: '23.60.1.2', date: '2024-05-21', cls: 'NET' },
      { name: 'Realtek High Definition Audio', provider: 'Realtek Semiconductor Corp.', maker: 'Realtek', version: '6.0.9239.1', date: '2021-08-10', cls: 'MEDIA' },
      { name: 'Intel(R) Management Engine Interface #1', provider: 'Intel', maker: 'Intel', version: '2251.4.2.0', date: '2019-02-14', cls: 'SYSTEM' } ] }), installIntel: async () => true, onProgress: on('drv') },
    win: async () => false, onMax: () => () => {},
    disk: (() => {
      const mk = (base, names, depth) => names.map((n, i) => { const size = Math.round(9e10 / Math.pow(i + 1.6, 1.7) / Math.pow(4, depth)); return { name: n, path: base + '\\' + n, dir: true, size, files: Math.round(size / 3e6),
        children: depth < 2 ? mk(base + '\\' + n, ['Library', 'Cache', 'Games', 'Media', 'Data', 'Logs', 'Temp'].slice(0, 6 - depth), depth + 1) : undefined }; });
      const top = mk('C:', ['Users', 'Program Files', 'Windows', 'ProgramData', 'Program Files (x86)', 'XboxGames', 'hiberfil'], 0);
      top.push({ name: 'pagefile.sys', path: 'C:\\pagefile.sys', dir: false, size: 17e9 }, { name: '1,204 smaller files', path: 'C:\\', dir: false, small: true, size: 3e8, files: 1204 });
      const size = top.reduce((n, c) => n + c.size, 0);
      return {
        drives: async () => [{ id: 'C:', label: 'Windows', size: 2e12, free: 6.1e11, fs: 'NTFS' }, { id: 'D:', label: 'Games', size: 4e12, free: 3.2e11, fs: 'NTFS' }, { id: 'E:', label: '', size: 1.2e11, free: 1e11, removable: true }],
        scan: async (p) => { await wait(600); return { path: p, size, files: 812345, dirs: 120222, seconds: 48 }; },
        view: async (p) => ({ path: p, root: 'C:\\', name: 'C:', size, files: 812345, children: top }),
        types: async () => [['', 4e11], ['dll', 1.2e11], ['mp4', 9e10], ['exe', 6e10], ['pak', 5e10], ['jpg', 2e10], ['log', 9e9]].map(([ext, s], i) => ({ ext, size: s, files: 1000 * (9 - i) })),
        pick: async () => null, cancel: async () => true, reveal: async () => true, open: async () => true, trash: async () => true, onProgress: () => () => {},
      };
    })(),
    cache: {
      scan: async () => { await wait(800); const kinds = ['image', 'image', 'gif', 'video', 'image', 'audio']; const ext = { image: 'png', gif: 'gif', video: 'mp4', audio: 'mp3' };
        return { sources: [
          { id: 's0', name: 'Discord', dir: 'C:\\Users\\User\\AppData\\Roaming\\discord\\Cache\\Cache_Data', proc: 'discord.exe', files: 2412, size: 412e6, media: 30, running: true },
          { id: 's1', name: 'Google Chrome', dir: 'C:\\Users\\User\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data', proc: 'chrome.exe', files: 8000, size: 1.2e9, media: 14 },
          { id: 's2', name: 'Slack', dir: 'C:\\Users\\User\\AppData\\Roaming\\Slack\\Cache\\Cache_Data', proc: 'slack.exe', files: 300, size: 80e6, media: 0 }],
          items: Array.from({ length: 44 }, (_, i) => { const k = kinds[i % 6]; return { id: String(i + 1), src: i < 30 ? 's0' : 's1', kind: k, ext: ext[k], size: 20000 + i * 91234, mtime: Date.now() - i * 3.6e6, url: '', name: 'f_' + i }; }) }; },
      save: async (ids) => ({ saved: ids.length, failed: 0, dir: 'C:\\Users\\User\\Pictures\\Cache Finds' }), del: async (ids) => ({ deleted: ids.length, freed: 1e6, skipped: 0, ids }),
      clear: async () => ({ freed: 4e8, deleted: 2000, skipped: 3 }), reveal: async () => true, openDir: async () => true, addDir: async () => null, removeDir: async () => true, onProgress: () => () => {},
    },
    rb: { query: async () => { await wait(300); return { size: 1.27e9, items: 214 }; }, empty: async () => ({ freed: 1.27e9, items: 214 }) },
    open: async () => true,
    update: { check: async () => ({ found: false }), install: async () => true, folder: async () => ({ dir: 'C:\\Users\\User\\Desktop\\Dev Stuff\\Windows Apps\\PC Manager' }), pick: async () => ({}), openFolder: async () => true,
      onAvailable: (fn) => { setTimeout(() => fn({ version: '1.2.0', file: 'x', notes: '- Example change' }), 800); return () => {}; } },
  };
})();
