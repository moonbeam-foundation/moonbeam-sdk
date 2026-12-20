// THE STATES OF A SALE: every state of the commerce machine with the one read that shows it and the one call that enters it. The table is
// generated (scripts/gen-states.mjs): ids, steps, kinds, lights, labels, reads, moves and legal transitions, nothing typed by hand.
import type { OnboardTransport } from '../onboard/index.js';
import { MarketError, call } from './http.js';
import { MOVES_DATA, STATES_DATA } from './states-data.js';

/** where a state sits in the sale's six steps */
export type StateStep = (typeof STATES_DATA)[number]['step'];
/** `stage` (the main line), `held` (waiting) or `terminal` (ended) */
export type StateKind = (typeof STATES_DATA)[number]['kind'];
export type StateId = (typeof STATES_DATA)[number]['id'];
/** a route the machine serves: its method and its `/v1` path with `:placeholders` */
export type StateRoute = { method: 'GET' | 'POST'; path: string };
export type State = {
  id: StateId;
  step: StateStep;
  kind: StateKind;
  /** the light the state shows: green, amber, red, off (null on the main line, where the read decides) */
  led: 'green' | 'amber' | 'red' | 'off' | null;
  label: string;
  /** the one read that shows this state */
  read: { method: 'GET'; path: string };
  /** the one call that enters this state (null where the machine enters it by no call of ours) */
  move: { method: 'POST'; path: string } | null;
};
export type Move = { from: StateId; to: StateId };
export type StateRead = { state: State; status: number; body: unknown };

/** every state, in the machine's order */
export const STATES: readonly State[] = Object.freeze(STATES_DATA.map((s) => Object.freeze({ ...s, read: Object.freeze({ ...s.read }), move: s.move ? Object.freeze({ ...s.move }) : null })) as State[]);
/** the legal moves between states */
export const MOVES: readonly Move[] = Object.freeze(MOVES_DATA.map((m) => Object.freeze({ ...m })) as Move[]);

/** One state by id; throws for an id the machine does not have. */
export function stateOf(id: string): State {
  const s = STATES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown state "${id}": one of ${STATES.map((x) => x.id).join(', ')}`);
  return s;
}

/** Whether the machine allows the sale to go from one state to the other (a move in its table). */
export function canMove(from: string, to: string): boolean {
  return MOVES.some((m) => m.from === from && m.to === to);
}

/** The states the machine allows after this one, in its order. */
export function nextStates(id: string): StateId[] {
  return MOVES.filter((m) => m.from === id).map((m) => m.to);
}

/** A move the machine does not allow: a RangeError that names the states it refused and the ones it allows from `from`. */
export class MoveRefused extends RangeError {
  readonly from: string;
  readonly to: string;
  readonly next: StateId[];
  constructor(from: string, to: string, next: StateId[]) {
    super(`the machine does not allow "${from}" -> "${to}": from "${from}" it allows ${next.length ? next.map((n) => `"${n}"`).join(', ') : 'no move'}`);
    this.name = 'MoveRefused';
    this.from = from;
    this.to = to;
    this.next = next;
  }
}

/** A route's path with its `:placeholders` filled from `params`; throws for one that is missing. */
function fillPath(route: StateRoute, what: string, params: Record<string, string | number>): string {
  return route.path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_m, k: string) => {
    const v = params[k];
    if (v === undefined || v === null || v === '') throw new Error(`${what} ${route.path}: missing param "${k}"`);
    return encodeURIComponent(String(v));
  });
}

/** The read's path with its `:placeholders` filled from `params`; throws for one that is missing. */
export function statePath(state: State, params: Record<string, string | number> = {}): string {
  return fillPath(state.read, `state "${state.id}" reads`, params);
}

/** Read one state: GET its route (the path is /v1/..., the transport's base already ends in it). A refusal answers its status and body. */
export async function readState(t: OnboardTransport, id: string, params: Record<string, string | number> = {}): Promise<StateRead> {
  const state = stateOf(id);
  const path = statePath(state, params).replace(/^\/v1/, '');
  try {
    return { state, status: 200, body: await call<unknown>(t, 'GET', path) };
  } catch (e) {
    if (e instanceof MarketError) return { state, status: e.status, body: e.body };
    throw e;
  }
}

/**
 * Enter a state: send the one call that enters it (its `move`). When the caller names the state it moves `from`, the machine must allow
 * that move first; otherwise this throws a MoveRefused and sends nothing. A refusal by Moonbeam answers its status and body.
 */
export async function enterState(t: OnboardTransport, id: string, params: Record<string, string | number> = {}, body?: unknown, from?: string): Promise<StateRead> {
  const state = stateOf(id);
  if (from !== undefined && !canMove(from, id)) throw new MoveRefused(from, id, nextStates(from));
  if (!state.move) throw new RangeError(`the machine enters "${id}" by no call of ours`);
  const path = fillPath(state.move, `state "${id}" moves`, params).replace(/^\/v1/, '');
  try {
    return { state, status: 200, body: await call<unknown>(t, state.move.method, path, body) };
  } catch (e) {
    if (e instanceof MarketError) return { state, status: e.status, body: e.body };
    throw e;
  }
}
