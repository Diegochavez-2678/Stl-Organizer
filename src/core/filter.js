// Sin dependencias de Node: se usa en el proceso principal (require) y en la interfaz
// como script clásico (window.Filter).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Filter = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function normalize(text) {
    return String(text)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
  }

  const SORTS = {
    recent: (a, b) => b.mtimeMs - a.mtimeMs,
    name: (a, b) => {
      const x = normalize(a.name);
      const y = normalize(b.name);
      return x < y ? -1 : x > y ? 1 : 0;
    },
    size: (a, b) => b.size - a.size,
  };

  function filterFiles(files, { category = null, query = '', type = 'all', sort = 'recent' } = {}) {
    const q = normalize(query);
    const out = files.filter((f) =>
      (category === null || category === undefined || f.category === category)
      && (type === 'all' || f.ext === type)
      && (q === '' || normalize(f.name).includes(q)));
    return out.sort(SORTS[sort] ?? SORTS.recent);
  }

  return { normalize, filterFiles };
});
