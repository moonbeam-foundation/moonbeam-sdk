// _STATE_TABLE_v1_: the typed state table of the commerce machine, pure parts. scripts/gen-states.mjs does the reading and writing.
// The machine is vendored in scripts/coord-lang/commerce-machine.public.json (never edited here). The table keeps only a state's id, step,
// kind, led, label, its one GET read, the one call that enters it (move) and the legal moves; every text field of the machine stays out of the published package.
// The pay rails and the card rail's operation per state come from the same projection (_SETTLE_RAILS_v1_).
export const RULE = '_STATE_TABLE_v1_';
export const SOURCE = 'scripts/coord-lang/commerce-machine.public.json';

/** "GET /v1/listings/:id" -> { method: 'GET', path: '/v1/listings/:id' }; a `method` other than the one named is refused */
export function opOf(op, method) {
  const m = new RegExp(`^(${method}) (\\/v1\\/[A-Za-z0-9_\\-/:.]+)$`).exec(op ?? '');
  if (!m) throw new Error(`a state ${method === 'GET' ? 'read' : 'move'} must be a ${method} /v1 route, got ${JSON.stringify(op)}`);
  return { method: m[1], path: m[2] };
}
export const readOf = (op) => opOf(op, 'GET');
/** the call that enters a state ("POST /v1/settle"); null for a state the machine enters by no call of ours */
export const moveOf = (op) => (op == null ? null : opOf(op, 'POST'));

/** the state table from the machine's public projection: its states and moves, in its order */
export function buildStates(machine) {
  if (machine?.schema !== 'moonbeam.machine.public.v1' || !Array.isArray(machine?.states) || !Array.isArray(machine?.moves)) throw new Error('not the public commerce machine (moonbeam.machine.public.v1: states, moves)');
  const states = machine.states.map((s) => ({
    id: s.id, step: s.step, kind: s.kind, led: s.led ?? null, label: s.label, read: readOf(s.read), move: moveOf(s.move),
  }));
  const ids = new Set(states.map((s) => s.id));
  if (ids.size !== states.length) throw new Error('duplicate state id in the machine');
  const moves = machine.moves.map((m) => ({ from: m.from, to: m.to }));
  for (const m of moves) if (!ids.has(m.from) || !ids.has(m.to)) throw new Error(`move ${m.from} -> ${m.to} names a state the machine does not have`);
  return { schema: 'moonbeam.states.v1', states, moves, ...buildRails(machine, ids) };
}

/** the pay rails with their state, in coord's order, and what the card rail does at each state it names */
export function buildRails(machine, ids) {
  if (!Array.isArray(machine.rails) || !machine.rails.length || !Array.isArray(machine.card_ops)) throw new Error('the public commerce machine carries no rails or card_ops: vendor it again');
  const rails = machine.rails.map((r) => ({ id: r.id, state: r.state }));
  if (new Set(rails.map((r) => r.id)).size !== rails.length) throw new Error('duplicate rail id in the machine');
  const card_ops = machine.card_ops.map((c) => ({ state: c.state, op: c.op }));
  for (const c of card_ops) if (!ids.has(c.state)) throw new Error(`card operation ${c.op} names ${c.state}, a state the machine does not have`);
  return { rails, card_ops };
}

export const renderJson = (table) => `${JSON.stringify(table, null, 1)}\n`;

/** the typed module of the same table (the package imports TS, not JSON: Node needs an import attribute for JSON) */
export const renderTs = (table) => [
  `// generated: do not edit. ${RULE}: scripts/gen-states.mjs writes this from ${SOURCE} (npm run gen:states).`,
  `export const STATES_DATA = ${JSON.stringify(table.states)} as const;`,
  `export const MOVES_DATA = ${JSON.stringify(table.moves)} as const;`,
  `export const RAILS_DATA = ${JSON.stringify(table.rails)} as const;`,
  `export const CARD_OPS_DATA = ${JSON.stringify(table.card_ops)} as const;`,
  '',
].join('\n');
