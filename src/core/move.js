const fs = require('node:fs');
const path = require('node:path');

async function exists(p) {
  try {
    await fs.promises.access(p);
    return true;
  } catch {
    return false;
  }
}

async function uniqueDest(dir, fileName, reserved = new Set()) {
  const { name, ext } = path.parse(fileName);
  for (let n = 1; ; n++) {
    const candidate = path.join(dir, n === 1 ? fileName : `${name} (${n})${ext}`);
    const key = candidate.toLowerCase();
    if (reserved.has(key)) continue;
    // Reservar antes de esperar al disco: otro trabajador concurrente no debe elegir la misma ruta.
    reserved.add(key);
    if (!(await exists(candidate))) return candidate;
    reserved.delete(key);
  }
}

// Quita el original una vez que el destino ya existe; si no se puede, deshace el destino.
async function removeSource(src, dest, fsImpl) {
  try {
    await fsImpl.unlink(src);
  } catch (err) {
    // No dejar una copia que nadie registra: el original sigue en su lugar.
    await fsImpl.unlink(dest).catch(() => {});
    throw err;
  }
}

// Mueve sin reemplazar nunca un destino existente (falla con EEXIST).
// En la misma unidad NTFS usa un enlace duro (atómico: no pisa); entre unidades copia con
// COPYFILE_EXCL; en sistemas sin enlaces (FAT/exFAT) cae a rename tras comprobar el destino.
async function moveFile(src, dest, fsImpl = fs.promises) {
  await fsImpl.mkdir(path.dirname(dest), { recursive: true });
  let linkErr;
  try {
    await fsImpl.link(src, dest);
    await removeSource(src, dest, fsImpl);
    return;
  } catch (err) {
    linkErr = err;
  }
  if (linkErr.code === 'EEXIST') throw linkErr;
  if (linkErr.code !== 'EXDEV') {
    if (linkErr.code === 'ENOENT' || linkErr.code === 'EBUSY' || linkErr.code === 'EACCES') throw linkErr;
    try {
      await fsImpl.access(dest);
      throw Object.assign(new Error('el destino ya existe'), { code: 'EEXIST' });
    } catch (err) {
      if (err.code === 'EEXIST') throw err;
    }
    await fsImpl.rename(src, dest);
    return;
  }
  await fsImpl.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
  const [a, b] = await Promise.all([fsImpl.stat(src), fsImpl.stat(dest)]);
  if (a.size !== b.size) {
    await fsImpl.unlink(dest);
    throw new Error('la copia no quedó completa');
  }
  await removeSource(src, dest, fsImpl);
}

// Elige un nombre libre y mueve; si otro programa ocupa ese nombre justo antes, prueba el siguiente.
async function moveToUnique(src, dir, fileName, reserved = new Set(), fsImpl = fs.promises) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const dest = await uniqueDest(dir, fileName, reserved);
    try {
      await moveFile(src, dest, fsImpl);
      return dest;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  throw new Error('no se encontró un nombre libre');
}

module.exports = { uniqueDest, moveFile, moveToUnique };
