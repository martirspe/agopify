import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const errors = [];
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
for (const app of ['web', 'console']) {
  const configPath = `apps/${app}/tsconfig.json`;
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, path.resolve(`apps/${app}`));
  for (const file of walk(`apps/${app}/src`).filter(file => file.endsWith('.ts'))) {
    for (const imported of ts.preProcessFile(fs.readFileSync(file, 'utf8'), true, true).importedFiles) {
      const target = ts.resolveModuleName(imported.fileName, path.resolve(file), options, ts.sys).resolvedModule;
      if (!target || target.isExternalLibraryImport) continue;
      const relative = path.relative(process.cwd(), target.resolvedFileName).replaceAll('\\', '/');
      if (/^apps\//.test(relative) && !relative.startsWith(`apps/${app}/`)) errors.push(`${file}: source import crosses application boundary (${imported.fileName})`);
      if (app === 'web' && /\/(auth|platform)\//.test(relative)) errors.push(`${file}: commercial website depends on private session code`);
    }
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Independent frontend source boundaries verified.');
