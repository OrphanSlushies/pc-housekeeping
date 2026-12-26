// PC Housekeeping — main process. All Windows work happens here (PowerShell, winget, file system).
const { app, BrowserWindow, ipcMain, shell, nativeImage, protocol, dialog } = require('electron');
const cache = require('./cache');
const disk = require('./disk');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { spawn } = require('child_process');

const IS_WIN = process.platform === 'win32';
const { cleanLine, parseWinget, nvVersion, cleanGpuName, findPfid, cmpVer, splitCmd, uninstallMethod, cleanName, norm, roots: rootsFor, safeToDelete: safeFor } = require('./lib');
const env = (k) => process.env[k] || '';
const roots = () => rootsFor(process.env);
const safeToDelete = (p, selfKey) => safeFor(p, process.env, appsCache.filter((a) => a.key !== selfKey).map((a) => a.location));

let win;

/* ───────────────────────── helpers ───────────────────────── */

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// Run a PowerShell script. Lines "@@P text" are progress, the last "@@R json" line is the result.
function runPs(script, onProgress) {
  const prelude = "$ProgressPreference='SilentlyContinue';$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;\n";
  const encoded = Buffer.from(prelude + script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true });
    let out = '', err = '', buf = '';
    ps.stdout.setEncoding('utf8');
    ps.stdout.on('data', (d) => {
      out += d; buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line.startsWith('@@P ') && onProgress) onProgress(line.slice(4));
      }
    });
    ps.stderr.on('data', (d) => (err += d));
    ps.on('error', reject);
    ps.on('close', (code) => {
      const line = out.split(/\r?\n/).reverse().find((l) => l.startsWith('@@R '));
      if (line) {
        try { return resolve(JSON.parse(line.slice(4))); } catch (e) { return reject(new Error('Bad result from PowerShell: ' + e.message)); }
      }
      reject(new Error((err || out || `PowerShell exited with code ${code}`).trim().split(/\r?\n/).slice(0, 6).join('\n')));
    });
  });
}

