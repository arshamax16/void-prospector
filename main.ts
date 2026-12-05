// Void Prospector — 21 Worlds · 3 Sectors · 18 Missions · 1 Vault.
// Entrypoint for make.fun "best space exploration game".
// Copies game/ and screenshots/ into the output directory and writes the
// dossier with buildDossier from vendor/makefun-game.ts. Node 22 stdlib only.
// It never removes the output directory itself: the grader runs as a user
// who cannot recreate it, so only the directory's CONTENTS are swept.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(new URL("./main.ts", import.meta.url)));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

function sweepContents(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    return;
  }
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function handIn(): void {
  // Fail fast with a readable error instead of a bare ENOENT from cpSync.
  for (const needed of ["game/index.html", "game/vendor/three.min.js", "game/js/missions.js", "game/js/npcs.js", "screenshots"]) {
    if (!existsSync(join(repoRoot, needed))) {
      throw new Error(`Void Prospector: missing ${needed} in the repository`);
    }
  }
  sweepContents(outputDir);
  cpSync(join(repoRoot, "game"), join(outputDir, "game"), { recursive: true });
  cpSync(join(repoRoot, "screenshots"), join(outputDir, "screenshots"), { recursive: true });
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
}

handIn();
