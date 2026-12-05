// missions.js — the Kestrel's contract board: 18 missions that pay out
// in credits the moment they are done. A mission is a predicate over the
// live game state, so the board can be checked after any event (survey,
// trade, warp, storm, flare) without special-casing each one.
export const MISSIONS = [
  { id: "first-scan", name: "First Light", desc: "Scan any world.", reward: 15,
    done: (s) => s.scannedCount >= 1 },
  { id: "survey-3", name: "Cartographer I", desc: "Survey 3 sites.", reward: 25,
    done: (s) => s.surveyedCount >= 3 },
  { id: "survey-7", name: "Cartographer II", desc: "Survey 7 sites.", reward: 40,
    done: (s) => s.surveyedCount >= 7 },
  { id: "survey-14", name: "Cartographer III", desc: "Survey 14 sites.", reward: 60,
    done: (s) => s.surveyedCount >= 14 },
  { id: "survey-21", name: "Master of the Atlas", desc: "Survey all 21 sites.", reward: 100,
    done: (s) => s.surveyedCount >= 21 },
  { id: "ore-100", name: "Ore Haul I", desc: "Hold 100 ore at once.", reward: 30,
    done: (s) => s.ore >= 100 },
  { id: "ore-300", name: "Ore Haul II", desc: "Hold 300 ore at once.", reward: 50,
    done: (s) => s.ore >= 300 },
  { id: "data-150", name: "Data Broker I", desc: "Hold 150 data at once.", reward: 30,
    done: (s) => s.data >= 150 },
  { id: "data-400", name: "Data Broker II", desc: "Hold 400 data at once.", reward: 50,
    done: (s) => s.data >= 400 },
  { id: "derelict", name: "Salvage the Marrow", desc: "Survey any derelict ship.", reward: 40,
    done: (s) => s.derelictsSurveyed >= 1 },
  { id: "beacon", name: "Answer the Beacon", desc: "Survey the Lost Beacon.", reward: 50,
    done: (s) => s.beaconSurveyed },
  { id: "storm", name: "Storm Rider", desc: "Fly through a void storm and live.", reward: 25,
    done: (s) => s.stormRides >= 1 },
  { id: "flare", name: "Flare Dancer", desc: "Take a solar flare burn and survive it.", reward: 25,
    done: (s) => s.flareSurvived },
  { id: "trade-1", name: "First Deal", desc: "Complete one trade at a relay.", reward: 20,
    done: (s) => s.trades >= 1 },
  { id: "trade-5", name: "Market Maker", desc: "Complete 5 trades at relays.", reward: 40,
    done: (s) => s.trades >= 5 },
  { id: "outfitted", name: "Fully Outfitted", desc: "Own 4 ship upgrades.", reward: 40,
    done: (s) => s.upgradesOwned >= 4 },
  { id: "warp", name: "Sector Hopper", desc: "Warp through a gate to another sector.", reward: 35,
    done: (s) => s.sectorsVisited.length >= 2 },
  { id: "vault", name: "Open the Vault", desc: "Survey the Vault of the Hollow Crown.", reward: 150,
    done: (s) => s.vaultSurveyed },
];

// Check every mission against the live state. Newly completed missions pay
// their reward into state.credits at once and are returned for the log.
export function checkMissions(state) {
  const fresh = [];
  for (const m of MISSIONS) {
    if (state.missionsDone[m.id]) continue;
    let ok = false;
    try { ok = m.done(state); } catch (e) { ok = false; }
    if (ok) {
      state.missionsDone[m.id] = true;
      state.credits += m.reward;
      state.missionRewards += m.reward;
      fresh.push(m);
    }
  }
  return fresh;
}

export function missionsDoneCount(state) {
  return Object.keys(state.missionsDone || {}).length;
}
