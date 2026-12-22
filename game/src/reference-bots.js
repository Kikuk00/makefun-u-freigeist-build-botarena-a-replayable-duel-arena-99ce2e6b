// Reference bots for BotArena. Every bot is deterministic: same visible state, same bid.
// Bot interface: decide(state) returns an integer bid, or null to pass.
// state = { orderIndex, leg, seat, size, ceiling, cost, capacityLeft, score,
//           ordersLeft, ordersTotal, startCapacity, costPerUnit, tieSeat, seed, history }
import { mulberry32 } from "./duel-engine.js";

function clampBid(want, state) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(Math.max(Math.round(want), state.cost + 1), state.ceiling);
  return bid > state.cost ? bid : null;
}
// Profit headroom per capacity unit: the scarce resource is the 24 units, not orders.
function headroomPerUnit(state) {
  return (state.ceiling - state.cost) / state.size;
}
// True when capacity is scarce enough that a thin order is not worth carrying.
function tooThinForCapacity(state, minPerUnit) {
  const scarce = state.capacityLeft / Math.max(1, state.ordersLeft) < 0.9;
  return scarce && state.ordersLeft > 6 && headroomPerUnit(state) < minPerUnit;
}

// Sprint: bids barely above cost, wins on volume, burns capacity early.
export const botSprint = {
  id: "sprint", name: "Sprint", version: "v1",
  blurb: "Low bids, high volume. Takes almost every order it can carry.",
  decide(state) {
    if (tooThinForCapacity(state, 1.2)) return null; // even Sprint skips hopeless bulk
    const headroom = state.ceiling - state.cost;
    const margin = Math.max(2, Math.ceil(headroom * 0.18));
    return clampBid(state.cost + margin, state);
  },
};

// Marge: only bids when the ceiling leaves real margin, keeps a fat profit per unit.
export const botMarge = {
  id: "marge", name: "Marge", version: "v1",
  blurb: "Margin hunter. Passes thin orders, bids cost + 55% of the headroom.",
  decide(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 4) return null;
    return clampBid(state.cost + Math.ceil(headroom * 0.55), state);
  },
};

// Taktik: adaptive — bids keener when capacity is plentiful relative to orders left,
// protects capacity when orders left are many and capacity is scarce.
export function makeTaktik(params) {
  return {
    id: params.id, name: params.name, version: params.version, blurb: params.blurb,
    decide(state) {
      const headroom = state.ceiling - state.cost;
      if (headroom < params.minHeadroom) return null;
      if (params.minPerUnit && tooThinForCapacity(state, params.minPerUnit)) return null;
      const capacityRatio = state.capacityLeft / Math.max(1, state.ordersLeft);
      let share = params.baseShare;
      if (capacityRatio > 1.2) share -= params.urgency;       // plenty of room: bid low, take it
      if (capacityRatio < 0.55) share += params.scarcity;     // scarce: only win at a price
      if (state.ordersLeft <= 5) share -= params.endgame;     // late: spend leftover capacity
      if (state.size >= 4 && capacityRatio < 0.8) share += 0.08;
      return clampBid(state.cost + Math.max(1, Math.ceil(headroom * share)), state);
    },
  };
}
export const botTaktik = makeTaktik({
  id: "taktik", name: "Taktik", version: "v1",
  blurb: "Adaptive: prices capacity against orders left, spends down late.",
  minHeadroom: 2, baseShare: 0.38, urgency: 0.14, scarcity: 0.18, endgame: 0.12,
});
export const botTaktikV2 = makeTaktik({
  id: "taktik-v2", name: "Taktik v2", version: "v2",
  blurb: "Taktik retuned: keener base share, stronger endgame spend-down, skips thin bulk.",
  minHeadroom: 1, baseShare: 0.30, urgency: 0.18, scarcity: 0.12, endgame: 0.20,
  minPerUnit: 2.4,
});

// Zufall-fix: seeded PRNG bot — random-looking bids, fully reproducible from the seed.
export const botZufallFix = {
  id: "zufall-fix", name: "Zufall-fix", version: "v1",
  blurb: "Seeded dice. Same seed, same bids, every replay.",
  decide(state) {
    const rand = mulberry32((state.seed * 2654435761 + state.leg * 97 + state.orderIndex * 13 + (state.seat === "A" ? 7 : 31)) >>> 0);
    if (tooThinForCapacity(state, 1.0)) return null;
    if (rand() < 0.18) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    return clampBid(state.cost + 1 + Math.floor(rand() * headroom), state);
  },
};

// Sparfuchs: capacity hoarder — passes small thin orders, saves room for big ceilings.
export const botSparfuchs = {
  id: "sparfuchs", name: "Sparfuchs", version: "v1",
  blurb: "Hoards capacity for fat ceilings, dumps it in the last 6 orders.",
  decide(state) {
    const headroom = state.ceiling - state.cost;
    const late = state.ordersLeft <= 6;
    if (!late && headroom < 7) return null;
    if (!late && state.size >= 4 && headroom < 10) return null;
    return clampBid(state.cost + Math.ceil(headroom * (late ? 0.22 : 0.42)), state);
  },
};

// Konter: counter-reader — shades just under the typical winning margin for this size,
// and undercuts harder when sitting in Seat B (where ties lose).
export const botKonter = {
  id: "konter", name: "Konter", version: "v1",
  blurb: "Reads the table: bids a point under the expected rival price.",
  decide(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 2) return null;
    if (tooThinForCapacity(state, 2.0)) return null;
    const expected = state.cost + Math.ceil(headroom * 0.36);
    const shade = state.seat === "B" ? 2 : 1; // Seat B loses ties, so bid one lower
    return clampBid(expected - shade, state);
  },
};

export const ALL_BOTS = [botSprint, botMarge, botTaktik, botZufallFix, botSparfuchs, botKonter, botTaktikV2];
export const LEAGUE_BOTS = [botSprint, botMarge, botTaktik, botZufallFix, botSparfuchs, botKonter];
export function botById(id) { return ALL_BOTS.find((b) => b.id === id) || botTaktik; }

export const BOT_INTERFACE = [
  "// A BotArena bot is a plain object with a decide(state) function.",
  "// Return an integer bid, or null to pass. Bids are sealed: you never",
  "// see the rival's bid for the current order.",
  "//",
  "// state.orderIndex   1..30          state.leg        1 or 2 (seats swap)",
  "// state.seat         'A' or 'B'     state.size       capacity units 1..5",
  "// state.ceiling      max price 8..28 state.cost      3 * size",
  "// state.capacityLeft your units left (starts 24 each leg)",
  "// state.score        your points this leg",
  "// state.ordersLeft   orders remaining incl. this one",
  "// state.tieSeat      'A' — equal valid bids go to Seat A",
  "// state.seed         duel seed (for seeded bots)",
  "// state.history      past orders this leg: {index,size,ceiling,winnerSeat}",
  "//",
  "// Valid bid: integer, > cost, <= ceiling, capacityLeft >= size.",
  "// Lowest valid bid wins; winner spends size capacity, earns bid - cost.",
  "",
  "const myBot = {",
  "  id: 'my-bot', name: 'My Bot', version: 'v1',",
  "  decide(state) {",
  "    if (state.capacityLeft < state.size) return null; // cannot carry it",
  "    const headroom = state.ceiling - state.cost;",
  "    if (headroom < 3) return null;                    // too thin, pass",
  "    return state.cost + Math.ceil(headroom * 0.35);   // sealed bid",
  "  },",
  "};",
].join("\n");
