# agent-neuron-tortoise

A gate in front of [Tortoise](https://github.com/daniel-ospina/tortoise), the graph memory for agents. Tortoise works out
how far to trust a claim from the evidence around it. The gate decides whether a claim gets that far. It is an
[agent-neuron](https://github.com/overfocus/agent-neuron) network.

```text
claim + quote ─> is the quote in the source? ─> stored as a draft ─> 3 checkers ─> 2 of 3 say keep ─> live
                  └─ no: nothing is stored                              │            └─ fewer: still a draft
                                                                        └─ clashes with a trusted claim ─> you decide
```

## What it adds

- **A quote first.** Each claim comes with words from its source. If they are not there, nothing is stored and no checker is asked.
- **Three checkers, three questions:** does the source say this, does it clash with what is trusted, is it worth keeping.
  One that crashes is absent, not against.
- **Clashes go to you.** If two say keep and any one names a clash, you choose: believe the new one instead, keep both as contested, or drop it.
- **One neuron has the key**, and it may make seven calls. The checkers can't write to Tortoise through the network.
- **No claim slips in between.** If Tortoise learned something close since the vote, the claim stays a draft and you are told.
- **A receipt** for each claim: who voted what, why, and what became of it.

## Try it, free

Needs macOS or Linux, Node 22 and `neuron-engine` v0.22.0 or later:

```sh
cargo install --git https://github.com/overfocus/agent-neuron --rev 11d9a977f05eeb48a69078789c5e568546dad18c --locked agent-neuron-engine-rs
git clone https://github.com/overfocus/agent-neuron-tortoise
cd agent-neuron-tortoise
npm run demo
```

The demo's checkers are scripts and its Tortoise is the tests' stand-in, so no model is asked.

## Use it

Start [Tortoise](https://github.com/daniel-ospina/tortoise/blob/main/docs/quickstart-selfhosted.md) with Docker Compose. At
the commit in `TORTOISE` its server needs `TORTOISE_SECRET_PEPPER` beside `TORTOISE_API_KEY`, and the Compose file does not
pass it on. Without it the server stops at its start. Add it in a `docker-compose.override.yml`:

```yaml
services:
  tortoise:
    environment:
      TORTOISE_SECRET_PEPPER: "a long random value that stays the same"
```

Then:

```sh
export TORTOISE_MCP_URL=http://localhost:8000/mcp/   # with the last slash
export TORTOISE_API_KEY=...
node bin/gate.mjs claims.json --checker "claude -p" --checker "codex exec -" --checker "claude -p"
```

```json
[{ "claim": "The billing service runs on port 7002.",
   "quote": "billing service runs on port 7002",
   "source": { "url": "https://notes.example/runbook", "file": "runbook.md" } }]
```

A checker is any command that reads the question on its standard input and ends with a line of JSON. Receipts are in
`~/.tortoise-gate/receipts/`, readable only by you.

## What to know

- **It was never run with a real model.** The tests use scripted checkers. Whether three find more than one is not measured.
- **It guards only its own door.** An agent with a Tortoise key can write live claims past it. So can a checker, if the
  command you give it has Tortoise set up as a tool.
- **Other agents can see a draft.** Tortoise's search lists drafts, marked as such, but they don't count towards confidence.
- **No confidence is shown.** A claim nobody has weighed yet scores 0.5 in Tortoise, which says nothing.
- **Another writer can still win a race.** The last look and the promotion are two calls.
- **Each claim costs up to three reviews**, and the claims go one at a time.
- **Tried only on a Tortoise we hosted ourselves**, at the commit in `TORTOISE`, with scripted checkers. The engine speaks `https`, but the
  gate was never pointed at the hosted Tortoise.
- **The first claim on a new server may fail.** Tortoise loads a language model on its first write, which can take longer than the 8 seconds it
  allows itself. The gate says so and nothing goes live: send the claim again.
- **Tortoise is source-available** (BUSL-1.1), not open source. Nothing of it is copied here.

This is not part of Tortoise, and its makers have not looked at it. MIT.
