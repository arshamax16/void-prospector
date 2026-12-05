// hud.js — every DOM readout: resource meters, the captain's log,
// the target panel, the sector radar, toasts and the outfitter screen.
import { siteKindLabel } from "./sector.js";
import { formatTime } from "./rng.js";

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.logList = $("log-list");
    this.toastTimer = null;
  }

  show() { $("hud").classList.remove("hidden"); }
  hide() { $("hud").classList.add("hidden"); }

  updateMeters(state) {
    $("v-fuel").textContent = Math.max(0, Math.ceil(state.fuel));
    $("v-hull").textContent = Math.max(0, Math.ceil(state.hull));
    $("v-credits").textContent = Math.floor(state.credits);
    $("v-ore").textContent = state.ore;
    $("v-data").textContent = state.data;
    $("v-atlas").textContent = state.surveyedCount + " / " + state.totalSites;
    $("v-time").textContent = formatTime(state.elapsed);
    const vs = $("v-sector");
    if (vs) vs.textContent = (state.sectorIndex + 1) + " / 3 · " + state.sector.name.toUpperCase();
    const vm = $("v-missions");
    if (vm) vm.textContent = Object.keys(state.missionsDone).length + " / 18";
    const fuelBar = $("m-fuel");
    const hullBar = $("m-hull");
    fuelBar.style.width = Math.max(0, Math.min(100, state.fuel)) + "%";
    hullBar.style.width = Math.max(0, Math.min(100, state.hull)) + "%";
    fuelBar.parentElement.classList.toggle("low", state.fuel < 25);
    hullBar.parentElement.classList.toggle("low", state.hull < 30);
  }

  clearLog() { this.logList.innerHTML = ""; }

  log(text, major, time) {
    const li = document.createElement("li");
    if (major) li.classList.add("major");
    const stamp = document.createElement("span");
    stamp.className = "t";
    stamp.textContent = "T+" + formatTime(time || 0) + " — KESTREL LOG";
    li.appendChild(stamp);
    const body = document.createElement("span");
    body.innerHTML = text;
    li.appendChild(body);
    this.logList.prepend(li);
    while (this.logList.children.length > 14) {
      this.logList.removeChild(this.logList.lastChild);
    }
  }

  toast(text, ms = 3200) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove("show"), ms);
  }

  updateTarget(site, dist, canScan, canSurvey, onFly, onScan, onSurvey, onWarp) {
    const actions = $("t-actions");
    if (!site) {
      $("t-name").textContent = "NO TARGET";
      $("t-kind").textContent = "Click a world to set course";
      $("t-dist").textContent = "—";
      $("t-info").textContent = "Fly close, press E to scan, F to survey.";
      actions.innerHTML = "";
      return;
    }
    $("t-name").textContent = site.name.toUpperCase();
    $("t-kind").textContent = siteKindLabel(site.kind);
    $("t-dist").textContent = "DISTANCE " + Math.max(0, Math.round(dist)) + " SU";
    if (site.kind === "gate") {
      $("t-info").textContent = "Warp gate to the next sector. Needs a Warp Drive (buy at any relay). " + site.flavour;
    } else if (site.surveyed) {
      $("t-info").innerHTML = "✓ <b>Surveyed.</b> " + site.flavour;
    } else if (site.scanned) {
      $("t-info").innerHTML = "Scanned: <b>+" + site.ore + " ore · +" + site.data +
        " data · +" + site.credits + " cr</b> on survey. " + site.flavour;
    } else {
      $("t-info").textContent = "Unscanned. Fly within scanner range and press E.";
    }
    actions.innerHTML = "";
    if (site.kind === "gate") {
      const warp = document.createElement("button");
      warp.textContent = "WARP ▸ NEXT SECTOR (G)";
      warp.onclick = onWarp;
      actions.appendChild(warp);
      const fly = document.createElement("button");
      fly.textContent = "▶ SET COURSE";
      fly.onclick = onFly;
      actions.appendChild(fly);
    } else if (site.kind !== "relay") {
      const fly = document.createElement("button");
      fly.textContent = "▶ SET COURSE";
      fly.onclick = onFly;
      actions.appendChild(fly);
      const scan = document.createElement("button");
      scan.textContent = "SCAN (E)";
      scan.disabled = !canScan;
      scan.onclick = onScan;
      actions.appendChild(scan);
      const survey = document.createElement("button");
      survey.textContent = (site.kind === "lava" || site.kind === "swamp" || site.kind === "ice" || site.kind === "desert") ? "LAND + SURVEY (F)" : "SURVEY (F)";
      survey.disabled = !canSurvey;
      survey.onclick = onSurvey;
      actions.appendChild(survey);
    } else {
      const dock = document.createElement("button");
      dock.textContent = "DOCK — REFUEL / OUTFIT (B)";
      dock.onclick = onFly;
      actions.appendChild(dock);
    }
  }

  drawRadar(shipPos, heading, sites, stormPos, flareActive, sector) {
    const cv = $("radar");
    const ctx = cv.getContext("2d");
    const R = 1500; // sector radius maps to the 180px disc
    const cx = 90, cy = 90, scale = 86 / R;
    const ox = sector ? sector.cx : 0, oz = sector ? sector.cz : 0;
    const sunX = sector ? sector.sun.x : -900, sunZ = sector ? sector.sun.z : -700;
    ctx.clearRect(0, 0, 180, 180);
    // Rings.
    ctx.strokeStyle = "rgba(90,130,200,0.35)";
    ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 43, 0, Math.PI * 2); ctx.stroke();
    // Sun.
    ctx.fillStyle = flareActive ? "#ff5a3c" : "#ffb347";
    ctx.beginPath(); ctx.arc(cx + (sunX - ox) * scale, cy + (sunZ - oz) * scale, 4, 0, Math.PI * 2); ctx.fill();
    // Storm.
    ctx.fillStyle = "rgba(150,90,255,0.9)";
    ctx.beginPath(); ctx.arc(cx + (stormPos.x - ox) * scale, cy + (stormPos.z - oz) * scale, 7, 0, Math.PI * 2); ctx.fill();
    // Sites.
    for (const s of sites) {
      if (s.kind === "gate") ctx.fillStyle = "#35e0d0";
      else ctx.fillStyle = s.surveyed ? "#37d67a" : (s.scanned ? "#ffd27a" : "#dfe8ff");
      ctx.beginPath();
      ctx.arc(cx + (s.x - ox) * scale, cy + (s.z - oz) * scale, s.kind === "relay" ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ship wedge.
    ctx.save();
    ctx.translate(cx + (shipPos.x - ox) * scale, cy + (shipPos.z - oz) * scale);
    ctx.rotate(Math.atan2(Math.sin(heading), Math.cos(heading)) + Math.PI / 2);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  setSurveyProgress(ratio, label) {
    const el = $("survey-progress");
    if (ratio == null) { el.classList.add("hidden"); return; }
    el.classList.remove("hidden");
    $("survey-fill").style.width = Math.round(ratio * 100) + "%";
    $("survey-label").textContent = label || "SURVEYING…";
  }

  showUpgrades(state, defs, onBuy, onClose) {
    $("up-credits").textContent = "Credits on hand: " + Math.floor(state.credits) + " cr.";
    const list = $("upgrade-list");
    list.innerHTML = "";
    for (const def of defs) {
      const level = state.upgrades[def.key] || 0;
      const maxed = level >= def.max;
      const cost = maxed ? null : def.cost(level);
      const row = document.createElement("div");
      row.className = "up";
      const name = document.createElement("b");
      name.textContent = def.name + (maxed ? " — MAX" : " · Lv " + level + " → " + (level + 1));
      const desc = document.createElement("span");
      desc.textContent = def.desc;
      const btn = document.createElement("button");
      btn.textContent = maxed ? "MAXED" : "BUY " + cost + " cr";
      btn.disabled = maxed || state.credits < cost;
      btn.onclick = () => onBuy(def);
      row.append(name, desc, btn);
      list.appendChild(row);
    }
    $("upgrade-screen").classList.remove("hidden");
    $("upgrade-close").onclick = onClose;
  }

  hideUpgrades() { $("upgrade-screen").classList.add("hidden"); }

  // ---- mission board (side panel, J toggles it) ----
  showMissions(state, missions) {
    const list = $("mission-list");
    list.innerHTML = "";
    for (const m of missions) {
      const done = !!state.missionsDone[m.id];
      const row = document.createElement("div");
      row.className = "mi" + (done ? " done" : "");
      const mark = document.createElement("b");
      mark.textContent = done ? "✓" : "○";
      const name = document.createElement("span");
      name.textContent = m.name + " — " + m.desc + "  +" + m.reward + " cr";
      row.append(mark, name);
      list.appendChild(row);
    }
    $("mission-count").textContent = Object.keys(state.missionsDone).length + " / " + missions.length + " done";
    $("mission-panel").classList.remove("hidden");
  }

  hideMissions() { $("mission-panel").classList.add("hidden"); }

  missionsVisible() { return !$("mission-panel").classList.contains("hidden"); }

  // ---- trading (inside the outfitter) ----
  showTrade(state, onSell) {
    $("trade-prices").textContent = "This relay pays " + state.tradePrice("ore").toFixed(1) +
      " cr / ore · " + state.tradePrice("data").toFixed(1) +
      " cr / data. Prices rise in deeper sectors; the Cargo Hold raises them further.";
    const list = $("trade-list");
    list.innerHTML = "";
    const rows = [
      { label: "Sell 10 ore", ok: state.ore >= 10, run: () => onSell("ore", 10) },
      { label: "Sell all ore (" + state.ore + ")", ok: state.ore > 0, run: () => onSell("ore", state.ore) },
      { label: "Sell 10 data", ok: state.data >= 10, run: () => onSell("data", 10) },
      { label: "Sell all data (" + state.data + ")", ok: state.data > 0, run: () => onSell("data", state.data) },
    ];
    for (const r of rows) {
      const row = document.createElement("div");
      row.className = "tr";
      const name = document.createElement("span");
      name.textContent = r.label;
      const btn = document.createElement("button");
      btn.textContent = "SELL";
      btn.disabled = !r.ok;
      btn.onclick = () => { r.run(); };
      row.append(name, btn);
      list.appendChild(row);
    }
  }

  // ---- derelict encounter (a choice, not a cutscene) ----
  showEncounter(enc, onBoard, onLeave) {
    $("enc-title").textContent = enc.title;
    $("enc-body").textContent = enc.body;
    const board = $("enc-board");
    board.textContent = enc.board.label;
    board.onclick = () => { this.hideEncounter(); onBoard(); };
    const leave = $("enc-leave");
    leave.textContent = enc.leave.label;
    leave.onclick = () => { this.hideEncounter(); onLeave(); };
    $("encounter-screen").classList.remove("hidden");
  }

  hideEncounter() { $("encounter-screen").classList.add("hidden"); }

  showEnd(won, title, body, statsHtml, onAgain) {
    $("end-title").textContent = title;
    $("end-body").textContent = body;
    $("end-stats").innerHTML = statsHtml;
    $("end-screen").classList.remove("hidden");
    $("again-btn").onclick = onAgain;
  }

  hideEnd() { $("end-screen").classList.add("hidden"); }
  showPause() { $("pause-screen").classList.remove("hidden"); }
  hidePause() { $("pause-screen").classList.add("hidden"); }
  showTitle() { $("title-screen").classList.remove("hidden"); }
  hideTitle() { $("title-screen").classList.add("hidden"); }
}
