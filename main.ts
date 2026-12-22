// BotArena entry program (Node 22, standard library only).
// The app itself is the static game/ folder: game/index.html plus ES modules under
// game/src/ (duel engine, reference bots, leaderboard, screens). It runs fully
// offline in a desktop browser — no network, no fonts, no sign-in.
// This program copies game/ and screenshots/ beside it into the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and writes dossier.json
// with the vendored make.fun library, unchanged.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// Caps mirror the scorer's gate: dossier text budget, at most 4 screenshots of
// 256 KiB each, and generous bounds on the game/ tree.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log("BotArena: game/ + screenshots/ copied to " + out + ", dossier.json written (" + dossier.length + " bytes).");
} catch (err) {
  if (err instanceof DossierError) {
    console.error("BotArena: dossier refused — " + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
