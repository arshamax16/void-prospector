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

  updateTarget(site, dist, canScan, canSurvey, onFly, onScan, onSurvey) {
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
    if (site.surveyed) {
      $("t-info").innerHTML = "✓ <b>Surveyed.</b> " + site.flavour;
    } else if (site.scanned) {
      $("t-info").innerHTML = "Scanned: <b>+" + site.ore + " ore · +" + site.data +
        " data · +" + site.credits + " cr</b> on survey. " + site.flavour;
    } else {
      $("t-info").textContent = "Unscanned. Fly within scanner range and press E.";
    }
    actions.innerHTML = "";
    if (site.kind !== "relay") {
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
      survey.textContent = "SURVEY (F)";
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

  drawRadar(shipPos, heading, sites, stormPos, flareActive) {
    const cv = $("radar");
    const ctx = cv.getContext("2d");
    const R = 1500; // sector radius maps to the 180px disc
    const cx = 90, cy = 90, scale = 86 / R;
    ctx.clearRect(0, 0, 180, 180);
    // Rings.
    ctx.strokeStyle = "rgba(90,130,200,0.35)";
    ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 43, 0, Math.PI * 2); ctx.stroke();
    // Sun.
    ctx.fillStyle = flareActive ? "#ff5a3c" : "#ffb347";
    ctx.beginPath(); ctx.arc(cx - 900 * scale, cy - 700 * scale, 4, 0, Math.PI * 2); ctx.fill();
    // Storm.
    ctx.fillStyle = "rgba(150,90,255,0.9)";
    ctx.beginPath(); ctx.arc(cx + stormPos.x * scale, cy + stormPos.z * scale, 7, 0, Math.PI * 2); ctx.fill();
    // Sites.
    for (const s of sites) {
      ctx.fillStyle = s.surveyed ? "#37d67a" : (s.scanned ? "#ffd27a" : "#dfe8ff");
      ctx.beginPath();
      ctx.arc(cx + s.x * scale, cy + s.z * scale, s.kind === "relay" ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ship wedge.
    ctx.save();
    ctx.translate(cx + shipPos.x * scale, cy + shipPos.z * scale);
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
