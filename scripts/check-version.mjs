#!/usr/bin/env node
/**
 * The version lives in package.json (O10). The frontend reads it through a
 * Vite define and tauri.conf.json points at package.json; only Cargo.toml and
 * the lockfiles need their own copy. This check fails when they drift.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

const version = JSON.parse(read('package.json')).version;
const lock = JSON.parse(read('package-lock.json'));
const cargo = /^version\s*=\s*"([^"]+)"/m.exec(read('src-tauri/Cargo.toml'))?.[1];
const tauri = JSON.parse(read('src-tauri/tauri.conf.json')).version;
const cargoLock = /name = "doc-viewer"\nversion = "([^"]+)"/.exec(read('src-tauri/Cargo.lock'))?.[1];

const problems = [];
if (lock.version !== version) problems.push(`package-lock.json has ${lock.version}`);
if (cargo !== version) problems.push(`src-tauri/Cargo.toml has ${cargo}`);
if (cargoLock && cargoLock !== version) problems.push(`src-tauri/Cargo.lock has ${cargoLock}`);
if (tauri !== '../package.json' && tauri !== version) problems.push(`tauri.conf.json has ${tauri}`);

if (problems.length > 0) {
  console.error(`Version drift (package.json is ${version}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Version ${version} is consistent.`);
