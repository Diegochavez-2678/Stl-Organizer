const path = require('node:path');

// En orden de prioridad (decisión de Diego): Bambu Studio, OrcaSlicer, Anycubic Slicer.
const SLICERS = [
  {
    id: 'bambu',
    name: 'Bambu Studio',
    match: /bambu studio/i,
    exe: 'bambu-studio.exe',
    defaultPath: 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe',
  },
  {
    id: 'orca',
    name: 'OrcaSlicer',
    match: /orcaslicer|orca slicer/i,
    exe: 'orca-slicer.exe',
    defaultPath: 'C:\\Program Files\\OrcaSlicer\\orca-slicer.exe',
  },
  {
    id: 'anycubic',
    name: 'Anycubic Slicer',
    match: /anycubic\s*slicer/i,
    exe: 'AnycubicSlicerNext.exe',
    defaultPath: 'C:\\Program Files\\AnycubicSlicerNext\\AnycubicSlicerNext.exe',
  },
];

function candidatesFromEntry(entry, slicer) {
  const out = [];
  if (entry.DisplayIcon) {
    const icon = String(entry.DisplayIcon).replace(/^"|"$/g, '').replace(/,\s*-?\d+$/, '').replace(/^"|"$/g, '');
    if (icon.toLowerCase().endsWith('.exe')) out.push(icon);
  }
  if (entry.InstallLocation) out.push(path.win32.join(String(entry.InstallLocation), slicer.exe));
  return out;
}

function detectSlicers({ entries, manualPaths, exists }) {
  return SLICERS.map((s) => {
    const base = { id: s.id, name: s.name };
    const manual = manualPaths[s.id];
    if (manual && exists(manual)) return { ...base, path: manual, source: 'manual' };
    const fromRegistry = entries
      .filter((e) => e && s.match.test(String(e.DisplayName ?? '')))
      .flatMap((e) => candidatesFromEntry(e, s));
    for (const p of [...fromRegistry, s.defaultPath]) {
      if (exists(p)) return { ...base, path: p, source: 'detectado' };
    }
    return { ...base, path: null, source: null };
  });
}

function preferredSlicer(list, preferredId) {
  const chosen = list.find((s) => s.id === preferredId && s.path);
  return chosen ?? list.find((s) => s.path) ?? null;
}

function launchSlicer(slicer, filePath, { exists, spawn }) {
  if (!slicer.path || !exists(slicer.path)) {
    throw new Error(`No se encontró ${slicer.name} en ${slicer.path ?? '(sin ruta)'}.`);
  }
  const child = spawn(slicer.path, [filePath], { detached: true, stdio: 'ignore' });
  child.on?.('error', () => {});
  child.unref();
}

module.exports = { SLICERS, detectSlicers, preferredSlicer, launchSlicer };
