// PC Housekeeping — safe bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...args) => {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const on = (ch, fn) => {
  const h = (_e, p) => fn(p);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('hk', {
  info: () => call('sys:info'),
  brand: { get: () => call('brand:get'), onChange: (fn) => on('brand', fn) },
  restart: () => call('sys:restart'),
  wu: { list: () => call('wu:list'), install: (ids) => call('wu:install', ids), onProgress: (fn) => on('wu:progress', fn) },
  nv: { check: () => call('nv:check'), download: (url, v) => call('nv:download', url, v), onProgress: (fn) => on('nv:progress', fn) },
  wg: { list: () => call('wg:list'), upgrade: (ids) => call('wg:upgrade', ids), onProgress: (fn) => on('wg:progress', fn) },
  apps: {
    list: () => call('apps:list'), sizes: () => call('apps:sizes'), icon: (k) => call('apps:icon', k),
    plan: (keys) => call('apps:plan', keys), uninstall: (items, opts) => call('apps:uninstall', items, opts),
    wait: (what) => call('apps:wait', what), reveal: (p) => call('apps:reveal', p),
    onSize: (fn) => on('apps:size', fn), onProgress: (fn) => on('apps:progress', fn),
  },
  temp: { scan: (w) => call('temp:scan', w), clear: (w) => call('temp:clear', w), open: () => call('open:temp'), onProgress: (fn) => on('temp:progress', fn) },
  junk: { scan: () => call('junk:scan'), clean: (ids) => call('junk:clean', ids), onProgress: (fn) => on('junk:progress', fn) },
  startup: { list: () => call('startup:list'), set: (it, on) => call('startup:set', it, on) },
  drv: { list: () => call('drv:list'), installIntel: () => call('drv:intel'), onProgress: (fn) => on('drv:progress', fn) },
  cache: {
    scan: () => call('cache:scan'), save: (ids, pick) => call('cache:save', ids, pick), del: (ids) => call('cache:delete', ids),
    clear: (src) => call('cache:clear', src), reveal: (id) => call('cache:reveal', id), openDir: (src) => call('cache:openDir', src),
    addDir: () => call('cache:addDir'), removeDir: (d) => call('cache:removeDir', d), onProgress: (fn) => on('cache:progress', fn),
  },
  disk: {
    drives: () => call('disk:drives'), scan: (p) => call('disk:scan', p), pick: () => call('disk:pick'), cancel: () => call('disk:cancel'),
    view: (p, d) => call('disk:view', p, d), types: () => call('disk:types'), reveal: (p) => call('disk:reveal', p), open: (p) => call('disk:open', p),
    trash: (p, size, count) => call('disk:trash', p, size, count), onProgress: (fn) => on('disk:progress', fn),
  },
  rb: { query: () => call('rb:query'), empty: () => call('rb:empty') },
  open: (url) => call('open:external', url),
  overlay: (o) => call('win:overlay', o),
  win: (what) => call('win:ctl', what), onMax: (fn) => on('win:max', fn),
  update: {
    check: () => call('update:check'), install: (f) => call('update:install', f),
    folder: () => call('update:folder'), pick: () => call('update:pick'), openFolder: () => call('update:openFolder'),
    onAvailable: (fn) => on('update:available', fn),
  },
});
