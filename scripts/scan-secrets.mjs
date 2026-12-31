#!/usr/bin/env node
/**
 * Zero-dependency pre-commit secret and sensitive-file scanner.
 * Scans every repository file (excluding .git, node_modules, dist, build)
 * for accidentally committed credentials, keys, tokens, or emails.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.firebase', '.wrangler']);

const FORBIDDEN_FILE_PATTERNS = [
  /^\.env$/,
  /^\.env\.(?!example$).+/,
  /\.local$/i,
  /^serviceAccountKey\.json$/i,
  /^firebase-config\.json$/i,
  /firebase-adminsdk.*\.json$/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^credentials\.json$/i,
  /^id_(rsa|ed25519)(\..+)?$/i,
];

// Built dynamically so the scanner file itself never contains literal secret prefixes.
const CONTENT_RULES = [
  {
    name: 'PEM private key block',
    regex: new RegExp('-----BEGIN [A-Z0-9 ]*PRIVATE' + ' KEY-----'),
  },
  {
    name: 'GitHub classic or fine-grained token',
    regex: new RegExp('\\b(gh' + '[pousr]_[A-Za-z0-9]{20,}|github_' + 'pat_[A-Za-z0-9_]{20,})\\b'),
  },
  {
    name: 'Google / Firebase API key',
    regex: new RegExp('\\bAI' + 'za[0-9A-Za-z\\-_]{35}\\b'),
  },
  {
    name: 'AWS Access Key ID',
    regex: new RegExp('\\b(AK' + 'IA|AS' + 'IA)[0-9A-Z]{16}\\b'),
  },
  {
    name: 'Stripe live secret key',
    regex: new RegExp('\\b(sk|rk)_' + 'live_[0-9A-Za-z]{16,}\\b'),
  },
  {
    name: 'Slack token',
    regex: new RegExp('\\bxox' + '[baprs]-[0-9A-Za-z-]{10,}\\b'),
  },
  {
    name: 'Firebase Admin service account JSON field',
    regex: /"type"\s*:\s*"service_account"/,
  },
  {
    name: 'Hardcoded private key or secret literal',
    regex: /^\s*(?:export\s+)?[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|API_KEY)\s*=\s*["']?[A-Za-z0-9/+_.-]{8,}["']?\s*$/m,
  },
  {
    name: 'Email address',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  },
];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      walk(path.join(dir, entry.name), results);
    } else if (entry.isFile()) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results;
}

function main() {
  const files = walk(ROOT);
  const findings = [];

  for (const fullPath of files) {
    const relPath = path.relative(ROOT, fullPath);
    const baseName = path.basename(fullPath);

    for (const pattern of FORBIDDEN_FILE_PATTERNS) {
      if (pattern.test(baseName)) {
        findings.push({
          file: relPath,
          rule: `Forbidden filename pattern (${pattern})`,
        });
      }
    }

    const content = fs.readFileSync(fullPath, 'utf8');
    for (const rule of CONTENT_RULES) {
      if (rule.regex.test(content)) {
        findings.push({
          file: relPath,
          rule: rule.name,
        });
      }
    }
  }

  if (findings.length > 0) {
    console.error('Secret scan FAILED. Potential sensitive data detected:');
    for (const item of findings) {
      console.error(`  - ${item.file}: ${item.rule}`);
    }
    process.exit(1);
  }

  console.log(`Secret scan PASSED (${files.length} files checked, 0 findings).`);
}

main();
