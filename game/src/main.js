// BotArena boot: tab routing between Arena, Replay, Leaderboard, Compare, Developer.
import { appState, renderArena, renderReplay, renderLeaderboard, renderCompare, renderDeveloper } from "./arena-ui.js";
import { runDuel } from "./duel-engine.js";
import { botById } from "./reference-bots.js";

const TABS = [
  { id: "arena", label: "Arena" },
  { id: "replay", label: "Replay" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "compare", label: "Compare versions" },
  { id: "developer", label: "Developer" },
];

function render() {
  const nav = document.getElementById("tabs");
  nav.textContent = "";
  for (const tab of TABS) {
    const btn = document.createElement("button");
    btn.className = "tab" + (appState.tab === tab.id ? " active" : "");
    btn.textContent = tab.label;
    btn.onclick = () => { appState.tab = tab.id; render(); };
    nav.appendChild(btn);
  }
  const root = document.getElementById("screen");
  root.textContent = "";
  if (appState.tab === "arena") renderArena(root, render);
  else if (appState.tab === "replay") renderReplay(root, render);
  else if (appState.tab === "leaderboard") renderLeaderboard(root, render);
  else if (appState.tab === "compare") renderCompare(root, render);
  else renderDeveloper(root, render);
}

// Screenshot / deep-link presets: ?shot=arena|replay|leaderboard|compare&seed=42&step=44
function applyQueryPreset() {
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get("seed"));
  if (Number.isFinite(seed) && seed > 0) appState.seed = seed;
  if (params.get("botA")) appState.botAId = botById(params.get("botA")).id;
  if (params.get("botB")) appState.botBId = botById(params.get("botB")).id;
  const shot = params.get("shot");
  if (shot && TABS.some((t) => t.id === shot)) appState.tab = shot;
  const step = Number(params.get("step"));
  appState.duel = runDuel(botById(appState.botAId), botById(appState.botBId), appState.seed);
  appState.replayDuel = appState.duel;
  if (Number.isFinite(step) && step > 0) {
    appState.step = Math.min(60, step);
    appState.replayStep = Math.min(60, step);
  } else if (shot === "arena") appState.step = 43;
  else if (shot === "replay") appState.replayStep = 43;
}

applyQueryPreset();
render();
