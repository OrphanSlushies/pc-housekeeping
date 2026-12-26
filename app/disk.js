// PC Housekeeping — Disk space (WinDirStat-style): scan a drive or folder once, then browse folder sizes.
// The tree keeps every folder, plus files of 1 MB or more by name. Smaller files are counted per folder.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const SEP = path.sep;

const BIG_FILE = 1024 * 1024;
const KEEP_FILES = 200; // per folder, largest first

let root = null; // { path, node, done, started, finished }
let scanToken = 0;
const types = new Map(); // ext -> { size, files }

function mkNode(name) { return { n: name, s: 0, f: 0, d: [], files: [], small: 0, smallN: 0, err: 0, m: 0 }; }

async function scan(rootPath, progress) {
  const token = ++scanToken;
  const top = mkNode(rootPath);
  root = { path: rootPath, node: top, done: false, started: Date.now(), finished: 0 };
  types.clear();
  let files = 0, bytes = 0, dirsDone = 0, lastTick = 0;
  const queue = [{ node: top, dir: rootPath, chain: [] }];
  let active = 0;

  const tick = (cur) => {
    const now = Date.now();
    if (now - lastTick < 250) return;
    lastTick = now;
    progress && progress({ files, bytes, dirs: dirsDone, current: cur });
  };

  async function doDir(job) {
    let ents;
    try { ents = await fsp.readdir(job.dir, { withFileTypes: true }); } catch { job.node.err++; return; }
    const chain = [...job.chain, job.node];
    const fileEnts = [];
    for (const e of ents) {
      if (e.isSymbolicLink()) continue; // junctions and links: counted where they really live
      if (e.isDirectory()) {
        const child = mkNode(e.name);
        job.node.d.push(child);
        queue.push({ node: child, dir: path.join(job.dir, e.name), chain });
      } else if (e.isFile()) fileEnts.push(e.name);
    }
    for (let k = 0; k < fileEnts.length; k += 128) {
      if (token !== scanToken) return;
      const batch = fileEnts.slice(k, k + 128);
      const stats = await Promise.all(batch.map((nm) => fsp.lstat(path.join(job.dir, nm)).catch(() => null)));
      stats.forEach((st, i) => {
        if (!st) { job.node.err++; return; }
        const size = st.size, nm = batch[i];
        files++; bytes += size;
        if (st.mtimeMs > job.node.m) job.node.m = st.mtimeMs;
        if (size >= BIG_FILE) job.node.files.push({ n: nm, s: size, m: st.mtimeMs });
        else { job.node.small += size; job.node.smallN++; }
        const dot = nm.lastIndexOf('.');
        const ext = dot > 0 && nm.length - dot <= 12 ? nm.slice(dot + 1).toLowerCase() : '';
        const t = types.get(ext) || { size: 0, files: 0 }; t.size += size; t.files++; types.set(ext, t);
        // roll the size up to every parent now, so the totals are live while scanning
        job.node.s += size; job.node.f++;
        for (const p of chain) { p.s += size; p.f++; }
      });
    }
    if (job.node.files.length > KEEP_FILES) {
      job.node.files.sort((a, b) => b.s - a.s);
      for (const x of job.node.files.splice(KEEP_FILES)) { job.node.small += x.s; job.node.smallN++; }
    }
    dirsDone++;
    tick(job.dir);
  }

  await new Promise((resolve) => {
    const pump = () => {
      if (token !== scanToken) { resolve(); return; }
      while (active < 12 && queue.length) {
        const job = queue.pop();
        active++;
        doDir(job).finally(() => { active--; pump(); });
      }
      if (!active && !queue.length) resolve();
    };
    pump();
  });
  if (token !== scanToken) return { cancelled: true };
  root.done = true; root.finished = Date.now();
  progress && progress({ files, bytes, dirs: dirsDone, current: '', done: true });
  return { path: rootPath, size: top.s, files: top.f, dirs: dirsDone, seconds: Math.round((root.finished - root.started) / 1000) };
}

function cancel() { scanToken++; if (root && !root.done) root.cancelled = true; return true; }

// find the node for a path inside the scanned tree
function find(p) {
  if (!root) return null;
  const base = root.path.replace(/[\\/]+$/, '');
  const want = String(p || base).replace(/[\\/]+$/, '');
  if (want.toLowerCase() === base.toLowerCase()) return root.node;
  if (!want.toLowerCase().startsWith(base.toLowerCase() + SEP)) return null;
  let node = root.node;
  for (const part of want.slice(base.length + 1).split(SEP)) {
    node = node.d.find((c) => c.n.toLowerCase() === part.toLowerCase());
    if (!node) return null;
  }
  return node;
}

// what the window shows: one folder, its children (folders and big files), and one more level for the rings
function view(p, depth = 3) {
  const node = find(p);
  if (!node) return null;
  const full = p || root.path;
  const kids = (nd, dPath, lvl) => {
    const out = nd.d.filter((c) => c.s > 0 || c.f > 0).map((c) => {
      const cp = path.join(dPath, c.n);
      return { name: c.n, path: cp, dir: true, size: c.s, files: c.f, mtime: c.m, err: c.err, children: lvl > 1 ? kids(c, cp, lvl - 1) : undefined };
    });
    for (const f of nd.files) out.push({ name: f.n, path: path.join(dPath, f.n), dir: false, size: f.s, mtime: f.m });
    if (nd.smallN) out.push({ name: `${nd.smallN.toLocaleString()} smaller files`, path: dPath, dir: false, small: true, size: nd.small, files: nd.smallN });
    return out.sort((a, b) => b.size - a.size);
  };
  return { path: full, name: node.n, size: node.s, files: node.f, err: node.err, done: !!root.done, root: root.path, children: kids(node, full, depth) };
}

function typeStats(limit = 14) {
  return [...types.entries()].map(([ext, v]) => ({ ext, ...v })).sort((a, b) => b.size - a.size).slice(0, limit);
}

// after a delete, take the item out of the tree and shrink every parent
function forget(p, size, count) {
  if (!root) return;
  const parentPath = path.dirname(p), name = path.basename(p);
  const parent = find(parentPath);
  if (!parent) return;
  const i = parent.d.findIndex((c) => c.n.toLowerCase() === name.toLowerCase());
  if (i >= 0) parent.d.splice(i, 1);
  else { const j = parent.files.findIndex((f) => f.n.toLowerCase() === name.toLowerCase()); if (j >= 0) parent.files.splice(j, 1); }
  // walk down from the root, shrinking each folder on the way
  const base = root.path.replace(/[\\/]+$/, '');
  let node = root.node;
  node.s -= size; node.f -= count;
  const rel = parentPath.replace(/[\\/]+$/, '').slice(base.length + 1);
  if (rel) for (const part of rel.split(SEP)) { node = node.d.find((c) => c.n.toLowerCase() === part.toLowerCase()); if (!node) break; node.s -= size; node.f -= count; }
}

function info(p) { const n = find(p); return n ? { size: n.s, files: n.f } : null; }
function scanned() { return root ? { path: root.path, done: root.done, size: root.node.s, files: root.node.f } : null; }

module.exports = { scan, cancel, view, typeStats, forget, info, scanned, find };
