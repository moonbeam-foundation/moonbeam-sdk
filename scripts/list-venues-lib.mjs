// _LIST_VENUES_v1_: the venues a Moonbeam agent listing reaches, from coord's two registers, never typed here. A venue is one when
// coord's venue onboarding reads its list step live (lang/gen/venue-onboard.json venues.<id>.outbound.steps.list) on a venue that takes
// supply (outbound.standing is not buy_only) and its venue row is an agent venue: the row carries the scanner pipeline that coord's
// venue register gives every protocol, on-chain market, subnet and workflow venue (lang/cue/venues-registry.cue #VenueDef pipeline). A
// compute, inference, RPC or own row carries none, so it is no market for an agent listing. A row that names a market of coord's one
// list step (list_market) is one too, its step live or not, since that step takes it. Each venue keeps that market id (null where the
// step has no market there) and whether it is a directory (a protocol row with a market: listed by default). Pure.
import { RENAME } from './market-ids.mjs';

export const LIST_VENUES_RULE = '_LIST_VENUES_v1_';

/** `reg`: coord's lang/gen/venues-registry.json; `onboard`: coord's lang/gen/venue-onboard.json. Throws on a file that is neither. */
export function listVenuesOf(reg, onboard) {
  if (reg?.schema !== 'taifoon.venues.registry.v1' || !reg.venues) throw new Error('not coord\'s venues registry (schema taifoon.venues.registry.v1, venues)');
  if (onboard?.schema !== 'taifoon.venue-onboard.v1' || !onboard.venues) throw new Error('not coord\'s venue onboarding (schema taifoon.venue-onboard.v1, venues)');
  const live = Object.entries(onboard.venues).filter(([, v]) => v?.outbound?.steps?.list === 'live').map(([id]) => id);
  const takes = (id) => onboard.venues[id].outbound.standing !== 'buy_only';
  for (const id of live) if (!reg.venues[id]) throw new Error(`venue onboarding names ${id}, which coord's venues registry does not hold: regenerate both from the same coord commit`);
  const stepped = Object.keys(reg.venues).filter((id) => typeof reg.venues[id].list_market === 'string');
  const rows = {};
  for (const id of [...new Set([...live.filter((x) => reg.venues[x].pipeline && takes(x)), ...stepped])].sort()) {
    const v = reg.venues[id];
    const market = typeof v.list_market === 'string' ? v.list_market : null;
    rows[RENAME[id] ?? id] = { market, directory: market !== null && v.kind === 'protocol' };
  }
  return { rule: LIST_VENUES_RULE, registry: Object.keys(reg.venues).length, list_live: live.length, rows };
}
