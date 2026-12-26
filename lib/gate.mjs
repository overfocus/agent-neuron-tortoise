// One claim through the gate: the network run once, and a receipt of what became of it.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seat, state } from './desk.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const NETWORK = join(ROOT, 'network', 'gate.network.json');

export function engine() {
  const places = [process.env.NEURON_ENGINE, ...(process.env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, 'neuron-engine'))];
  const bin = places.find((p) => p && existsSync(p));
  if (!bin) throw new Error('neuron-engine is not installed: see the README, or set NEURON_ENGINE');
  return bin;
}

/**
 * The receipt: { claim, source, state, id?, why?, votes?, act?, old?, failure? }.
 * `claim` is { claim, quote, source: { url, text, kind? } }. `desk(url)` is called when a clash waits for the person.
 */
export async function gate(claim, { checkers, desk = () => {}, signal, env = process.env }) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  try {
    const inputs = join(dir, 'inputs.jsonl');
    const result = join(dir, 'result.json');
    writeFileSync(inputs, `${JSON.stringify({ at: 0, source: 'claim', payload: { ...claim, checkers } })}\n`, { mode: 0o600 });
    const bin = engine();
    // The network starts the engine's own MCP neuron by name: it has to be this engine's.
    const PATH = `${dirname(bin)}${delimiter}${env.PATH ?? ''}`;
    const child = spawn(bin, ['run', NETWORK, '--inputs', inputs, '--result', result], { cwd: dirname(NETWORK), env: { ...env, PATH }, stdio: ['ignore', 'ignore', 'pipe'] });
    const stop = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', stop, { once: true });
    if (signal?.aborted) stop();
    let log = '';
    child.stderr.setEncoding('utf8').on('data', (d) => (log += d));
    let over = false;
    const ended = new Promise((done, fail) => child.on('close', done).on('error', fail)).finally(() => (over = true));
    const call = async () => {
      for (; !over; await new Promise((r) => setTimeout(r, 100))) {
        const url = /^desk: (\S+)\n/m.exec(log)?.[1];
        if (url && (await state(seat(url)))?.items?.some((i) => i.status === 'waiting')) return desk(url);
      }
    };
    try {
      await Promise.all([ended, call()]);
    } finally {
      if (!over) stop(); // `desk` failed: nothing goes on without the person
      await ended.catch(() => {});
      signal?.removeEventListener('abort', stop);
    }
    if (signal?.aborted) throw new Error('stopped');
    if (!existsSync(result)) throw new Error(`the network did not run: ${log.trim().split('\n').at(-1)}`);
    const [trace] = JSON.parse(readFileSync(result, 'utf8')).traces;
    const receipt = { at: new Date().toISOString(), claim: claim.claim, quote: claim.quote, source: claim.source?.url };
    // A claim that went to the person has two: what was known when it was asked, and what came of it.
    for (const a of trace.answers) if (a.neuron === 'receipt') Object.assign(receipt, a.payload);
    const [failure] = trace.failures;
    if (failure) receipt.failure = `${failure.neuron}: ${failure.message ?? failure.code}`;
    receipt.state ??= 'unknown';
    return receipt;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Kept beside the memory, not in it: one file for each decision, readable only by its owner. */
export function keep(receipt, home = process.env.TORTOISE_GATE_HOME ?? join(homedir(), '.tortoise-gate')) {
  const dir = join(home, 'receipts');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${receipt.at.replace(/\D/g, '')}-${String(receipt.id ?? 'none').replace(/[^\w-]/g, '')}.json`);
  writeFileSync(file, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  return file;
}
