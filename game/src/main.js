// Emberwake Relief — relief seaplane courier over the Kalawea ash islands.
// Chase view, storm gates, cargo drops, crosswind strip landings, refits, feats.
// Offline, keyboard + mouse, deterministic per-sortie seed, localStorage save.
import { ISLANDS, SORTIES, REFIT_PARTS, REFIT_COST, FEATS, mulberry32 } from "./data.js";

const W = 1280, H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const backdrop = new Image(); backdrop.src = "./assets/kalawea-dusk.jpg";
const planeImg = new Image(); planeImg.src = "./assets/emberwake-plane.webp";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- save ----------
const SAVE_KEY = "emberwake-relief-v1";
function freshSave() {
  return { unlocked: 1, salvage: 140, medals: {}, best: {}, feats: [],
    refits: { engine: 0, floats: 0, tank: 0, hull: 0, gyro: 0, pod: 0 } };
}
let save = freshSave();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.refits) save = Object.assign(freshSave(), s); } catch (e) { /* fresh */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* offline ok */ } }
function awardFeat(i, events) {
  if (!save.feats.includes(i)) { save.feats.push(i); if (events) events.push("FEAT: " + FEATS[i]); persist(); }
}

// ---------- game state ----------
const G = { screen: "hangar", sel: 0, tab: "sorties", flight: null, debrief: null,
  t: 0, buttons: [], msg: "", msgT: 0, muted: false, paused: false, mouse: { x: W / 2, y: H / 2, down: false } };
const keys = {};
let audio = null;

function refitBonus() {
  const r = save.refits;
  return { thrust: 1 + r.engine * 0.16, topSpeed: 118 + r.engine * 14,
    landSoft: 1 + r.floats * 0.45, fuelMax: 100 + r.tank * 28,
    stormResist: 1 - r.hull * 0.3, gyro: 1 - r.gyro * 0.28, dropWide: 1 + r.pod * 0.5 };
}

// ---------- flight setup ----------
function startSortie(idx, seedOverride) {
  const sortie = SORTIES[idx];
  const rng = mulberry32(seedOverride != null ? seedOverride : 1000 + sortie.id * 7919);
  const bonus = refitBonus();
  const gates = [0, 1, 2].map((i) => ({
    z: 1150 + i * 850 + rng() * 160, x: (rng() * 2 - 1) * 0.55,
    alt: 180 + rng() * 260, hit: null }));
  G.flight = {
    sortie, idx, phase: "takeoff", z: 0, x: 0, alt: 0, speed: 0, throttle: 0.55,
    heading: 40 + sortie.id * 23, roll: 0, pitch: 0, vy: 0,
    fuel: bonus.fuelMax, fuelMax: bonus.fuelMax, hull: 100,
    gates, gateIdx: 0, cargo: true, dropScore: 0, dropDone: false,
    dropZ: 3850, dropX: (rng() * 2 - 1) * 0.4, stripZ: 4700, stripX: (rng() * 2 - 1) * 0.3,
    wind: sortie.wind, gust: 0, score: 0, time: 0, events: [], choice: null,
    frontZ: 2100, diverted: false, pushed: false, landed: null, rngState: rng,
    islands: Array.from({ length: 26 }, (_, i) => ({ z: 300 + i * 190 + rng() * 90,
      x: (rng() * 2 - 1) * 2.4, w: 0.7 + rng() * 1.5, volcano: rng() < 0.18, seed: rng() })),
  };
  G.screen = "flight"; G.paused = false;
  say("Sortie " + sortie.id + ": " + sortie.title + " — carry " + sortie.cargo + " to " + ISLANDS[sortie.to].name);
  awardFeat(0, G.flight.events);
}
function say(m) { G.msg = m; G.msgT = 4.5; if (statusEl) statusEl.textContent = m; }

