import { votesSaid } from './claims.mjs';

const WORDS = { live: 'BELIEVED', draft: 'NOT YET, still a draft', refused: 'REFUSED, nothing stored', retracted: 'DROPPED', superseded: 'REPLACED EARLIER', unknown: 'UNKNOWN' };

export function report(r) {
  const lines = [`${WORDS[r.state] ?? r.state}: ${r.claim}`];
  if (r.why) lines.push(`  ${r.why}`);
  for (const v of votesSaid(r.votes ?? [])) lines.push(`  ${v}`);
  if (r.failure) lines.push(`  Something failed: ${r.failure}`);
  return lines.join('\n');
}
