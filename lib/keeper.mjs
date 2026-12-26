// The steps of one claim at Tortoise. Each takes what the last call answered and says what is next: another call,
// or the end. Nothing is remembered between two calls: what a step needs rides along in `carry`.
import { chosen } from './claims.mjs';
import { calls, found, good, idOf, pointOf } from './tortoise.mjs';

const ask = (call, step, m) => ({ payload: { ...call, carry: { step, ...m } }, to: ['tortoise'] });
/** A receipt goes out as soon as something is true, so a later call that fails can't hide it. */
const askAndSay = (call, step, m, receipt) => ({ payload: { ...call, carry: { step, ...m, receipt } }, to: ['tortoise', 'receipt'] });
const end = (receipt) => ({ payload: receipt, to: ['receipt'] });

const STEPS = {
  sourced: (_, m) => ask(calls.draft(m), 'drafted', m),
  drafted: (r, m) => ask(calls.read(idOf(r)), 'checked', { ...m, id: idOf(r) }),
  /** The same words may be there already. What counts is what Tortoise holds now, and not what was asked for. */
  checked(r, m) {
    const state = pointOf(r, m.id).status;
    if (state !== 'draft') return end({ state, id: m.id, why: `Tortoise already has this claim, and it is ${state}` });
    return ask(calls.near(m.claim), 'compared', m);
  },
  compared: (r, m) => ({ payload: { ...m, step: undefined, trusted: found(r, m.id) }, to: ['checker'] }),

  // From here on it is decided, by the votes or by the person.
  again(r, d) {
    const { status, content } = pointOf(r, d.id);
    if (status !== 'draft') return end({ state: status, id: d.id, why: `it was no longer a draft when the decision came, but ${status}` });
    if (d.act === 'drop') return ask(calls.retract(d.id, new Date().toISOString()), 'dropped', d);
    return ask(calls.near(content), 'unchanged', d);
  },
  /** The checkers judged it against what was trusted then. A claim that came since was judged by nobody. */
  unchanged(r, d) {
    const now = found(r, d.id);
    const fresh = now.filter((t) => !d.seen.includes(t.id));
    if (fresh.length) return end({ state: 'draft', id: d.id, why: `Tortoise learned something close to it meanwhile (${fresh[0].content.slice(0, 200)}): send it again` });
    return ask(calls.promote(d.id), 'promoted', d);
  },
  promoted: (_, d) => ask(calls.read(d.id), 'live', d),
  live(r, d) {
    const { status } = pointOf(r, d.id);
    if (status !== 'live') return end({ state: status, id: d.id, why: `Tortoise did not make it live: it is ${status}` });
    return STEPS.settled(null, { ...d, left: d.old });
  },
  settled(_, d) {
    const [old, ...left] = d.left;
    const undone = d.left.length ? `believed, but the old claim is not yet ${d.act === 'replace' ? 'replaced' : 'marked as contested'}: ${d.left.join(', ')}` : undefined;
    const receipt = { state: 'live', id: d.id, act: d.act, old: d.old, votes: d.votes, why: undone ?? { replace: 'you chose it over the old claim', both: 'you kept both, as contested' }[d.act] ?? 'at least two of the three checkers said keep' };
    if (!old) return end(receipt);
    return askAndSay(d.act === 'replace' ? calls.supersede(old, d.id) : calls.contest(d.id, old), 'settled', { ...d, left }, receipt);
  },
  dropped: (_, d) => ask(calls.read(d.id), 'gone', d),
  gone(r, d) {
    const { status } = pointOf(r, d.id);
    return end({ state: status, id: d.id, act: d.act, why: status === 'retracted' ? 'you dropped it' : `you dropped it, but Tortoise has it as ${status}` });
  },
};

/** An answer of Tortoise's, a person's choice (text), two votes for a claim, or a new claim. */
export function next(m) {
  if (typeof m === 'string') m = chosen(m);
  if (m.carry) {
    const { step, ...rest } = m.carry;
    return STEPS[step](good(m.result, m.tool), rest);
  }
  if (m.act) return ask(calls.read(m.id), 'again', m);
  return ask(calls.source(m), 'sourced', m);
}