const psStr = (s) => "'" + String(s).replace(/'/g, "''") + "'";

// Run a program, streaming output lines. Resolves with { code, output }.
function runProc(file, args, opts = {}, onLine) {
  return new Promise((resolve) => {
    let p;
    try { p = spawn(file, args, { windowsHide: true, ...opts }); } catch (e) { return resolve({ code: -1, output: e.message, error: e }); }
    let output = '';
    const feed = (d) => {
      const s = d.toString('utf8'); output += s;
      if (onLine) {
        for (const raw of s.split('\n')) {
          const line = raw.split('\r').filter((x) => x.trim()).pop();
          if (line && line.trim()) onLine(cleanLine(line));
        }
      }
    };
    p.stdout && p.stdout.on('data', feed);
    p.stderr && p.stderr.on('data', feed);
    p.on('error', (e) => resolve({ code: -1, output: e.message, error: e }));
    p.on('close', (code) => resolve({ code, output }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────────────────── Windows Update ───────────────────────── */

const WU_LIST = `
$s = New-Object -ComObject Microsoft.Update.Session
$s.ClientApplicationID = 'PC Housekeeping'
$r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0")
$list = @(foreach ($u in $r.Updates) {
  $cat = $null; foreach ($c in $u.Categories) { $cat = $c.Name; break }
  [pscustomobject]@{
    id = $u.Identity.UpdateID; title = $u.Title; kb = (@($u.KBArticleIDs) -join ', ')
    size = [double]$u.MaxDownloadSize; severity = $u.MsrcSeverity; driver = ($u.Type -eq 2)
    downloaded = $u.IsDownloaded; category = $cat
    date = $(try { $u.LastDeploymentChangeTime.ToString('yyyy-MM-dd') } catch { '' })
  }
})
$reboot = $false; try { $reboot = (New-Object -ComObject Microsoft.Update.SystemInfo).RebootRequired } catch {}
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ updates = $list; rebootPending = $reboot })
`;

function wuInstallScript(ids) {
  return `
$ids = @(${ids.map(psStr).join(',')})
$s = New-Object -ComObject Microsoft.Update.Session
$s.ClientApplicationID = 'PC Housekeeping'
'@@P Finding the selected updates…'
$r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0")
$coll = New-Object -ComObject Microsoft.Update.UpdateColl
foreach ($u in $r.Updates) { if ($ids -contains $u.Identity.UpdateID) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$coll.Add($u) } }
if ($coll.Count -eq 0) { '@@R ' + (ConvertTo-Json -Compress -InputObject @{ results = @(); reboot = $false }); return }
for ($k = 0; $k -lt $coll.Count; $k++) {
  $one = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$one.Add($coll.Item($k))
  if (-not $coll.Item($k).IsDownloaded) {
    '@@P Downloading ' + ($k + 1) + ' of ' + $coll.Count + ': ' + $coll.Item($k).Title
    $d = $s.CreateUpdateDownloader(); $d.Updates = $one; [void]$d.Download()
  }
}
$results = @(); $reboot = $false
for ($k = 0; $k -lt $coll.Count; $k++) {
  $u = $coll.Item($k)
  '@@P Installing ' + ($k + 1) + ' of ' + $coll.Count + ': ' + $u.Title
  $one = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$one.Add($u)
  $i = $s.CreateUpdateInstaller(); $i.Updates = $one
  try { $res = $i.Install(); $code = $res.ResultCode; if ($res.RebootRequired) { $reboot = $true } } catch { $code = 4 }
  $results += [pscustomobject]@{ id = $u.Identity.UpdateID; title = $u.Title; ok = ($code -eq 2 -or $code -eq 3); code = $code }
}
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ results = $results; reboot = $reboot })
`;
}

/* ───────────────────────── NVIDIA ───────────────────────── */

const NV_INFO = `
$g = Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA' } | Select-Object -First 1
$nb = [bool](@((Get-CimInstance Win32_SystemEnclosure).ChassisTypes) | Where-Object { $_ -in 8,9,10,11,12,14,18,21,31,32 })
$dch = [bool](Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\nvlddmkm' -Name DCHUVen -ErrorAction Ignore)
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ name = $g.Name; driverVersion = $g.DriverVersion; notebook = $nb; dch = $dch; build = [Environment]::OSVersion.Version.Build })
`;

const NV_LOOKUP = 'https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php';
const GPU_DATA_URL = 'https://raw.githubusercontent.com/ZenitH-AT/nvidia-data/main/gpu-data.json';

async function loadGpuData() {
  try {
    const r = await fetch(GPU_DATA_URL, { signal: AbortSignal.timeout(10000) });
    if (r.ok) return await r.json();
  } catch {}
  return JSON.parse(await fsp.readFile(path.join(__dirname, 'data', 'gpu-data.json'), 'utf8'));
}

const dec = (s) => { try { return decodeURIComponent(String(s || '').replace(/\+/g, ' ')); } catch { return s; } };

async function nvidiaCheck() {
  const info = await runPs(NV_INFO);
  if (!info.name) return { found: false };
  const installed = nvVersion(info.driverVersion);
  const gpu = cleanGpuName(info.name);
  const data = await loadGpuData();
  const pfid = findPfid(data, gpu, info.notebook);
  if (!pfid) return { found: true, gpu: info.name, installed, error: `Couldn't match "${gpu}" to NVIDIA's driver list.` };
  let latest = null;
  for (const osID of info.build >= 22000 ? [135, 57] : [57]) {
    const url = `${NV_LOOKUP}?func=DriverManualLookup&pfid=${pfid}&osID=${osID}&languageCode=1033&isWHQL=1&dch=1&upCRD=0&sort1=0&numberOfResults=1`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      const di = j && j.IDS && j.IDS[0] && j.IDS[0].downloadInfo;
      if (di && di.Version) { latest = di; break; }
    } catch {}
  }
  if (!latest) return { found: true, gpu: info.name, installed, error: "Couldn't reach NVIDIA's driver service. Check your internet connection and try again." };
  const newer = cmpVer(latest.Version, installed) > 0;
  return {
    found: true, gpu: info.name, installed, latest: latest.Version, newer,
    name: dec(latest.Name), date: dec(latest.ReleaseDateTime), size: dec(latest.DownloadURLFileSize),
    url: latest.DownloadURL, details: dec(latest.DetailsURL),
  };
}

async function nvidiaDownload(url, version) {
  if (!/^https:\/\/[^/]*nvidia\.com\//i.test(url)) throw new Error('Unexpected download address.');
  const dir = path.join(os.tmpdir(), 'PC Housekeeping');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `nvidia-driver-${String(version).replace(/[^\d.]/g, '')}.exe`);
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`Download failed (HTTP ${r.status}).`);
  const total = Number(r.headers.get('content-length')) || 0;
  let got = 0, last = 0;
  const out = fs.createWriteStream(file);
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(Buffer.from(value))) await new Promise((res) => out.once('drain', res));
    const now = Date.now();
    if (now - last > 200) { last = now; send('nv:progress', { got, total }); }
  }
  await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
  send('nv:progress', { got: total || got, total: total || got });
  const err = await shell.openPath(file);
  if (err) throw new Error(err);
  return { file };
}

/* ───────────────────────── winget ───────────────────────── */

async function wingetList() {
  const res = await runProc('winget.exe', ['upgrade', '--accept-source-agreements', '--disable-interactivity'], { env: { ...process.env } });
  if (res.code === -1) return { missing: true, apps: [] };
  return { apps: parseWinget(res.output) };
}

async function wingetUpgrade(ids) {
  const results = [];
  for (let k = 0; k < ids.length; k++) {
    const id = ids[k];
    send('wg:progress', { id, index: k, total: ids.length, line: 'Starting…' });
    const res = await runProc('winget.exe', ['upgrade', '--id', id, '--exact', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], {},
      (line) => send('wg:progress', { id, index: k, total: ids.length, line }));
    const tail = res.output.split(/\r?\n/).map(cleanLine).filter(Boolean).slice(-1)[0] || '';
    results.push({ id, ok: res.code === 0, code: res.code, message: tail });
  }
  return results;
}

/* ───────────────────────── installed apps ───────────────────────── */

const APPS_LIST = `
$paths = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$ErrorActionPreference = 'SilentlyContinue'
$list = @(Get-ItemProperty $paths | Where-Object { $_.DisplayName -and $_.UninstallString -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and -not $_.ReleaseType } | ForEach-Object {
  [pscustomobject]@{
    key = ($_.PSPath -replace '^.*?::', ''); code = $_.PSChildName
    name = [string]$_.DisplayName; publisher = [string]$_.Publisher; version = [string]$_.DisplayVersion
    estSize = [double]$_.EstimatedSize; location = [string]$_.InstallLocation; date = [string]$_.InstallDate
    uninstall = [string]$_.UninstallString; quiet = [string]$_.QuietUninstallString; icon = [string]$_.DisplayIcon
    msi = ($_.WindowsInstaller -eq 1); user = ($_.PSPath -match 'HKEY_CURRENT_USER')
  }
})
'@@R ' + (ConvertTo-Json -Compress -Depth 3 -InputObject $list)
`;

let appsCache = [];

function exeFrom(cmd) {
  const s = String(cmd || '').trim();
  const m = s.match(/^"([^"]+)"/) || s.match(/^(.+?\.exe)\b/i);
  return m ? m[1] : null;
}

async function exists(p) { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } }

async function folderCandidates(a) {
  const out = [];
  const add = async (p, kind, checked) => {
    if (!p) return;
    const n = norm(p);
    if (out.some((o) => norm(o.path) === n)) return;
    if (!(await exists(p))) return;
    if (!safeToDelete(p, a.key)) return;
    out.push({ path: path.resolve(p.replace(/^"+|"+$/g, '')), kind, checked });
  };
  if (a.location) await add(a.location, 'Program folder', true);
  else {
    for (const src of [exeFrom(a.uninstall), exeFrom(a.icon && a.icon.split(',')[0])]) {
      if (!src || /\\(system32|syswow64)\\|msiexec|rundll32/i.test(src)) continue;
      let dir = path.dirname(src);
      if (/^(uninst|uninstall|uninstaller|_uninst)$/i.test(path.basename(dir))) dir = path.dirname(dir);
      if (roots().install.some((r) => norm(dir).startsWith(norm(r) + '\\'))) { await add(dir, 'Program folder', true); break; }
    }
  }
  const names = [...new Set([a.name, cleanName(a.name)].filter((x) => x && x.length > 2))];
  const pubs = [...new Set([a.publisher, cleanName(a.publisher || '').replace(/,?\s*(inc|llc|ltd|corp|corporation|gmbh|co)\.?$/i, '').trim()].filter((x) => x && x.length > 1))];
  for (const r of roots().data) {
    for (const nm of names) {
      await add(path.join(r, nm), 'Settings & cache', false);
      for (const pb of pubs) await add(path.join(r, pb, nm), 'Settings & cache', false);
    }
  }
  return out;
}

const sizeCache = new Map();
async function dirSize(dir, budget = { files: 400000 }) {
  let total = 0;
  const stack = [dir];
  while (stack.length && budget.files > 0) {
    const d = stack.pop();
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    await Promise.all(ents.map(async (e) => {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) return;
      if (e.isDirectory()) { stack.push(p); return; }
      budget.files--;
      try { total += (await fsp.lstat(p)).size; } catch {}
    }));
  }
  return total;
}

