#!/usr/bin/env node
/**
 * Check npm (and optionally Rust) dependency licenses against the Doc Viewer
 * allowlist. Exits non-zero when a dependency is missing a license or uses a
 * license that is incompatible with MIT distribution.
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'Apache-2.0 WITH LLVM-exception',
  'Artistic-2.0',
  'BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSD-3-Clause-Clear',
  'BlueOak-1.0.0',
  'bzip2-1.0.6',
  'CC0-1.0',
  'CC-BY-4.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'OFL-1.1',
  'Python-2.0',
  'Unicode-3.0',
  'Unlicense',
  'Zlib',
]);

function normalizeExpression(expression) {
  return expression
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, ' OR ')
    .replace(/Apache-2\.0 WITH LLVM-exception/gi, 'Apache-2.0 WITH LLVM-exception')
    .trim();
}

/**
 * Evaluate an SPDX expression against the allowlist. Parentheses are treated as
 * grouping only; OR branches are alternatives and AND branches require every
 * component. This is intentionally conservative: unknown tokens fail.
 */
export function isAllowedExpression(expression) {
  if (!expression || typeof expression !== 'string') return false;
  const normalized = normalizeExpression(expression);
  if (!normalized) return false;

  const withoutParens = normalized.replace(/[()]/g, ' ');
  const orGroups = withoutParens.split(/\s+OR\s+/i);

  return orGroups.some((group) => {
    const andParts = group.split(/\s+AND\s+/i).map((part) => part.trim());
    return andParts.every((part) => ALLOWED.has(part));
  });
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function npmInventory() {
  const lock = readJson(path.resolve('package-lock.json'));
  const packages = [];

  for (const [key, value] of Object.entries(lock.packages ?? {})) {
    if (!key || value.link) continue;

    const name = value.name ?? key.split('node_modules/').pop();
    const version = value.version ?? 'unknown';
    let license = value.license;
    if (!license && Array.isArray(value.licenses)) {
      license = value.licenses.map((entry) => entry.type).filter(Boolean).join(' OR ');
    }

    packages.push({ name, version, license: license ?? null, key });
  }

  const unique = new Map();
  for (const entry of packages) {
    unique.set(`${entry.name}@${entry.version}`, entry);
  }
  return [...unique.values()].sort((left, right) =>
    `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`),
  );
}

function rustInventory() {
  const manifest = path.resolve('src-tauri/Cargo.toml');
  const result = spawnSync(
    'cargo',
    ['metadata', '--format-version', '1', '--manifest-path', manifest],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );

  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? result.stderr?.trim() ?? 'cargo metadata failed';
    throw new Error(`Could not read Rust metadata: ${detail}`);
  }

  const metadata = JSON.parse(result.stdout);
  return metadata.packages
    .map((entry) => ({
      name: entry.name,
      version: entry.version,
      license: entry.license ?? null,
      repository: entry.repository ?? null,
    }))
    .sort((left, right) =>
      `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`),
    );
}

function report(label, inventory) {
  const failures = [];
  let allowed = 0;

  for (const entry of inventory) {
    const id = `${entry.name}@${entry.version}`;
    if (!entry.license) {
      failures.push(`${id}: missing license metadata`);
      continue;
    }
    if (!isAllowedExpression(entry.license)) {
      failures.push(`${id}: ${entry.license}`);
      continue;
    }
    allowed += 1;
  }

  console.log(`${label}: ${inventory.length} packages, ${allowed} allowed, ${failures.length} failed`);
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  return failures;
}

function main() {
  const includeRust = process.argv.includes('--rust');
  const failures = [];

  const npm = npmInventory();
  failures.push(...report('npm', npm));

  if (includeRust) {
    try {
      const rust = rustInventory();
      failures.push(...report('rust', rust));
    } catch (error) {
      failures.push(`rust: ${error.message}`);
    }
  }

  if (failures.length > 0) {
    console.error(
      '\nLicense policy failed. See docs/licensing.md and AGENTS.md for the allowlist and attribution rules.',
    );
    process.exitCode = 1;
    return;
  }

  console.log('\nLicense policy passed.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
