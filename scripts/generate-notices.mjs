#!/usr/bin/env node
/**
 * Generate THIRD_PARTY_NOTICES.md from the npm lockfile and, when available,
 * the Rust dependency graph. License texts are copied from installed packages
 * where possible. The output is deterministic and should be committed.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LICENSE_CANDIDATES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'LICENCE',
  'LICENCE.md',
  'COPYING',
  'COPYING.md',
  'NOTICE',
  'NOTICE.md',
];

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function findLicenseText(baseDir) {
  for (const candidate of LICENSE_CANDIDATES) {
    const file = path.join(baseDir, candidate);
    if (!existsSync(file)) continue;
    const stats = statSync(file);
    if (!stats.isFile() || stats.size > 512 * 1024) continue;
    const text = readFileSync(file, 'utf8').trim();
    if (text) return text;
  }
  return null;
}

function npmInventory() {
  const lock = readJson(path.join(ROOT, 'package-lock.json'));
  const entries = [];

  for (const [key, value] of Object.entries(lock.packages ?? {})) {
    if (!key || value.link) continue;

    const name = value.name ?? key.split('node_modules/').pop();
    const version = value.version ?? 'unknown';
    let license = value.license;
    if (!license && Array.isArray(value.licenses)) {
      license = value.licenses.map((entry) => entry.type).filter(Boolean).join(' OR ');
    }

    const packageDir = path.join(ROOT, key);
    let repository = value.repository;
    if (!repository) {
      try {
        const pkg = readJson(path.join(packageDir, 'package.json'));
        repository =
          typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url ?? null;
      } catch {
        repository = null;
      }
    }

    entries.push({
      name,
      version,
      license: license ?? 'UNKNOWN',
      repository: repository ?? null,
      text: findLicenseText(packageDir),
    });
  }

  const unique = new Map();
  for (const entry of entries) {
    unique.set(`${entry.name}@${entry.version}`, entry);
  }
  return [...unique.values()].sort((left, right) =>
    `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`),
  );
}

function rustInventory() {
  const manifest = path.join(ROOT, 'src-tauri/Cargo.toml');
  if (!existsSync(manifest)) return [];

  const result = spawnSync(
    'cargo',
    ['metadata', '--format-version', '1', '--manifest-path', manifest],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error || result.status !== 0) {
    console.warn('Skipping Rust notices: cargo metadata unavailable.');
    return [];
  }

  const metadata = JSON.parse(result.stdout);
  return metadata.packages
    .filter((entry) => entry.name !== 'doc-viewer')
    .map((entry) => {
      const manifestDir = path.dirname(entry.manifest_path);
      const declared = entry.license_file
        ? path.resolve(path.dirname(entry.manifest_path), entry.license_file)
        : null;
      let text = null;
      if (declared && existsSync(declared)) {
        text = readFileSync(declared, 'utf8').trim();
      }
      if (!text) text = findLicenseText(manifestDir);
      return {
        name: entry.name,
        version: entry.version,
        license: entry.license ?? 'UNKNOWN',
        repository: entry.repository ?? null,
        text,
      };
    })
    .sort((left, right) =>
      `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`),
    );
}

function textKey(text) {
  return createHash('sha256').update(text).digest('hex');
}

function writeNotices() {
  const npm = npmInventory();
  const rust = rustInventory();
  const all = [...npm, ...rust];

  const texts = new Map();
  for (const entry of all) {
    if (!entry.text) continue;
    const key = textKey(entry.text);
    if (!texts.has(key)) texts.set(key, { text: entry.text, packages: [] });
    texts.get(key).packages.push(`${entry.name}@${entry.version}`);
  }

  const appVersion = readJson(path.join(ROOT, 'package.json')).version;
  const lines = [];

  lines.push('# Third-Party Notices');
  lines.push('');
  lines.push(`Doc Viewer ${appVersion}`);
  lines.push('');
  lines.push(
    'This file lists the third-party software and assets used by Doc Viewer, their licenses, and the bundled license texts. It is generated from `package-lock.json`, `src-tauri/Cargo.lock`, and installed package metadata by `scripts/generate-notices.mjs`. Do not edit it by hand.',
  );
  lines.push('');
  lines.push('## Project license');
  lines.push('');
  lines.push(
    'Doc Viewer is licensed under the MIT License. Copyright (c) 2026 Day For Nite. See `LICENSE`.',
  );
  lines.push('');
  lines.push('## Design attribution');
  lines.push('');
  lines.push(
    'The Warm Ink visual language and the supplied style reference are Day For Nite design work. The Doc Viewer application icon is original work created for this project.',
  );
  lines.push('');
  lines.push(
    'The supplied Warm Ink style reference embeds Tailwind CSS preflight, Copyright (c) Tailwind Labs, Inc., licensed under the MIT License.',
  );
  lines.push('');
  lines.push('## npm dependencies');
  lines.push('');
  lines.push('| Package | Version | License | Repository |');
  lines.push('| --- | --- | --- | --- |');

  for (const entry of npm) {
    const repo = entry.repository ? entry.repository.replace(/\|/g, '\\|') : '';
    lines.push(`| ${entry.name} | ${entry.version} | ${entry.license} | ${repo} |`);
  }

  if (rust.length > 0) {
    lines.push('');
    lines.push('## Rust dependencies');
    lines.push('');
    lines.push('| Crate | Version | License | Repository |');
    lines.push('| --- | --- | --- | --- |');

    for (const entry of rust) {
      const repo = entry.repository ? entry.repository.replace(/\|/g, '\\|') : '';
      lines.push(`| ${entry.name} | ${entry.version} | ${entry.license} | ${repo} |`);
    }
  }

  lines.push('');
  lines.push('## Fonts');
  lines.push('');
  lines.push(
    'Inter, Literata, Source Serif 4, and JetBrains Mono are distributed under the SIL Open Font License 1.1. Their license text is included in the npm package license texts below.',
  );
  lines.push('');
  lines.push('## Bundled license texts');
  lines.push('');

  const sortedTexts = [...texts.values()].sort((left, right) =>
    left.packages[0].localeCompare(right.packages[0]),
  );

  if (sortedTexts.length === 0) {
    lines.push(
      'No license text files were found in the installed packages. Consult each package repository for the authoritative license text.',
    );
  } else {
    for (const group of sortedTexts) {
      lines.push(`### ${group.packages.join(', ')}`);
      lines.push('');
      lines.push('```text');
      lines.push(group.text);
      lines.push('```');
      lines.push('');
    }
  }

  lines.push('## Notes');
  lines.push('');
  lines.push(
    'Dependencies with licenses outside the Doc Viewer allowlist must not be shipped. Run `npm run licenses` and `npm run licenses -- --rust` before release.',
  );
  lines.push('');
  lines.push(
    'If a package does not include a license file in its published artifact, the license identifier in its package metadata is recorded above; consult the package repository for the full text.',
  );
  lines.push('');

  writeFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), lines.join('\n'), 'utf8');
  console.log(
    `Wrote THIRD_PARTY_NOTICES.md (${npm.length} npm packages, ${rust.length} Rust crates, ${sortedTexts.length} unique license texts).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeNotices();
}
