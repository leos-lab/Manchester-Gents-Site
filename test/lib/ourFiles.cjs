// Finds our own files for the import checks in test/undefinedNames.test.mjs:
// relative paths and the website's '@/' (jsconfig.json). Packages aren't
// looked for, so what they export isn't checked.
const { existsSync, statSync } = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const ENDINGS = ['', '.js', '.jsx', '.mjs', '.json', '.ios.js', '.android.js', '/index.js'];

exports.interfaceVersion = 2;
exports.resolve = (source, from) => {
  const base = source.startsWith('@/') ? path.join(ROOT, source.slice(2)) : source.startsWith('.') ? path.resolve(path.dirname(from), source) : null;
  if (!base) return { found: false };
  const file = ENDINGS.map((end) => base + end).find((f) => existsSync(f) && statSync(f).isFile());
  return file ? { found: true, path: file } : { found: false };
};
