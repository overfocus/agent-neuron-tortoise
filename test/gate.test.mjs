import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { NETWORK, keep } from '../lib/gate.mjs';
import { report } from '../lib/report.mjs';
import { fresh, REAL, send, world } from './world.mjs';

const here = (how) => {
  const w = world(how);
  after(async () => (await w).gone());
  return w;
};
const standIn = { skip: REAL && 'needs the stand-in' };
const wrote = (w) => w.calls.map((c) => c.name).filter((n) => !/get_entity|search/.test(n));

test('two of three let a claim in, and the receipt says who', async () => {
  const w = await here();
  const { receipt } = await send(w, `The ${fresh()} service keeps logs for 30 days.`, { how: ['', 'no', ''] });
  assert.equal(receipt.failure, undefined);
  assert.equal(receipt.state, 'live');
  assert.equal(await w.status(receipt.id), 'live');
  assert.deepEqual(receipt.votes.map((v) => v.keep), [true, false, true]);
  assert.match(report(receipt), /^BELIEVED: [^]*checker 2: no: the quote does not say this/);
});

test('two who say no, or two who are absent, leave a draft', async () => {
  const w = await here();
  for (const [how, why] of [[['no', 'no', ''], 'two checkers said no'], [['silent', 'silent', ''], 'no two checkers agreed']]) {
    const { receipt } = await send(w, `The ${fresh()} service restarts on Sundays.`, { how });
    assert.deepEqual([receipt.state, receipt.why], ['draft', why]);
    assert.equal(await w.status(receipt.id), 'draft');
  }
});

test('a draft can be sent again and let in, as the same claim', async () => {
  const w = await here();
  const claim = `The ${fresh()} service restarts on Mondays.`;
  const first = (await send(w, claim, { how: ['no', 'no', 'no'] })).receipt;
  const second = (await send(w, claim)).receipt;
  assert.equal(second.id, first.id);
  assert.equal(await w.status(first.id), 'live');
  assert.match((await send(w, claim)).receipt.why, /already has this claim, and it is live/);
});

test('a quote that is not in the source stores nothing and asks nobody', async () => {
  const w = await here();
  const { receipt } = await send(w, `The ${fresh()} service is written in Rust.`, { quote: 'it is written in Rust', text: 'It is written in Go.' });
  assert.deepEqual([receipt.state, receipt.why, receipt.votes], ['refused', 'the quote is not in the source', undefined]);
  if (!REAL) assert.deepEqual(w.calls, []);
});

for (const [person, state, old] of [['replace', 'live', 'superseded'], ['both', 'live', 'live'], ['drop', 'retracted', 'live']]) {
  test(`a clash waits for the person: ${person}`, async () => {
    const w = await here();
    const name = fresh();
    const was = await w.trusts(`The ${name} service runs on port 7001.`);
    const { receipt, asked, answered } = await send(w, `The ${name} service runs on port 7002.`, { how: ['', `clash ${name}`, ''], person });
    assert.equal(answered.status, 200, JSON.stringify(answered));
    assert.match(JSON.stringify(asked), /Trusted now: The \w+ service runs on port 7001/);
    assert.equal(receipt.failure, undefined);
    assert.deepEqual([receipt.state, receipt.act], [state, person]);
    assert.deepEqual([await w.status(receipt.id), await w.status(was)], [state, old]);
    assert.equal(receipt.votes.length, 3);
    if (!REAL) assert.deepEqual(w.links, person === 'both' ? [['NAND', receipt.id, was]] : []);
  });
}

test('a no at the desk, or an answer that is none of the three, changes nothing', async () => {
  for (const person of [{ kind: 'no' }, { kind: 'edit', text: 'yes, go on' }]) {
    const w = await here();
    const name = fresh();
    const was = await w.trusts(`The ${name} service runs on port 7001.`);
    const { receipt } = await send(w, `The ${name} service runs on port 7002.`, { how: [`clash ${name}`], person });
    assert.equal(receipt.state, 'draft');
    assert.deepEqual([await w.status(receipt.id), await w.status(was)], ['draft', 'live']);
  }
});

test('nothing is live before the votes are in', standIn, async () => {
  const w = await here();
  const { receipt } = await send(w, 'The mail service sends at noon.', { how: ['no', 'no', 'no'] });
  assert.equal(receipt.state, 'draft');
  assert.deepEqual(wrote(w), ['tortoise_register_source', 'tortoise_create_entity']);
  assert.equal(w.calls[1].args.props.status, 'draft');
});

test('a claim that came after the vote stops the promotion', standIn, async () => {
  const w = await here({ meanwhile: 'The mail service sends at midnight.' });
  const { receipt } = await send(w, 'The mail service sends at noon.');
  assert.equal(receipt.state, 'draft');
  assert.match(receipt.why, /meanwhile \(The mail service sends at midnight\.\)/);
  assert.equal(w.status(receipt.id), 'draft');
});

test('a failure that Tortoise reports politely is a failure', standIn, async () => {
  const w = await here({ breaks: 'tortoise_update_knowledge' });
  const { receipt } = await send(w, 'The mail service sends at noon.');
  assert.match(receipt.failure, /the graph is busy/);
  assert.notEqual(receipt.state, 'live');
});

test('a replacement that stops half-way says so', standIn, async () => {
  const w = await here({ breaks: 'tortoise_supersede_knowledge' });
  const was = w.trusts('The mail service sends at midnight.');
  const { receipt } = await send(w, 'The mail service sends at noon.', { how: ['', 'clash mail', ''], person: 'replace' });
  assert.equal(receipt.state, 'live');
  assert.match(receipt.why, new RegExp(`not yet replaced: ${was}`));
  assert.match(receipt.failure, /the graph is busy/);
});

test('only one neuron has the key, and only a decision reaches a write', () => {
  const { neurons, links } = JSON.parse(readFileSync(NETWORK, 'utf8'));
  assert.deepEqual(neurons.filter((n) => n.env?.includes('TORTOISE_API_KEY')).map((n) => n.id), ['tortoise']);
  assert.deepEqual(neurons.filter((n) => n.effect).map((n) => n.id), ['tortoise']);
  assert.deepEqual(links.filter((l) => l.to === 'tortoise'), [{ from: 'keeper', to: 'tortoise' }]);
  assert.ok(!links.some((l) => l.from === 'checker' && l.to !== 'tally'));
});

test('a receipt is a file only its owner reads', () => {
  const home = mkdtempSync(join(tmpdir(), 'receipts-'));
  after(() => rmSync(home, { recursive: true, force: true }));
  const file = keep({ at: '2026-01-02T03:04:05.678Z', id: 'a/../b', state: 'live', claim: 'x' }, home);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(file.startsWith(join(home, 'receipts')));
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).state, 'live');
});
