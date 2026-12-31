'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { assetsFor, ensureBinary } = require('../lib/launcher');

test('平台映射与随包产物一致', () => {
  assert.deepStrictEqual(assetsFor('win32', 'x64', '1.2.3'), {
    key: 'win32-x64',
    asset: 'agent-channel-1.2.3-windows-x64.zip',
    entry: 'agent-channel/agent-channel.exe',
    type: 'zip',
  });
  assert.strictEqual(
    assetsFor('linux', 'x64', '1.2.3').asset,
    'agent-channel-1.2.3-linux-x64.tar.gz'
  );
  assert.strictEqual(
    assetsFor('darwin', 'arm64', '1.2.3').entry,
    'agent-channel.app/Contents/MacOS/agent-channel'
  );
  assert.throws(() => assetsFor('linux', 'arm64', '1.2.3'), /不支持的平台/);
});

test('首次下载、校验、解包、缓存，后续不再联网', async () => {
  if (process.platform === 'win32') return;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-npm-test-'));
  const source = path.join(tmp, 'agent-channel');
  fs.mkdirSync(source, { recursive: true });
  const script = path.join(source, 'agent-channel');
  fs.writeFileSync(script, '#!/bin/sh\necho "fake-agent-channel $@"\n');
  fs.chmodSync(script, 0o755);
  const version = '9.9.9';
  const asset = `agent-channel-${version}-linux-x64.tar.gz`;
  const archive = path.join(tmp, asset);
  const packed = spawnSync('tar', ['-czf', archive, '-C', tmp, 'agent-channel']);
  assert.strictEqual(packed.status, 0, '构造测试归档失败');
  const blob = fs.readFileSync(archive);
  const digest = crypto.createHash('sha256').update(blob).digest('hex');

  let hits = 0;
  const server = http.createServer((req, res) => {
    hits += 1;
    if (req.url === `/v${version}/${asset}`) {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(blob);
      return;
    }
    res.writeHead(404);
    res.end('nope');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const opts = {
    version,
    platform: 'linux',
    arch: 'x64',
    checksums: { [asset]: digest },
    cacheRoot: path.join(tmp, 'cache'),
    downloadBase: `http://127.0.0.1:${port}`,
    log: () => {},
  };
  try {
    const binary = await ensureBinary(opts);
    assert.ok(fs.existsSync(binary));
    const run = spawnSync(binary, ['status']);
    assert.strictEqual(run.status, 0);
    assert.match(run.stdout.toString(), /fake-agent-channel status/);
    const again = await ensureBinary(opts);
    assert.strictEqual(again, binary);
    assert.strictEqual(hits, 1, '第二次应直接命中缓存');
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('校验不过不会留下可执行文件', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-npm-test-'));
  const version = '9.9.9';
  const asset = `agent-channel-${version}-linux-x64.tar.gz`;
  const server = http.createServer((req, res) => {
    res.writeHead(200);
    res.end(Buffer.from('not the archive'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    await assert.rejects(
      ensureBinary({
        version,
        platform: 'linux',
        arch: 'x64',
        checksums: { [asset]: '0'.repeat(64) },
        cacheRoot: path.join(tmp, 'cache'),
        downloadBase: `http://127.0.0.1:${port}`,
        log: () => {},
      }),
      /SHA-256 校验失败/
    );
    const binary = path.join(
      tmp,
      'cache',
      version,
      'linux-x64',
      'agent-channel',
      'agent-channel'
    );
    assert.ok(!fs.existsSync(binary));
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
