const path = require('node:path');

const UNCATEGORIZED = 'Sin clasificar';

function normalize(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function findRule(text, rules) {
  const haystack = normalize(text);
  for (const rule of rules) {
    const hit = rule.keywords.some((kw) => {
      const needle = normalize(kw);
      return needle !== '' && haystack.includes(needle);
    });
    if (hit) return rule.name;
  }
  return null;
}

function classify(fileName, folderName, rules) {
  const base = path.parse(fileName).name;
  const byFile = findRule(base, rules);
  if (byFile !== null) return byFile;
  if (folderName) return findRule(folderName, rules);
  return null;
}

module.exports = { normalize, classify, UNCATEGORIZED };
