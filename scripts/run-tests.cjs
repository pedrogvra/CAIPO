const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  const target = request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request;
  return resolveFilename.call(this, target, parent, ...rest);
};
require.extensions['.ts'] = function (module, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};

const files = process.argv.slice(2);
const testFiles = files.length ? files : fs.readdirSync(path.join(root, 'tests'))
  .filter(name => name.endsWith('.test.ts')).sort().map(name => path.join('tests', name));
for (const file of testFiles) require(path.resolve(root, file));
