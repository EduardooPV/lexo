// Writes the released version to every file that carries it.
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error(`'${version}' is not an x.y.z version`);

function replaceOnce(file, pattern) {
  const before = readFileSync(file, 'utf8');
  if (!pattern.test(before)) throw new Error(`no version found in ${file}`);
  writeFileSync(file, before.replace(pattern, (_, start, end) => start + version + end));
}

replaceOnce('package.json', /^( {2}"version": ")[^"]+(")/m);
replaceOnce('package-lock.json', /^( {2}"version": ")[^"]+(")/m);
replaceOnce('package-lock.json', /("": \{\s+"name": "lexo",\s+"version": ")[^"]+(")/);
replaceOnce('src-tauri/tauri.conf.json', /^( {2}"version": ")[^"]+(")/m);
replaceOnce('src-tauri/Cargo.toml', /^(version = ")[^"]+(")/m);
replaceOnce('src-tauri/Cargo.lock', /(name = "lexo"\r?\nversion = ")[^"]+(")/);
