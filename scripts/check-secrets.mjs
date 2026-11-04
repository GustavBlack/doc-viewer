#!/usr/bin/env node
/**
 * Scan the working tree for credentials, private keys, and accidental .env
 * files. This is a fast, pattern-based guard, not a replacement for a secret
 * scanner in CI.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  'target',
  '.vite',
]);

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.jsonc',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.toml',
  '.rs',
  '.nsh',
  '.sh',
  '.bat',
  '.cmd',
  '.ps1',
  '.xml',
  '.svg',
  '.example',
]);

const PATTERNS = [
  {
    name: 'private key block',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    name: 'AWS access key',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: 'GitHub token',
    regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  },
  {
    name: 'Slack token',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    name: 'Stripe live key',
    regex: /\bsk_live_[A-Za-z0-9]{16,}\b/,
  },
  {
    name: 'Google API key',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
  },
  {
    name: 'OpenAI-style key',
    regex: /\bsk-[A-Za-z0-9]{20,}\b/,
  },
  {
    name: 'generic secret assignment',
    regex:
      /\b(?:api[_-]?key|secret|token|password|passwd|client[_-]?secret)\b\s*[:=]\s*['"][^'"]{12,}['"]/i,
  },
];

const ALLOW_HINTS = [
  'example',
  'placeholder',
  'replace-me',
  'replace_me',
  'changeme',
  'change-me',
  'your-',
  'your_',
  'xxx',
  'process.env',
  'import.meta.env',
  '<',
  '${',
  'redacted',
  'dummy',
  'test-key',
  'not-a-real',
];

function isTextFile(file) {
  const extension = path.extname(file).toLowerCase();
  return TEXT_EXTENSIONS.has(extension) || path.basename(file).startsWith('.env');
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), files);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!isTextFile(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (statSync(file).size > 2 * 1024 * 1024) continue;
    files.push(file);
  }
  return files;
}

function isAllowedLine(line) {
  const lower = line.toLowerCase();
  return ALLOW_HINTS.some((hint) => lower.includes(hint));
}

function scan() {
  const findings = [];
  const files = walk(ROOT);

  for (const file of files) {
    const base = path.basename(file);
    if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
      findings.push(`${path.relative(ROOT, file)}: environment file committed`);
      continue;
    }

    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const pattern of PATTERNS) {
        if (!pattern.regex.test(line)) continue;
        if (isAllowedLine(line)) continue;
        findings.push(`${path.relative(ROOT, file)}:${index + 1}: ${pattern.name}`);
        break;
      }
    });
  }

  if (findings.length === 0) {
    console.log(`Secret scan passed (${files.length} text files checked).`);
    return;
  }

  console.error(`Secret scan found ${findings.length} issue(s):`);
  for (const finding of findings) console.error(`  ${finding}`);
  console.error(
    '\nRemove the credential, rotate it if it was real, and use environment variables or a local .env file that is ignored by Git.',
  );
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  scan();
}