// ---------- flight update (deterministic step; input = {roll,pitch,throttle,drop,choice}) ----------
function stepFlight(f, dt, input) {
  if (f.phase === "done" || f.phase === "crashed") return;
  const bonus = refitBonus();
  f.time += dt;
  f.throttle = clamp(f.throttle + (input.throttle || 0) * dt * 0.7, 0, 1);
  const targetSpeed = f.throttle * bonus.topSpeed * bonus.thrust;
  f.speed = lerp(f.speed, targetSpeed, dt * 0.55);
  f.z += f.speed * dt * 2.6;
  f.fuel = Math.max(0, f.fuel - dt * (0.55 + f.throttle * 1.15) * (f.diverted ? 1.25 : 1));
  if (f.fuel <= 0) { f.throttle = 0; }

  // crosswind + gusts (stronger inside the ash front)
  const inFront = f.z > f.frontZ - 500 && f.z < f.frontZ + 900 && f.sortie.weather >= 2 && !f.diverted;
  f.gust = Math.sin(f.time * 1.7 + f.sortie.id) * f.wind * (inFront ? 1.5 : 0.55);
  const windPush = (f.wind * 0.35 + f.gust * 0.5) * 0.00085 * bonus.gyro;

  f.roll = lerp(f.roll, clamp(input.roll || 0, -1, 1), dt * 5);
  f.pitch = lerp(f.pitch, clamp(input.pitch || 0, -1, 1), dt * 5);
  if (f.phase !== "takeoff" || f.alt > 0) {
    f.x = clamp(f.x + (f.roll * 0.85 + windPush * 60) * dt * clamp(f.speed / 80, 0, 1.3), -1.25, 1.25);
    f.heading = (f.heading + f.roll * 14 * dt + 360) % 360;
  }
  const lift = clamp((f.speed - 52) / 40, 0, 1);
  if (f.phase === "takeoff") {
    if (f.speed > 62 && f.pitch > 0.25) { f.alt += (f.pitch * 46 + 12) * dt; }
    if (f.alt > 26) { f.phase = "gates"; f.events.push("Airborne over " + ISLANDS[f.sortie.from].strip); }
    if (f.z > 900 && f.alt <= 1) { crash(f, "Ran out of strip before lifting off"); return; }
  } else {
    f.vy = f.pitch * 78 * lift - (lift < 0.25 ? 34 : 0);
    f.alt = clamp(f.alt + f.vy * dt, 0, 720);
    if (f.alt <= 0 && f.phase !== "landing") { crash(f, "Ditched in the reef water"); return; }
  }

  // ash-front choice: push through (score, damage risk) or divert (fuel, safe)
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 650 && f.phase === "gates") {
    if (input.choice === "push") { f.choice = "push"; f.pushed = true; f.score += 350; f.events.push("PUSHED through the ash front +350"); awardFeat(17, f.events); }
    else if (input.choice === "divert") { f.choice = "divert"; f.diverted = true; f.events.push("Diverted around the front — burning extra fuel"); awardFeat(16, f.events); }
  }
  if (inFront && f.choice === "push") {
    f.hull -= dt * 2.6 * bonus.stormResist * f.sortie.weather;
    f.x = clamp(f.x + Math.sin(f.time * 6.3) * dt * 0.22 * bonus.gyro, -1.25, 1.25);
    if (f.hull <= 0) { crash(f, "Ash front tore the hull apart"); return; }
  }

  // storm gates
  const gate = f.gates[f.gateIdx];
  if (gate && f.z >= gate.z) {
    const dx = Math.abs(f.x - gate.x), da = Math.abs(f.alt - gate.alt);
    if (dx < 0.36 && da < 85) {
      const centre = 1 - clamp((dx / 0.36 + da / 85) / 2, 0, 1);
      const pts = Math.round(420 + centre * 480);
      gate.hit = true; f.score += pts;
      f.events.push("Gate " + (f.gateIdx + 1) + "/3 threaded +" + pts);
      awardFeat(1, f.events); chime(660 + centre * 440);
    } else {
      gate.hit = false; f.events.push("Gate " + (f.gateIdx + 1) + "/3 missed");
      if (dx < 0.55 && da < 130) { f.hull -= 7 * bonus.stormResist; f.events.push("Clipped the gate ring — hull -7"); }
    }
    f.gateIdx++;
    if (f.gateIdx >= 3) { f.phase = "drop"; if (f.gates.every((g) => g.hit)) { awardFeat(2, f.events); awardFeat(15, f.events); } }
  }

  // cargo drop
  if (f.phase === "drop" && f.cargo && input.drop) {
    f.cargo = false; f.dropDone = true;
    const dzErr = Math.abs(f.z + f.alt * 1.15 - f.dropZ); // crate drifts forward as it falls
    const dxErr = Math.abs(f.x - f.dropX);
    const wide = bonus.dropWide;
    const acc = clamp(1 - (dzErr / (420 * wide) + dxErr / (0.5 * wide)) / 2, 0, 1);
    f.dropScore = Math.round(acc * 900);
    f.score += f.dropScore;
    f.events.push("Cargo away — drop accuracy " + Math.round(acc * 100) + "% +" + f.dropScore);
    if (acc > 0.9) awardFeat(3, f.events);
    f.phase = "landing"; chime(520);
  }
  if (f.phase === "drop" && f.z > f.dropZ + 700) {
    f.phase = "landing"; f.events.push("Drop zone passed with cargo still aboard");
  }

  // landing on the destination strip
  if (f.z >= f.stripZ) {
    const dx = Math.abs(f.x - f.stripX);
    const gentle = clamp(1 - Math.abs(f.vy) / 70, 0, 1);
    if (f.alt < 46 && dx < 0.34 && f.speed < 96) {
      const pts = Math.round(500 + gentle * 500 + (1 - dx / 0.34) * 300);
      f.score += pts; f.landed = { pts, gentle, dx };
      f.events.push("Touchdown at " + ISLANDS[f.sortie.to].strip + " +" + pts);
      if (gentle > 0.85) awardFeat(4, f.events);
      if (f.wind >= 15) awardFeat(5, f.events);
      finishSortie(f, true);
    } else if (f.z > f.stripZ + 650) {
      crash(f, f.alt >= 46 ? "Overshot " + ISLANDS[f.sortie.to].strip : "Came in too hot / off the strip");
    }
  }
}
function crash(f, why) {
  f.phase = "crashed"; f.events.push(why);
  finishSortie(f, false, why);
}
function finishSortie(f, ok, why) {
  if (f.phase !== "crashed") f.phase = "done";
  let medal = null, salvageGain = 0;
  if (ok) {
    f.score += Math.round(f.hull * 6 + f.fuel * 4);
    medal = f.score >= 3900 ? "GOLD" : f.score >= 2700 ? "SILVER" : f.score >= 1600 ? "BRONZE" : "DELIVERED";
    salvageGain = Math.round(f.sortie.reward * (medal === "GOLD" ? 1.6 : medal === "SILVER" ? 1.25 : 1));
    save.salvage += salvageGain;
    const prev = save.medals[f.sortie.id];
    const rank = { DELIVERED: 1, BRONZE: 2, SILVER: 3, GOLD: 4 };
    if (!prev || rank[medal] > rank[prev]) save.medals[f.sortie.id] = medal;
    save.best[f.sortie.id] = Math.max(save.best[f.sortie.id] || 0, f.score);
    save.unlocked = Math.max(save.unlocked, Math.min(12, f.sortie.id + 1));
    if (f.hull >= 90) awardFeat(6, f.events);
    if (f.fuel / f.fuelMax < 0.18) awardFeat(7, f.events);
    if (Object.keys(save.medals).length >= 6) awardFeat(8, f.events);
    if (Object.keys(save.medals).length >= 12) awardFeat(9, f.events);
    if (medal === "GOLD") { awardFeat(13, f.events); if (Object.values(save.medals).filter((m) => m === "GOLD").length >= 3) awardFeat(14, f.events); }
    if (f.score >= 5000) awardFeat(21, f.events);
    if (f.sortie.to === 7) awardFeat(18, f.events);
    if (f.sortie.to === 8) awardFeat(19, f.events);
    if (f.sortie.id === 12) awardFeat(23, f.events);
    awardFeat(22, f.events);
  }
  if (save.salvage >= 1000) awardFeat(20, f.events);
  persist();
  G.debrief = { f, ok, why: why || "", medal, salvageGain };
  setTimeout(() => { if (G.screen === "flight") G.screen = "debrief"; }, ok ? 900 : 1400);
}

