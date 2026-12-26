#!/usr/bin/env node
// A checker that is a script: `checker.mjs [no | silent | clash <word>]`. It says keep, unless told otherwise.
// `clash <word>` names every trusted claim that has the word in it.
let asked = '';
for await (const d of process.stdin) asked += d;
const [how, word] = process.argv.slice(2);
if (how === 'silent') process.exit(1);
const { trustedClaims } = JSON.parse(asked.slice(asked.indexOf('\n{') + 1, asked.indexOf('\n}') + 2));
const clashes = how === 'clash' ? trustedClaims.filter((t) => t.content.includes(word)).map((t) => t.number) : [];
console.log('I read it.');
console.log(JSON.stringify({ keep: how !== 'no', clashes, why: how === 'no' ? 'the quote does not say this' : clashes.length ? 'both cannot be true' : 'the quote says it' }));
