// Where the tests run: the stand-in, or a real Tortoise with `npm run check:real`, at TORTOISE_MCP_URL.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import readline from 'node:readline';
import { answer, seat, state } from '../lib/desk.mjs';
import { engine, gate } from '../lib/gate.mjs';
import { calls, good, idOf, pointOf, TOOLS } from '../lib/tortoise.mjs';
import { tortoise } from './tortoise.mjs';

export const REAL = process.env.TORTOISE_REAL === '1';
if (REAL && !process.env.TORTOISE_MCP_URL) throw new Error('set TORTOISE_MCP_URL (and TORTOISE_API_KEY) to a Tortoise you can fill with test claims');
const CHECKER = join(import.meta.dirname, 'checker.mjs');
export const checkers = (...how) => how.map((h) => `"${process.execPath}" "${CHECKER}" ${h}`);

/** The real one, asked through the engine's MCP neuron, as the gate asks it. */
function real() {
  const child = spawn(engine(), ['mcp-neuron', '--url-env', 'TORTOISE_MCP_URL', ...(process.env.TORTOISE_API_KEY ? ['--bearer-env', 'TORTOISE_API_KEY'] : []), ...TOOLS.flatMap((t) => ['--tool', t])], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ready = lines.next();
  let re = 0;
  const ask = async (payload) => {
    await ready;
    child.stdin.write(`${JSON.stringify({ type: 'signal', re: ++re, payload })}\n`);
    const m = JSON.parse((await lines.next()).value);
    if (m.type !== 'answer') throw new Error(m.message);
    return good(m.payload.result, payload.tool);
  };
  return {
    env: process.env,
    trusts: async (claim) => {
      const c = calls.draft({ claim, quote: 'as it was before', source: { url: 'https://notes.example/before' } });
      c.arguments.props.status = 'live';
      return idOf(await ask(c));
    },
    status: async (id) => pointOf(await ask(calls.read(id)), id).status,
    gone: () => child.stdin.end(),
  };
}

export const world = (how) => (REAL ? real() : tortoise(how));

/** One claim through the whole gate. `person` is the id of the option they press, or a whole answer. */
export async function send(w, claim, { how = ['', '', ''], person = 'none', quote = claim, text = `Notes.\n${claim}\nMore notes.`, signal } = {}) {
  let asked;
  let answered;
  const receipt = await gate({ claim, quote, source: { url: 'https://notes.example/today', text } }, {
    checkers: checkers(...how),
    env: w.env,
    signal,
    desk: async (url) => {
      const at = seat(url);
      asked = (await state(at)).items.find((i) => i.status === 'waiting');
      answered = await answer(at, { item: asked.id, ...(typeof person === 'string' ? { kind: 'choose', option: person } : person) });
    },
  });
  return { receipt, asked, answered };
}

/** A word no other test, and no earlier run on the same graph, has used. */
export const fresh = () => `zq${Math.random().toString(36).slice(2, 10)}`;