// autopilot used by the probe bot and staged screenshots (same stepFlight path)
function autopilotInput(f) {
  const input = { roll: 0, pitch: 0, throttle: 0, drop: false, choice: null };
  let tx = 0, talt = 300, tspd = 0.82;
  if (f.phase === "takeoff") { tspd = 1; talt = 200; input.pitch = f.speed > 64 ? 0.8 : 0; }
  else if (f.phase === "gates" && f.gates[f.gateIdx]) { const g = f.gates[f.gateIdx]; tx = g.x; talt = g.alt; }
  else if (f.phase === "drop") { tx = f.dropX; talt = 240; if (f.z + f.alt * 1.15 >= f.dropZ - 6) input.drop = true; }
  else if (f.phase === "landing") {
    tx = f.stripX; tspd = 0.52;
    const dzLeft = Math.max(0, f.stripZ - f.z);
    talt = clamp(dzLeft * 0.055, 8, 300);
  }
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 640) input.choice = f.sortie.id % 2 ? "push" : "divert";
  input.roll = clamp((tx - f.x) * 2.4 - f.wind * 0.021, -1, 1); // feedforward vs crosswind
  if (f.phase !== "takeoff") input.pitch = clamp((talt - f.alt) / 90, -1, 1);
  input.throttle = clamp((tspd - f.throttle) * 3, -1, 1);
  return input;
}
function runBot(idx, maxSteps) {
  startSortie(idx);
  const f = G.flight; let steps = 0;
  while (f.phase !== "done" && f.phase !== "crashed" && steps < (maxSteps || 9000)) {
    stepFlight(f, 1 / 30, autopilotInput(f)); steps++;
  }
  return { phase: f.phase, score: f.score, hull: Math.round(f.hull), fuel: Math.round(f.fuel),
    gates: f.gates.map((g) => g.hit), dropScore: f.dropScore, landed: !!f.landed, steps, events: f.events.slice() };
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function panel(x, y, w, h, fill) {
  rr(x, y, w, h, 14); ctx.fillStyle = fill || "rgba(16,14,28,0.82)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.55)"; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + " " + size + "px 'Trebuchet MS', Verdana, sans-serif";
  ctx.textAlign = align || "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillText(str, x + 1.5, y + 1.5);
  ctx.fillStyle = color || "#ffe9c4"; ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, action, opts) {
  const o = opts || {};
  rr(x, y, w, h, 10);
  ctx.fillStyle = o.active ? "rgba(255,150,50,0.92)" : o.disabled ? "rgba(60,58,74,0.85)" : "rgba(38,32,58,0.9)";
  ctx.fill(); ctx.strokeStyle = o.active ? "#ffd9a0" : "rgba(255,196,96,0.5)"; ctx.lineWidth = 1.5; ctx.stroke();
  text(label, x + w / 2, y + h / 2, o.size || 17, o.disabled ? "#8d8aa3" : o.active ? "#2a1400" : "#ffe9c4", "center", 800);
  if (!o.disabled) G.buttons.push({ x, y, w, h, action });
}
function drawBackdrop(parallax, darken) {
  if (backdrop.complete && backdrop.naturalWidth) {
    const scale = Math.max(W / backdrop.naturalWidth, H / backdrop.naturalHeight) * 1.06;
    const dw = backdrop.naturalWidth * scale, dh = backdrop.naturalHeight * scale;
    ctx.drawImage(backdrop, (W - dw) / 2 - (parallax || 0), (H - dh) / 2, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#2b1b4d"); g.addColorStop(0.55, "#8a3b2e"); g.addColorStop(1, "#123a44");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (darken) { ctx.fillStyle = "rgba(20,10,34," + darken + ")"; ctx.fillRect(0, 0, W, H); }
}
function drawPlane(cx, cy, wdt, roll, bob) {
  if (!planeImg.complete || !planeImg.naturalWidth) return;
  const hgt = wdt * planeImg.naturalHeight / planeImg.naturalWidth;
  ctx.save(); ctx.translate(cx, cy + (bob || 0)); ctx.rotate((roll || 0) * 0.42);
  ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 18;
  ctx.drawImage(planeImg, -wdt / 2, -hgt / 2, wdt, hgt);
  ctx.restore();
}

// ---------- flight render ----------
function project(f, ox, oalt, dz) {
  const s = 300 / (dz + 300);
  return { x: W / 2 + (ox - f.x) * 560 * s, y: 318 + (f.alt - oalt) * 1.35 * s + (1 - s) * 300, s };
}
function projectAir(f, ox, oalt, dz) { // gates float ahead of the nose, not on the water
  const s = 300 / (dz + 300);
  return { x: W / 2 + (ox - f.x) * 560 * s, y: 336 + (f.alt - oalt) * 1.15 * s, s };
}
function drawFlight() {
  const f = G.flight;
  const inFront = f.z > f.frontZ - 500 && f.z < f.frontZ + 900 && f.sortie.weather >= 2 && !f.diverted;
  drawBackdrop(f.x * 34 + f.roll * 12, inFront ? 0.34 : f.sortie.weather * 0.05);
  // ocean: layered dusk water, sun-glitter path, foam flecks (no grid)
  const og = ctx.createLinearGradient(0, 400, 0, H);
  og.addColorStop(0, "rgba(64,52,96,0.18)"); og.addColorStop(0.35, "rgba(20,70,86,0.55)"); og.addColorStop(1, "rgba(6,30,50,0.94)");
  ctx.fillStyle = og; ctx.fillRect(0, 400, W, H - 400);
  const sunX = W * 0.5 - f.x * 60;
  const sg = ctx.createLinearGradient(sunX - 190, 0, sunX + 190, 0);
  sg.addColorStop(0, "rgba(255,150,70,0)"); sg.addColorStop(0.5, "rgba(255,166,88,0.30)"); sg.addColorStop(1, "rgba(255,150,70,0)");
  ctx.fillStyle = sg; ctx.beginPath();
  ctx.moveTo(sunX - 46, 408); ctx.lineTo(sunX + 46, 408); ctx.lineTo(sunX + 250, H); ctx.lineTo(sunX - 250, H); ctx.closePath(); ctx.fill();
  const wrng = mulberry32(777);
  for (let i = 0; i < 260; i++) {
    const zz = ((wrng() * 2200 - (f.z % 2200)) + 2200) % 2200;
    const sc = 300 / (zz + 300), y = 412 + (1 - sc) * 320;
    const x = wrng() * W, len = (14 + wrng() * 60) * sc + 3;
    const warm = Math.abs(x - sunX) < 190 * (1 - sc) + 40;
    ctx.strokeStyle = warm ? "rgba(255,196,120," + (0.16 + sc * 0.4) + ")" : "rgba(150,225,220," + (0.05 + sc * 0.22) + ")";
    ctx.lineWidth = Math.max(1, 3.2 * sc);
    ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.quadraticCurveTo(x, y - 3 * sc, x + len / 2, y); ctx.stroke();
  }
  // islands (far to near)
  const sorted = f.islands.filter((i) => i.z > f.z + 240 && i.z < f.z + 2600).sort((a, b) => b.z - a.z);
  for (const isl of sorted) {
    const p = project(f, isl.x, 0, isl.z - f.z);
    const wdt = 440 * isl.w * Math.min(p.s, 0.72), hgt = wdt * (isl.volcano ? 0.42 : 0.20);
    if (p.x < -wdt || p.x > W + wdt) continue;
    ctx.beginPath();
    ctx.moveTo(p.x - wdt / 2, p.y);
    ctx.quadraticCurveTo(p.x - wdt * 0.22, p.y - hgt, p.x, p.y - hgt * (isl.volcano ? 1.25 : 0.9));
    ctx.quadraticCurveTo(p.x + wdt * 0.24, p.y - hgt * 0.8, p.x + wdt / 2, p.y);
    ctx.closePath();
    const ig = ctx.createLinearGradient(0, p.y - hgt, 0, p.y);
    ig.addColorStop(0, isl.volcano ? "#6b5560" : "#4d7d52"); ig.addColorStop(0.55, isl.volcano ? "#4a3a44" : "#2f5c40"); ig.addColorStop(1, "#17352e");
    ctx.fillStyle = ig; ctx.fill();
    // foam shoreline
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, wdt * 0.54, Math.max(3, wdt * 0.045), 0, 0, 7);
    ctx.strokeStyle = "rgba(220,255,245,0.55)"; ctx.lineWidth = Math.max(1, 4 * p.s); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 4, wdt * 0.47, Math.max(2, wdt * 0.032), 0, 0, 7);
    ctx.strokeStyle = "rgba(255,220,170,0.35)"; ctx.stroke();
    // canopy / rock texture seeded per island
    const trng = mulberry32(Math.floor(isl.seed * 1e6) + 11);
    const dots = Math.floor(26 * p.s) + 4;
    for (let k = 0; k < dots; k++) {
      const dx = (trng() * 2 - 1) * wdt * 0.4;
      const dy = -hgt * (0.18 + trng() * 0.62) * (1 - Math.abs(dx) / (wdt * 0.55));
      ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy, Math.max(1, (3 + trng() * 7) * p.s), 0, 7);
      ctx.fillStyle = isl.volcano ? "rgba(30,22,30,0.5)" : (trng() < 0.3 ? "rgba(140,210,120,0.55)" : "rgba(18,52,34,0.65)");
      ctx.fill();
    }
    // rim light on the sun side
    ctx.beginPath();
    ctx.moveTo(p.x - wdt / 2, p.y);
    ctx.quadraticCurveTo(p.x - wdt * 0.22, p.y - hgt, p.x, p.y - hgt * (isl.volcano ? 1.25 : 0.9));
    ctx.strokeStyle = "rgba(255,196,120,0.75)"; ctx.lineWidth = Math.max(1, 3.4 * p.s); ctx.stroke();
    if (isl.volcano && p.s > 0.14) { // ember seam + smoke
      ctx.strokeStyle = "rgba(255,120,40,0.95)"; ctx.lineWidth = Math.max(1.2, 4 * p.s);
      ctx.beginPath(); ctx.moveTo(p.x, p.y - hgt * 1.22); ctx.lineTo(p.x + wdt * 0.05, p.y - hgt * 0.4); ctx.stroke();
      ctx.fillStyle = "rgba(255,170,90,0.85)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y - hgt * 1.24, wdt * 0.045, wdt * 0.016, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(240,220,210,0.32)";
      for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(p.x + k * 16 * p.s, p.y - hgt * 1.32 - k * 18 * p.s, (11 + k * 8) * p.s, 0, 7); ctx.fill(); }
    }
  }
  // departure / destination strips
  drawStrip(f, 0, 0, ISLANDS[f.sortie.from].strip);
  drawStrip(f, f.stripX, f.stripZ, ISLANDS[f.sortie.to].strip);
  // drop zone
  if (!f.dropDone && f.dropZ > f.z - 80) {
    const p = project(f, f.dropX, 0, f.dropZ - f.z);
    const r = 190 * p.s + 8;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.34);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.strokeStyle = "#7dffb0"; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.strokeStyle = "rgba(125,255,176,0.6)"; ctx.stroke();
    ctx.restore();
    if (p.s > 0.2) text("DROP ZONE — " + f.sortie.cargo, p.x, p.y - r * 0.4 - 16, 17, "#b6ffd2", "center", 800);
  }
  // storm gates (far to near)
  for (let i = f.gates.length - 1; i >= 0; i--) {
    const g = f.gates[i]; if (g.z < f.z + 70) continue;
    const p = projectAir(f, g.x, g.alt, g.z - f.z);
    const r = 168 * p.s + 6, active = i === f.gateIdx;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
    ctx.strokeStyle = active ? "#ffc44d" : "rgba(255,196,77,0.45)"; ctx.lineWidth = Math.max(2, 13 * p.s); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.86, 0, 7);
    ctx.strokeStyle = active ? "rgba(255,240,200,0.95)" : "rgba(255,240,200,0.4)"; ctx.lineWidth = Math.max(1, 4 * p.s); ctx.stroke();
    for (let k = 0; k < 8; k++) { // ring lamps
      const a = k / 8 * Math.PI * 2 + f.time * (active ? 1.6 : 0.4);
      ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, Math.max(1.6, 7 * p.s), 0, 7);
      ctx.fillStyle = active && Math.sin(f.time * 6 + k) > 0 ? "#fff3c4" : "#ff9a3d"; ctx.fill();
    }
    if (p.s > 0.24) text("STORM GATE " + (i + 1) + "/3", p.x, p.y - r - 18, 18, "#ffd98a", "center", 800);
  }
  // ash front wall
  if (f.sortie.weather >= 2 && !f.diverted && f.frontZ + 900 > f.z) {
    const p = project(f, 0, 340, Math.max(30, f.frontZ - f.z));
    const alpha = clamp(0.62 - Math.abs(f.frontZ - f.z) / 2600, 0.12, 0.62);
    const fg = ctx.createLinearGradient(p.x - 520 * p.s, 0, p.x + 520 * p.s, 0);
    fg.addColorStop(0, "rgba(70,44,80,0)"); fg.addColorStop(0.5, "rgba(88,50,92," + alpha + ")"); fg.addColorStop(1, "rgba(70,44,80,0)");
    ctx.fillStyle = fg; ctx.fillRect(p.x - 560 * p.s, 40, 1120 * p.s, 520);
    if (p.s > 0.2) text("ASH FRONT", p.x - 330, 232, 22, "#ffb3d9", "center", 900);
  }
  // rain / ash streaks
  if (f.sortie.weather >= 1) {
    ctx.strokeStyle = inFront ? "rgba(255,190,150,0.5)" : "rgba(190,220,255,0.35)"; ctx.lineWidth = 1.6;
    const rng = mulberry32(42);
    ctx.beginPath();
    for (let i = 0; i < 90 * f.sortie.weather; i++) {
      const rx = (rng() * W + f.time * (260 + f.wind * 9)) % W;
      const ry = (rng() * H + f.time * 620) % H;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 9 - f.wind * 0.5, ry + 22);
    }
    ctx.stroke();
  }
  // foreground island shoulders with canopy + shore lights (depth layer)
  for (const side of [-1, 1]) {
    const bx = side < 0 ? -60 - f.x * 90 : W + 60 - f.x * 90;
    ctx.beginPath();
    ctx.moveTo(bx - side * 430, H + 10);
    ctx.quadraticCurveTo(bx - side * 310, H - 205, bx - side * 130, H - 150);
    ctx.quadraticCurveTo(bx - side * 30, H - 118, bx, H + 10);
    ctx.closePath();
    const fg2 = ctx.createLinearGradient(0, H - 170, 0, H);
    fg2.addColorStop(0, "#2c5240"); fg2.addColorStop(1, "#10241f");
    ctx.fillStyle = fg2; ctx.fill();
    ctx.strokeStyle = "rgba(255,196,120,0.65)"; ctx.lineWidth = 2.5; ctx.stroke();
    const frng = mulberry32(side < 0 ? 31 : 97);
    for (let k = 0; k < 46; k++) {
      const t = frng(), fx = bx - side * (30 + t * 360), fy = H - 30 - frng() * 150 * (1 - t * 0.5);
      ctx.beginPath(); ctx.arc(fx, fy, 5 + frng() * 13, 0, 7);
      ctx.fillStyle = frng() < 0.25 ? "rgba(120,200,110,0.5)" : "rgba(10,40,28,0.7)"; ctx.fill();
    }
    for (let k = 0; k < 7; k++) { // village / strip lights
      const lx = bx - side * (60 + k * 52), ly = H - 44 - Math.sin(k * 1.7) * 16;
      ctx.beginPath(); ctx.arc(lx, ly, 3.4, 0, 7);
      ctx.fillStyle = Math.sin(G.t * 4 + k + side) > 0 ? "#ffe9a8" : "#ffb84d"; ctx.fill();
    }
  }
  // hero plane
  drawPlane(W / 2 + f.roll * 34, 486 - f.pitch * 26, 660, f.roll, Math.sin(f.time * 2.2) * 5);
  drawFlightHud(f, inFront);
}
function drawStrip(f, sx, sz, label) {
  const dz = sz - f.z; if (dz < -700 || dz > 2800) return;
  const near = project(f, sx, 0, Math.max(0, dz));
  const far = project(f, sx, 0, Math.max(0, dz) + 620);
  const nw = 250 * near.s + 6, fw = 250 * far.s + 3;
  ctx.beginPath();
  ctx.moveTo(near.x - nw, near.y + 26 * near.s); ctx.lineTo(far.x - fw, far.y);
  ctx.lineTo(far.x + fw, far.y); ctx.lineTo(near.x + nw, near.y + 26 * near.s); ctx.closePath();
  ctx.fillStyle = "#3c3a44"; ctx.fill();
  ctx.strokeStyle = "rgba(255,220,150,0.8)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = "#ffe9a8"; ctx.setLineDash([14, 12]); ctx.lineWidth = Math.max(1.5, 5 * near.s);
  ctx.beginPath(); ctx.moveTo(near.x, near.y + 20 * near.s); ctx.lineTo(far.x, far.y); ctx.stroke(); ctx.setLineDash([]);
  for (let i = 0; i < 5; i++) { // strip edge lamps
    const t = i / 4, lx = lerp(near.x - nw, far.x - fw, t), rx2 = lerp(near.x + nw, far.x + fw, t), ly = lerp(near.y + 22 * near.s, far.y, t);
    ctx.fillStyle = Math.sin(G.t * 5 + i) > 0 ? "#fff3c4" : "#ffb84d";
    ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.6, 5 * near.s), 0, 7); ctx.arc(rx2, ly, Math.max(1.6, 5 * near.s), 0, 7); ctx.fill();
  }
  if (near.s > 0.22) text(label.toUpperCase(), near.x, near.y - 30 * near.s - 8, 17, "#ffe9c4", "center", 800);
}
function gauge(x, y, label, value, unit, frac, color) {
  panel(x, y, 196, 74);
  text(label, x + 16, y + 20, 14, "#c9b8ff", "left", 800);
  text(value, x + 16, y + 48, 32, "#ffffff", "left", 900);
  text(unit, x + 118, y + 52, 15, "#ffd98a", "left", 800);
  rr(x + 132, y + 14, 48, 8, 4); ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fill();
  rr(x + 132, y + 14, 48 * clamp(frac, 0, 1), 8, 4); ctx.fillStyle = color; ctx.fill();
}
function drawFlightHud(f, inFront) {
  // slim objective bar, top centre only
  panel(330, 14, 620, 54);
  const obj = f.phase === "takeoff" ? "TAKE OFF — W throttle, ↑ climb past 62 kt"
    : f.phase === "gates" ? "Thread storm gate " + Math.min(3, f.gateIdx + 1) + "/3 — " + f.sortie.cargo + " for " + ISLANDS[f.sortie.to].name
    : f.phase === "drop" ? "SPACE to drop " + f.sortie.cargo + " on the green zone"
    : f.phase === "landing" ? "Land at " + ISLANDS[f.sortie.to].strip + " — slow, low, centred in crosswind"
    : f.phase === "crashed" ? "Sortie lost" : "Delivered!";
  text("SORTIE " + f.sortie.id + "/12 · " + f.sortie.title.toUpperCase(), W / 2, 31, 14, "#c9b8ff", "center", 800);
  text(obj, W / 2, 53, 18, "#ffffff", "center", 800);
  // bottom instrument strip: six big readouts, readable at 300px
  panel(24, H - 86, W - 48, 72, "rgba(12,10,24,0.88)");
  const cells = [
    ["ALT", Math.round(f.alt * 3) + " ft", "#7dd7ff"],
    ["SPEED", Math.round(f.speed) + " kt", "#ffc44d"],
    ["HDG", String(Math.round(f.heading)).padStart(3, "0") + "°", "#b6ffd2"],
    ["FUEL", Math.round(f.fuel) + " gal", f.fuel / f.fuelMax < 0.2 ? "#ff6b5e" : "#7dffb0"],
    ["HULL", Math.max(0, Math.round(f.hull)) + "%", f.hull < 35 ? "#ff6b5e" : "#ffb84d"],
    ["WIND", Math.round(f.wind + f.gust * 0.4) + " kt →", "#ffb3d9"],
    ["SCORE", String(f.score), "#ffd98a"],
  ];
  cells.forEach((c, i) => {
    const cx = 24 + (W - 48) * (i + 0.5) / cells.length;
    text(c[0], cx, H - 68, 13, "#c9b8ff", "center", 800);
    text(c[1], cx, H - 40, 27, c[2], "center", 900);
    if (i > 0) { ctx.strokeStyle = "rgba(255,196,96,0.25)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(24 + (W - 48) * i / cells.length, H - 78); ctx.lineTo(24 + (W - 48) * i / cells.length, H - 22); ctx.stroke(); }
  });
  // route progress rail just above the strip
  const prog = clamp(f.z / f.stripZ, 0, 1);
  rr(120, H - 104, W - 240, 9, 4); ctx.fillStyle = "rgba(10,10,22,0.75)"; ctx.fill();
  rr(120, H - 104, (W - 240) * prog, 9, 4); ctx.fillStyle = "#ffc44d"; ctx.fill();
  const marks = f.gates.map((g) => ({ z: g.z, c: g.hit === true ? "#7dffb0" : g.hit === false ? "#ff6b5e" : "#ffc44d", t: "◎" }))
    .concat([{ z: f.dropZ, c: f.dropDone ? "#7dffb0" : "#7dd7ff", t: "▣" }, { z: f.stripZ, c: "#ffffff", t: "✈" }]);
  for (const m of marks) text(m.t, 120 + (W - 240) * clamp(m.z / f.stripZ, 0, 1), H - 100, 18, m.c, "center", 900);
  text(ISLANDS[f.sortie.from].name, 120, H - 122, 14, "#ffe9c4", "left", 800);
  text(ISLANDS[f.sortie.to].name, W - 120, H - 122, 14, "#ffe9c4", "right", 800);
  // ash-front choice: compact, bottom centre, never covering the hero/gate
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 650 && f.phase === "gates") {
    panel(415, H - 196, 450, 62, "rgba(52,18,54,0.92)");
    text("ASH FRONT — CHOOSE", W / 2, H - 182, 16, "#ffb3d9", "center", 900);
    button(432, H - 168, 196, 30, "1 · PUSH +350", () => { pendingChoice = "push"; }, { active: true, size: 16 });
    button(652, H - 168, 196, 30, "2 · DIVERT SAFE", () => { pendingChoice = "divert"; }, { size: 16 });
  }
  if (inFront && f.choice === "push") text("⚠ ASH FRONT — HULL TAKING DAMAGE", W / 2, 92, 20, "#ff9a8a", "center", 900);
  if (G.msgT > 0) { panel(340, 80, 600, 38); text(G.msg, W / 2, 99, 16, "#ffffff", "center", 800); }
  if (G.paused) { panel(490, 300, 300, 90); text("PAUSED — P to resume", W / 2, 345, 24, "#ffffff", "center", 900); }
}
let pendingChoice = null;

