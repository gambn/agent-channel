#!/usr/bin/env node
'use strict';

// 发版前把 dist/SHA256SUMS 同步进 npm 包，并核对 npm 包版本与 pyproject 一致。
// 产物清单是唯一来源：npm 包只做“按平台取官方产物 + 校验 + 缓存”，不另存一份二进制。

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const npmDir = path.resolve(__dirname, '..');

function readVersion() {
  const text = fs.readFileSync(path.join(root, 'pyproject.toml'), 'utf8');
  const m = text.match(/^version\s*=\s*"([^"]+)"/m);
  if (!m) throw new Error('pyproject.toml 里找不到 version');
  return m[1];
}

const version = readVersion();
const pkgPath = path.join(npmDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
if (pkg.version !== version) {
  pkg.version = version;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`package.json version -> ${version}`);
}

const sumsPath = path.join(root, 'dist', 'SHA256SUMS');
if (!fs.existsSync(sumsPath)) {
  throw new Error(`缺少 ${sumsPath}：先完成三平台构建`);
}
const checksums = {};
for (const line of fs.readFileSync(sumsPath, 'utf8').split('\n')) {
  const m = line.match(/^([0-9a-f]{64})\s+(\S+)$/);
  if (m) checksums[m[2]] = m[1];
}
if (Object.keys(checksums).length < 9) {
  throw new Error(`SHA256SUMS 只有 ${Object.keys(checksums).length} 条，预期 9 条`);
}
for (const suffix of [
  `agent-channel-${version}-windows-x64.zip`,
  `agent-channel-${version}-linux-x64.tar.gz`,
  `agent-channel-${version}-darwin-x64.tar.gz`,
  `agent-channel-${version}-darwin-arm64.tar.gz`,
]) {
  if (!checksums[suffix]) {
    throw new Error(`SHA256SUMS 缺少 ${suffix}：dist 不是 v${version} 的产物`);
  }
}
const out = path.join(npmDir, 'checksums.json');
fs.writeFileSync(out, JSON.stringify(checksums, null, 2) + '\n');
console.log(`checksums.json <- ${Object.keys(checksums).length} 条（v${version}）`);