async function appsList() {
  const list = await runPs(APPS_LIST);
  const seen = new Set();
  appsCache = (Array.isArray(list) ? list : [list]).filter((a) => {
    const k = (a.name + '|' + a.version).toLowerCase();
    if (seen.has(k)) return false; seen.add(k); return true;
  }).map((a) => ({ ...a, location: (a.location || '').replace(/^"+|"+$/g, '').trim() }));
  return appsCache;
}

async function appsSizes() {
  // measure each app's program folder in the background, send results as they come in
  const queue = appsCache.filter((a) => a.location || exeFrom(a.uninstall));
  let i = 0;
  const worker = async () => {
    while (i < queue.length) {
      const a = queue[i++];
      const cands = await folderCandidates(a);
      const main = cands.find((c) => c.kind === 'Program folder');
      if (!main) continue;
      const n = norm(main.path);
      if (!sizeCache.has(n)) sizeCache.set(n, await dirSize(main.path));
      send('apps:size', { key: a.key, size: sizeCache.get(n) });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return true;
}

async function appsPlan(keys) {
  const plan = [];
  for (const key of keys) {
    const a = appsCache.find((x) => x.key === key);
    if (!a) continue;
    const folders = await folderCandidates(a);
    for (const f of folders) {
      const n = norm(f.path);
      if (!sizeCache.has(n)) sizeCache.set(n, await dirSize(f.path));
      f.size = sizeCache.get(n);
    }
    plan.push({ key, name: a.name, publisher: a.publisher, method: uninstallMethod(a).label, folders });
  }
  return plan;
}

// Start the uninstaller through Start-Process so its window shows normally, and wait for it.
async function launchUninstaller(cmd) {
  const { exe, args } = splitCmd(cmd);
  const argPart = args ? ` -ArgumentList ${psStr(args)}` : '';
  try {
    const r = await runPs(`$p = Start-Process -FilePath ${psStr(exe)}${argPart} -Wait -PassThru\n'@@R ' + [int]$p.ExitCode`);
    return Number(r);
  } catch { return -1; }
}

async function regKeyExists(key) {
  const r = await runProc('reg.exe', ['query', key]);
  return r.code === 0;
}

let waitCtl = null; // lets the UI say "I'm done" / "Skip" while waiting on an uninstaller

async function removeFolder(p, key, force) {
  if (!force && !safeToDelete(p, key)) return { ok: false, error: 'Skipped for safety' };
  try { await fsp.rm(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); }
  catch (e) { return { ok: false, error: e.code || e.message }; }
  return { ok: !(await exists(p)), error: (await exists(p)) ? 'Some files are in use' : null };
}

async function appsUninstall(items, opts) {
  // items: [{ key, folders: [paths] }]
  const results = [];
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    const a = appsCache.find((x) => x.key === it.key);
    if (!a) continue;
    const step = (stage, extra = {}) => send('apps:progress', { key: a.key, name: a.name, index: k, total: items.length, stage, ...extra });
    const m = uninstallMethod(a);
    step('uninstalling', { method: m.label });
    let gone = false, freed = 0;
    {
      let code = 0;
      if (m.msi) code = (await runProc('msiexec.exe', ['/x', m.msi, '/qn', '/norestart'])).code;
      else code = await launchUninstaller(m.cmd);
      gone = !(await regKeyExists(a.key));
      const failed = m.msi && ![0, 1605, 1614, 1641, 3010].includes(code);
      if (!gone && !failed) {
        // many uninstallers hand off to a copy of themselves and return right away: wait for the entry to disappear
        step('waiting');
        waitCtl = { done: false, skip: false };
        const until = Date.now() + 15 * 60 * 1000;
        while (Date.now() < until && !waitCtl.done && !waitCtl.skip) {
          await sleep(2000);
          if (!(await regKeyExists(a.key))) { gone = true; break; }
        }
        if (!gone && waitCtl.done) gone = !(await regKeyExists(a.key));
        const skipped = waitCtl.skip; waitCtl = null;
        if (skipped) { results.push({ key: a.key, name: a.name, ok: false, message: 'Skipped' }); step('done', { ok: false }); continue; }
      }
    }
    const folderResults = [];
    if (gone || opts.force) {
      step('cleaning');
      for (const p of it.folders || []) {
        const n = norm(p);
        const size = sizeCache.get(n) || 0;
        const r = await removeFolder(p, a.key, false);
        if (r.ok) freed += size;
        folderResults.push({ path: p, ...r });
      }
    }
    results.push({
      key: a.key, name: a.name, ok: gone, freed, folders: folderResults,
      message: gone ? 'Removed' : opts.force ? "The uninstaller didn't finish, but its folders were deleted" : "The uninstaller didn't finish, so its folders were left alone",
    });
    if (gone) appsCache = appsCache.filter((x) => x.key !== a.key);
    step('done', { ok: gone });
  }
  return results;
}

async function locationExe(a) {
  // the app's own main exe in its install folder (best name match), for apps whose DisplayIcon is missing or a plain file
  if (!a.location) return null;
  let ents;
  try { ents = await fsp.readdir(a.location, { withFileTypes: true }); } catch { return null; }
  const exes = ents.filter((e) => e.isFile() && /\.exe$/i.test(e.name) && !/unins|setup|install|update|crash|helper|report/i.test(e.name)).map((e) => e.name);
  if (!exes.length) return null;
  const low = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const words = low(cleanName(a.name)).split(' ').filter((w) => w.length > 2);
  const score = (n) => words.filter((w) => low(n).includes(w)).length;
  exes.sort((x, y) => score(y) - score(x));
  return path.join(a.location, exes[0]);
}

async function appIcon(key) {
  const a = appsCache.find((x) => x.key === key);
  if (!a) return null;
  const disp = a.icon && a.icon.split(',')[0].replace(/"/g, '').trim();
  const tries = [disp, await locationExe(a), exeFrom(a.uninstall)].filter(Boolean);
  for (const p of tries) {
    if (/msiexec|rundll32/i.test(p)) continue;
    try {
      await fsp.access(p);
      let img;
      if (/\.(ico|png)$/i.test(p)) img = nativeImage.createFromPath(p);
      else if (/\.(exe|dll)$/i.test(p)) img = await app.getFileIcon(p, { size: 'normal' });
      else continue; // any other file type only gives Windows' blank-page icon
      if (img && !img.isEmpty()) return img.resize({ width: 32, height: 32, quality: 'best' }).toDataURL();
    } catch {}
  }
  return null;
}

/* ───────────────────────── temp + recycle bin ───────────────────────── */

const tempDirs = (withWindows) => [os.tmpdir(), withWindows && path.join(env('SystemRoot') || 'C:\\Windows', 'Temp')].filter(Boolean);

async function scanDir(dir) {
  let size = 0, files = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(p);
      else { files++; try { size += (await fsp.lstat(p)).size; } catch {} }
    }
  }
  return { size, files };
}

