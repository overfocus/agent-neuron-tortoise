#!/usr/bin/env node
// Claims through the gate, one after another: `gate.mjs claims.json --checker "<command>" [--checker ...]`.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gate, keep } from '../lib/gate.mjs';
import { report } from '../lib/report.mjs';

const USAGE = `usage: gate.mjs <claims.json> --checker "<command>" [--checker "<command>"] [--checker "<command>"]
A checker reads the question on its standard input. With fewer than three, one is asked more than once.
claims.json: [{ "claim": "...", "quote": "...", "source": { "url": "...", "file": "notes.md" } }]`;

const stop = new AbortController();
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop.abort());
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { checker: { type: 'string', multiple: true } } });
  if (positionals.length !== 1 || !values.checker?.length || values.checker.length > 3) throw new Error(USAGE);
  if (!process.env.TORTOISE_MCP_URL) throw new Error('set TORTOISE_MCP_URL, such as http://localhost:8000/mcp');
  const claims = JSON.parse(readFileSync(positionals[0], 'utf8'));
  if (!Array.isArray(claims)) throw new Error(USAGE);
  for (const { claim, quote, source } of claims) {
    const { file, ...rest } = source ?? {};
    const text = file ? readFileSync(resolve(dirname(positionals[0]), file), 'utf8') : rest.text;
    const receipt = await gate({ claim, quote, source: { ...rest, text } }, {
      checkers: values.checker,
      signal: stop.signal,
      desk: (url) => {
        console.error(`A clash waits for you: ${url}`);
        if (process.stderr.isTTY && process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore' }).on('error', () => {});
      },
    });
    console.log(`${report(receipt)}\n  receipt: ${keep(receipt)}\n`);
    if (receipt.failure) process.exitCode = 1;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
