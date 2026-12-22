// BotArena duel engine: 30 delivery orders, sealed bids, swapped seats, replayable log.
// Pure and deterministic: same seed + same bots always produce the identical duel log.
export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_ORDER_SIZE = 1;
export const MAX_ORDER_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;
export const TIE_SEAT = "A"; // fixed seat priority: equal valid bids go to Seat A

// mulberry32: small seeded PRNG, identical in every browser and in Node.
export function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30-order sequence for a seed: size 1-5 capacity units, price ceiling 8-28 points.
export function ordersFromSeed(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = MIN_ORDER_SIZE + Math.floor(rand() * (MAX_ORDER_SIZE - MIN_ORDER_SIZE + 1));
    const ceiling = MIN_CEILING + Math.floor(rand() * (MAX_CEILING - MIN_CEILING + 1));
    orders.push({ index: i + 1, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

// A bid is valid only if it beats cost, fits the ceiling, and the bot can carry the order.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "bid is not an integer" };
  if (capacityLeft < order.size) return { valid: false, reason: "not enough capacity (" + capacityLeft + " < " + order.size + ")" };
  if (bid <= order.cost) return { valid: false, reason: "bid " + bid + " does not beat cost " + order.cost };
  if (bid > order.ceiling) return { valid: false, reason: "bid " + bid + " exceeds ceiling " + order.ceiling };
  return { valid: true, reason: "valid" };
}

function visibleState(order, leg, seat, capacityLeft, score, ordersLeft, history) {
  return {
    orderIndex: order.index, leg, seat,
    size: order.size, ceiling: order.ceiling, cost: order.cost,
    capacityLeft, score, ordersLeft,
    ordersTotal: ORDERS_PER_LEG, startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT, tieSeat: TIE_SEAT,
    history: history.slice(),
  };
}

// One playing (leg): seatA bot and seatB bot bid blind on every order of the sequence.
export function runLeg(orders, botSeatA, botSeatB, legNumber, seed) {
  const seats = [
    { seat: "A", bot: botSeatA, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: "B", bot: botSeatB, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const rows = [];
  for (const order of orders) {
    const history = rows.map((r) => ({ index: r.index, size: r.size, ceiling: r.ceiling, winnerSeat: r.winnerSeat }));
    const bids = seats.map((s) => {
      const state = visibleState(order, legNumber, s.seat, s.capacity, s.score, ORDERS_PER_LEG - order.index + 1, history);
      state.seed = seed;
      let raw = null;
      try { raw = s.bot.decide(state); } catch (err) { raw = null; }
      const check = validateBid(raw, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: raw === undefined ? null : raw, valid: check.valid, reason: check.reason };
    });
    const validBids = bids.filter((b) => b.valid);
    let winner = null, why = "";
    if (validBids.length === 0) {
      why = "No valid bid — nobody wins this order.";
    } else if (validBids.length === 1) {
      winner = validBids[0];
      const other = bids.find((b) => b.seat !== winner.seat);
      why = "Only valid bid: Seat " + winner.seat + " bid " + winner.bid + ", Seat " + other.seat + " " + (other.bid === null ? "passed" : "bid " + other.bid + " (" + other.reason + ")") + ".";
    } else if (bids[0].bid === bids[1].bid) {
      winner = bids[0]; // Seat A fixed priority on ties
      why = "Equal bids " + bids[0].bid + " = " + bids[1].bid + " — fixed seat priority: Seat A wins ties.";
    } else {
      winner = bids[0].bid < bids[1].bid ? bids[0] : bids[1];
      const loser = bids.find((b) => b.seat !== winner.seat);
      why = "Lower valid bid wins: Seat " + winner.seat + " " + winner.bid + " beats Seat " + loser.seat + " " + loser.bid + ".";
    }
    let profit = 0;
    if (winner) {
      profit = winner.bid - order.cost;
      const s = seats.find((x) => x.seat === winner.seat);
      s.capacity -= order.size;
      s.score += profit;
      s.won += 1;
    }
    rows.push({
      leg: legNumber, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bidA: bids[0].bid, bidB: bids[1].bid,
      validA: bids[0].valid, validB: bids[1].valid,
      reasonA: bids[0].reason, reasonB: bids[1].reason,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      profit,
      capacityA: seats[0].capacity, capacityB: seats[1].capacity,
      scoreA: seats[0].score, scoreB: seats[1].score,
      why,
    });
  }
  return {
    leg: legNumber,
    seatABotId: botSeatA.id, seatBBotId: botSeatB.id,
    seatABotName: botSeatA.name, seatBBotName: botSeatB.name,
    rows,
    scoreA: seats[0].score, scoreB: seats[1].score,
    capacityA: seats[0].capacity, capacityB: seats[1].capacity,
    wonA: seats[0].won, wonB: seats[1].won,
  };
}

// A duel = the same 30-order sequence played twice, seats swapped, capacity reset to 24.
export function runDuel(botOne, botTwo, seed) {
  const orders = ordersFromSeed(seed);
  const leg1 = runLeg(orders, botOne, botTwo, 1, seed);
  const leg2 = runLeg(orders, botTwo, botOne, 2, seed);
  const totalOne = leg1.scoreA + leg2.scoreB;
  const totalTwo = leg1.scoreB + leg2.scoreA;
  const duel = {
    kind: "botarena-duel", version: 1, seed: Number(seed),
    botOneId: botOne.id, botOneName: botOne.name,
    botTwoId: botTwo.id, botTwoName: botTwo.name,
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tieSeat: TIE_SEAT },
    orders, legs: [leg1, leg2],
    totalOne, totalTwo,
    winnerId: totalOne > totalTwo ? botOne.id : totalTwo > totalOne ? botTwo.id : null,
    winnerName: totalOne > totalTwo ? botOne.name : totalTwo > totalOne ? botTwo.name : "Draw",
    margin: Math.abs(totalOne - totalTwo),
  };
  duel.hash = duelLogHash(duel);
  return duel;
}

// Canonical JSON: sorted keys, no spaces — one spelling per duel log.
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

// Short duel-log hash: FNV-1a 32-bit over the canonical log (hash field excluded), 8 hex chars.
export function duelLogHash(duel) {
  const copy = Object.assign({}, duel);
  delete copy.hash;
  const text = canonicalJson(copy);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ("00000000" + (h >>> 0).toString(16)).slice(-8);
}

export function exportDuelLogJson(duel) {
  return JSON.stringify(duel, null, 2);
}

// Import validates structure, rules constants, every row's arithmetic, and the log hash.
export function importDuelLogJson(text) {
  let duel;
  try { duel = JSON.parse(text); } catch (err) { throw new Error("Import failed: not valid JSON."); }
  if (!duel || duel.kind !== "botarena-duel") throw new Error("Import failed: kind must be botarena-duel.");
  if (!Number.isFinite(duel.seed)) throw new Error("Import failed: seed missing.");
  if (!Array.isArray(duel.orders) || duel.orders.length !== ORDERS_PER_LEG) throw new Error("Import failed: need exactly 30 orders.");
  if (!Array.isArray(duel.legs) || duel.legs.length !== 2) throw new Error("Import failed: need exactly 2 legs (seats swapped).");
  const expected = ordersFromSeed(duel.seed);
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const o = duel.orders[i];
    if (o.size !== expected[i].size || o.ceiling !== expected[i].ceiling)
      throw new Error("Import failed: order " + (i + 1) + " does not match seed " + duel.seed + ".");
  }
  if (duel.legs[0].seatABotId !== duel.legs[1].seatBBotId || duel.legs[0].seatBBotId !== duel.legs[1].seatABotId)
    throw new Error("Import failed: leg 2 must swap the seats of leg 1.");
  for (const leg of duel.legs) {
    if (!Array.isArray(leg.rows) || leg.rows.length !== ORDERS_PER_LEG) throw new Error("Import failed: leg " + leg.leg + " needs 30 rows.");
    let capA = START_CAPACITY, capB = START_CAPACITY, scoreA = 0, scoreB = 0;
    for (const row of leg.rows) {
      if (row.capacityA < 0 || row.capacityB < 0) throw new Error("Import failed: negative capacity in leg " + leg.leg + " order " + row.index + ".");
      if (row.winnerSeat) {
        const bid = row.winnerSeat === "A" ? row.bidA : row.bidB;
        if (!(bid > row.cost && bid <= row.ceiling)) throw new Error("Import failed: winning bid invalid in leg " + leg.leg + " order " + row.index + ".");
        if (row.profit !== bid - row.cost) throw new Error("Import failed: profit arithmetic wrong in leg " + leg.leg + " order " + row.index + ".");
        if (row.winnerSeat === "A") { capA -= row.size; scoreA += row.profit; } else { capB -= row.size; scoreB += row.profit; }
      }
      if (row.capacityA !== capA || row.capacityB !== capB || row.scoreA !== scoreA || row.scoreB !== scoreB)
        throw new Error("Import failed: running totals diverge in leg " + leg.leg + " order " + row.index + ".");
    }
  }
  const recomputed = duelLogHash(duel);
  if (duel.hash && duel.hash !== recomputed)
    throw new Error("Import failed: log hash " + duel.hash + " does not match recomputed " + recomputed + ".");
  duel.hash = recomputed;
  return duel;
}
