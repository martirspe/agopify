import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = 'apps/console/src/app';
const typographyRules = [
  /\bfont-(?:size|weight)\s*:(?!\s*(?:var\(--ds-(?:console-|type-)|inherit\b|initial\b|unset\b|revert\b))\s*[^;{}]+/g,
  /\bfont\s*:\s*[^;{}\n]*\b\d*\.?\d+(?:px|r?em|vw|vh|pt|%)\b/g,
  /\btw:(?:[\w-]+:)*(?:text-(?:xs|sm|base|lg|xl|[2-9]xl)(?=[\s"'\x60!]|$)|text-\[(?!color:)[^\]\s]+\]|font-\[[^\]\s]+\])/g,
  /\[style\.font(?:-?(?:size|weight))?(?:\.[\w-]+)?\]\s*=/gi,
  /--ds-(?:type-|console-(?:type-|weight-|leading-|detail-title-size|welcome-size))[\w-]*\s*:/g,
];

const findings = [];
for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!file.isFile() || !/\.(?:scss|css|html|ts)$/.test(file.name) || file.name.endsWith('.spec.ts')) continue;

  const filename = join(file.parentPath, file.name);
  const source = readFileSync(filename, 'utf8');
  for (const rule of typographyRules) {
    for (const match of source.matchAll(rule)) {
      const line = source.slice(0, match.index).split('\n').length;
      findings.push(`${filename}:${line} — ${match[0].trim()}`);
    }
  }
}

if (findings.length) {
  console.error('Use the console design-system typography tokens or Tailwind utilities.');
  console.error(findings.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Console typography verified.');
}
