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

async function relocateFile(filePath, baseDir, folder, fsImpl = fs.promises) {
  const src = checkModel(filePath, baseDir);
  const name = validateFolderName(folder);
  const targetDir = path.join(baseDir, name);
  if (path.dirname(src).toLowerCase() === targetDir.toLowerCase()) {
    throw new Error(`El archivo ya está en ${name}.`);
  }
  await fsImpl.mkdir(targetDir, { recursive: true });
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

module.exports = { insideBase, isModel, relocateFile, returnFile };
