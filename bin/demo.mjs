#!/usr/bin/env node
// Four claims through the gate. No model is asked and no Tortoise is needed: the checkers are scripts, and Tortoise
// is the tests' stand-in. The network, the votes, the desk and the calls are real.
import { answer, seat, state } from '../lib/desk.mjs';
import { gate } from '../lib/gate.mjs';
import { report } from '../lib/report.mjs';
import { tortoise } from '../test/tortoise.mjs';
import { checkers } from '../test/world.mjs';

const text = 'Runbook. The billing service runs on port 7002 since the move. Backups are kept for 30 days. The old wiki may be switched off some day.';
const source = { url: 'https://notes.example/runbook', text };
const w = await tortoise();
w.trusts('The billing service runs on port 7001.');
const run = async (title, claim, quote, how) => {
  console.log(`\n=== ${title}\n`);
  const desk = async (url) => {
    const at = seat(url);
    const item = (await state(at)).items.find((i) => i.status === 'waiting');
    console.log('The desk asks which to believe. This demo presses "Believe the new one instead".\n');
    await answer(at, { item: item.id, kind: 'choose', option: 'replace' });
  };
  console.log(report(await gate({ claim, quote, source }, { checkers: checkers(...how), env: w.env, desk })));
};
try {
  await run('A claim that its source bears out', 'Backups are kept for 30 days.', 'Backups are kept for 30 days', ['', '', '']);
  await run('A quote that is not in the source', 'Backups are kept for 90 days.', 'Backups are kept for 90 days', ['', '', '']);
  await run('A claim that says more than its quote', 'The old wiki is switched off.', 'The old wiki may be switched off some day', ['no', 'no', '']);
  await run('A claim that clashes with one Tortoise trusts', 'The billing service runs on port 7002.', 'The billing service runs on port 7002', ['', 'clash billing', '']);
  console.log('\n=== What Tortoise holds now\n');
  for (const p of w.points.values()) console.log(`${p.status.padEnd(10)} ${p.content}`);
} finally {
  w.gone();
}
