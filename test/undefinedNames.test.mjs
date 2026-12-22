// Names used but never defined or imported, and names imported from a file of
// ours that doesn't export them, anywhere in the website, the app or the chat
// server. They crash the page or screen that reaches them, and nothing else
// in the tests loads those files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const cwd = fileURLToPath(new URL('..', import.meta.url));
// Browsers define these, so a forgotten `const` or import of the same name
// would pass; the website writes window.name and so on when it means them.
const EASILY_MEANT = ['close', 'event', 'find', 'length', 'name', 'open', 'parent', 'print', 'scroll', 'self', 'status', 'stop', 'top'];

const eslint = new ESLint({
  cwd,
  useEslintrc: false,
  // The files' own notes switch off rules this doesn't load.
  allowInlineConfig: false,
  overrideConfig: {
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
    plugins: ['react', 'import'],
    settings: {
      'import/resolver': { [fileURLToPath(new URL('./lib/ourFiles.cjs', import.meta.url))]: {} },
      'import/extensions': ['.js', '.jsx', '.mjs']
    },
    env: { es2024: true },
    rules: { 'no-undef': 'error', 'react/jsx-no-undef': 'error', 'import/named': 'error', 'import/default': 'error', 'import/no-unresolved': ['error', { ignore: ['^(?!@/|\\.)'] }] },
    overrides: [
      {
        files: ['app/**', 'components/**', 'lib/**', 'middleware.js'],
        env: { browser: true, node: true },
        rules: { 'no-restricted-globals': ['error', ...EASILY_MEANT] }
      },
      { files: ['chat-server/**', 'update-server/**', 'next.config.js'], env: { node: true } },
      {
        // React Native has no document or window as a browser does.
        files: ['mobile/**'],
        env: { 'shared-node-browser': true },
        globals: Object.fromEntries(
          ['__DEV__', 'alert', 'cancelAnimationFrame', 'ErrorUtils', 'FormData', 'global', 'process', 'requestAnimationFrame', 'require', 'WebSocket', 'XMLHttpRequest'].map((n) => [n, 'readonly'])
        )
      }
    ]
  }
});

const undefinedIn = (results) =>
  results.flatMap((r) => r.messages.map((m) => `${r.filePath.replace(cwd, '')}:${m.line} ${m.message}`));

test('every name used in the website, the app and the chat server is defined', async () => {
  const files = ['*.js', 'app', 'components', 'lib', 'mobile/app', 'mobile/src', 'chat-server/src', 'update-server'];
  assert.deepEqual(undefinedIn(await eslint.lintFiles(files)), []);
});

test('it does catch one: a function, a component and a missing import', async () => {
  const code = 'export default function A() {\n  const x = notDefined();\n  return <Missing onPress={() => alsoMissing(x)} />;\n}\n';
  const found = undefinedIn(await eslint.lintText(code, { filePath: 'mobile/src/example.js' }));
  assert.equal(found.length, 3, found.join('\n'));
  assert.equal(undefinedIn(await eslint.lintText('document.title = close();\n', { filePath: 'mobile/src/example.js' })).length, 2);
});

test('it does catch a name its file doesn’t export, by a path or by @/, and a file that isn’t there', async () => {
  const website = "import { receive, recieve } from '@/lib/chatWindow';\nimport nothing from './chatMerge';\nimport { x } from './notHere';\nexport default [receive, recieve, nothing, x];\n";
  const found = undefinedIn(await eslint.lintText(website, { filePath: 'lib/example.js' }));
  assert.equal(found.length, 3, found.join('\n'));
  assert.match(found[0], /recieve not found/);
  // A component with a version for each platform, and packages, are fine.
  const app = "import { MessageMenu } from '../components/MessageMenu';\nimport { View } from 'react-native';\nexport default [MessageMenu, View];\n";
  assert.deepEqual(undefinedIn(await eslint.lintText(app, { filePath: 'mobile/src/lib/example.js' })), []);
});
