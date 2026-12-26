#!/usr/bin/env node
// One neuron of gate.network.json: `node stage.mjs <stage>`. Every route is here; the steps at
// Tortoise are lib/keeper.mjs's, and the rules of a claim and a vote are lib/claims.mjs's.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { around, ask, count, problem, question, voteOf } from '../lib/claims.mjs';
import { next } from '../lib/keeper.mjs';
import { exec } from './exec.mjs';
import { serve } from './serve.mjs';

const STAGES = {
  quote(c) {
    const why = problem(c);
    if (why) return { payload: { state: 'refused', why }, to: ['receipt'] };
    return { payload: { ...c, source: { ...c.source, text: around(c.source.text, c.quote) } }, to: ['keeper'] };
  },

  keeper: next,

  async checker(m, { neuron, signal }) {
    const seat = Number(neuron.split('-').at(-1));
    // An empty folder: a checker that can use tools finds no project there.
    const cwd = mkdtempSync(join(tmpdir(), 'checker-'));
    try {
      const r = await exec(['sh', '-c', m.checkers[seat % m.checkers.length]], { cwd, ms: 280_000, signal, input: question(m, seat) });
      const vote = r.ok ? voteOf(r.out, m.trusted) : null;
      return { payload: { ...m, vote: { seat, by: `checker ${seat + 1}`, ...(vote ?? { keep: null, clashes: [], why: r.why || 'no vote on its last line' }) } } };
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },

  tally(_, { inputs }) {
    const votes = inputs.map((i) => i.vote).sort((a, b) => a.seat - b.seat);
    const { vote, checkers, ...m } = inputs[0];
    const { keep, clashes } = count(votes);
    if (keep !== true) return { payload: { state: 'draft', id: m.id, votes, why: keep === false ? 'two checkers said no' : 'no two checkers agreed' }, to: ['receipt'] };
    if (clashes.length) return { payload: { ...ask({ ...m, votes, clashes }), votes, state: 'draft', id: m.id, why: 'it clashes with a trusted claim, and nobody chose' }, to: ['you', 'receipt'] };
    return { payload: { act: 'promote', id: m.id, old: [], seen: m.trusted.map((t) => t.id), votes }, to: ['keeper'] };
  },

  receipt(m) {
    const { state, id, why, votes, act, old } = m.carry?.receipt ?? m;
    return { payload: { state, id, why, votes, act, old } };
  },
};

const stage = STAGES[process.argv[2]];
if (!stage) {
  console.error(`stage.mjs: no stage ${process.argv[2]}`);
  process.exit(2);
}
serve((payload, inputs, call) => stage(payload, { ...call, inputs }));
