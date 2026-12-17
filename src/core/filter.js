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

  function summarize(files) {
    const counts = new Map();
    for (const f of files) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
    return [...counts]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'es'));
  }

  // Las n categorías con más archivos y cuántas quedan fuera.
  function topCategories(files, n = 10) {
    const all = summarize(files);
    return { shown: all.slice(0, n), rest: Math.max(0, all.length - n) };
  }

  // Letra con la que se filtra una categoría: A–Z sin acento (Ñ cuenta como N); lo demás es '#'.
  function ruleLetter(name) {
    const c = normalize(name).charAt(0).toUpperCase();
    return c >= 'A' && c <= 'Z' ? c : '#';
  }

  // ¿La categoría pasa el buscador (nombre o nombres de filtrado) y la letra elegida?
  function matchRule(rule, { query = '', letter = null } = {}) {
    if (letter && ruleLetter(rule.name) !== letter) return false;
    const q = normalize(query);
    if (!q) return true;
    return [rule.name, ...(rule.keywords ?? [])].some((t) => normalize(t).includes(q));
  }

  // Agrega uno o varios nombres de filtrado ("a, b"), sin vacíos ni repetidos.
  function addKeywords(list, raw) {
    const out = [...list];
    const seen = new Set(out.map(normalize));
    for (const part of String(raw).split(',')) {
      const word = part.trim();
      if (!word || seen.has(normalize(word))) continue;
      seen.add(normalize(word));
      out.push(word);
    }
    return out;
  }

  return { normalize, filterFiles, summarize, topCategories, ruleLetter, matchRule, addKeywords };
});
