const MESSAGES = {
  EBUSY: 'el archivo está abierto en otro programa',
  EPERM: 'sin permisos',
  EACCES: 'sin permisos',
  ENOENT: 'el archivo ya no existe',
  ENOSPC: 'el disco está lleno',
};

function friendlyError(err) {
  if (err && err.code) return MESSAGES[err.code] ?? `no se pudo mover (${err.code})`;
  return String(err?.message ?? err);
}

module.exports = { friendlyError };
