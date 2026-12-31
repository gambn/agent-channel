#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const { ensureBinary } = require('../lib/launcher');
const pkg = require('../package.json');
const checksums = require('../checksums.json');

async function main() {
  const binary = await ensureBinary({
    version: pkg.version,
    checksums,
  });
  const result = spawnSync(binary, process.argv.slice(2), { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exit(result.status === null ? 1 : result.status);
}

main().catch((err) => {
  console.error(`[agent-channel] ${err.message || err}`);
  process.exit(1);
});
