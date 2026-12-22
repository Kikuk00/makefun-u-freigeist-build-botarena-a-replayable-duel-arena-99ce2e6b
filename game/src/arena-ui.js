// BotArena screens: Arena, Replay, Leaderboard, Compare, Developer.
// Every number on screen comes from the real duel engine — no mock data.
import { runDuel, ordersFromSeed, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from "./duel-engine.js";
import { ALL_BOTS, LEAGUE_BOTS, botById, BOT_INTERFACE } from "./reference-bots.js";
import { roundRobinLeaderboard, compareBotVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from "./leaderboard.js";

export const appState = {
  tab: "arena",
  botAId: "taktik", botBId: "sparfuchs", seed: 8,
  duel: null, step: 0, playing: false, timer: null,
  replayDuel: null, replayStep: 0,
  compareXId: "taktik", compareYId: "taktik-v2",
  importMessage: "",
};

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function botOptions(select, selectedId) {
  for (const bot of ALL_BOTS) {
    const opt = el("option", "", bot.name + " (" + bot.version + ")");
    opt.value = bot.id;
    if (bot.id === selectedId) opt.selected = true;
    select.appendChild(opt);
  }
}
function flatRows(duel) {
  const rows = [];
  for (const leg of duel.legs) for (const row of leg.rows) rows.push(Object.assign({ legInfo: leg }, row));
  return rows;
}
function totalsAt(duel, step) {
  // Running totals for botOne/botTwo after `step` revealed orders (both legs).
  const rows = flatRows(duel);
  let one = 0, two = 0;
  for (let i = 0; i < Math.min(step, rows.length); i++) {
    const r = rows[i];
    if (r.winnerBotId === duel.botOneId) one += r.profit;
    else if (r.winnerBotId === duel.botTwoId) two += r.profit;
  }
  return { one, two };
}
function capacityBar(left) {
  const wrap = el("div", "capbar");
  const fill = el("div", "capfill");
  fill.style.width = Math.round((left / START_CAPACITY) * 100) + "%";
  wrap.appendChild(fill);
  return wrap;
}
function timelineStrip(duel, step, botOneId) {
  const strip = el("div", "timeline");
  const rows = flatRows(duel);
  rows.forEach((row, i) => {
    const cell = el("span", "tcell");
    if (i >= step) cell.classList.add("pending");
    else if (!row.winnerBotId) cell.classList.add("nobody");
    else cell.classList.add(row.winnerBotId === botOneId ? "won-one" : "won-two");
    if (i === step - 1) cell.classList.add("current");
    if (i === 30) cell.classList.add("legbreak");
    cell.title = "Leg " + row.leg + " order " + row.index + ": size " + row.size + ", ceiling " + row.ceiling +
      ", bids A " + (row.bidA ?? "pass") + " / B " + (row.bidB ?? "pass");
    strip.appendChild(cell);
  });
  return strip;
}
function rulesStrip() {
  return el("p", "rules",
    "30 orders per leg · 24 capacity each · cost 3/unit · bid must beat cost and fit ceiling · " +
    "lowest valid bid wins · Seat A wins ties · same sequence replayed with seats swapped · higher total wins");
}

export function renderArena(root, rerender) {
  if (!appState.duel) appState.duel = runDuel(botById(appState.botAId), botById(appState.botBId), appState.seed);
  const duel = appState.duel;
  const rows = flatRows(duel);
  const step = Math.max(0, Math.min(appState.step, rows.length));
  const current = step > 0 ? rows[step - 1] : null;
  const totals = totalsAt(duel, step);

  const controls = el("div", "controls card");
  const selA = el("select"); botOptions(selA, appState.botAId);
  const selB = el("select"); botOptions(selB, appState.botBId);
  const seedInput = el("input"); seedInput.type = "number"; seedInput.value = appState.seed; seedInput.className = "seedinput";
  const newBtn = el("button", "btn primary", "New duel");
  newBtn.onclick = () => {
    appState.botAId = selA.value; appState.botBId = selB.value;
    appState.seed = Number(seedInput.value) || 1;
    appState.duel = runDuel(botById(appState.botAId), botById(appState.botBId), appState.seed);
    appState.step = 0; stopPlay(); rerender();
  };
  const backBtn = el("button", "btn", "◂ Step back");
  backBtn.onclick = () => { appState.step = Math.max(0, step - 1); rerender(); };
  const fwdBtn = el("button", "btn", "Step fwd ▸");
  fwdBtn.onclick = () => { appState.step = Math.min(rows.length, step + 1); rerender(); };
  const playBtn = el("button", "btn", appState.playing ? "Pause" : "Play");
  playBtn.onclick = () => {
    if (appState.playing) { stopPlay(); rerender(); return; }
    appState.playing = true;
    appState.timer = setInterval(() => {
      if (appState.step >= rows.length) { stopPlay(); rerender(); return; }
      appState.step++; rerender();
    }, 650);
    rerender();
  };
  const endBtn = el("button", "btn", "Skip to end");
  endBtn.onclick = () => { appState.step = rows.length; stopPlay(); rerender(); };
  controls.append(el("label", "", "Bot A"), selA, el("label", "", "Bot B"), selB,
    el("label", "", "Seed"), seedInput, newBtn, backBtn, playBtn, fwdBtn, endBtn);
  root.appendChild(controls);

  const head = el("div", "duelhead card");
  head.appendChild(el("div", "seedhash", "SEED " + duel.seed + "   ·   LOG HASH " + duel.hash));
  const legLabel = step === 0 ? "Ready — leg 1 of 2" : step <= 30 ? "Leg 1 · order " + step + " / 30" : "Leg 2 (seats swapped) · order " + (step - 30) + " / 30";
  const marginNow = totals.one - totals.two;
  const marginText = step === 0 ? "level at the start"
    : marginNow === 0 ? "level right now"
    : (marginNow > 0 ? duel.botOneName : duel.botTwoName) + " leads by " + Math.abs(marginNow) + " right now";
  head.appendChild(el("div", "leglabel", legLabel + "   ·   " + marginText + "   ·   Leg 1: " + duel.legs[0].seatABotName + " (A) vs " + duel.legs[0].seatBBotName +
    " (B) = " + duel.legs[0].scoreA + " : " + duel.legs[0].scoreB +
    "   ·   Leg 2: " + duel.legs[1].seatABotName + " (A) vs " + duel.legs[1].seatBBotName + " (B) = " +
    duel.legs[1].scoreA + " : " + duel.legs[1].scoreB));
  root.appendChild(head);

  const cards = el("div", "botcards");
  const legNow = current ? duel.legs[current.leg - 1] : duel.legs[0];
  const seatCards = [
    { seat: "A", name: legNow.seatABotName, cap: current ? current.capacityA : START_CAPACITY, bid: current ? current.bidA : null, valid: current ? current.validA : false, reason: current ? current.reasonA : "", cls: "teal" },
    { seat: "B", name: legNow.seatBBotName, cap: current ? current.capacityB : START_CAPACITY, bid: current ? current.bidB : null, valid: current ? current.validB : false, reason: current ? current.reasonB : "", cls: "amber" },
  ];
  for (const card of seatCards) {
    const box = el("div", "botcard card " + card.cls);
    const isOne = (card.seat === "A") === (legNow.seatABotId === duel.botOneId);
    box.appendChild(el("div", "botname", "Seat " + card.seat + " — " + card.name + (card.seat === "A" ? "  (wins ties)" : "")));
    box.appendChild(el("div", "botscore", String(isOne ? totals.one : totals.two) + " pts total"));
    box.appendChild(el("div", "caplabel", "Capacity " + card.cap + " / " + START_CAPACITY));
    box.appendChild(capacityBar(card.cap));
    box.appendChild(el("div", "botbid", current ? ("Bid: " + (card.bid === null ? "PASS" : card.bid) + (card.valid ? " ✓ valid" : " ✗ " + card.reason)) : "Bid: —"));
    if (current && current.winnerSeat === card.seat) box.appendChild(el("div", "winnerbanner", "★ WINS ORDER +" + current.profit + " pts"));
    cards.appendChild(box);
  }
  root.appendChild(cards);

  const orderCard = el("div", "card ordercard");
  if (current) {
    orderCard.appendChild(el("div", "ordertitle",
      "Leg " + current.leg + " · Order " + current.index + " / 30 — size " + current.size +
      " units · ceiling " + current.ceiling + " pts · cost " + current.cost + " pts"));
    orderCard.appendChild(el("p", "why", current.why));
  } else {
    orderCard.appendChild(el("div", "ordertitle", "Press Play or Step fwd — bids stay sealed until both bots have bid."));
    const first = duel.orders[0];
    orderCard.appendChild(el("p", "why", "First order: size " + first.size + " units · ceiling " + first.ceiling + " pts · cost " + first.cost + " pts."));
  }
  if (step >= rows.length) {
    orderCard.appendChild(el("div", "finalbanner",
      duel.winnerId ? "DUEL WINNER: " + duel.winnerName + "  " + duel.totalOne + " : " + duel.totalTwo + "  (margin " + duel.margin + ")"
        : "DRAW  " + duel.totalOne + " : " + duel.totalTwo));
  }
  root.appendChild(orderCard);
  root.appendChild(el("div", "timelabel", "Order timeline — teal = " + duel.botOneName + ", amber = " + duel.botTwoName + ", grey = nobody, ring = current"));
  root.appendChild(timelineStrip(duel, step, duel.botOneId));
  root.appendChild(rulesStrip());
}
function stopPlay() {
  appState.playing = false;
  if (appState.timer) { clearInterval(appState.timer); appState.timer = null; }
}

export function renderReplay(root, rerender) {
  if (!appState.replayDuel) appState.replayDuel = appState.duel || runDuel(botById(appState.botAId), botById(appState.botBId), appState.seed);
  const duel = appState.replayDuel;
  const rows = flatRows(duel);
  const step = Math.max(1, Math.min(appState.replayStep || 1, rows.length));
  const current = rows[step - 1];
  const totals = totalsAt(duel, step);

  const controls = el("div", "controls card");
  const selA = el("select"); botOptions(selA, duel.botOneId);
  const selB = el("select"); botOptions(selB, duel.botTwoId);
  const seedInput = el("input"); seedInput.type = "number"; seedInput.value = duel.seed; seedInput.className = "seedinput";
  const openBtn = el("button", "btn primary", "Open replay from seed");
  openBtn.onclick = () => {
    appState.replayDuel = runDuel(botById(selA.value), botById(selB.value), Number(seedInput.value) || 1);
    appState.replayStep = 1; rerender();
  };
  const prevBtn = el("button", "btn", "◂ Prev order");
  prevBtn.onclick = () => { appState.replayStep = Math.max(1, step - 1); rerender(); };
  const nextBtn = el("button", "btn", "Next order ▸");
  nextBtn.onclick = () => { appState.replayStep = Math.min(rows.length, step + 1); rerender(); };
  const slider = el("input"); slider.type = "range"; slider.min = "1"; slider.max = String(rows.length); slider.value = String(step);
  slider.className = "slider";
  slider.oninput = () => { appState.replayStep = Number(slider.value); rerender(); };
  controls.append(el("label", "", "Bot A"), selA, el("label", "", "Bot B"), selB,
    el("label", "", "Seed"), seedInput, openBtn, prevBtn, nextBtn, slider);
  root.appendChild(controls);

  const head = el("div", "card replayhead");
  head.appendChild(el("div", "bighash", "SEED " + duel.seed + "  ·  HASH " + duel.hash));
  head.appendChild(el("div", "leglabel",
    duel.botOneName + " vs " + duel.botTwoName + " — final " + duel.totalOne + " : " + duel.totalTwo +
    (duel.winnerId ? " · winner " + duel.winnerName : " · draw") +
    " · leg 1 " + duel.legs[0].scoreA + ":" + duel.legs[0].scoreB + ", leg 2 " + duel.legs[1].scoreA + ":" + duel.legs[1].scoreB +
    " · same seed + bots always rebuild this exact log"));
  root.appendChild(head);

  const panel = el("div", "card ordercard");
  panel.appendChild(el("div", "ordertitle",
    "Leg " + current.leg + " (" + (current.leg === 1 ? "original seats" : "seats swapped") + ") · Order " + current.index +
    " / 30 — size " + current.size + " · ceiling " + current.ceiling + " · cost " + current.cost));
  panel.appendChild(el("p", "why bigwhy", "Why: " + current.why));
  panel.appendChild(el("p", "why",
    "Seat A " + current.legInfo.seatABotName + " bid " + (current.bidA ?? "PASS") + " (" + current.reasonA + "), capacity left " + current.capacityA +
    " · Seat B " + current.legInfo.seatBBotName + " bid " + (current.bidB ?? "PASS") + " (" + current.reasonB + "), capacity left " + current.capacityB +
    " · running total " + duel.botOneName + " " + totals.one + " : " + totals.two + " " + duel.botTwoName));
  root.appendChild(panel);
  root.appendChild(timelineStrip(duel, step, duel.botOneId));

  const table = el("table", "table");
  const thead = el("tr", "", "");
  for (const h of ["Leg", "#", "Size", "Ceiling", "Cost", "Bid A", "Bid B", "Winner", "Profit", "Cap A/B", "Score A:B"]) thead.appendChild(el("th", "", h));
  table.appendChild(thead);
  const from = Math.max(0, step - 6), to = Math.min(rows.length, step + 5);
  for (let i = from; i < to; i++) {
    const r = rows[i];
    const tr = el("tr", i === step - 1 ? "currentrow" : "");
    const cells = [r.leg, r.index, r.size, r.ceiling, r.cost, r.bidA ?? "pass", r.bidB ?? "pass",
      r.winnerSeat ? r.winnerSeat + " " + (r.winnerSeat === "A" ? r.legInfo.seatABotName : r.legInfo.seatBBotName) : "nobody",
      r.profit ? "+" + r.profit : "0", r.capacityA + "/" + r.capacityB, r.scoreA + ":" + r.scoreB];
    for (const c of cells) tr.appendChild(el("td", "", String(c)));
    table.appendChild(tr);
  }
  root.appendChild(table);
  root.appendChild(rulesStrip());
}

export function renderLeaderboard(root) {
  const league = roundRobinLeaderboard(LEAGUE_BOTS, LEAGUE_SEEDS);
  root.appendChild(el("h2", "screenhead", "Leaderboard — round robin, every ordered pairing, seeds " + LEAGUE_SEEDS.join(", ")));
  root.appendChild(el("p", "why",
    league.duelCount + " duels (" + LEAGUE_BOTS.length + " bots × " + (LEAGUE_BOTS.length - 1) + " opponents × " +
    LEAGUE_SEEDS.length + " seeds). Each duel = 30 orders played twice with seats swapped. League points: win 3, draw 1, loss 0."));
  const table = el("table", "table");
  const thead = el("tr");
  for (const h of ["Rank", "Bot", "Played", "W", "D", "L", "Points", "Avg score", "For", "Against", "Diff"]) thead.appendChild(el("th", "", h));
  table.appendChild(thead);
  for (const row of league.rows) {
    const tr = el("tr", row.rank === 1 ? "currentrow" : "");
    for (const c of [row.rank, row.name, row.played, row.won, row.drawn, row.lost, row.points, row.avgScore, row.scoreFor, row.scoreAgainst, row.diff])
      tr.appendChild(el("td", "", String(c)));
    table.appendChild(tr);
  }
  root.appendChild(table);
  root.appendChild(el("h3", "screenhead", "Pairwise matrix — row bot vs column bot (W-D-L, score for:against)"));
  const matrix = el("table", "table matrix");
  const mhead = el("tr"); mhead.appendChild(el("th", "", "vs"));
  for (const b of LEAGUE_BOTS) mhead.appendChild(el("th", "", b.name));
  matrix.appendChild(mhead);
  for (const a of LEAGUE_BOTS) {
    const tr = el("tr"); tr.appendChild(el("th", "", a.name));
    for (const b of LEAGUE_BOTS) {
      const cell = league.matrix[a.id][b.id];
      tr.appendChild(el("td", a.id === b.id ? "diag" : "",
        cell ? cell.wins + "-" + cell.draws + "-" + cell.losses + "  " + cell.forScore + ":" + cell.againstScore : "—"));
    }
    matrix.appendChild(tr);
  }
  root.appendChild(matrix);
  root.appendChild(rulesStrip());
}

export function renderCompare(root, rerender) {
  const opponents = LEAGUE_BOTS.filter((b) => b.id !== appState.compareXId && b.id !== appState.compareYId).slice(0, 3);
  const cmp = compareBotVersions(botById(appState.compareXId), botById(appState.compareYId), opponents, COMPARE_SEEDS);
  const controls = el("div", "controls card");
  const selX = el("select"); botOptions(selX, appState.compareXId);
  const selY = el("select"); botOptions(selY, appState.compareYId);
  const goBtn = el("button", "btn primary", "Compare versions");
  goBtn.onclick = () => { appState.compareXId = selX.value; appState.compareYId = selY.value; rerender(); };
  controls.append(el("label", "", "Version X"), selX, el("label", "", "Version Y"), selY, goBtn,
    el("span", "why", "same 3 opponents, same seeds " + COMPARE_SEEDS.join(", ")));
  root.appendChild(controls);

  root.appendChild(el("h2", "screenhead",
    cmp.botX.name + " vs " + cmp.botY.name + " — total " + cmp.totalX + " → " + cmp.totalY +
    " (" + (cmp.totalDiff >= 0 ? "+" : "") + cmp.totalDiff + "), duel wins " + cmp.winsX + " → " + cmp.winsY +
    " of " + (cmp.duelCount / 2) + " each"));
  const table = el("table", "table");
  const thead = el("tr");
  for (const h of ["Opponent", "Seeds", cmp.botX.name + " score", cmp.botY.name + " score", "Diff (Y − X)", "Opponent vs X", "Opponent vs Y"])
    thead.appendChild(el("th", "", h));
  table.appendChild(thead);
  for (const row of cmp.perOpponent) {
    const tr = el("tr");
    for (const c of [row.opponent, row.seeds, row.scoreX, row.scoreY, (row.diff >= 0 ? "+" : "") + row.diff, row.opponentVsX, row.opponentVsY])
      tr.appendChild(el("td", "", String(c)));
    table.appendChild(tr);
  }
  root.appendChild(table);

  root.appendChild(el("h3", "screenhead", "Orders where the result changed (" + cmp.changedOrders.length + " of " +
    (opponents.length * COMPARE_SEEDS.length * 60) + " orders)"));
  const changed = el("table", "table");
  const chead = el("tr");
  for (const h of ["Opponent", "Seed", "Leg", "#", "Size", "Ceiling", "Bid X", "Bid Y", "Winner with X", "Winner with Y"])
    chead.appendChild(el("th", "", h));
  changed.appendChild(chead);
  for (const row of cmp.changedOrders.slice(0, 40)) {
    const tr = el("tr");
    for (const c of [row.opponent, row.seed, row.leg, row.index, row.size, row.ceiling,
      row.bidX ?? "pass", row.bidY ?? "pass", row.winnerWithX, row.winnerWithY])
      tr.appendChild(el("td", "", String(c)));
    changed.appendChild(tr);
  }
  root.appendChild(changed);
  if (cmp.changedOrders.length > 40)
    root.appendChild(el("p", "why", "Showing first 40 changed orders; the count above covers all " + cmp.changedOrders.length + "."));
  root.appendChild(rulesStrip());
}

export function renderDeveloper(root, rerender) {
  if (!appState.duel) appState.duel = runDuel(botById(appState.botAId), botById(appState.botBId), appState.seed);
  const duel = appState.duel;
  root.appendChild(el("h2", "screenhead", "Developer — write a bot, export a duel, import it back"));
  root.appendChild(el("p", "why",
    "A bot is one decide(state) function. It sees the order size, ceiling, its own capacity and score — never the rival's sealed bid. " +
    "Return an integer bid or null to pass. To add a bot to this app: append it to ALL_BOTS in src/reference-bots.js and it appears in every picker, the league and the comparison."));
  const code = el("pre", "codeblock", BOT_INTERFACE);
  root.appendChild(code);

  root.appendChild(el("h3", "screenhead", "Duel log JSON — seed " + duel.seed + ", hash " + duel.hash));
  const area = el("textarea", "jsonarea");
  area.value = exportDuelLogJson(duel);
  area.rows = 14; area.spellcheck = false;
  root.appendChild(area);
  const row = el("div", "controls");
  const downloadBtn = el("button", "btn primary", "Download duel log (.json)");
  downloadBtn.onclick = () => {
    const blob = new Blob([area.value], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "botarena-seed" + duel.seed + "-" + duel.hash + ".json";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const importBtn = el("button", "btn", "Import + validate + replay");
  importBtn.onclick = () => {
    try {
      const imported = importDuelLogJson(area.value);
      appState.replayDuel = imported;
      appState.replayStep = 1;
      appState.importMessage = "Imported OK: seed " + imported.seed + ", hash " + imported.hash +
        ", " + imported.botOneName + " " + imported.totalOne + " : " + imported.totalTwo + " " + imported.botTwoName +
        ". Open the Replay tab to step through it.";
    } catch (err) {
      appState.importMessage = String(err.message || err);
    }
    rerender();
  };
  const fileInput = el("input"); fileInput.type = "file"; fileInput.accept = ".json,application/json";
  fileInput.onchange = () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    file.text().then((text) => { area.value = text; importBtn.onclick(); });
  };
  row.append(downloadBtn, importBtn, fileInput);
  root.appendChild(row);
  if (appState.importMessage) root.appendChild(el("p", "why importmsg", appState.importMessage));
  root.appendChild(el("p", "why",
    "Import re-derives the 30 orders from the seed, checks the seat swap, every winning bid, capacity and score running total, " +
    "and recomputes the FNV-1a log hash — a tampered log is rejected with the exact leg and order that diverges."));
  root.appendChild(rulesStrip());
}