// ---------- hangar / debrief ----------
function drawHangar() {
  drawBackdrop(0, 0.18);
  text("EMBERWAKE RELIEF", 44, 52, 52, "#ffffff", "left", 900);
  text("12 sorties · 36 storm gates · 9 island strips · 18 refits · 24 feats — medicine over the Kalawea ash islands", 46, 92, 19, "#ffd98a", "left", 800);
  const chips = [["12", "SORTIES"], ["36", "GATES"], ["9", "STRIPS"], ["18", "REFITS"], ["24", "FEATS"]];
  chips.forEach((c, i) => {
    const cx = 44 + i * 168;
    panel(cx, 108, 156, 58, "rgba(20,16,38,0.88)");
    text(c[0], cx + 12, 137, 34, "#ffc44d", "left", 900);
    text(c[1], cx + 152, 137, 13.5, "#ffffff", "right", 900);
  });
  panel(1040, 26, 216, 66);
  text("SALVAGE  ⚙ " + save.salvage, 1148, 50, 22, "#ffd98a", "center", 900);
  text("Feats " + save.feats.length + "/24 · Medals " + Object.keys(save.medals).length + "/12", 1148, 76, 15, "#c9b8ff", "center", 700);
  // tabs
  button(44, 176, 190, 44, "✈ SORTIES 12", () => { G.tab = "sorties"; }, { active: G.tab === "sorties" });
  button(246, 176, 190, 44, "⚙ REFITS 18", () => { G.tab = "refits"; }, { active: G.tab === "refits" });
  button(448, 176, 190, 44, "★ FEATS 24", () => { G.tab = "feats"; }, { active: G.tab === "feats" });
  if (G.tab === "sorties") drawSortieBoard();
  else if (G.tab === "refits") drawRefits();
  else drawFeats();
  drawRouteMap(690, 176, 546, 210);
  drawPlane(963, 478, 540, Math.sin(G.t * 0.7) * 0.05, Math.sin(G.t * 1.8) * 4);
  const s = SORTIES[G.sel];
  panel(690, 574, 546, 74);
  text("NEXT: " + s.title + " — " + s.cargo, 714, 596, 19, "#ffffff", "left", 900);
  text(ISLANDS[s.from].name + " → " + ISLANDS[s.to].name + " · " + ["calm", "squalls", "ash front", "severe front"][s.weather] +
    " · wind " + s.wind + "kt · ⚙" + s.reward, 714, 624, 16, "#ffd98a", "left", 700);
  button(44, 646, 594, 56, "▶  LAUNCH SORTIE " + s.id + "  (Enter)", () => startSortie(G.sel), { active: true, size: 23 });
  text("←→ roll · ↑↓ pitch · W/S throttle · SPACE drop · 1/2 choice · P pause · M mute", 690, 676, 14.5, "#e8dcff", "left", 700);
}
function drawSortieBoard() {
  panel(44, 232, 594, 400);
  SORTIES.forEach((s, i) => {
    const y = 250 + i * 31, locked = s.id > save.unlocked, medal = save.medals[s.id];
    if (i === G.sel) { rr(58, y - 15, 566, 32, 8); ctx.fillStyle = "rgba(255,150,50,0.30)"; ctx.fill(); }
    text((locked ? "🔒 " : "") + s.id + ". " + s.title, 72, y, 18, locked ? "#8d8aa3" : "#ffffff", "left", 800);
    text(s.cargo, 330, y, 15, locked ? "#6d6a83" : "#ffd98a", "left", 700);
    text(medal ? (medal === "GOLD" ? "🥇" : medal === "SILVER" ? "🥈" : medal === "BRONZE" ? "🥉" : "✓") + " " + (save.best[s.id] || "") : "⚙" + s.reward,
      612, y, 16, "#ffe9c4", "right", 800);
    if (!locked) G.buttons.push({ x: 58, y: y - 16, w: 566, h: 33, action: () => { G.sel = i; } });
  });
}
function drawRefits() {
  panel(44, 232, 594, 400);
  text("REFIT THE EMBERWAKE — 6 parts × 3 tiers = 18 refits", 72, 258, 20, "#ffffff", "left", 900);
  REFIT_PARTS.forEach((p, i) => {
    const y = 300 + i * 56, tier = save.refits[p.key];
    text(p.icon, 84, y, 17, "#7dd7ff", "center", 900);
    text(p.name + " — " + p.tiers[tier], 122, y - 12, 18, "#ffffff", "left", 800);
    text(p.effect + " · tier " + (tier + 1) + "/3", 122, y + 13, 15, "#c9b8ff", "left", 700);
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(430 + k * 26, y, 9, 0, 7); ctx.fillStyle = k <= tier ? "#ffc44d" : "rgba(255,255,255,0.18)"; ctx.fill(); }
    if (tier < 2) {
      const cost = REFIT_COST[tier + 1];
      button(512, y - 20, 108, 40, "⚙ " + cost, () => buyRefit(p.key), { disabled: save.salvage < cost, size: 17 });
    } else text("MAX", 566, y, 17, "#7dffb0", "center", 900);
  });
}
function buyRefit(key) {
  const tier = save.refits[key]; if (tier >= 2) return;
  const cost = REFIT_COST[tier + 1]; if (save.salvage < cost) return;
  save.salvage -= cost; save.refits[key] = tier + 1;
  awardFeat(10); if (tier + 1 === 2) awardFeat(11);
  if (Object.values(save.refits).every((v) => v === 2)) awardFeat(12);
  persist(); chime(880);
}
function drawFeats() {
  panel(44, 232, 594, 400);
  text("FEATS " + save.feats.length + "/24", 72, 258, 20, "#ffffff", "left", 900);
  FEATS.forEach((name, i) => {
    const col = i < 12 ? 0 : 1, row = i % 12;
    const x = 72 + col * 296, y = 292 + row * 28, got = save.feats.includes(i);
    text((got ? "★ " : "☆ ") + name, x, y, 15, got ? "#ffd98a" : "#9d99b5", "left", 700);
  });
}
function drawRouteMap(x, y, w, h) {
  panel(x, y, w, h, "rgba(10,26,44,0.85)");
  text("KALAWEA ASH ISLANDS — 9 STRIPS", x + 20, y + 24, 16, "#7dd7ff", "left", 900);
  const s = SORTIES[G.sel];
  ctx.strokeStyle = "rgba(255,196,77,0.85)"; ctx.lineWidth = 2.5; ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(x + ISLANDS[s.from].x * w, y + 40 + ISLANDS[s.from].y * (h - 60));
  ctx.quadraticCurveTo(x + w / 2, y + 30, x + ISLANDS[s.to].x * w, y + 40 + ISLANDS[s.to].y * (h - 60));
  ctx.stroke(); ctx.setLineDash([]);
  ISLANDS.forEach((isl, i) => {
    const ix = x + isl.x * w, iy = y + 40 + isl.y * (h - 60), r = isl.r * w * 0.46;
    ctx.beginPath(); ctx.ellipse(ix, iy, r, r * 0.52, 0, 0, 7);
    ctx.fillStyle = i === s.from || i === s.to ? "#8a5a34" : "#2e5a44"; ctx.fill();
    ctx.strokeStyle = "rgba(255,220,150,0.75)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#ffe9a8"; ctx.fillRect(ix - r * 0.4, iy - 2, r * 0.8, 4);
    text(isl.name, ix, iy + r * 0.52 + 11, 11.5, "#ffffff", "center", 800);
  });
}
function drawDebrief() {
  const d = G.debrief; if (!d) { G.screen = "hangar"; return; }
  const f = d.f;
  drawBackdrop(0, 0.3);
  drawPlane(310, 452, 620, 0.04, Math.sin(G.t * 1.8) * 4);
  panel(600, 70, 610, 520);
  if (d.ok) { ctx.beginPath(); ctx.arc(150, 150, 74, 0, 7);
    const mg = ctx.createRadialGradient(124, 122, 8, 150, 150, 78);
    mg.addColorStop(0, "#fff3c4"); mg.addColorStop(0.6, "#ffc44d"); mg.addColorStop(1, "#c97a1e");
    ctx.fillStyle = mg; ctx.fill(); ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 4; ctx.stroke();
    text("★", 150, 138, 54, "#7a4a00", "center", 900);
    text(d.medal, 150, 182, 21, "#7a4a00", "center", 900); }
  text(d.ok ? "DELIVERED — " + d.medal : "SORTIE LOST", 640, 116, 38, d.ok ? "#7dffb0" : "#ff9a8a", "left", 900);
  text(f.sortie.title + " · " + f.sortie.cargo + " → " + ISLANDS[f.sortie.to].name, 640, 156, 19, "#ffd98a", "left", 800);
  if (!d.ok) text(d.why, 640, 188, 18, "#ffb3a8", "left", 700);
  const rows = [
    ["Storm gates", f.gates.filter((g) => g.hit).length + "/3 threaded"],
    ["Cargo drop", f.dropDone ? f.dropScore + " pts" : "not dropped"],
    ["Landing", f.landed ? f.landed.pts + " pts" : "—"],
    ["Hull / fuel left", Math.max(0, Math.round(f.hull)) + "% / " + Math.round(f.fuel) + " gal"],
    ["Front choice", f.pushed ? "pushed through (+350)" : f.diverted ? "diverted safe" : "no front"],
    ["TOTAL SCORE", String(f.score)],
    ["Salvage earned", d.ok ? "⚙ +" + d.salvageGain + "  (bank ⚙ " + save.salvage + ")" : "⚙ 0"],
  ];
  rows.forEach((r, i) => {
    const y = 232 + i * 40;
    text(r[0], 640, y, 19, "#c9b8ff", "left", 700);
    text(r[1], 1170, y, 20, i === 5 ? "#ffd98a" : "#ffffff", "right", 900);
  });
  const featEvents = f.events.filter((e) => e.startsWith("FEAT:"));
  featEvents.slice(0, 3).forEach((e, i) => text("★ " + e.slice(6), 640, 522 + i * 26, 17, "#ffd98a", "left", 800));
  button(600, 612, 290, 56, "↻ RETRY SORTIE", () => startSortie(f.idx), { size: 20 });
  button(920, 612, 290, 56, d.ok && f.sortie.id < 12 ? "NEXT SORTIE ▶" : "HANGAR", () => {
    if (d.ok && f.sortie.id < 12) { G.sel = f.idx + 1; startSortie(G.sel); }
    else { G.screen = "hangar"; G.sel = Math.min(11, f.idx + (d.ok ? 1 : 0)); }
  }, { active: true, size: 20 });
}

