// Runs one command to its end: { ok, code, out, err, why }. It is stopped when `signal` aborts or after `ms`.
//
// It stays in this neuron's process group on purpose. The engine kills that whole group when the run is stopped,
// and with it everything a checker started: in a group of its own it would work on, and cost, for nobody.
import { spawn } from 'node:child_process';

const STOP_MS = 1500;

export function exec([bin, ...args], { cwd, env = process.env, ms, signal, input = '' }) {
  return new Promise((done) => {
    const child = spawn(bin, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin.on('error', () => {}); // it did not read to the end
    child.stdin.end(input);
    let out = '';
    let err = '';
    let stopped = '';
    let kill;
    const stop = (why) => {
      stopped ||= why;
      child.kill('SIGTERM');
      kill ??= setTimeout(() => child.kill('SIGKILL'), STOP_MS);
    };
    const onAbort = () => stop('stopped');
    const timer = setTimeout(() => stop(`still running after ${ms / 1000} s`), ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    const over = (r) => {
      clearTimeout(timer);
      clearTimeout(kill);
      signal?.removeEventListener('abort', onAbort);
      done(r);
    };
    child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
    const end = (code, sig) => {
      const why = stopped || (code === 0 ? '' : `exit ${code ?? sig}`);
      over({ ok: !why, code, out, err, why });
    };
    child.on('error', (e) => over({ ok: false, out, err, why: e.code === 'ENOENT' ? `${bin} is not installed` : e.message }));
    // What it started may hold its output open. Once stopped, nobody waits for that.
    child.on('exit', (code, sig) => stopped && end(code, sig));
    child.on('close', end);
  });
}
