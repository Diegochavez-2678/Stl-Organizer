// Mover un modelo a otra carpeta de la base ("Mover a…") y deshacerlo. Nunca reemplaza archivos.
const fs = require('node:fs');
const path = require('node:path');
const { moveToUnique } = require('./move');
const { validateFolderName } = require('./store');

function insideBase(file, baseDir) {
  if (!baseDir) return false;
  const rel = path.relative(baseDir, file);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isModel(file) {
  return /\.(stl|3mf)$/i.test(file);
}

function checkModel(file, baseDir) {
  if (typeof file !== 'string' || !isModel(file)) throw new Error('Solo se pueden mover modelos .stl o .3mf.');
  const full = path.resolve(file);
  if (!insideBase(full, baseDir)) throw new Error('Ese archivo no está en tu carpeta de modelos.');
  return full;
}

// Windows no distingue mayúsculas: si ya existe "Llaveros", escribir "llaveros" usa "Llaveros".
async function realFolderName(baseDir, name, fsImpl) {
  let entries = [];
  try {
    entries = await fsImpl.readdir(baseDir);
  } catch {
    return name;
  }
  return entries.find((e) => e.toLowerCase() === name.toLowerCase()) ?? name;
}

async function relocateFile(filePath, baseDir, folder, fsImpl = fs.promises) {
  const src = checkModel(filePath, baseDir);
  const name = await realFolderName(baseDir, validateFolderName(folder), fsImpl);
  const targetDir = path.join(baseDir, name);
  if (path.dirname(src).toLowerCase() === targetDir.toLowerCase()) {
    throw new Error(`El archivo ya está en ${name}.`);
  }
  try {
    await fsImpl.mkdir(targetDir, { recursive: true });
  } catch (err) {
    if (err.code === 'EEXIST' || err.code === 'ENOTDIR') {
      throw new Error(`Ya hay un archivo llamado "${name}" en tu carpeta de modelos; elige otro nombre.`);
    }
    throw err;
  }
  const fileName = path.basename(src);
  const to = await moveToUnique(src, targetDir, fileName, new Set(), fsImpl);
  return { from: src, to, folder: name, renamed: path.basename(to) !== fileName };
}

// Deshacer: regresa `to` a la carpeta de `from`, con otro nombre si ese lugar ya está ocupado.
async function returnFile(to, from, baseDir, fsImpl = fs.promises) {
  const current = checkModel(to, baseDir);
  const original = checkModel(from, baseDir);
  const dir = path.dirname(original);
  await fsImpl.mkdir(dir, { recursive: true });
  const fileName = path.basename(original);
  const dest = await moveToUnique(current, dir, fileName, new Set(), fsImpl);
  return { from: current, to: dest, renamed: path.basename(dest) !== fileName };
}

// Lo que "Mover a…" movió hace poco: Deshacer solo acepta esos movimientos, tal como se hicieron.
function createMoveLog(limit = 20) {
  const moves = [];
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  return {
    remember(move) {
      moves.push({ from: move.from, to: move.to });
      if (moves.length > limit) moves.shift();
    },
    take(move) {
      const i = moves.findIndex((m) => same(m.from, move?.from) && same(m.to, move?.to));
      if (i < 0) throw new Error('Ese movimiento ya no se puede deshacer.');
      return moves.splice(i, 1)[0];
    },
  };
}

module.exports = { insideBase, isModel, relocateFile, returnFile, createMoveLog };
