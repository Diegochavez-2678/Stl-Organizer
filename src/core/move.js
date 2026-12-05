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

async function moveFile(src, dest, fsImpl = fs.promises) {
  await fsImpl.mkdir(path.dirname(dest), { recursive: true });
  try {
    await fsImpl.rename(src, dest);
    return;
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
  }
  await fsImpl.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
  const [a, b] = await Promise.all([fsImpl.stat(src), fsImpl.stat(dest)]);
  if (a.size !== b.size) {
    await fsImpl.unlink(dest);
    throw new Error('la copia no quedó completa');
  }
  try {
    await fsImpl.unlink(src);
  } catch (err) {
    // No dejar una copia que nadie registra: el original sigue en su lugar.
    await fsImpl.unlink(dest).catch(() => {});
    throw err;
  }
}

module.exports = { uniqueDest, moveFile };