// ---------- audio (synth, no files) ----------
function ensureAudio() {
  if (audio || G.muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    audio = new AC();
    const osc = audio.createOscillator(), gain = audio.createGain(), filter = audio.createBiquadFilter();
    osc.type = "sawtooth"; osc.frequency.value = 62; filter.type = "lowpass"; filter.frequency.value = 320;
    gain.gain.value = 0.0; osc.connect(filter); filter.connect(gain); gain.connect(audio.destination); osc.start();
    audio._engine = { osc, gain };
  } catch (e) { audio = null; }
}
function chime(freq) {
  if (!audio || G.muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = "sine"; o.frequency.value = freq;
  g.gain.setValueAtTime(0.16, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.45);
  o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.5);
}

// ---------- input ----------
function playerInput() {
  const input = { roll: 0, pitch: 0, throttle: 0, drop: false, choice: pendingChoice };
  pendingChoice = null;
  if (keys.ArrowLeft || keys.KeyA) input.roll -= 1;
  if (keys.ArrowRight || keys.KeyD) input.roll += 1;
  if (keys.ArrowUp) input.pitch += 1;
  if (keys.ArrowDown) input.pitch -= 1;
  if (keys.KeyW || keys.ShiftLeft) input.throttle += 1;
  if (keys.KeyS || keys.ControlLeft) input.throttle -= 1;
  if (keys.Space) { input.drop = true; keys.Space = false; }
  if (keys.Digit1) input.choice = "push";
  if (keys.Digit2) input.choice = "divert";
  if (G.mouse.down && G.screen === "flight") {
    input.roll = clamp((G.mouse.x - W / 2) / 320, -1, 1);
    input.pitch = clamp((430 - G.mouse.y) / 260, -1, 1);
  }
  return input;
}
window.addEventListener("keydown", (e) => {
  keys[e.code] = true; ensureAudio();
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (e.code === "KeyM") { G.muted = !G.muted; if (audio && audio._engine) audio._engine.gain.gain.value = 0; }
  if (e.code === "KeyP" && G.screen === "flight") G.paused = !G.paused;
  if (e.code === "Enter" && G.screen === "hangar") startSortie(G.sel);
  if (e.code === "Escape" && G.screen === "flight") { G.screen = "hangar"; }
  if (G.screen === "hangar" && (e.code === "ArrowDown" || e.code === "ArrowUp")) {
    G.sel = clamp(G.sel + (e.code === "ArrowDown" ? 1 : -1), 0, Math.min(11, save.unlocked - 1));
  }
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener("pointerdown", (e) => {
  ensureAudio();
  const p = canvasPos(e); G.mouse.x = p.x; G.mouse.y = p.y; G.mouse.down = true;
  for (const b of G.buttons) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.action(); break; }
});
canvas.addEventListener("pointermove", (e) => { const p = canvasPos(e); G.mouse.x = p.x; G.mouse.y = p.y; });
window.addEventListener("pointerup", () => { G.mouse.down = false; });

// ---------- main loop ----------
let lastTs = 0;
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000 || 0.016, 0, 0.05); lastTs = ts;
  G.t += dt; if (G.msgT > 0) G.msgT -= dt;
  G.buttons = [];
  if (G.screen === "flight" && G.flight && !G.paused && !G.frozen) {
    stepFlight(G.flight, dt, playerInput());
    if (audio && audio._engine && !G.muted) {
      audio._engine.osc.frequency.value = 52 + G.flight.throttle * 58 + G.flight.speed * 0.22;
      audio._engine.gain.gain.value = 0.028 + G.flight.throttle * 0.03;
    }
  } else if (audio && audio._engine) audio._engine.gain.gain.value = 0.008;
  if (G.screen === "hangar") drawHangar();
  else if (G.screen === "flight") drawFlight();
  else drawDebrief();
  requestAnimationFrame(frame);
}

