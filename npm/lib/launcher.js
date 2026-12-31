'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const RELEASE_BASE = 'https://github.com/gambn/agent-channel/releases/download';

/**
 * 当前平台对应的 GitHub Release 资产与包内可执行文件路径。
 * 平台清单与 pyproject 打包产物保持一致：Windows x64、Linux x64、macOS x64/arm64。
 */
function assetsFor(platform, arch, version) {
  const table = {
    'win32-x64': {
      asset: `agent-channel-${version}-windows-x64.zip`,
      entry: 'agent-channel/agent-channel.exe',
      type: 'zip',
    },
    'linux-x64': {
      asset: `agent-channel-${version}-linux-x64.tar.gz`,
      entry: 'agent-channel/agent-channel',
      type: 'tar.gz',
    },
    'darwin-x64': {
      asset: `agent-channel-${version}-darwin-x64.tar.gz`,
      entry: 'agent-channel.app/Contents/MacOS/agent-channel',
      type: 'tar.gz',
    },
    'darwin-arm64': {
      asset: `agent-channel-${version}-darwin-arm64.tar.gz`,
      entry: 'agent-channel.app/Contents/MacOS/agent-channel',
      type: 'tar.gz',
    },
  };
  const key = `${platform}-${arch}`;
  const found = table[key];
  if (!found) {
    throw new Error(
      `不支持的平台 ${key}：npm 包支持 Windows x64、Linux x64、macOS x64/arm64`
    );
  }
  return { key, ...found };
}

function cacheRoot(platform = process.platform, env = process.env) {
  if (env.AGENT_CHANNEL_NPM_CACHE) return env.AGENT_CHANNEL_NPM_CACHE;
  if (platform === 'win32') {
    return path.join(
      env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
      'agent-channel',
      'npm'
    );
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Caches', 'agent-channel', 'npm');
  }
  return path.join(
    env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'),
    'agent-channel',
    'npm'
  );
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`下载失败（HTTP ${res.status}）：${url}`);
  }
  const data = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

function extract(archive, dest, type) {
  fs.mkdirSync(dest, { recursive: true });
  if (type === 'tar.gz') {
    const result = spawnSync('tar', ['-xzf', archive, '-C', dest], {
      stdio: 'inherit',
    });
    if (result.status !== 0) {
      throw new Error(`解包失败：${archive}（需要系统 tar）`);
    }
    return;
  }
  // Windows 10+ 自带 bsdtar，可直接解 zip；老环境退回 PowerShell。
  let result = spawnSync('tar', ['-xf', archive, '-C', dest], {
    stdio: 'inherit',
  });
  if (result.status === 0) return;
  result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      'Expand-Archive -LiteralPath $env:AGENT_CHANNEL_ARCHIVE -DestinationPath $env:AGENT_CHANNEL_DEST -Force',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        AGENT_CHANNEL_ARCHIVE: archive,
        AGENT_CHANNEL_DEST: dest,
      },
    }
  );
  if (result.status !== 0) {
    throw new Error(`解包失败：${archive}（需要 tar 或 PowerShell）`);
  }
}

/**
 * 确保当前平台的官方产物已在本机缓存且校验通过；返回可执行文件路径。
 * 首次下载后缓存在用户缓存目录，后续运行不再联网。
 */
async function ensureBinary(options = {}) {
  const version = options.version;
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const checksums = options.checksums || {};
  const baseUrl = options.downloadBase || RELEASE_BASE;
  const root = options.cacheRoot || cacheRoot(platform);
  const log = options.log || ((msg) => console.error(msg));
  const target = assetsFor(platform, arch, version);
  const targetDir = path.join(root, version, target.key);
  const binary = path.join(targetDir, target.entry);
  if (fs.existsSync(binary)) return binary;

  const expected = checksums[target.asset];
  if (!expected) {
    throw new Error(`校验清单缺少 ${target.asset}，请升级 npm 包或联系维护者`);
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(targetDir, '.download-'));
  const archive = path.join(work, target.asset);
  try {
    const url = `${baseUrl}/v${version}/${target.asset}`;
    log(`首次运行：下载 ${target.asset}（约 30 MB）并校验 SHA-256…`);
    await download(url, archive);
    const actual = sha256File(archive);
    if (actual !== expected) {
      throw new Error(
        `SHA-256 校验失败：${target.asset}\n  期望 ${expected}\n  实际 ${actual}`
      );
    }
    extract(archive, targetDir, target.type);
    if (!fs.existsSync(binary)) {
      throw new Error(`压缩包内未找到 ${target.entry}`);
    }
    if (platform !== 'win32') {
      fs.chmodSync(binary, 0o755);
    }
    return binary;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { assetsFor, cacheRoot, sha256File, ensureBinary, RELEASE_BASE };
