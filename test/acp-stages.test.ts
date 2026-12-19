// Moonbeam's ACP job on the sale's stages: each rank walk of the ACP tables, mapped through ACP_STAGES, is a walk the machine allows.
import { describe, expect, it } from 'vitest';
import { ACP_STAGES, ESCROW_RANK, WORK_RANK } from '../src/acp/transitions.js';
import { STATES, canMove } from '../src/market/index.js';
import type { StateId } from '../src/market/index.js';

// One path up a rank table: the first status at each rank (ranks that share a value are alternative endings, not stages).
const rankWalk = <T extends string>(rank: Readonly<Record<T, number>>): T[] => {
  const keys = Object.keys(rank) as T[];
  const levels = [...new Set(Object.values(rank) as number[])].sort((a, b) => a - b);
  return levels.map((level) => keys.find((k) => rank[k] === level) as T);
};

// The stages a walk of ACP statuses reaches, in order; unmapped statuses and repeats are dropped.
const stagesOf = (dim: 'work' | 'escrow', walk: string[]): StateId[] => {
  const out: StateId[] = [];
  for (const status of walk) {
    const stage = ACP_STAGES[`${dim}:${status}` as keyof typeof ACP_STAGES];
    if (stage && out[out.length - 1] !== stage) out.push(stage);
  }
  return out;
};

const legal = (walk: StateId[]): boolean => walk.every((to, i) => i === 0 || canMove(walk[i - 1] as string, to));

describe('ACP_STAGES', () => {
  it('maps only onto stages the machine has', () => {
    const ids = new Set<string>(STATES.map((s) => s.id));
    for (const stage of Object.values(ACP_STAGES)) expect(ids.has(stage as string)).toBe(true);
  });

  it('maps only statuses the ACP tables name', () => {
    const work = new Set<string>(Object.keys(WORK_RANK));
    const escrow = new Set<string>(Object.keys(ESCROW_RANK));
    for (const key of Object.keys(ACP_STAGES)) {
      const [dim, status = ''] = key.split(':');
      expect((dim === 'work' ? work : escrow).has(status)).toBe(true);
    }
  });

  it('the work rank walk, mapped, is a legal walk', () => {
    const walk = stagesOf('work', rankWalk(WORK_RANK));
    expect(walk).toEqual(['hired', 'delivered', 'graded']);
    expect(legal(walk)).toBe(true);
  });

  it('the escrow rank walk, mapped, is a legal walk', () => {
    const walk = stagesOf('escrow', rankWalk(ESCROW_RANK));
    expect(legal(walk)).toBe(true);
  });

  it('the sale walk the ticket names is legal end to end', () => {
    expect(legal(['listed', 'hired', 'delivered', 'graded', 'settled'] as StateId[])).toBe(true);
  });
});
