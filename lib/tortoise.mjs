// Everything this repo knows about Tortoise: the calls the gate makes, and how to read what comes back.
// The engine's MCP neuron makes them. When you move the commit in TORTOISE, run `npm run check:real`.
const call = (tool, args) => ({ tool, arguments: args });

export const TOOLS = ['tortoise_register_source', 'tortoise_create_entity', 'tortoise_get_entity', 'tortoise_search_knowledge', 'tortoise_update_knowledge', 'tortoise_link_entities', 'tortoise_supersede_knowledge'];

export const calls = {
  source: ({ source }) => call('tortoise_register_source', { url: source.url, sourceKind: source.kind ?? 'document' }),
  // The status is said out loud: a point made without one is live at once.
  draft: ({ claim, quote, source }) => call('tortoise_create_entity', { type: 'point', name: claim, props: { pointKind: 'statement', status: 'draft', extractedFrom: source.url, quote } }),
  read: (id) => call('tortoise_get_entity', { id }),
  near: (claim) => call('tortoise_search_knowledge', { query: claim, mode: 'hybrid', scope: 'current', limit: 8 }),
  promote: (id) => call('tortoise_update_knowledge', { id, props: { status: 'live' } }),
  retract: (id, at) => call('tortoise_update_knowledge', { id, invalid_at: at }),
  contest: (id, old) => call('tortoise_link_entities', { relation: 'NAND', from_id: id, target_ids: [old], direction: 'bidirectional' }),
  supersede: (old, id) => call('tortoise_supersede_knowledge', { old_id: old, new_id: id }),
};

/** A call's result. Tortoise reports many failures as an ordinary answer with an `error` in it. */
export function good(result, what) {
  if (result && typeof result === 'object' && result.error) throw new Error(`Tortoise, ${what}: ${typeof result.error === 'string' ? result.error : JSON.stringify(result.error)}`.slice(0, 600));
  return result;
}

/** A new point comes back inside `node`. */
export function idOf(r) {
  if (typeof r?.node?.id !== 'string') throw new Error('Tortoise gave the draft no id');
  return r.node.id;
}

/** A point read back: { status, content }. A point that is not there is `{}`, and not an error. */
export function pointOf(r, id) {
  if (r?.id !== id) throw new Error(`Tortoise has no claim ${id}`);
  return { status: r.outdated ? 'superseded' : (r.status ?? 'live'), content: r.content };
}

/** The live claims of a search, as { id, content }, without the one that is being judged. Drafts are listed too. */
export function found(r, not) {
  if (!Array.isArray(r?.result)) throw new Error('Tortoise answered the search with no list');
  return r.result.filter((p) => p.id !== not && p.content && p.status === 'live').map(({ id, content }) => ({ id, content }));
}