// ---------- staged screenshots (?shot=cover|hangar|drop|debrief) — real sim states ----------
function stage(shot) {
  if (shot === "hangar") { save = freshSave(); save.unlocked = 7; save.salvage = 640;
    save.refits = { engine: 1, floats: 1, tank: 0, hull: 1, gyro: 0, pod: 1 };
    save.medals = { 1: "GOLD", 2: "GOLD", 3: "SILVER", 4: "GOLD", 5: "SILVER", 6: "BRONZE" };
    save.feats = [0,1,2,3,4,5,6,10,13,16,17,22];
    G.screen = "hangar"; G.sel = 6; G.tab = "refits"; return; }
  if (shot === "debrief") {
    save.unlocked = 12; runBot(6); G.screen = "debrief"; return;
  }
  startSortie(6); // Into the Eye Wall — ash front, severe weather
  const f = G.flight;
  const targetZ = shot === "drop" ? f.stripZ - 360 : f.gates[1].z - 400;
  let guard = 0;
  while (f.z < targetZ && f.phase !== "crashed" && guard++ < 9000) stepFlight(f, 1 / 30, autopilotInput(f));
  if (shot === "cover") { f.choice = null; f.pushed = false; f.diverted = false; f.roll = 0.46; f.x = clamp(f.x - 0.12, -1, 1); } // ring ahead + push/divert choice
  if (shot === "drop") { f.roll = 0.3; } // crosswind final approach, strip foreground
  G.msg = ""; G.msgT = 0; G.frozen = true; // staged screenshot state holds still
}
const params = new URLSearchParams(location.search);
if (params.get("shot")) stage(params.get("shot"));
window.__emberwake = { G, save, startSortie, stepFlight, autopilotInput, runBot, SORTIES, ISLANDS, REFIT_PARTS, FEATS };
requestAnimationFrame(frame);