async function tempScan(withWindows) {
  const out = [];
  for (const d of tempDirs(withWindows)) out.push({ path: d, ...(await scanDir(d)) });
  return out;
}

async function clearDir(root) {
  let freed = 0, deleted = 0, skipped = 0;
  async function walk(d) {
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) { try { await fsp.unlink(p); } catch { try { await fsp.rmdir(p); } catch { skipped++; } } continue; }
      if (e.isDirectory()) { await walk(p); try { await fsp.rmdir(p); } catch {} continue; }
      let size = 0; try { size = (await fsp.lstat(p)).size; } catch {}
      try { await fsp.unlink(p); freed += size; deleted++; }
      catch { try { await fsp.chmod(p, 0o666); await fsp.unlink(p); freed += size; deleted++; } catch { skipped++; } }
      if ((deleted + skipped) % 300 === 0) send('temp:progress', { deleted, skipped, freed });
    }
  }
  await walk(root);
  return { freed, deleted, skipped };
}

async function tempClear(withWindows) {
  const total = { freed: 0, deleted: 0, skipped: 0 };
  for (const d of tempDirs(withWindows)) {
    const r = await clearDir(d);
    total.freed += r.freed; total.deleted += r.deleted; total.skipped += r.skipped;
  }
  return total;
}

/* junk categories (CCleaner-style). Each path: { dir } = everything inside, { dir, match } = matching files only, { file } = one file */
function junkTargets() {
  const L = env('LOCALAPPDATA'), A = env('APPDATA'), W = env('SystemRoot') || 'C:\\Windows', PD = env('ProgramData') || 'C:\\ProgramData';
  const chromium = (base) => {
    const out = [];
    let profiles = [];
    try { profiles = fs.readdirSync(base).filter((n) => /^(Default|Profile \d+|Guest Profile|System Profile)$/.test(n)); } catch {}
    for (const p of profiles) for (const c of ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache']) out.push({ dir: path.join(base, p, c) });
    for (const c of ['GrShaderCache', 'ShaderCache', 'GraphiteDawnCache']) out.push({ dir: path.join(base, c) });
    return out;
  };
  const firefox = () => {
    const base = path.join(L, 'Mozilla', 'Firefox', 'Profiles');
    try { return fs.readdirSync(base).flatMap((p) => [{ dir: path.join(base, p, 'cache2') }, { dir: path.join(base, p, 'startupCache') }]); } catch { return []; }
  };
  const browsers = [
    ['Google Chrome', 'chrome.exe', chromium(path.join(L, 'Google', 'Chrome', 'User Data'))],
    ['Microsoft Edge', 'msedge.exe', chromium(path.join(L, 'Microsoft', 'Edge', 'User Data'))],
    ['Brave', 'brave.exe', chromium(path.join(L, 'BraveSoftware', 'Brave-Browser', 'User Data'))],
    ['Opera GX', 'opera.exe', [{ dir: path.join(L, 'Opera Software', 'Opera GX Stable', 'Cache') }, { dir: path.join(A, 'Opera Software', 'Opera GX Stable', 'Code Cache') }, { dir: path.join(A, 'Opera Software', 'Opera GX Stable', 'GPUCache') }]],
    ['Opera', 'opera.exe', [{ dir: path.join(L, 'Opera Software', 'Opera Stable', 'Cache') }, { dir: path.join(A, 'Opera Software', 'Opera Stable', 'Code Cache') }]],
    ['Firefox', 'firefox.exe', firefox()],
  ];
  return [
    { id: 'temp', name: 'Temporary files', desc: 'Your %TEMP% folder', on: true, paths: [{ dir: os.tmpdir() }] },
    { id: 'wintemp', name: 'Windows temporary files', desc: 'C:\\Windows\\Temp', on: true, paths: [{ dir: path.join(W, 'Temp') }] },
    ...browsers.map(([name, proc, paths]) => ({ id: 'br-' + proc + name, name: `${name} cache`, desc: 'Cached web pages and images. History, passwords and sign-ins are kept.', on: true, proc, paths })),
    { id: 'thumbs', name: 'Thumbnail cache', desc: 'Picture previews in File Explorer. Windows rebuilds them.', on: true, paths: [{ dir: path.join(L, 'Microsoft', 'Windows', 'Explorer'), match: /^(thumbcache|iconcache)_.*\.db$/i }] },
    { id: 'wu', name: 'Windows Update downloads', desc: 'Update files already installed', on: true, paths: [{ dir: path.join(W, 'SoftwareDistribution', 'Download') }] },
    { id: 'do', name: 'Delivery Optimization files', desc: 'Update pieces shared with other PCs', on: true, paths: [{ dir: path.join(W, 'ServiceProfiles', 'NetworkService', 'AppData', 'Local', 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache') }] },
    { id: 'dumps', name: 'Crash dumps & error reports', desc: 'Leftovers from apps or Windows crashing', on: true, paths: [
      { dir: path.join(L, 'CrashDumps') }, { dir: path.join(L, 'Microsoft', 'Windows', 'WER') }, { dir: path.join(PD, 'Microsoft', 'Windows', 'WER', 'ReportArchive') },
      { dir: path.join(PD, 'Microsoft', 'Windows', 'WER', 'ReportQueue') }, { dir: path.join(W, 'Minidump') }, { file: path.join(W, 'MEMORY.DMP') }, { dir: path.join(W, 'LiveKernelReports'), match: /\.dmp$/i }] },
    { id: 'logs', name: 'Windows log files', desc: 'Old setup and servicing logs', on: true, paths: [{ dir: path.join(W, 'Logs', 'CBS'), match: /\.(log|cab)$/i }, { dir: path.join(W, 'Logs', 'DISM'), match: /\.log$/i }, { dir: path.join(W, 'Panther'), match: /\.log$/i }] },
    { id: 'shader', name: 'Graphics shader caches', desc: 'DirectX, NVIDIA, AMD and Intel shader caches. Games rebuild them, so the first launch after is slower.', on: false, paths: [
      { dir: path.join(L, 'D3DSCache') }, { dir: path.join(L, 'NVIDIA', 'DXCache') }, { dir: path.join(L, 'NVIDIA', 'GLCache') }, { dir: path.join(L, 'AMD', 'DxCache') }, { dir: path.join(L, 'AMD', 'DxcCache') }, { dir: path.join(L, 'Intel', 'ShaderCache') }] },
  ];
}

async function scanPathEntry(p) {
  if (p.file) { try { const s = await fsp.lstat(p.file); return { size: s.size, files: 1 }; } catch { return { size: 0, files: 0 }; } }
  if (!p.match) return scanDir(p.dir);
  let size = 0, files = 0;
  try { for (const e of await fsp.readdir(p.dir, { withFileTypes: true })) if (e.isFile() && p.match.test(e.name)) { files++; try { size += (await fsp.lstat(path.join(p.dir, e.name))).size; } catch {} } } catch {}
  return { size, files };
}

async function runningProcs() {
  const r = await runProc('tasklist.exe', ['/fo', 'csv', '/nh']);
  return new Set((r.output.match(/^"([^"]+)"/gm) || []).map((s) => s.slice(1, -1).toLowerCase()));
}

async function junkScan() {
  const procs = await runningProcs().catch(() => new Set());
  const out = [];
  for (const t of junkTargets()) {
    let size = 0, files = 0, exists = false;
    for (const p of t.paths) {
      const r = await scanPathEntry(p);
      size += r.size; files += r.files;
      if (r.files || (p.dir && fs.existsSync(p.dir))) exists = true;
    }
    if (!exists && t.id.startsWith('br-')) continue; // browser not installed
    out.push({ id: t.id, name: t.name, desc: t.desc, on: t.on, size, files, running: t.proc ? procs.has(t.proc) : false });
  }
  return out;
}

async function junkClean(ids) {
  const res = [];
  for (const t of junkTargets().filter((x) => ids.includes(x.id))) {
    send('junk:progress', { id: t.id, name: t.name });
    const r = { id: t.id, freed: 0, deleted: 0, skipped: 0 };
    for (const p of t.paths) {
      if (p.file || p.match) {
        const files = p.file ? [p.file] : (await fsp.readdir(p.dir).catch(() => [])).filter((n) => p.match.test(n)).map((n) => path.join(p.dir, n));
        for (const f of files) {
          let size = 0; try { size = (await fsp.lstat(f)).size; } catch { continue; }
          try { await fsp.unlink(f); r.freed += size; r.deleted++; } catch { r.skipped++; }
        }
      } else if (fs.existsSync(p.dir)) {
        const c = await clearDir(p.dir);
        r.freed += c.freed; r.deleted += c.deleted; r.skipped += c.skipped;
      }
    }
    res.push(r);
  }
  return res;
}

/* ───────────────────────── startup apps ───────────────────────── */

const STARTUP_LIST = `
$ErrorActionPreference = 'SilentlyContinue'
$ap = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
function Enabled($hive, $sub, $name) {
  $v = (Get-ItemProperty -Path "$($hive):\\$ap\\$sub" -Name $name).$name
  if ($v -is [byte[]] -and $v.Length -gt 0) { return (($v[0] -band 1) -eq 0) }
  return $true
}
function ExeOf($cmd) {
  $c = [Environment]::ExpandEnvironmentVariables([string]$cmd).Trim()
  if ($c -match '^"([^"]+)"') { return $Matches[1] }
  if ($c -match '^(.+?\\.exe)') { return $Matches[1] }
  return ($c -split ' ')[0]
}
function Pub($exe) { try { return [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).CompanyName } catch { return '' } }
$out = @()
$keys = @(
  @{ hive = 'HKCU'; path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run'; where = 'Registry (you)' },
  @{ hive = 'HKLM'; path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run'; where = 'Registry (all users)' },
  @{ hive = 'HKLM'; path = 'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run32'; where = 'Registry (all users, 32-bit)' }
)
foreach ($k in $keys) {
  $item = Get-Item -Path "$($k.hive):\\$($k.path)"
  if (-not $item) { continue }
  foreach ($n in $item.GetValueNames()) {
    if (-not $n) { continue }
    $cmd = [string]$item.GetValue($n); $exe = ExeOf $cmd
    $out += [pscustomobject]@{ name = $n; command = $cmd; where = $k.where; hive = $k.hive; sub = $k.sub; value = $n; enabled = (Enabled $k.hive $k.sub $n); publisher = (Pub $exe); exe = $exe }
  }
}
$folders = @(
  @{ dir = [Environment]::GetFolderPath('Startup'); hive = 'HKCU'; where = 'Startup folder (you)' },
  @{ dir = [Environment]::GetFolderPath('CommonStartup'); hive = 'HKLM'; where = 'Startup folder (all users)' }
)
$sh = New-Object -ComObject WScript.Shell
foreach ($f in $folders) {
  foreach ($file in Get-ChildItem -Path $f.dir -File | Where-Object { $_.Name -ne 'desktop.ini' }) {
    $target = $file.FullName
    if ($file.Extension -eq '.lnk') { $t = $sh.CreateShortcut($file.FullName).TargetPath; if ($t) { $target = $t } }
    $out += [pscustomobject]@{ name = $file.BaseName; command = $target; where = $f.where; hive = $f.hive; sub = 'StartupFolder'; value = $file.Name; enabled = (Enabled $f.hive 'StartupFolder' $file.Name); publisher = (Pub $target); exe = $target }
  }
}
'@@R ' + (ConvertTo-Json -Compress -Depth 3 -InputObject @($out))
`;

function startupSetScript(hive, sub, value, enabled) {
  return `
$k = ${psStr(hive + ':\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\' + sub)}
if (-not (Test-Path $k)) { New-Item -Path $k -Force | Out-Null }
$b = New-Object byte[] 12
$b[0] = ${enabled ? 2 : 3}
${enabled ? '' : '[BitConverter]::GetBytes([DateTime]::Now.ToFileTime()).CopyTo($b, 4)'}
Set-ItemProperty -Path $k -Name ${psStr(value)} -Value $b -Type Binary
'@@R true'
`;
}

/* ───────────────────────── drivers ───────────────────────── */

const DRIVERS_LIST = `
$ErrorActionPreference = 'SilentlyContinue'
$skip = 'Microsoft|Generic|Standard|\\(Standard'
$list = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceName -and $_.DriverVersion -and $_.DriverProviderName -and $_.DriverProviderName -notmatch $skip -and $_.DeviceClass -notin @('VOLUME','VOLUMESNAPSHOT','LEGACYDRIVER','SOFTWARECOMPONENT','PRINTQUEUE','WPD','SCSIADAPTER') } | ForEach-Object {
  [pscustomobject]@{
    name = $_.DeviceName; provider = $_.DriverProviderName; maker = $_.Manufacturer; version = $_.DriverVersion
    date = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }); cls = $_.DeviceClass; id = $_.DeviceID
  }
})
$dsa = [bool](Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.DisplayName -match 'Driver (&|and) Support Assistant' })
$intel = [bool]($list | Where-Object { $_.provider -match 'Intel' -or $_.maker -match 'Intel' })
'@@R ' + (ConvertTo-Json -Compress -Depth 3 -InputObject @{ drivers = $list; dsa = $dsa; intel = $intel })
`;

async function installIntelDsa() {
  const r = await runProc('winget.exe', ['install', '--id', 'Intel.IntelDriverAndSupportAssistant', '--exact', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], {},
    (line) => send('drv:progress', line));
  if (r.code !== 0) throw new Error((r.output.split(/\r?\n/).map(cleanLine).filter(Boolean).slice(-1)[0]) || `winget exited with ${r.code}`);
  return true;
}

const RB_TYPE = `
Add-Type -Namespace HK -Name RB -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct Q { public int cbSize; public long i64Size; public long i64NumItems; }
[DllImport("shell32.dll", CharSet=CharSet.Unicode)] public static extern int SHQueryRecycleBin(string root, ref Q q);
[DllImport("shell32.dll", CharSet=CharSet.Unicode)] public static extern int SHEmptyRecycleBin(IntPtr h, string root, uint flags);
'@
$q = New-Object HK.RB+Q; $q.cbSize = [Runtime.InteropServices.Marshal]::SizeOf([type][HK.RB+Q])
`;
const RB_QUERY = RB_TYPE + `
[void][HK.RB]::SHQueryRecycleBin($null, [ref]$q)
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ size = [double]$q.i64Size; items = [double]$q.i64NumItems })
`;
const RB_EMPTY = RB_TYPE + `
[void][HK.RB]::SHQueryRecycleBin($null, [ref]$q); $before = [double]$q.i64Size; $n = [double]$q.i64NumItems
$hr = [HK.RB]::SHEmptyRecycleBin([IntPtr]::Zero, $null, 7)
$q2 = New-Object HK.RB+Q; $q2.cbSize = $q.cbSize; [void][HK.RB]::SHQueryRecycleBin($null, [ref]$q2)
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ freed = $before - [double]$q2.i64Size; items = $n; left = [double]$q2.i64NumItems; hr = $hr })
`;

/* ───────────────────────── admin ───────────────────────── */

async function isAdmin() {
  const r = await runProc('net.exe', ['session']);
  return r.code === 0;
}

/* ───────────────────────── self-update ─────────────────────────
 * Like ROM Tools: a newer update zip saved into the updates folder shows "ready to install".
 *   pc-housekeeping-update-vX.Y.Z.zip   app only (small): replaces resources\app.asar
 *   PC-Housekeeping-X.Y.Z-win-x64.zip   full package: replaces the whole app folder
 */
const UPD_RX = [/^pc-housekeeping-update-v(\d+\.\d+\.\d+)\.zip$/i, /^pc-housekeeping-(\d+\.\d+\.\d+)-win-x64\.zip$/i];
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function saveSettings(s) { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); }
const defaultUpdateDir = () => path.join(app.getPath('desktop'), 'Dev Stuff', 'Windows Apps', 'PC Manager');
const updateDir = () => loadSettings().updateDir || defaultUpdateDir();

let updWatcher = null, updWatchDir = null, updTimer = null, lastOffered = null;

function readZipText(zip, name) {
  const script = `Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [IO.Compression.ZipFile]::OpenRead(${psStr(zip)})
try { $e = $z.Entries | Where-Object { $_.Name -eq ${psStr(name)} } | Select-Object -First 1
  $t = ''; if ($e) { $r = New-Object IO.StreamReader($e.Open()); $t = $r.ReadToEnd(); $r.Close() }
  '@@R ' + (ConvertTo-Json -Compress -InputObject $t) } finally { $z.Dispose() }`;
  return runPs(script).catch(() => '');
}

async function findUpdate() {
  const dir = updateDir();
  let names = [];
  try { names = await fsp.readdir(dir); } catch { return { dir, found: false, missingDir: true }; }
  let best = null;
  for (const n of names) {
    for (const rx of UPD_RX) {
      const m = n.match(rx);
      if (m && cmpVer(m[1], app.getVersion()) > 0) {
        const full = rx === UPD_RX[1];
        // prefer the newest version; for the same version prefer the small app-only zip
        if (!best || cmpVer(m[1], best.version) > 0 || (cmpVer(m[1], best.version) === 0 && best.full && !full)) best = { version: m[1], file: path.join(dir, n), full };
      }
    }
  }
  if (!best) return { dir, found: false };
  // the file may still be copying: wait until its size stops changing
  let size = -1;
  for (let i = 0; i < 10; i++) {
    const s = (await fsp.stat(best.file)).size;
    if (s === size && s > 0) break;
    size = s; await sleep(700);
  }
  best.notes = (await readZipText(best.file, 'CHANGES.txt')) || '';
  return { dir, found: true, ...best };
}

async function checkUpdate(manual) {
  const r = await findUpdate();
  if (r.found && (manual || lastOffered !== r.version)) { lastOffered = r.version; send('update:available', r); }
  return r;
}

function watchUpdates() {
  const dir = updateDir();
  if (updWatchDir === dir && updWatcher) return;
  if (updWatcher) { try { updWatcher.close(); } catch {} updWatcher = null; }
  updWatchDir = dir;
  try {
    let t;
    updWatcher = fs.watch(dir, () => { clearTimeout(t); t = setTimeout(() => checkUpdate(false).catch(() => {}), 1500); });
    updWatcher.on('error', () => { updWatcher = null; });
  } catch { updWatcher = null; }
}

async function installUpdate(file) {
  const r = await findUpdate();
  if (!r.found || r.file !== file) throw new Error('That update file is gone. Check again.');
  const appDir = path.dirname(process.execPath);
  const nonce = Math.random().toString(36).slice(2);
  const logFile = path.join(os.tmpdir(), 'pc-housekeeping-update.log');
  // Run the updater as an encoded command (not -File), so PowerShell's script execution policy can't block it.
  let body = await fsp.readFile(path.join(__dirname, 'updater.ps1'), 'utf8');
  body = body.replace(/^param\([\s\S]*?\n\)\s*$/m, `$Zip = ${psStr(file)}\n$AppDir = ${psStr(appDir)}\n$WaitPid = ${process.pid}\n$Nonce = ${psStr(nonce)}\n$ExeName = ${psStr(path.basename(process.execPath))}\n`);
  // Start-Process (ShellExecute) gives the updater its own independent, hidden PowerShell.
  // (A detached child_process.spawn of powershell.exe never ran on Windows.) The body is passed
  // as -EncodedCommand, so the script execution policy doesn't apply.
  const bodyFile = path.join(os.tmpdir(), 'pc-housekeeping-updater.txt');
  await fsp.writeFile(bodyFile, body, 'utf8');
  await runPs(`$b = [IO.File]::ReadAllText(${psStr(bodyFile)})
$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($b))
Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-EncodedCommand',$enc)
'@@R true'`);
  // only close once the updater has really started (it writes the nonce to its log first)
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const txt = await fsp.readFile(logFile, 'utf8').catch(() => '');
    if (txt.includes(nonce)) { setTimeout(() => app.quit(), 200); return true; }
  }
  throw new Error("The updater didn't start, so the app stayed open. Try again, or tell Claude.");
}

/* ───────────────────────── IPC ───────────────────────── */

const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => {
  try { return { ok: true, data: await fn(...args) }; }
  catch (e) { return { ok: false, error: String(e && e.message || e) }; }
});

handle('sys:info', async () => ({ version: app.getVersion(), admin: await isAdmin(), user: os.userInfo().username }));
handle('wu:list', () => runPs(WU_LIST));
handle('wu:install', (ids) => runPs(wuInstallScript(ids), (line) => send('wu:progress', line)));
handle('nv:check', nvidiaCheck);
handle('nv:download', (url, version) => nvidiaDownload(url, version));
handle('wg:list', wingetList);
handle('wg:upgrade', (ids) => wingetUpgrade(ids));
handle('apps:list', appsList);
handle('apps:sizes', appsSizes);
handle('apps:icon', appIcon);
handle('apps:plan', (keys) => appsPlan(keys));
handle('apps:uninstall', (items, opts) => appsUninstall(items, opts || {}));
handle('apps:wait', (what) => { if (waitCtl) waitCtl[what === 'skip' ? 'skip' : 'done'] = true; return true; });
handle('apps:reveal', (p) => { shell.showItemInFolder(p); return true; });
handle('temp:scan', (w) => tempScan(w));
handle('temp:clear', (w) => tempClear(w));
handle('junk:scan', junkScan);
handle('junk:clean', (ids) => junkClean(ids));
handle('startup:list', () => runPs(STARTUP_LIST));
handle('startup:set', (it, on) => {
  if (!['HKCU', 'HKLM'].includes(it.hive) || !['Run', 'Run32', 'StartupFolder'].includes(it.sub)) throw new Error('Bad startup entry');
  return runPs(startupSetScript(it.hive, it.sub, it.value, !!on));
});
handle('drv:list', () => runPs(DRIVERS_LIST));
handle('drv:intel', installIntelDsa);
handle('rb:query',() => runPs(RB_QUERY));
handle('rb:empty', () => runPs(RB_EMPTY));
handle('open:external', (url) => {
  if (/^(https:\/\/|ms-settings:)/i.test(url)) shell.openExternal(url);
  return true;
});
handle('open:temp', () => shell.openPath(os.tmpdir()));
/* ───────────────────────── name + icon from App Icon Kit (1.2.8) ─────────────────────────
 * App Icon Kit writes %APPDATA%\App Icon Kit\brands\pc-housekeeping.json (+ .png). When it is there,
 * the window title, title bar, taskbar icon and update bar use that name and icon. */
const BRAND_ID = 'pc-housekeeping';
const DEFAULT_NAME = 'PC Housekeeping';
const brandDir = () => path.join(app.getPath('appData'), 'App Icon Kit', 'brands');
let brand = { name: DEFAULT_NAME, icon: null };
let brandWatch = null, brandTimer = null;

function readBrand() {
  const out = { name: DEFAULT_NAME, icon: null };
  try {
    const j = JSON.parse(fs.readFileSync(path.join(brandDir(), BRAND_ID + '.json'), 'utf8'));
    const name = String(j.name || '').trim().slice(0, 60);
    if (name) out.name = name;
    const png = path.join(brandDir(), BRAND_ID + '.png');
    if (fs.existsSync(png)) out.icon = 'data:image/png;base64,' + fs.readFileSync(png).toString('base64');
  } catch { /* no brand yet: keep the built-in name and icon */ }
  return out;
}
function applyBrand() {
  brand = readBrand();
  if (win && !win.isDestroyed()) {
    win.setTitle(brand.name);
    if (brand.icon) { const img = nativeImage.createFromDataURL(brand.icon); if (!img.isEmpty()) win.setIcon(img); }
    else win.setIcon(path.join(__dirname, 'ui', 'icons', 'icon256.png'));
  }
  send('brand', brand);
}
function watchBrand() {
  try { brandWatch && brandWatch.close(); } catch { /* ignore */ }
  brandWatch = null;
  const dir = brandDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    brandWatch = fs.watch(dir, (_ev, file) => {
      if (file && !String(file).startsWith(BRAND_ID)) return;
      clearTimeout(brandTimer);
      brandTimer = setTimeout(applyBrand, 400);
    });
    brandWatch.on('error', () => {});
  } catch { /* folder not writable: brand still read at start */ }
}
handle('brand:get', () => brand);
handle('win:overlay', () => true);
handle('win:ctl', (what) => {
  if (!win) return false;
  if (what === 'min') win.minimize();
  else if (what === 'max') (win.isMaximized() ? win.unmaximize() : win.maximize());
  else if (what === 'close') win.close();
  return win.isMaximized();
});
handle('sys:restart', () => { app.relaunch(); app.exit(0); });
handle('update:check', () => checkUpdate(true));
handle('update:install', (file) => installUpdate(file));
handle('update:folder', () => ({ dir: updateDir(), isDefault: !loadSettings().updateDir }));
handle('update:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Folder where you save ' + DEFAULT_NAME + ' updates', defaultPath: updateDir(), properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { dir: updateDir() };
  saveSettings({ ...loadSettings(), updateDir: r.filePaths[0] });
  watchUpdates(); checkUpdate(true).catch(() => {});
  return { dir: updateDir() };
});
handle('update:openFolder', () => shell.openPath(updateDir()));

/* ───────────────────────── window ───────────────────────── */

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 840, minWidth: 760, minHeight: 560,
    title: readBrand().name,
    backgroundColor: '#0b1020',
    icon: path.join(__dirname, 'ui', 'icons', 'icon256.png'),
    frame: false,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.on('maximize', () => send('win:max', true));
  win.on('unmaximize', () => send('win:max', false));
  win.once('ready-to-show', () => win.show());
  win.webContents.once('did-finish-load', () => {
    applyBrand();
    watchBrand();
    watchUpdates();
    setTimeout(() => checkUpdate(false).catch(() => {}), 2000);
    clearInterval(updTimer);
    updTimer = setInterval(() => { watchUpdates(); checkUpdate(false).catch(() => {}); }, 5 * 60 * 1000); // backup check
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

/* ───────────────────────── Cache viewer (CacheMonkey-style) ───────────────────────── */
if (!process.env.HK_TEST) protocol.registerSchemesAsPrivileged([{ scheme: 'hkc', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

function registerCacheProtocol() {
  // hkc://f/<id> serves one scanned cache item (only ids from the last scan, never an arbitrary path)
  protocol.handle('hkc', async (req) => {
    try {
      const id = new URL(req.url).pathname.replace(/^\/+/, '');
      const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
      if (range) {
        const r = await cache.readRange(id, range[1] ? +range[1] : 0, range[2] ? +range[2] : null);
        if (!r) return new Response('Not found', { status: 404 });
        return new Response(r.buf, { status: 206, headers: { 'Content-Type': r.mime, 'Content-Range': `bytes ${r.start}-${r.end}/${r.total}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(r.buf.length) } });
      }
      const r = await cache.read(id);
      if (!r) return new Response('Not found', { status: 404 });
      return new Response(r.buf, { headers: { 'Content-Type': r.mime, 'Accept-Ranges': 'bytes', 'Content-Length': String(r.buf.length) } });
    } catch (e) { return new Response(String(e.message || e), { status: 500 }); }
  });
}

const cacheDirs = () => (loadSettings().cacheDirs || []).filter((d) => typeof d === 'string');
handle('cache:scan', async () => {
  const r = await cache.scan(cacheDirs(), (p) => send('cache:progress', p));
  const procs = await runningProcs().catch(() => new Set());
  r.sources.forEach((s) => (s.running = !!(s.proc && procs.has(s.proc))));
  return r;
});
handle('cache:save', async (ids, pick) => {
  let dir = loadSettings().cacheSaveDir || cache.defaultSaveDir();
  if (pick) {
    const r = await dialog.showOpenDialog(win, { title: 'Save cache files to…', defaultPath: dir, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    dir = r.filePaths[0]; saveSettings({ ...loadSettings(), cacheSaveDir: dir });
  }
  const res = await cache.save(ids, dir);
  if (res.saved) shell.openPath(dir);
  return res;
});
handle('cache:delete', async (ids) => cache.remove(ids, await runningProcs().catch(() => new Set())));
handle('cache:clear', async (srcId) => {
  const s = cache.source(srcId);
  if (!s) throw new Error('Unknown cache');
  if (s.custom) throw new Error("Folders you added yourself aren't cleared in one go. Select files and delete them instead.");
  if (!/[\\/]Cache(_Data)?$/i.test(s.dir)) throw new Error('Not a cache folder');
  if (s.proc && (await runningProcs().catch(() => new Set())).has(s.proc)) throw new Error(`Close ${s.name} first, then try again.`);
  return clearDir(s.dir);
});
handle('cache:reveal', (id) => { const p = cache.itemPath(id); if (p) shell.showItemInFolder(p); return !!p; });
handle('cache:openDir', (srcId) => { const s = cache.source(srcId); if (s) shell.openPath(s.dir); return !!s; });
handle('cache:addDir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Add a folder to look through', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const st = loadSettings();
  st.cacheDirs = [...new Set([...(st.cacheDirs || []), r.filePaths[0]])];
  saveSettings(st);
  return r.filePaths[0];
});
handle('cache:removeDir', (dir) => { const st = loadSettings(); st.cacheDirs = (st.cacheDirs || []).filter((d) => d !== dir); saveSettings(st); return true; });

/* ───────────────────────── Disk space (WinDirStat-style) ───────────────────────── */
const DRIVES_LIST = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$d = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in 2,3 -and $_.Size } | ForEach-Object {
  [pscustomobject]@{ id = $_.DeviceID; label = [string]$_.VolumeName; size = [double]$_.Size; free = [double]$_.FreeSpace; fs = [string]$_.FileSystem; removable = ($_.DriveType -eq 2) } })
'@@R ' + (ConvertTo-Json -Compress -InputObject $d)
`;
const isProtectedPath = (p) => {
  const n = path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
  const W = (env('SystemRoot') || 'C:\\Windows').toLowerCase();
  const list = [W, (env('ProgramFiles') || 'C:\\Program Files').toLowerCase(), (env('ProgramFiles(x86)') || 'C:\\Program Files (x86)').toLowerCase(),
    (env('ProgramData') || 'C:\\ProgramData').toLowerCase(), path.dirname(os.homedir()).toLowerCase(), os.homedir().toLowerCase(),
    path.join(os.homedir(), 'AppData').toLowerCase(), path.join(os.homedir(), 'AppData', 'Local').toLowerCase(), path.join(os.homedir(), 'AppData', 'Roaming').toLowerCase()];
  if (/^[a-z]:$/.test(n)) return true; // a whole drive
  if (list.includes(n)) return true;
  if (n === W || n.startsWith(W + '\\')) return true; // anything inside Windows
  return /\\(\$recycle\.bin|system volume information|recovery|boot)$/i.test(n) || /\\(pagefile|hiberfil|swapfile)\.sys$/i.test(n);
};
handle('disk:drives', () => runPs(DRIVES_LIST));
handle('disk:scan', (p) => {
  if (!p || !/^[a-z]:\\/i.test(p)) throw new Error('Pick a drive or folder to scan');
  return disk.scan(p, (pr) => send('disk:progress', pr));
});
handle('disk:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Scan a folder', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
handle('disk:cancel', () => disk.cancel());
handle('disk:view', (p, depth) => disk.view(p, Math.max(1, Math.min(4, depth || 3))));
handle('disk:types', () => disk.typeStats(14));
handle('disk:reveal', (p) => { shell.showItemInFolder(p); return true; });
handle('disk:open', (p) => shell.openPath(p));
handle('disk:trash', async (p, size, count) => {
  if (isProtectedPath(p)) throw new Error("That's a Windows or system folder, so it can't be deleted from here.");
  await shell.trashItem(p);
  disk.forget(p, size || 0, count || 1);
  return true;
});

if (process.env.HK_TEST) { /* test harness */ } else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { registerCacheProtocol(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
}


if (process.env.HK_TEST) module.exports = { WU_LIST, NV_INFO, APPS_LIST, RB_QUERY, RB_EMPTY, STARTUP_LIST, DRIVERS_LIST, startupSetScript, wuInstallScript, psStr, junkTargets };
