// Round-robin league and bot-version comparison, both on fixed seed sets.
import { runDuel } from "./duel-engine.js";

export const LEAGUE_SEEDS = [7, 42, 99];
export const COMPARE_SEEDS = [7, 42, 99, 1234];

// Every ordered pairing (A vs B and B vs A) on every league seed.
// A duel already swaps seats between legs; ordered pairings still matter because
// Seat A wins ties in leg 1, so who starts in Seat A is part of the result.
export function roundRobinLeaderboard(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, {
    botId: b.id, name: b.name, played: 0, won: 0, drawn: 0, lost: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const matrix = {};
  for (const a of bots) { matrix[a.id] = {}; for (const b of bots) matrix[a.id][b.id] = null; }
  const duels = [];
  for (const a of bots) {
    for (const b of bots) {
      if (a.id === b.id) continue;
      let wins = 0, draws = 0, losses = 0, forScore = 0, againstScore = 0;
      for (const seed of seeds) {
        const duel = runDuel(a, b, seed);
        duels.push(duel);
        const rowA = table.get(a.id), rowB = table.get(b.id);
        rowA.played++; rowB.played++;
        rowA.scoreFor += duel.totalOne; rowA.scoreAgainst += duel.totalTwo;
        rowB.scoreFor += duel.totalTwo; rowB.scoreAgainst += duel.totalOne;
        forScore += duel.totalOne; againstScore += duel.totalTwo;
        if (duel.winnerId === a.id) { rowA.won++; rowA.points += 3; rowB.lost++; wins++; }
        else if (duel.winnerId === b.id) { rowB.won++; rowB.points += 3; rowA.lost++; losses++; }
        else { rowA.drawn++; rowB.drawn++; rowA.points += 1; rowB.points += 1; draws++; }
      }
      matrix[a.id][b.id] = { wins, draws, losses, forScore, againstScore };
    }
  }
  const rows = [...table.values()].map((r) => Object.assign({}, r, {
    avgScore: r.played ? Math.round((r.scoreFor / r.played) * 10) / 10 : 0,
    diff: r.scoreFor - r.scoreAgainst,
  })).sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return { rows, matrix, duels, seeds: seeds.slice(), duelCount: duels.length };
}

// Version X vs version Y against the same opponents on the same seeds.
// Reports the score diff per opponent and every order whose winner changed.
export function compareBotVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0, scoreY = 0, oppVsX = 0, oppVsY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      scoreX += duelX.totalOne; oppVsX += duelX.totalTwo;
      scoreY += duelY.totalOne; oppVsY += duelY.totalTwo;
      if (duelX.winnerId === botX.id) winsX++; else if (!duelX.winnerId) drawsX++;
      if (duelY.winnerId === botY.id) winsY++; else if (!duelY.winnerId) drawsY++;
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 30; i++) {
          const rx = duelX.legs[leg].rows[i], ry = duelY.legs[leg].rows[i];
          // Normalise winner to "version bot / opponent / nobody" so legs compare cleanly.
          const norm = (row, versionId) => row.winnerBotId === null ? "nobody" : row.winnerBotId === versionId ? "version" : "opponent";
          const wx = norm(rx, botX.id), wy = norm(ry, botY.id);
          if (wx !== wy) {
            changedOrders.push({
              opponent: opponent.name, seed, leg: leg + 1, index: rx.index,
              size: rx.size, ceiling: rx.ceiling,
              bidX: leg === 0 ? rx.bidA : rx.bidB, bidY: leg === 0 ? ry.bidA : ry.bidB,
              winnerWithX: wx, winnerWithY: wy,
              profitX: wx === "version" ? rx.profit : 0, profitY: wy === "version" ? ry.profit : 0,
            });
          }
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({
      opponentId: opponent.id, opponent: opponent.name, seeds: seeds.length,
      scoreX, scoreY, diff: scoreY - scoreX,
      opponentVsX: oppVsX, opponentVsY: oppVsY,
    });
  }
  return {
    botX: { id: botX.id, name: botX.name }, botY: { id: botY.id, name: botY.name },
    seeds: seeds.slice(), perOpponent, changedOrders,
    totalX, totalY, totalDiff: totalY - totalX,
    winsX, winsY, drawsX, drawsY,
    duelCount: opponents.length * seeds.length * 2,
  };
}
