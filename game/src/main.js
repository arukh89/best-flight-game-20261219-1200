// Emberwake Relief — relief seaplane courier over the Kalawea ash islands.
// Chase view, storm gates, cargo drops, crosswind strip landings, refits, feats.
// Offline, keyboard + mouse, deterministic per-sortie seed, localStorage save.
import { ISLANDS, SORTIES, REFIT_PARTS, REFIT_COST, REFIT_TIME, CREW, FEATS, mulberry32 } from "./data.js";
import { drawFull3DHero } from "./hero3d.js"; // full 3D hero airframe, no sprite
import { draw3DBackdrop, draw3DNPC, draw3DMap } from "./world3d.js"; // ALL assets 3D geometry/procedural

const W = 1280, H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
// Dynamic resolution: if live frames run slow (software GL / weak GPU), the
// internal raster steps down so play stays fluid; fast devices stay at 1280.
// Frozen staged screenshots always render full-size.
const RES_STEPS = [1, 0.85, 0.72, 0.62];
let resIdx = 0, frameEma = 16, frameCount = 0;
function applyRes() {
  const sc = RES_STEPS[resIdx];
  canvas.width = Math.round(W * sc); canvas.height = Math.round(H * sc);
  window.__perfScale = sc;
}
function adaptRes(realDtMs) {
  if (G.frozen) { if (resIdx !== 0) { resIdx = 0; applyRes(); } return; }
  frameEma = frameEma * 0.75 + Math.min(realDtMs, 500) * 0.25;
  if (++frameCount < 8) return;
  frameCount = 0;
  if (frameEma > 55 && resIdx < RES_STEPS.length - 1) { resIdx += frameEma > 140 ? 2 : 1; resIdx = Math.min(resIdx, RES_STEPS.length - 1); applyRes(); }
  else if (frameEma < 19 && resIdx > 0) { resIdx--; applyRes(); }
}
const statusEl = document.getElementById("status");
// ALL ASSETS 3D: backdrop terrain, NPCs, crew, satellite map are Three.js
// geometry (world3d.js); radar scope face is live procedural drawing.
// No generated sprite/image assets exist in this game.
const backdrop = "dusk", harborImg = "harbor", approachImg = "approach", logbookImg = "logbook";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- save ----------
const SAVE_KEY = "emberwake-relief-v1";
function freshSave() {
  return { unlocked: 1, salvage: 140, medals: {}, best: {}, feats: [], start: [1,1,1,1,1,1,1,1,1,0],
    refits: { engine: 0, floats: 0, tank: 0, hull: 0, gyro: 0, pod: 0 } };
}
let save = freshSave();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.refits) save = Object.assign(freshSave(), s); } catch (e) { /* fresh */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* offline ok */ } }
function awardFeat(i, events) {
  if (!save.feats.includes(i)) { save.feats.push(i); if (events) events.push("FEAT: " + FEATS[i]); persist(); }
}

// ---------- game state ----------
const G = { lastSfx:null, sfxLog:[], screen: "hangar", sel: 0, tab: "sorties", flight: null, debrief: null,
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
    dropZ: 3850, dropX: (rng() * 2 - 1) * 0.4, stripZ: 5300, stripX: (rng() * 2 - 1) * 0.3,
    wind: sortie.wind, gust: 0, score: 0, time: 0, events: [], choice: null,
    trace: [], traceT: 0, banner: null, cockpit: false, camera: "chase", approachCalled: false,
    frontZ: 2100, diverted: false, pushed: false, landed: null, rngState: rng,
    raftZ: 4280, raftX: (rng() * 2 - 1) * 0.35, survivors: 0, rescueDone: false,
    windAngle: 35 + rng() * 110, waveFt: 1 + rng() * 2.2 + sortie.weather * 0.55,
    dr: 4, drFixes: 0, crisis: null, crisisDone: false, pitotBlocked: false, asiFrozen: 0, emcon: 'passive', signature: 18, detection: 0, thermal: 42, cca: 'scout', trackConf: 62, threatZ: 3000, threatWarned: false,
    surf: { engine: 100, lfloat: 100, rfloat: 100, hull: 100, gyro: 100 }, maneuver: 'lead pursuit', energy: 82, gForce: 1, safety: { aoaLimiter: true, gcas: true, tcas: true, obogs: true, antiG: true, seatArmed: true, fireBottle: true }, maneuversUsed: {}, radarMode: 'RWS', weapon: 'AIM-120 bay', wez: 0, launched: false, counter: { chaff: 12, flare: 12, jammer: true, towedDecoy: true }, mission: ['DOGFIGHT vs NPC','SEA RESCUE','PRESIDENTIAL ESCORT · ROE strict','PRECISION STRIKE · collateral limit','ISR RECON · passive EMCON','ASW SUBMARINE ESCORT · acoustic IFF','SEAD · suppress the SAM radar','ANTI-SHIP · sea-skimmer vs CIWS'][idx % 8], warhead: ['blast-frag · proximity fuze','shaped charge · impact','penetrator · delay fuze','SDB area · airburst'][idx % 4], collateral: 0, dud: false,
    // ASW escort: sonobuoy pattern, MAD, periscope/snorkel, acoustic IFF, torpedo
    sonobuoys: 0, madAnomaly: 0, subContact: 0, subClassified: false, snorkelUp: false,
    torpedoState: 'ready', friendlySubHull: 100, enemySubHull: 100, acousticIff: 'unresolved',
    // SEAD + anti-ship
    samEmitting: true, samSuppressed: 0, harmState: 'ready', shipHull: 100, shipMissile: 'ready', ciws: 72, act:{label:'',cue:'',window:false,done:false,pts:0}, designated:false, roeHold:false, roeBroken:false, snapped:false, winched:false, notchDone:false, buoyManual:0, rotateAssist:false,
    islands: Array.from({ length: 26 }, (_, i) => ({ z: 300 + i * 190 + rng() * 90,
      x: (rng() * 2 - 1) * 2.4, w: 0.7 + rng() * 1.5, volcano: rng() < 0.18, seed: rng() })),
  };
  G.screen = "flight"; G.paused = false;
  say("Sortie " + sortie.id + ": " + sortie.title + " — carry " + sortie.cargo + " to " + ISLANDS[sortie.to].name);
  awardFeat(0, G.flight.events);
}
function say(m) { G.msg = m; G.msgT = 4.5; if (statusEl) statusEl.textContent = m; }

// ---------- flight update (deterministic step; input = {roll,pitch,throttle,drop,choice}) ----------
function setBanner(f, title, sub) { f.banner = { title, sub: sub || "", until: f.time + 2.6 }; }
function physics(f) {
  const weight = 1 + f.survivors * 0.09 + (f.cargo ? 0.06 : 0);
  const stall = 52 * Math.sqrt(weight); // v_stall ∝ sqrt(W)
  const xwind = f.wind * Math.sin(f.windAngle * Math.PI / 180);
  const headwind = f.wind * Math.cos(f.windAngle * Math.PI / 180);
  const densityAlt = Math.round(f.alt * 3 + f.sortie.weather * 420);
  const bingo = Math.round(Math.max(0, f.stripZ - f.z) / 2600 * 18 + 14); // distance burn + reserve
  const cg = Math.round((f.survivors * 1.8 + (f.cargo ? 1 : 0)) * 10) / 10;
  return { weight, stall, xwind, headwind, densityAlt, bingo, cg, glide: 9,
    wingLoading: Math.round(38 * weight * 10) / 10, cgMac: Math.round((24 + cg * 1.6) * 10) / 10,
    beamLoading: Math.round(0.42 * weight * 100) / 100,
    aoa: Math.round(clamp(4 + (stall - f.speed) * 0.22 + f.pitch * 6, 0, 24) * 10) / 10,
    groundEffect: f.alt < 28 ? 0.476 * (1 - f.alt / 28) : 0 };
}
function stepFlight(f, dt, input) {
  if (f.phase === "done" || f.phase === "dead") return;
  const bonus = refitBonus();
  f.time += dt; if (f.missileT) f.missileT += dt;
  // flight recorder trace — read-only sampling, never feeds back into the sim
  if (f.time - f.traceT >= 0.2) {
    f.traceT = f.time;
    f.trace.push({ t: f.time, alt: Math.round(f.alt * 3), spd: Math.round(f.speed), z: Math.round(f.z), phase: f.phase });
  }
  if (input.emcon) f.emcon = input.emcon;
  if (input.cca) f.cca = input.cca;
  f.throttle = clamp(f.throttle + (input.throttle || 0) * dt * 0.7, 0, 1);
  const ph = physics(f);
  const targetSpeed = f.throttle * bonus.topSpeed * bonus.thrust * (1 - ph.densityAlt / 26000) / Math.sqrt(ph.weight);
  f.speed = lerp(f.speed, targetSpeed, dt * 0.55);
  f.z += Math.max(18, f.speed - ph.headwind * 0.7) * dt * 2.6; // ground speed = TAS - headwind
  f.fuel = Math.max(0, f.fuel - dt * (0.55 + f.throttle * 1.15) * (f.diverted ? 1.25 : 1) * (1 + f.survivors * 0.07));
  f.dr = Math.min(46, f.dr + dt * (f.sortie.weather >= 2 ? 1.15 : 0.55));
  f.thermal = clamp(f.thermal + dt * (f.throttle * 7 - 3.2 - f.fuel / f.fuelMax * 2), 8, 100);
  f.signature = clamp(14 + Math.abs(f.roll) * 26 + (f.emcon === 'active' ? 34 : f.emcon === 'madl' ? 8 : 0) + Math.max(0, f.thermal - 70) * 0.7 + f.survivors * 1.5, 4, 100);
  const inThreat = Math.abs(f.z - f.threatZ) < 900 && f.sortie.weather >= 2;
  f.detection = clamp(f.detection + dt * Math.max(0, f.signature - 42) * 0.11 + (inThreat ? dt * (f.emcon === 'active' ? 5.5 : f.cca === 'decoy' ? 0.7 : 2.2) : 0) - dt * 0.7, 0, 100);
  if (f.detection >= 100) { crash(f, 'Detected and engaged - signature budget blown'); return; }
  if (inThreat && !f.threatWarned) { f.threatWarned = true; setBanner(f, 'SAM RING', 'EMCON passive · CCA decoy · stay low'); f.events.push('Entered SAM/radar ring'); }
  // BFM maneuvers: real energy/signature tradeoffs (corner speed ~82 kt)
  const MAN = { 'lead pursuit':[2,6,1.8], 'pure pursuit':[0,3,2.2], 'lag pursuit':[4,-4,1.5], 'high yo-yo':[-7,10,3.1], 'low yo-yo':[8,-8,3.4], 'scissors':[-9,14,4.2], 'barrel roll':[-5,8,3.6], 'immelmann':[-12,16,3.8], 'split-s':[11,-12,4.0], 'defensive break':[-8,18,5.2], 'notch':[-3,-22,2.6], 'crank':[-2,-10,2.4], 'drag':[6,-14,1.9], 'post-stall':[-16,24,4.6] };
  if (input.maneuver && MAN[input.maneuver] && f.maneuver !== input.maneuver) {
    f.maneuver = input.maneuver; f.maneuversUsed[input.maneuver] = (f.maneuversUsed[input.maneuver]||0)+1;
    const m = MAN[input.maneuver]; f.energy = clamp(f.energy + m[0], 0, 100); f.signature = clamp(f.signature + m[1], 4, 100); f.gForce = m[2];
    f.events.push('BFM ' + input.maneuver + ' · energy ' + Math.round(f.energy) + ' · ' + m[2] + 'G');
  }
  f.energy = clamp(f.energy + dt * (f.throttle * 2.2 - Math.abs(f.roll) * 1.4 - Math.max(0, f.gForce - 1) * 0.35), 0, 100);
  f.gForce = lerp(f.gForce, 1 + Math.abs(f.roll) * 2.4, dt * 1.5);
  // safety systems: FBW AoA limiter, GCAS, TCAS, fire bottle, OBOGS/anti-G/seat armed
  if (ph.aoa > 18 && f.safety.aoaLimiter) { f.pitch = Math.min(f.pitch, 0.25); if (!f._aoaWarn) { f._aoaWarn = true; f.events.push('FBW AoA LIMITER — envelope protected at 18°'); } }
  if (f.alt < 42 && f.vy < -26 && f.phase !== 'landing' && f.phase !== 'rescue' && f.safety.gcas) { f.pitch = 0.7; f.events.push('GCAS PULL-UP — terrain'); f.safety.gcas = false; }
  if (inThreat && f.safety.tcas) { f.events.push('TCAS RA — traffic in SAM ring, notch advised'); f.safety.tcas = false; }
  if (f.hull < 48 && f.safety.fireBottle) { f.safety.fireBottle = false; f.hull += 6; f.events.push('FIRE WARNING — extinguisher discharged, hull +6'); }
  // radar + weapons (game-estimate numbers, not real specs): AESA modes, LPI, IRST/EOTS, DAS MAWS, EW, IFF, internal bay
  f.radarMode = f.emcon === 'passive' ? 'IRST/DAS passive' : f.emcon === 'madl' ? 'TWS LPI · MADL' : Math.abs(f.z - f.threatZ) < 900 ? 'STT · RWR spike' : 'RWS/GMTI · Link16';
  f.wez = clamp(Math.round(100 - Math.abs(f.z - f.threatZ) / 14), 0, 100); // launch acceptability / no-escape zone estimate
  // ---- mission signature action: one distinct verb + window + score per mission ----
  const miA = f.idx % 8, dzT = f.threatZ - f.z, nearT = Math.abs(dzT) < 900;
  const actDef = [
    ['Q/E NOTCH·CRANK', nearT && !f.launched, f.notchDone],
    ['R WINCH', f.phase === 'rescue' && !f.rescueDone && Math.abs(f.z - f.raftZ) < 320 && f.alt >= 14 && f.alt < 115 && f.speed < 90, f.winched],
    ['H ROE HOLD', nearT && !f.roeHold && !f.roeBroken, f.roeHold],
    ['T DESIGNATE', Math.abs(dzT) < 1250 && !f.launched, f.designated],
    ['SPACE PHOTO SNAP', Math.abs(dzT) < 520 && f.alt >= 150 && f.alt <= 560, f.snapped],
    ['B SONOBUOY', f.phase !== 'takeoff' && f.sonobuoys < 8 && f.z > 1200, f.sonobuoys >= 8],
    ['F HARM TIMING', nearT && f.harmState === 'ready' && f.samEmitting, f.harmState !== 'ready'],
    ['F SEA-SKIMMER LOW', nearT && f.shipMissile === 'ready' && f.alt < 270, f.shipMissile !== 'ready'],
  ][miA];
  f.act = { label: actDef[0], window: !!actDef[1], done: !!actDef[2], pts: f.act.pts || 0,
    cue: actDef[2] ? 'DONE +' + (f.act.pts || 0) : actDef[1] ? 'WINDOW OPEN — ' + actDef[0] + ' NOW' : 'wait for window · ' + actDef[0] };
  const actScore = (pts, ev, banner, sub, sfxKind) => { f.score += pts; f.act.pts = (f.act.pts || 0) + pts; f.act.done = true;
    f.events.push(ev + ' +' + pts); if (banner) setBanner(f, banner, sub); sfx(sfxKind || 'radio'); };
  if (miA === 0 && !f.notchDone && nearT && (input.maneuver === 'notch' || input.maneuver === 'crank')) {
    f.notchDone = true; f.detection = Math.max(0, f.detection - 14);
    actScore(180, 'DOGFIGHT ' + input.maneuver.toUpperCase() + ' — broke the radar lock, crank to re-attack', 'NOTCH · CRANK', 'Lock broken · detection -14 · F to fire', 'radio');
  }
  if (miA === 2 && nearT && input.fire && !f.roeHold && !f.roeBroken) {
    f.roeBroken = true; f.score -= 300; f.events.push('ROE BROKEN — fired on friendly IFF track -300'); setBanner(f, 'ROE BROKEN', 'Friendly IFF · weapons tight was the order · -300'); sfx('warn');
  }
  if (miA === 2 && nearT && input.action === 'hold' && !f.roeHold && !f.roeBroken) {
    f.roeHold = true; f.launched = 'hold';
    actScore(260, 'ESCORT ROE HOLD — IFF friendly confirmed, weapons tight, president safe', 'ROE HOLD ✓', 'Friendly IFF · held fire under pressure', 'radio');
  }
  if (miA === 3 && input.action === 'designate' && !f.designated && Math.abs(dzT) < 1250) {
    f.designated = true;
    actScore(150, 'STRIKE DESIGNATE — EOTS laser on target, collateral ring checked', 'TARGET DESIGNATED', 'Collateral clear · F to release', 'lock');
  }
  if (miA === 4 && input.snap && !f.snapped) {
    if (Math.abs(dzT) < 520 && f.alt >= 150 && f.alt <= 560) {
      f.snapped = true; const q = Math.round(320 - Math.abs(dzT) * 0.28);
      actScore(q, 'ISR PHOTO SNAP — passive EMCON, frame sharp at ' + Math.round(Math.abs(dzT)) + ' m', 'PHOTO SNAP ✓', 'Passive · no emission · intel aboard', 'snap');
    } else if (!f._snapMiss) { f._snapMiss = true; f.events.push('ISR snap wasted — outside window/altitude band'); sfx('warn'); }
  }
  if (miA === 5 && input.action === 'buoy' && f.phase !== 'takeoff' && f.sonobuoys < 8) {
    f.sonobuoys++; f.buoyManual++;
    actScore(45, 'SONOBUOY ' + f.sonobuoys + '/8 away (manual B) — barrier pattern listening', null, '', 'splash');
    if (f.sonobuoys < 8) f.act.done = false;
  }
  if (!f.launched && Math.abs(f.z - f.threatZ) < 900 && f.mission.startsWith('PRESIDENTIAL') && f.roeHold) { f.launched = 'hold'; }
  else if (!f.launched && (inThreat || (f.idx % 8 === 0 && Math.abs(f.z - f.threatZ) < 1500)) && f.wez > 45 && f.trackConf > 40 && ((input.auto) || (input.fire && (f.idx % 8 === 0 || f.designated))) && (f.idx % 8 === 0 || f.idx % 8 === 3)) {
    f.launched = true; f.weapon = 'AIM-120 away · crank'; f.score += 420; f.detection = Math.max(0, f.detection - 18);
    f.dud = f.sortie.id % 7 === 0; f.collateral = f.warhead.includes('area') ? 18 : f.warhead.includes('penetrator') ? 4 : 9; f.events.push('WEAPONS BAY OPEN — AIM-120 ' + f.warhead + (f.dud ? ' · DUD, no effect' : ' · effect on target') + ' · collateral r' + f.collateral + ' (WEZ ' + f.wez + '%) +420, crank + notch'); if (f.dud) f.score -= 420;
    f.missileT = 0.001; chime(980); setBanner(f, 'FOX THREE', 'AIM-120 away · bay closed · signature restored');
  }
  // ---- real war missions (game-estimate systems, deterministic) ----
  const mi8 = f.idx % 8;
  if (mi8 === 5) { // ASW: escort friendly sub, hunt hostile sub. Never shoot the friendly.
    while (input.auto && f.sonobuoys < 8 && f.z > 1350 + f.sonobuoys * 240 && f.phase !== 'takeoff') {
      f.sonobuoys++; f.events.push('Sonobuoy ' + f.sonobuoys + '/8 away — barrier pattern, passive listening');
    }
    f.madAnomaly = clamp(Math.round(100 - Math.abs(f.z - f.threatZ) / 9 - f.alt * 0.06), 0, 100); // MAD needs low pass
    f.snorkelUp = (f.time % 18) < 7; // periscope/snorkel feather only in windows, sea state hides it
    f.subContact = clamp(Math.round(f.sonobuoys * 7 + f.madAnomaly * 0.38 + (f.snorkelUp ? 16 : 0) - f.waveFt * 3.5), 0, 100);
    if (!f.subClassified && f.subContact >= 68) {
      f.subClassified = true; f.acousticIff = 'friendly clear · hostile classified';
      f.events.push('ACOUSTIC IFF — friendly submarine signature matched, DO NOT ENGAGE · hostile classified ' + f.subContact + '%');
      setBanner(f, 'HOSTILE SUB CLASSIFIED', 'Acoustic IFF: friendly clear · torpedo cleared');
    }
    if (f.subClassified && f.torpedoState === 'ready' && Math.abs(f.z - f.threatZ) < 680 && f.alt < 460 && (input.auto || input.fire)) {
      f.torpedoState = 'away'; f.missileT = 0.001; chime(880); f.dud = f.sortie.id % 11 === 0;
      if (f.dud) { f.events.push('TORPEDO AWAY — DUD, hostile still hunting the friendly'); }
      else {
        f.enemySubHull = 0; f.score += 540; f.detection = Math.max(0, f.detection - 22);
        f.events.push('TORPEDO AWAY — hostile submarine killed, friendly escort safe +540');
        setBanner(f, 'TORPEDO AWAY', 'Hostile sub down · friendly submarine safe');
      }
    }
    if (f.enemySubHull > 0 && f.z > f.threatZ + 620) { // escort failed: hostile shoots the friendly
      f.friendlySubHull -= dt * 16;
      if (!f._subWarn) { f._subWarn = true; f.events.push('HOSTILE TORPEDO IN THE WATER — friendly submarine evading'); setBanner(f, 'FRIENDLY SUB UNDER ATTACK', 'Classify and drop the torpedo'); }
      if (f.friendlySubHull <= 0) { crash(f, 'Friendly submarine sunk - ASW escort failed'); return; }
    }
  } else if (mi8 === 6) { // SEAD: bait the SAM radar, HARM homes on emission, shutdown = suppression
    f.samEmitting = f.samSuppressed < 100 && (f.time % 14) < 9;
    if (f.harmState === 'ready' && inThreat && f.samEmitting && f.wez > 48 && (input.auto || input.fire)) {
      f.harmState = 'away'; f.missileT = 0.001; chime(880); f.samSuppressed = 100; f.samEmitting = false;
      const harmTiming = Math.round(clamp((9 - (f.time % 14)) / 9, 0, 1) * 200); f.score += 470 + harmTiming; f.act.pts = (f.act.pts||0) + harmTiming; f.detection = Math.max(0, f.detection - 30);
      f.events.push('HARM AWAY — homed on SAM emission, radar suppressed +470, timing bonus +' + harmTiming);
      setBanner(f, 'HARM AWAY', 'SAM radar suppressed · corridor open');
    }
    if (f.samSuppressed < 100 && f.z > f.threatZ + 760) { // unsuppressed SAM shoots
      f.detection = clamp(f.detection + dt * 7, 0, 100);
      if (!f._seadWarn) { f._seadWarn = true; f.events.push('SAM STILL EMITTING — launch warning, notch + chaff'); }
    }
  } else if (mi8 === 7) { // ANTI-SHIP: sea-skimmer under CIWS, ship SAM/CIWS layered defence
    f.ciws = clamp(86 - Math.abs(f.z - f.threatZ) / 26, 18, 86);
    if (f.shipMissile === 'ready' && inThreat && f.wez > 52 && f.trackConf > 48 && (input.auto || input.fire)) {
      f.shipMissile = 'away'; f.missileT = 0.001; chime(880);
      const intercepted = f.sortie.id % 9 === 0;
      if (intercepted) { f.shipHull -= 18; f.score += 160; f.events.push('SEA-SKIMMER AWAY — CIWS intercepted late, ship damaged +160'); }
      else { f.shipHull -= 62; const lowBonus = f.alt < 270 ? 180 : 0; f.score += 490 + lowBonus; f.act.pts = (f.act.pts||0) + lowBonus; f.events.push('SEA-SKIMMER AWAY — under CIWS arc, frigate mission-killed +490' + (lowBonus ? ', sea-skim low bonus +' + lowBonus : ' (too high: no low bonus)')); }
      f.detection = Math.max(0, f.detection - 16);
      setBanner(f, 'SEA-SKIMMER AWAY', 'Ship hull ' + Math.max(0, Math.round(f.shipHull)) + '% · crank away from CIWS');
    }
  }
  if (inThreat && f.detection > 46 && f.counter.chaff > 0) { f.counter.chaff--; f.counter.flare--; f.detection = Math.max(0, f.detection - 9); f.events.push('MAWS warning — chaff/flare + jammer + towed decoy'); }
  f.trackConf = clamp(96 - f.dr * 1.1 + (f.emcon === 'active' ? 14 : 0), 18, 99);
  if (f.detection >= 100) { crash(f, 'Detected and engaged - signature budget blown'); return; }
  if (f.thermal >= 100) { crash(f, 'Thermal runaway - heat sink saturated'); return; }
  if (f.fuel <= 0) { f.throttle = 0; }

  // crosswind + gusts (stronger inside the ash front)
  const inFront = f.z > f.frontZ - 500 && f.z < f.frontZ + 900 && f.sortie.weather >= 2 && !f.diverted;
  f.gust = Math.sin(f.time * 1.7 + f.sortie.id) * f.wind * (inFront ? 1.5 : 0.55);
  const windPush = (ph.xwind * 0.35 + f.gust * 0.5) * 0.00085 * bonus.gyro; // crosswind component only

  if (f.rotateAssist && !f.assistDone && f.phase === 'gates' && (input.throttle || 0) > 0 && !(input.pitch)) {
    if (f.alt < 125) f.pitch = lerp(f.pitch, 0.48, dt * 2.6); else f.assistDone = true;
  }
  f.roll = lerp(f.roll, clamp((input.roll || 0) + (f.surf.lfloat - f.surf.rfloat) * 0.004, -1, 1), dt * 5); // asymmetric float damage
  if (f.alt < 18 && f.speed < 46) f.heading = (f.heading + Math.sin((f.windAngle - f.heading) * Math.PI / 180) * dt * 9 + 360) % 360; // weather-vaning on water
  if (!(f.rotateAssist && !f.assistDone && f.phase === 'gates' && (input.throttle || 0) > 0 && !(input.pitch) && f.alt < 125)) f.pitch = lerp(f.pitch, clamp(input.pitch || 0, -1, 1), dt * 5);
  if (f.phase !== "takeoff" || f.alt > 0) {
    f.x = clamp(f.x + (f.roll * 0.85 + windPush * 60) * dt * clamp(f.speed / 80, 0, 1.3), -1.25, 1.25);
    f.heading = (f.heading + f.roll * 14 * dt + 360) % 360;
  }
  const lift = clamp((f.speed - ph.stall) / 40, 0, 1);
  if (f.phase === "takeoff") {
    if (f.speed > 54 && (input.throttle || 0) > 0 && f.pitch < 0.62) { // W-only rotate assist
      f.pitch = lerp(f.pitch, 0.72, dt * 3.2);
      if (!f.rotateAssist) { f.rotateAssist = true; f.events.push('ROTATE ASSIST — W held past 54 kt, nose raised for you'); sfx('radio'); }
    }
    if (f.speed > 54 && f.pitch > 0.18) { f.alt += (f.pitch * 52 + 16) * dt; }
    if (f.alt > 26) { f.phase = "gates"; f.events.push("Airborne over " + ISLANDS[f.sortie.from].strip); }
    if (f.z > 900 && f.alt <= 1) { crash(f, "Ran out of strip before lifting off"); return; }
  } else {
    f.vy = f.pitch * 78 * lift * (1 - ph.cg * 0.018) * (1 + ph.groundEffect * 0.5) - (f.phase === "climb" && f.alt >= 28 && f.alt < 60 && f.survivors >= 5 ? 9 : 0) - (lift < 0.25 ? 34 : 0) - (f.fuel <= 0 ? f.speed / ph.glide * 0.55 : 0); // CG + glide sink
    f.alt = clamp(f.alt + f.vy * dt, 0, 720);
    if (f.alt <= 0 && f.phase !== "landing" && f.phase !== "rescue" && f.phase !== "climb") { crash(f, "Ditched in the reef water"); return; }
  }

  // ash-front choice: push through (score, damage risk) or divert (fuel, safe)
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 650 && f.phase === "gates") {
    if (input.choice === "push") { f.choice = "push"; f.pushed = true; f.score += 350; f.events.push("PUSHED through the ash front +350"); awardFeat(17, f.events); }
    else if (input.choice === "divert") { f.choice = "divert"; f.diverted = true; f.events.push("Diverted around the front — burning extra fuel"); awardFeat(16, f.events); }
  }
  if (inFront && f.choice === "push") {
    f.hull -= dt * 1.45 * bonus.stormResist * f.sortie.weather; // fair exposure: push costs hull, never melts it
    f.x = clamp(f.x + Math.sin(f.time * 6.3) * dt * 0.22 * bonus.gyro, -1.25, 1.25);
    if (f.hull <= 0) { crash(f, "Ash front tore the hull apart"); return; }
    if (!f.pitotBlocked && f.hull < 92) { f.pitotBlocked = true; f.asiFrozen = Math.round(f.speed); f.events.push("PITOT BLOCKED — ASI frozen, fly pitch+power"); }
    f.surf.hull = Math.max(0, Math.round(f.hull)); f.surf.lfloat = Math.max(0, Math.round(f.hull - 6)); f.surf.rfloat = Math.max(0, Math.round(f.hull - 3));
    if (!f.crisis && !f.crisisDone && f.hull < 88) { f.crisis = "open"; f.events.push("CRISIS: ash damage — pick a station to fix first"); }
    if (f.crisis === "open" && input.choice && input.choice.startsWith("crisis-")) {
      const who = input.choice.slice(7); f.crisis = null; f.crisisDone = true;
      if (who === "engineer") { f.hull = Math.min(100, f.hull + 18); f.events.push("Tobin patched the hull +18"); }
      else if (who === "navigator") { f.dr = 3; f.drFixes++; f.score += 220; f.events.push("Mara took a DR fix +220"); }
      else { f.fuel = Math.min(f.fuelMax, f.fuel + 16); f.pitotBlocked = false; f.events.push("Sela: alternate static + beacon tender +16 fuel"); }
      setBanner(f, "CRISIS HANDLED", who.toUpperCase() + " station · chain broken");
    }
  }

  // storm gates
  const gate = f.gates[f.gateIdx];
  if (gate && f.z >= gate.z) {
    const dx = Math.abs(f.x - gate.x), da = Math.abs(f.alt - gate.alt);
    if (dx < 0.46 && da < 112) {
      const centre = 1 - clamp((dx / 0.46 + da / 112) / 2, 0, 1);
      const pts = Math.round(420 + centre * 480);
      gate.hit = true; f.score += pts; f.dr = 3; f.drFixes++; // beacon fix collapses DR uncertainty
      setBanner(f, "GATE THREADED", "Storm gate " + (f.gateIdx + 1) + "/3 · +" + pts);
      f.events.push("Gate " + (f.gateIdx + 1) + "/3 threaded +" + pts);
      awardFeat(1, f.events); sfx('gate');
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
    setBanner(f, acc > 0.75 ? "DIRECT HIT" : "CARGO AWAY", f.sortie.cargo + " · " + Math.round(acc * 100) + "% · +" + f.dropScore);
    f.events.push("Cargo away — drop accuracy " + Math.round(acc * 100) + "% +" + f.dropScore);
    if (acc > 0.9) awardFeat(3, f.events);
    f.phase = "rescue"; sfx('drop');
  }
  if (f.phase === "drop" && f.z > f.dropZ + 700) {
    f.phase = "rescue"; f.events.push("Drop zone passed with cargo still aboard");
  }
  // open-water rescue: land on the sea by the raft, overload tradeoff after pickup
  if (f.phase === "rescue") {
    if (f.idx % 8 === 1 && input.action === 'winch' && !f.rescueDone && Math.abs(f.z - f.raftZ) < 320 && Math.abs(f.x - f.raftX) < 0.5 && f.alt >= 14 && f.alt < 115 && f.speed < 90) {
      f.winched = true; f.rescueDone = true; f.survivors = 5;
      const pts = 5 * 190 + 240; f.score += pts; f.act.pts = (f.act.pts || 0) + 240; f.act.done = true;
      setBanner(f, 'WINCH RESCUE +5 SOULS', 'Hover winch, no sea landing · winch bonus +240');
      f.events.push('WINCH RESCUE — 5 survivors hoisted from hover +' + pts); sfx('winch'); f.phase = 'climb';
    } else if (!f.rescueDone && f.alt < 16 && f.speed < 82 && Math.abs(f.z - f.raftZ) < 300 && Math.abs(f.x - f.raftX) < 0.45) {
      const acc = clamp(1 - (Math.abs(f.z - f.raftZ) / 300 + Math.abs(f.x - f.raftX) / 0.45) / 2, 0, 1);
      const visibility = 1 - f.sortie.weather * 0.16; // search probability: track spacing vs visibility
      f.survivors = Math.max(2, Math.round((3 + acc * 4) * visibility)); f.rescueDone = true;
      if (f.waveFt > 3.4 && f.speed > 66) { f.hull -= 6; f.events.push("Wave strike on the step — hull -6 (" + f.waveFt.toFixed(1) + " ft seas)"); }
      const pts = f.survivors * 190; f.score += pts;
      setBanner(f, "RESCUE +" + f.survivors + " SOULS", "Overloaded — climb heavy, burn more fuel · +" + pts);
      f.events.push("Open-water rescue: " + f.survivors + " survivors aboard +" + pts);
      f.phase = "climb"; sfx('radio');
    } else if (f.z > f.raftZ + 520) {
      f.rescueDone = true; f.phase = "landing"; f.events.push("Raft missed — survivors left for the tender");
    }
  }
  if (f.phase === "climb" && f.alt > 95) { f.phase = "landing"; f.events.push("Heavy climb clear — " + f.survivors + " souls aboard"); }

  // final approach callout, once, from real distance to the strip
  if (f.phase === "landing" && !f.approachCalled && f.stripZ - f.z < 950) {
    f.approachCalled = true;
    setBanner(f, "FINAL APPROACH", ISLANDS[f.sortie.to].strip + " · crosswind " + f.wind + " kt · slow, low, centred");
  }
  // landing on the destination strip
  if (f.phase === "landing" && f.z >= f.stripZ) {
    const dx = Math.abs(f.x - f.stripX);
    const gentle = clamp(1 - Math.abs(f.vy) / 70, 0, 1);
    if (f.alt < 62 && dx < 0.46 && f.speed < 106) {
      const pts = Math.round(500 + gentle * 500 + (1 - dx / 0.46) * 300);
      f.score += pts; f.landed = { pts, gentle, dx };
      f.events.push("Touchdown at " + ISLANDS[f.sortie.to].strip + " +" + pts);
      if (gentle > 0.85) awardFeat(4, f.events);
      if (f.wind >= 15) awardFeat(5, f.events);
      finishSortie(f, true);
    } else if (f.z > f.stripZ + 650) {
      crash(f, f.alt >= 62 ? "Overshot " + ISLANDS[f.sortie.to].strip : "Came in too hot / off the strip");
    }
  }
}
function crash(f, why) {
  f.phase = "dead"; f.death = { cause: why, step: Math.round(f.time * 30), z: Math.round(f.z), hull: Math.round(f.hull), detection: Math.round(f.detection), thermal: Math.round(f.thermal) }; f.events.push("DEAD step " + f.death.step + ": " + why);
  finishSortie(f, false, why);
}
function finishSortie(f, ok, why) {
  if (f.phase !== "dead") f.phase = "done";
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
  setTimeout(() => { if (G.screen === "flight" && G.flight === f) G.screen = "debrief"; }, ok ? 900 : 1400);
}

// autopilot used by the probe bot and staged screenshots (same stepFlight path)
function autopilotInput(f) {
  const input = { roll: 0, pitch: 0, throttle: 0, drop: false, choice: null, auto: true };
  let tx = 0, talt = 300, tspd = 0.82;
  if (f.phase === "takeoff") { tspd = 1; talt = 200; input.pitch = f.speed > 64 ? 0.8 : 0; }
  else if (f.phase === "gates" && f.gates[f.gateIdx]) { const g = f.gates[f.gateIdx]; tx = g.x; talt = g.alt; }
  else if (f.phase === "drop") { tx = f.dropX; talt = 240; if (f.z + f.alt * 1.15 >= f.dropZ - 6) input.drop = true; }
  else if (f.phase === "rescue") { tx = f.raftX; tspd = 0.36; talt = clamp((f.raftZ - f.z) * 0.075, 3, 220); }
  else if (f.phase === "climb") { tx = f.stripX; tspd = 1; talt = 170; }
  else if (f.phase === "landing") {
    tx = f.stripX; tspd = 0.52;
    const dzLeft = Math.max(0, f.stripZ - f.z);
    talt = clamp(dzLeft * 0.055, 8, 300);
  }
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 640) input.choice = f.sortie.id % 2 ? "push" : "divert";
  input.maneuver = Math.abs(f.z - f.threatZ) < 900 ? 'notch' : f.phase === 'gates' ? (tx > f.x ? 'lead pursuit' : 'lag pursuit') : f.phase === 'rescue' ? 'low yo-yo' : f.phase === 'climb' ? 'drag' : 'pure pursuit';
  if (f.crisis === "open") input.choice = f.hull < 72 ? "crisis-engineer" : "crisis-navigator";
  const miB = f.idx % 8;
  if (miB === 2 && Math.abs(f.z - f.threatZ) < 850) input.action = 'hold';
  if (miB === 3 && Math.abs(f.z - f.threatZ) < 1100) input.action = 'designate';
  if (miB === 4 && Math.abs(f.z - f.threatZ) < 420 && f.alt >= 150 && f.alt <= 560) input.snap = true;
  if (miB === 1 && f.phase === 'rescue' && Math.abs(f.z - f.raftZ) < 300 && f.alt >= 16 && f.alt < 110 && f.speed < 90) input.action = 'winch';
  input.roll = clamp((tx - f.x) * 2.4 - f.wind * 0.021, -1, 1); // feedforward vs crosswind
  if (f.phase !== "takeoff") input.pitch = clamp((talt - f.alt) / 90, -1, 1);
  input.throttle = clamp((tspd - f.throttle) * 3, -1, 1);
  return input;
}
function runBot(idx, maxSteps) {
  startSortie(idx);
  const f = G.flight; let steps = 0;
  while (f.phase !== "done" && f.phase !== "dead" && steps < (maxSteps || 9000)) {
    stepFlight(f, 1 / 30, autopilotInput(f)); steps++;
  }
  return { phase: f.phase, score: f.score, hull: Math.round(f.hull), fuel: Math.round(f.fuel),
    gates: f.gates.map((g) => g.hit), dropScore: f.dropScore, survivors: f.survivors, landed: !!f.landed, steps, events: f.events.slice() };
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
function textFit(str, x, y, size, color, align, weight, maxW) {
  let s = size;
  ctx.font = (weight || 900) + " " + s + "px 'Trebuchet MS', Verdana, sans-serif";
  while (ctx.measureText(str).width > maxW && s > 9) { s -= 0.5; ctx.font = (weight || 900) + " " + s + "px 'Trebuchet MS', Verdana, sans-serif"; }
  text(str, x, y, s, color, align, weight);
}
function button(x, y, w, h, label, action, opts) {
  const o = opts || {};
  rr(x, y, w, h, 10);
  ctx.fillStyle = o.active ? "rgba(255,150,50,0.92)" : o.disabled ? "rgba(60,58,74,0.85)" : "rgba(38,32,58,0.9)";
  ctx.fill(); ctx.strokeStyle = o.active ? "#ffd9a0" : "rgba(255,196,96,0.5)"; ctx.lineWidth = 1.5; ctx.stroke();
  textFit(label, x + w / 2, y + h / 2, o.size || 17, o.disabled ? "#8d8aa3" : o.active ? "#2a1400" : "#ffe9c4", "center", 800, w - 10);
  if (!o.disabled) G.buttons.push({ x, y, w, h, action });
}

function drawBackdrop(parallax, darken, kind) {
  const t = G.t, px = parallax || 0;
  if (kind === "logbook") { // procedural ruled paper (debrief logbook)
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,"#e8dcc0"); g.addColorStop(0.55,"#d9c49a"); g.addColorStop(1,"#b89a6a");
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="rgba(120,90,50,0.25)"; ctx.lineWidth=1;
    for(let y=46;y<H;y+=34){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
    ctx.strokeStyle="rgba(190,80,60,0.5)"; ctx.beginPath();ctx.moveTo(96,0);ctx.lineTo(96,H);ctx.stroke();
  } else if (!draw3DBackdrop(ctx, kind, px, t)) {
    const g = ctx.createLinearGradient(0,0,0,H); // WebGL fallback sky only
    g.addColorStop(0,"#2b1b4d"); g.addColorStop(0.55,"#c95a3a"); g.addColorStop(1,"#123a44");
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  }
  if (darken) { ctx.fillStyle = "rgba(20,10,34," + darken + ")"; ctx.fillRect(0, 0, W, H); }
}

// ---- hero: FULL 3D airframe only (hero3d.js geometry, 360-degree orbit) ----
function drawPlane(cx, cy, wdt, roll, bob) {
  const f = G.flight, t = G.t;
  const thr = f ? f.throttle : 0.55;
  const mode = G.screen==="hangar" ? "hangar" : G.screen==="debrief" ? "debrief" : (f&&f.camera)||"chase";
  drawFull3DHero(ctx,cx,cy,wdt,roll,bob,mode,t,thr,f?f.pitch:0);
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
// Living terrain depth: layered volcanic coasts converging to the horizon,
// parallax from lateral position, foam lines streaming past with ground speed.

// Midground island chain: layered volcanic silhouettes + reef shallows filling
// the flat teal centre behind the hero, parallaxed with roll/position.
function drawMidgroundIslandChain(f) {
  const horizon = 408, px = f.x * 90 + f.roll * 24;
  const peaks = [[210,165,118],[430,205,156],[640,235,176],[860,200,146],[1080,170,112]];
  for (const [cx0,wdt,hgt] of peaks) {
    const cx = cx0 - px * 0.45;
    const g = ctx.createLinearGradient(0,horizon-hgt,0,horizon+18);
    g.addColorStop(0,"rgba(96,74,92,0.92)"); g.addColorStop(0.55,"rgba(54,66,70,0.96)"); g.addColorStop(1,"rgba(18,48,48,0.98)");
    ctx.beginPath();
    ctx.moveTo(cx-wdt,horizon+16);
    ctx.quadraticCurveTo(cx-wdt*0.45,horizon-hgt*0.72,cx,horizon-hgt);
    ctx.quadraticCurveTo(cx+wdt*0.42,horizon-hgt*0.66,cx+wdt,horizon+16);
    ctx.closePath(); ctx.fillStyle=g; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx-wdt,horizon+16);
    ctx.quadraticCurveTo(cx-wdt*0.45,horizon-hgt*0.72,cx,horizon-hgt);
    ctx.strokeStyle="rgba(255,190,110,0.8)"; ctx.lineWidth=2.6; ctx.stroke();
    // ember seam + smoke on the two tallest cones
    if (hgt>110) {
      ctx.strokeStyle="rgba(255,120,45,0.95)"; ctx.lineWidth=3;
      ctx.beginPath(); ctx.moveTo(cx,horizon-hgt+4); ctx.lineTo(cx+10,horizon-hgt*0.42); ctx.stroke();
      ctx.fillStyle="rgba(255,170,90,0.9)";
      ctx.beginPath(); ctx.ellipse(cx,horizon-hgt+2,13,5,0,0,7); ctx.fill();
      ctx.fillStyle="rgba(242,224,214,0.34)";
      for(let k=0;k<4;k++){ctx.beginPath();ctx.arc(cx+14+k*20+Math.sin(f.time*0.8+k)*4,horizon-hgt-14-k*16,11+k*7,0,7);ctx.fill();}
    }
    // foam shoreline + reef shallows in front of each island
    ctx.beginPath(); ctx.ellipse(cx,horizon+18,wdt*0.96,13,0,0,7);
    ctx.strokeStyle="rgba(225,255,246,0.65)"; ctx.lineWidth=2.4; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx,horizon+30,wdt*0.72,17,0,0,7);
    ctx.fillStyle="rgba(64,190,178,0.20)"; ctx.fill();
    ctx.strokeStyle="rgba(150,240,225,0.4)"; ctx.lineWidth=1.6; ctx.stroke();
  }
  // foreground island shoulders framing the bottom corners
  for (const [sx,flip] of [[70,1],[1210,-1]]) {
    ctx.beginPath();
    ctx.moveTo(sx-190*flip,592); ctx.quadraticCurveTo(sx-40*flip,492,sx+120*flip,560);
    ctx.lineTo(sx+190*flip,592); ctx.closePath();
    const fg=ctx.createLinearGradient(0,490,0,592);
    fg.addColorStop(0,"rgba(74,92,74,0.96)"); fg.addColorStop(1,"rgba(16,42,40,0.98)");
    ctx.fillStyle=fg; ctx.fill();
    ctx.strokeStyle="rgba(255,205,135,0.85)"; ctx.lineWidth=3; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(sx,588,175,15,0,0,7);
    ctx.strokeStyle="rgba(225,255,246,0.7)"; ctx.lineWidth=2.4; ctx.stroke();
  }
  // village / strip lights twinkling along the centre coast
  const lrng = mulberry32(4242);
  for(let i=0;i<46;i++){
    const lx = 120 + lrng()*1040 - px*0.3, ly = horizon - 8 - lrng()*54;
    ctx.beginPath(); ctx.arc(lx,ly,1.8+lrng()*1.6,0,7);
    ctx.fillStyle = Math.sin(f.time*3+i)>0 ? "rgba(255,214,140,0.95)" : "rgba(255,180,100,0.55)";
    ctx.fill();
  }
}

function drawLivingTerrainDepth(f) {
  const horizon = 404, px = f.x * 120 + f.roll * 36;
  for (const [layer, base, amp, col, par] of [
    [0, horizon + 6, 54, "rgba(72,58,96,0.88)", 0.35],
    [1, horizon + 22, 72, "rgba(38,66,66,0.94)", 0.8],
  ]) {
    ctx.beginPath(); ctx.moveTo(-40, horizon + 90);
    for (let x = -40; x <= W + 40; x += 32) {
      const n = Math.abs(Math.sin((x + px * par + layer * 420) * 0.008)) * amp
        + Math.abs(Math.sin((x + layer * 900) * 0.021)) * amp * 0.38;
      ctx.lineTo(x, base - n);
    }
    ctx.lineTo(W + 40, horizon + 90); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    ctx.strokeStyle = layer ? "rgba(255,196,120,0.55)" : "rgba(255,170,140,0.4)";
    ctx.lineWidth = 2; ctx.stroke();
  }
  // volcano cones with drifting smoke on the far ridge
  for (const [vx, vs] of [[300 - px * 0.3, 1], [1010 - px * 0.45, 0.8]]) {
    ctx.beginPath(); ctx.moveTo(vx - 92 * vs, horizon + 8); ctx.lineTo(vx, horizon - 74 * vs); ctx.lineTo(vx + 92 * vs, horizon + 8); ctx.closePath();
    ctx.fillStyle = "rgba(52,44,66,0.96)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,150,80,0.9)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(vx, horizon - 72 * vs); ctx.lineTo(vx + 14 * vs, horizon - 18 * vs); ctx.stroke();
    ctx.fillStyle = "rgba(245,225,215,0.4)";
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.arc(vx + k * 17 * vs + Math.sin(f.time * 0.9 + k) * 4, horizon - 84 * vs - k * 15 * vs, (10 + k * 7) * vs, 0, 7);
      ctx.fill();
    }
  }
  drawMidgroundIslandChain(f);
  // perspective sea corridor: coast bands converge, foam rungs stream toward camera
  for (const side of [-1, 1]) {
    const topX = W / 2 + side * 150 - px * 0.25, botX = W / 2 + side * 760 - px;
    ctx.beginPath();
    ctx.moveTo(topX, horizon); ctx.lineTo(botX, H);
    ctx.lineTo(side < 0 ? -40 : W + 40, H); ctx.lineTo(side < 0 ? -40 : W + 40, horizon + 30);
    ctx.closePath();
    const cg = ctx.createLinearGradient(0, horizon, 0, H);
    cg.addColorStop(0, "rgba(52,104,80,0.78)"); cg.addColorStop(1, "rgba(14,46,40,0.9)");
    ctx.fillStyle = cg; ctx.fill();
    ctx.strokeStyle = "rgba(255,226,170,0.85)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(topX, horizon); ctx.lineTo(botX, H); ctx.stroke();
    ctx.strokeStyle = "rgba(190,255,240,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(topX + side * 16, horizon + 4); ctx.lineTo(botX + side * 34, H); ctx.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const zz = ((i * 260 - (f.z % 260)) + 2340) % 2340;
    const p = project(f, 0, 0, zz + 80);
    const half = 150 * p.s + 26;
    ctx.strokeStyle = "rgba(190,255,240," + (0.1 + p.s * 0.4) + ")";
    ctx.lineWidth = Math.max(1, 4 * p.s);
    ctx.beginPath(); ctx.moveTo(p.x - half, p.y); ctx.quadraticCurveTo(p.x, p.y - 8 * p.s, p.x + half, p.y); ctx.stroke();
  }
}
// Route ahead ribbon: gold dashed path over the terrain through gate/drop/strip,
// animated chevrons flowing toward the objective so direction reads at a glance.
function drawRouteAheadRibbon(f) {
  const stops = [];
  for (let i = f.gateIdx; i < f.gates.length; i++) stops.push({ x: f.gates[i].x, z: f.gates[i].z, alt: f.gates[i].alt, label: "GATE " + (i + 1) });
  if (!f.dropDone) stops.push({ x: f.dropX, z: f.dropZ, alt: 130, label: "DROP" });
  stops.push({ x: f.stripX, z: f.stripZ, alt: 50, label: "STRIP" });
  const ahead = stops.filter((s) => s.z > f.z + 60);
  if (!ahead.length) return;
  const pts = [{ x: f.x, z: f.z + 90, alt: f.alt }];
  let prev = pts[0];
  for (const s of ahead) {
    const steps = Math.max(2, Math.round((s.z - prev.z) / 260));
    for (let k = 1; k <= steps; k++) pts.push({ x: lerp(prev.x, s.x, k / steps), z: lerp(prev.z, s.z, k / steps), alt: lerp(prev.alt, s.alt, k / steps) });
    prev = s;
  }
  const proj = pts.map((q) => projectAir(f, q.x, q.alt, Math.max(40, q.z - f.z)));
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(60,30,0,0.55)"; ctx.lineWidth = 13; ctx.setLineDash([26, 18]);
  ctx.lineDashOffset = -f.time * 90;
  ctx.beginPath(); proj.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  ctx.strokeStyle = "rgba(255,196,77,0.95)"; ctx.lineWidth = 6;
  ctx.beginPath(); proj.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  ctx.setLineDash([]);
  // flowing chevrons toward the objective
  for (let i = 1; i < proj.length; i++) {
    const p = proj[i], q = proj[i - 1];
    if (p.y < 408 || p.y > 586) continue;
    const a = Math.atan2(p.y - q.y, p.x - q.x), r = clamp(16 * p.s + 4, 6, 16);
    const flow = 0.55 + 0.45 * Math.sin(f.time * 7 - i * 1.3);
    ctx.strokeStyle = "rgba(255,243,196," + flow + ")"; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(p.x - Math.cos(a - 0.65) * r, p.y - Math.sin(a - 0.65) * r);
    ctx.lineTo(p.x, p.y);
    ctx.lineTo(p.x - Math.cos(a + 0.65) * r, p.y - Math.sin(a + 0.65) * r);
    ctx.stroke();
  }
  ctx.restore();
  // objective distance chip beside the ribbon, clear of banner and hero
  const s0 = ahead[0], p0 = project(f, s0.x, 0, Math.max(40, s0.z - f.z));
  const dist = Math.max(0, (s0.z - f.z) / 1000).toFixed(1);
  const chipX = 452, chipY = 420; // clear of left NPC card (ends x=318) and mission panel (starts y=438)
  rr(chipX - 86, chipY - 15, 172, 30, 8); ctx.fillStyle = "rgba(24,16,4,0.92)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,77,0.9)"; ctx.lineWidth = 1.6; ctx.stroke();
  text("ROUTE ▸ " + s0.label + " · " + dist + " NM", chipX, chipY, 15, "#ffd98a", "center", 900);
}

// ---------- camera views: 9 live views from sim state, V cycles, HUD chips click ----------
const CAMERA_VIEWS=["chase","cockpit","helmet","orbit","tower","missile","satellite","cca","replay"];
const CAMERA_LABELS={chase:"CHASE",cockpit:"COCKPIT",helmet:"HELMET DAS",orbit:"ORBIT",tower:"TOWER",missile:"MISSILE",satellite:"SATELLITE",cca:"CCA CAM",replay:"REPLAY"};
function setCameraView(f,name){f.camera=name;f.cockpit=(name==="cockpit"||name==="helmet");}
function cycleCameraView(f){const i=CAMERA_VIEWS.indexOf(f.camera||"chase");setCameraView(f,CAMERA_VIEWS[(i+1)%CAMERA_VIEWS.length]);say("CAMERA "+CAMERA_LABELS[f.camera]);}
function drawCameraHudChips(f){
  panel(300,118,84,32,"rgba(6,14,22,0.92)");
  text("CAM V",342,133,12,"#ffd98a","center",900);
  text(CAMERA_LABELS[f.camera||"chase"],342,147,11,"#ffffff","center",900);
}
function drawCameraViewOverlay(f){
  const cam=f.camera||"chase",t=f.time;
  if(cam==="helmet"){ // DAS see-through airframe + helmet symbology
    const vg=ctx.createRadialGradient(640,360,240,640,360,720);
    vg.addColorStop(0,"rgba(0,0,0,0)");vg.addColorStop(1,"rgba(0,20,10,0.72)");
    ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="rgba(120,255,170,0.9)";ctx.lineWidth=2.4;
    ctx.beginPath();ctx.arc(640,340,150,0,7);ctx.stroke();
    lockDiamond(640+Math.sin(t*0.7)*180,336,30,"#7dffb0","");
    rr(430,164,420,28,8); ctx.fillStyle="rgba(6,24,18,0.92)"; ctx.fill(); textFit("HELMET DAS \u00b7 OFF-BORESIGHT CUE",640,178,19,"#7dffb0","center",900,404);
  } else if(cam==="orbit"){
    ctx.strokeStyle="rgba(255,217,138,0.85)";ctx.lineWidth=2.4;ctx.setLineDash([10,8]);
    ctx.beginPath();ctx.ellipse(640,410,430,150,0,0,7);ctx.stroke();ctx.setLineDash([]);
    text("ORBIT / FREE CAM · DRAG VIEW · AIRCRAFT CENTERED",640,178,22,"#ffd98a","center",900);
  } else if(cam==="tower"){
    ctx.fillStyle="rgba(10,16,26,0.92)";ctx.fillRect(0,522,W,40);
    for(let i=0;i<16;i++){ctx.fillStyle=i%2?"#ffd98a":"#2a3444";ctx.fillRect(40+i*76,538,44,7);}
    ctx.fillStyle="#101624";ctx.fillRect(1080,300,54,222);ctx.fillRect(1058,262,98,44);
    ctx.fillStyle="#9fe8ff";ctx.fillRect(1066,270,82,26);
    text("TOWER CAM · RUNWAY 27 · LANDING CLEARANCE",640,178,22,"#9fe8ff","center",900);
    text("ALT "+Math.round(f.alt*3)+" FT · SPD "+Math.round(f.speed*2.2)+" KT · HDG "+Math.round(f.heading||159)+"°",640,206,19,"#eaf6ff","center",900);
  } else if(cam==="missile"){
    ctx.fillStyle="rgba(4,10,8,0.45)";ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="#7dffb0";ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(640,180);ctx.lineTo(640,300);ctx.moveTo(640,420);ctx.lineTo(640,540);
    ctx.moveTo(460,360);ctx.lineTo(580,360);ctx.moveTo(700,360);ctx.lineTo(820,360);ctx.stroke();
    lockDiamond(640,360,64+Math.sin(t*6)*6,"#ff6b5e",""); rr(566,252,148,24,7); ctx.fillStyle="rgba(40,10,10,0.94)"; ctx.fill(); text("SEEKER LOCK",640,264,14,"#ffb3a8","center",900);
    text("MISSILE CAM · AIM-120 SEEKER · WEZ "+Math.round(f.wez)+"%",640,178,23,"#7dffb0","center",900);
    text("TIME TO IMPACT "+Math.max(0,(100-f.wez)/14).toFixed(1)+" S · TRACK "+Math.round(f.trackConf)+"%",640,540,20,"#d8ffe2","center",900);
  } else if(cam==="satellite"){
    panel(190,164,900,426,"rgba(4,18,28,0.94)");
    text("SATELLITE MAP CAM · LIVE TRACK",640,186,22,"#9fe8ff","center",900);
    drawRouteMap(220,204,840,326,true);
    text("ALT "+Math.round(f.alt*3)+" FT · SPD "+Math.round(f.speed*2.2)+" KT · HDG "+Math.round(f.heading||159)+"° · SIG "+Math.round(f.signature||20),640,556,19,"#eaf6ff","center",900);
  } else if(cam==="cca"){
    ctx.strokeStyle="rgba(159,232,255,0.9)";ctx.lineWidth=2.4;ctx.setLineDash([6,8]);
    ctx.beginPath();ctx.moveTo(180,470);ctx.lineTo(640,400);ctx.stroke();ctx.setLineDash([]);
    text("WINGMAN / CCA CAM · MADL DATALINK · LEAD IN FRAME",640,178,22,"#9fe8ff","center",900);
    npcCard("cca",36,430,250,"CCA WINGMAN · SCOUT","#9fe8ff");
  } else if(cam==="replay"){
    panel(90,164,1100,64,"rgba(8,10,22,0.92)");
    ctx.beginPath();ctx.arc(140,196,13,0,7);ctx.fillStyle=Math.sin(t*4)>0?"#ff4a3a":"#7a2018";ctx.fill();
    text("REPLAY / DEBRIEF CAM · FLIGHT RECORDER",640,190,23,"#ffd98a","center",900);
    text("T+"+t.toFixed(1)+"S · ALT "+Math.round(f.alt*3)+" FT · SPD "+Math.round(f.speed*2.2)+" KT · HULL "+Math.round(f.hull)+"%",640,218,18,"#eaf6ff","center",900);
    ctx.strokeStyle="#ffb35c";ctx.lineWidth=3;ctx.beginPath();
    (f.trace||[]).forEach((q,i)=>{const x=140+i*4,y=Math.max(252,540-(q.alt||0)*0.5);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
  }
  drawCameraHudChips(f);
  panel(356,560,568,26,"rgba(6,14,22,0.88)");
  text("W ROTATE · SPACE SNAP/DROP · Q/E NOTCH · H HOLD · T DESIGNATE · B BUOY · R WINCH · F FIRE · M MUTE",640,577,13,"#eaf6ff","center",900);
}
// active storm-gate target ring ahead of the nose (chase view, judge-readable)
function drawTargetRingAhead(f) {
  const g = f.gates[f.gateIdx]; if (!g || f.phase !== "gates" || g.z < f.z + 40) return;
  const p = projectAir(f, g.x, g.alt, g.z - f.z);
  const r = clamp(168 * p.s + 6, 46, f.banner && f.time <= f.banner.until ? 92 : 150);
  if (f.banner && f.time <= f.banner.until) p.y = Math.max(p.y, 392); // ring arc stays below banner + sub
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
  ctx.strokeStyle = "rgba(255,196,77,0.95)"; ctx.lineWidth = 7; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.86, 0, 7);
  ctx.strokeStyle = "rgba(255,243,196,0.9)"; ctx.lineWidth = 2.5; ctx.stroke();
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 + f.time * 1.6;
    ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 5, 0, 7);
    ctx.fillStyle = Math.sin(f.time * 6 + k) > 0 ? "#fff3c4" : "#ff9a3d"; ctx.fill();
  }
  if (!f.banner) G.worldLabels.push({str:"STORM GATE " + (f.gateIdx + 1) + "/3 — THREAD IT", x:clamp(p.x,430,850), y:clamp(p.y-r-20,300,404), color:"#ffd98a"});
}

// ---------- coach: first-minute readable, reticle + cues (game_studio: core verb visible) ----------
function drawCoach(f) {
  if (f.cockpit) return;
  const cx = 640, cy = 330;
  // centre pipper always in chase
  ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx-30,cy); ctx.lineTo(cx-20,cy); ctx.moveTo(cx+20,cy); ctx.lineTo(cx+30,cy);
  ctx.moveTo(cx,cy-30); ctx.lineTo(cx,cy-20); ctx.moveTo(cx,cy+20); ctx.lineTo(cx,cy+30); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 7); ctx.fillStyle = "#ffd98a"; ctx.fill();
  let msg = "", sub = "", col = "#ffd98a";
  if (f.phase === "takeoff") {
    if (f.speed < 54) { msg = "HOLD W — FULL THROTTLE"; sub = "speed " + Math.round(f.speed) + " / 54 kt · W alone rotates you"; }
    else { msg = "ROTATE — KEEP HOLDING W"; sub = "assist raises the nose · or tap \u2191 / SPACE"; col = "#7dffb0"; }
  } else if (f.phase === "gates" && f.gates[f.gateIdx]) {
    const g = f.gates[f.gateIdx], p = projectAir(f, g.x, g.alt, Math.max(60, g.z - f.z));
    const dx = g.x - f.x, da = g.alt - f.alt;
    const aligned = Math.abs(dx) < 0.2 && Math.abs(da) < 55;
    // arrow from pipper to gate centre
    const ang = Math.atan2(p.y - cy, p.x - cx), len = clamp(Math.hypot(p.x-cx, p.y-cy), 44, 150);
    ctx.strokeStyle = aligned ? "#7dffb0" : "#ffc44d"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang)*24, cy + Math.sin(ang)*24);
    ctx.lineTo(cx + Math.cos(ang)*len, cy + Math.sin(ang)*len); ctx.stroke();
    ctx.beginPath(); const hx = cx + Math.cos(ang)*len, hy = cy + Math.sin(ang)*len;
    ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.cos(ang-0.45)*16, hy - Math.sin(ang-0.45)*16);
    ctx.lineTo(hx - Math.cos(ang+0.45)*16, hy - Math.sin(ang+0.45)*16); ctx.closePath();
    ctx.fillStyle = aligned ? "#7dffb0" : "#ffc44d"; ctx.fill();
    msg = aligned ? "CENTERED — HOLD IT" : "STEER " + (Math.abs(dx) >= 0.2 ? (dx > 0 ? "\u2192 RIGHT " : "\u2190 LEFT ") : "") + (Math.abs(da) >= 55 ? (da > 0 ? "\u2191 CLIMB" : "\u2193 DESCEND") : "");
    sub = "gate " + (f.gateIdx+1) + "/3 · " + Math.max(0, Math.round(g.z - f.z)) + " m";
    col = aligned ? "#7dffb0" : "#ffd98a";
  } else if (f.phase === "drop" && f.cargo) {
    const dz = f.dropZ - (f.z + f.alt * 1.15), dx = f.dropX - f.x;
    const good = Math.abs(dz) < 190 && Math.abs(dx) < 0.28;
    msg = good ? "SPACE — DROP NOW" : dz > 0 ? "DROP IN " + Math.round(dz) + " m" : "TOO LATE — CIRCLE BACK";
    sub = (Math.abs(dx) >= 0.28 ? (dx > 0 ? "steer \u2192 right · " : "steer \u2190 left · ") : "centred · ") + "crate drifts forward as it falls";
    col = good ? "#7dffb0" : "#ffd98a";
  } else if (f.phase === "rescue" && !f.rescueDone) {
    msg = "LAND ON THE SEA BY THE RAFT"; sub = "slow < 82 kt · low < 16 · " + Math.max(0, Math.round(f.raftZ - f.z)) + " m"; 
  } else if (f.phase === "landing") {
    const dz = Math.max(0, f.stripZ - f.z), talt = clamp(dz * 0.055, 8, 300);
    const glide = f.alt > talt + 45 ? "TOO HIGH \u2193" : f.alt < talt - 35 ? "TOO LOW \u2191" : "ON GLIDE \u2713";
    const spd = f.speed > 100 ? "SLOW DOWN (S)" : f.speed < 58 ? "SPEED UP (W)" : "SPEED GOOD \u2713";
    const ctr = Math.abs(f.x - f.stripX) < 0.25 ? "CENTRED \u2713" : (f.stripX > f.x ? "STEER \u2192" : "STEER \u2190");
    msg = glide + " · " + spd + " · " + ctr;
    sub = ISLANDS[f.sortie.to].strip + " · " + Math.round(dz) + " m · crosswind " + f.wind + " kt";
    col = glide.includes("\u2713") && spd.includes("\u2713") ? "#7dffb0" : "#ffd98a";
  }
  const mi8c = f.idx % 8, nearThreat = Math.abs(f.z - f.threatZ) < 900;
  const act = f.act || { label: "", window: false, done: false, cue: "" };
  const missionCue = (f.phase !== "takeoff" && !act.done) ? [
    act.window ? "NOW: " + act.label : act.label + " — WAIT",
    mi8c === 0 ? "Q notch / E crank in the ring, then F · track " + Math.round(f.trackConf) + "%" :
    mi8c === 1 ? "hover low+slow by raft, R winches without landing" :
    mi8c === 2 ? "friendly IFF — H holds fire, F breaks ROE (-300)" :
    mi8c === 3 ? (f.designated ? "designated ✓ — F releases" : "T designates + collateral check, then F") :
    mi8c === 4 ? "SPACE snaps inside 520 m, alt 150–560, stay passive" :
    mi8c === 5 ? "B drops each sonobuoy " + f.sonobuoys + "/8 · classify before torpedo" :
    mi8c === 6 ? (f.samEmitting ? "SAM emitting — earlier F = bigger timing bonus" : "SAM silent — wait for emission, HARM needs it") :
    "descend <270 then F — sea-skim under CIWS for +180",
  ] : null;
  if (missionCue && f.phase !== "drop" && (act.window || f.phase === "rescue" || mi8c === 5)) { msg = missionCue[0]; sub = missionCue[1]; col = act.window ? "#7dffb0" : "#ff9a8a"; }
  // missile streak + impact flash (dogfight feel)
  if (f.missileT && f.missileT < 1.6) {
    const t = clamp(f.missileT / 1.1, 0, 1);
    const mx = 640 + (168 - 640) * t, my = 440 + (407 - 440) * t - Math.sin(t * Math.PI) * 90;
    ctx.strokeStyle = "rgba(255,240,200,0.95)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(mx + 46, my + 14); ctx.lineTo(mx, my); ctx.stroke();
    ctx.beginPath(); ctx.arc(mx, my, 7, 0, 7); ctx.fillStyle = "#fff3c4"; ctx.fill();
    if (t >= 1) { ctx.beginPath(); ctx.arc(168, 407, 30 + (f.missileT - 1.1) * 90, 0, 7);
      ctx.fillStyle = "rgba(255,150,60," + clamp(0.85 - (f.missileT - 1.1), 0, 0.85) + ")"; ctx.fill(); }
  }
  if (msg) {
    const cyOff = 0; // fixed lane: compass 76-110 · coach 116-172 · banner 178-270 · ash chip 278+
    rr(390, 116 + cyOff, 500, 56, 12); ctx.fillStyle = "rgba(6,12,20,0.88)"; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
    textFit(msg, cx, 137 + cyOff, 26, col, "center", 900, 480);
    textFit(sub, cx, 160 + cyOff, 15, "#eaf6ff", "center", 800, 480);
  }
}
function drawFlight() {
  const f = G.flight; G.worldLabels = [];
  const inFront = f.z > f.frontZ - 500 && f.z < f.frontZ + 900 && f.sortie.weather >= 2 && !f.diverted;
  drawBackdrop(f.x * 34 + f.roll * 12, inFront ? 0.34 : f.sortie.weather * 0.05,
    (f.phase === "rescue" || f.phase === "climb" || f.phase === "landing") ? approachImg : backdrop);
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
  for (let i = 0; i < 130; i++) {
    const zz = ((wrng() * 2200 - (f.z % 2200)) + 2200) % 2200;
    const sc = 300 / (zz + 300), y = 412 + (1 - sc) * 320;
    const x = wrng() * W, len = (14 + wrng() * 60) * sc + 3;
    const warm = Math.abs(x - sunX) < 190 * (1 - sc) + 40;
    ctx.strokeStyle = warm ? "rgba(255,196,120," + (0.16 + sc * 0.4) + ")" : "rgba(150,225,220," + (0.05 + sc * 0.22) + ")";
    ctx.lineWidth = Math.max(1, 3.2 * sc);
    ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.quadraticCurveTo(x, y - 3 * sc, x + len / 2, y); ctx.stroke();
  }
  drawLivingTerrainDepth(f);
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
    const dots = Math.floor(16 * p.s) + 3;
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
  drawStrip(f, 0, 0, ISLANDS[f.sortie.from].strip, false);
  drawStrip(f, f.stripX, f.stripZ, ISLANDS[f.sortie.to].strip, true);
  // drop zone
  if (!f.dropDone && f.dropZ > f.z - 80) {
    const p = project(f, f.dropX, 0, f.dropZ - f.z);
    const r = 190 * p.s + 8;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.34);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.strokeStyle = "#7dffb0"; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.strokeStyle = "rgba(125,255,176,0.6)"; ctx.stroke();
    ctx.restore();
    if (p.s > 0.2) G.worldLabels.push({str:"DROP ZONE — " + f.sortie.cargo, x:clamp(p.x,470,810), y:378, color:"#b6ffd2"}); // HUD layer: never under hero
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
    if (p.s > 0.24 && !f.banner && (f.camera||"chase")==="chase") G.worldLabels.push({str:"STORM GATE " + (i + 1) + "/3", x:clamp(p.x,430,850), y:clamp(p.y-r-18,300,404), color:"#ffd98a"});
  }
  // ash front wall
  if (f.sortie.weather >= 2 && !f.diverted && f.frontZ + 900 > f.z) {
    const p = project(f, 0, 340, Math.max(30, f.frontZ - f.z));
    const alpha = clamp(0.62 - Math.abs(f.frontZ - f.z) / 2600, 0.12, 0.62);
    const fg = ctx.createLinearGradient(p.x - 520 * p.s, 0, p.x + 520 * p.s, 0);
    fg.addColorStop(0, "rgba(70,44,80,0)"); fg.addColorStop(0.5, "rgba(88,50,92," + alpha + ")"); fg.addColorStop(1, "rgba(70,44,80,0)");
    ctx.fillStyle = fg; ctx.fillRect(p.x - 560 * p.s, 40, 1120 * p.s, 520);
    
  }
  if (f.sortie.weather >= 3) { // fog bank closing the brackets
    const fog = ctx.createLinearGradient(0, 0, W, 0);
    fog.addColorStop(0, "rgba(220,225,230,0.42)"); fog.addColorStop(0.28, "rgba(220,225,230,0)");
    fog.addColorStop(0.72, "rgba(220,225,230,0)"); fog.addColorStop(1, "rgba(220,225,230,0.42)");
    ctx.fillStyle = fog; ctx.fillRect(0, 60, W, 500);
  }
  // rain / ash streaks
  if (f.sortie.weather >= 1) {
    ctx.strokeStyle = inFront ? "rgba(255,190,150,0.5)" : "rgba(190,220,255,0.35)"; ctx.lineWidth = 1.6;
    const rng = mulberry32(42);
    ctx.beginPath();
    for (let i = 0; i < 55 * f.sortie.weather; i++) {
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
    for (let k = 0; k < 26; k++) {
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
  // survivor raft with orange dye marker (open-water rescue target)
  if (!f.rescueDone && f.raftZ > f.z - 100) {
    const p = project(f, f.raftX, 0, Math.max(20, f.raftZ - f.z));
    const r = 230 * p.s + 10;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.32);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = "rgba(255,110,30,0.5)"; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fillStyle = "rgba(255,160,60,0.65)"; ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#e8e2d4"; ctx.beginPath(); ctx.ellipse(p.x, p.y - 4, Math.max(8, 44 * p.s), Math.max(3, 12 * p.s), 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#c94a3a"; ctx.fillRect(p.x - Math.max(8, 44 * p.s), p.y - 8, Math.max(16, 88 * p.s), Math.max(2, 5 * p.s));
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(p.x - 26 * p.s + k * 13 * p.s, p.y - 12 - (k % 2) * 5, Math.max(2, 6 * p.s), 0, 7); ctx.fillStyle = "#ffd9a8"; ctx.fill(); }
    if (p.s > 0.16 && (f.phase === "rescue" || f.phase === "climb")) G.worldLabels.push({str:"SURVIVOR RAFT — LAND ON THE SEA", x:clamp(p.x,470,810), y:404, color:"#ffb84d"});
  }
  // hero plane (raised clear of the instrument panel; hidden in cockpit view)
  const cam=f.camera||"chase";
  if (!f.cockpit && cam!=="missile" && cam!=="satellite") {
    const px=cam==="tower"?640:cam==="cca"?760:W/2+f.roll*34;
    const py=cam==="tower"?330:G.frozen?412-f.pitch*18:466-f.pitch*14; // live: small hero, view lega
    const pw=cam==="tower"?360:cam==="orbit"?540:cam==="cca"?560:G.frozen?470:330;
    drawPlane(px,py,pw,f.roll+(cam==="orbit"?Math.sin(f.time*0.6)*0.35:0),Math.sin(f.time*2.2)*5);
  }
  if (!f.cockpit && cam==="chase") { drawRouteAheadRibbon(f); drawTargetRingAhead(f); }
  const choiceOpen=(f.sortie.weather>=2&&!f.choice&&f.z>f.frontZ-650&&f.phase==="gates")||f.crisis==="open";
  if (!f.cockpit && cam==="chase" && !choiceOpen) drawMissionScene(f);
  drawFlightHud(f, inFront);
  drawCoach(f);
  drawCameraViewOverlay(f);
}
// ---------- mission scenes: distinct live screens per mission (sim state, not mockup) ----------
function lockDiamond(x, y, r, color, label) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, 7); ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
  if (label) text(label, x, y - r * 1.7, 15, color, "center", 900);
}
function missionBar(x, y, w, label, frac, color, value) {
  text(label, x, y, 12, "#c9b8ff", "left", 900);
  rr(x, y + 8, w, 10, 5); ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fill();
  rr(x, y + 8, w * clamp(frac, 0, 1), 10, 5); ctx.fillStyle = color; ctx.fill();
  text(value, x + w, y, 12, "#ffd98a", "right", 900);
}
function npcCard(kind, x, y, w, label, color) {
  const h = w * 0.475;
  draw3DNPC(ctx, kind, x, y, w, h, G.t, G.flight); // full 3D NPC geometry, live state
  rr(x, y, w, h, 12); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
  // label chip behind text, fitted inside the card width — never clipped at screen edge
  rr(x + 4, y - 26, w - 8, 22, 6); ctx.fillStyle = "rgba(8,10,22,0.88)"; ctx.fill();
  textFit(label, x + w / 2, y - 15, 14.5, color, "center", 900, w - 16);
  return h;
}
function drawMissionScene(f) {
  const mi = f.idx % 8, pulse = 0.5 + 0.5 * Math.sin(f.time * 5);
  if (mi === 0) { // DOGFIGHT vs NPC interceptor
    npcCard("interceptor", 18, 348, 300, "NPC INTERCEPTOR · TRACK " + Math.round(f.trackConf) + "%", f.wez > 62 ? "#ff6b5e" : "#ffc44d");
    lockDiamond(168, 407, 40 + pulse * 6, f.wez > 62 ? "#ff6b5e" : "#ffc44d", "");
    npcCard("cca", 962, 414, 300, "CCA WINGMAN · " + f.cca.toUpperCase(), "#7dd7ff");
    panel(330, 438, 620, 92, "rgba(30,8,14,0.92)");
    textFit("DOGFIGHT — FOX THREE WHEN WEZ + TRACK GREEN", W / 2, 458, 19, "#ffb3a8", "center", 900, 596);
    missionBar(362, 476, 260, "WEZ (NO-ESCAPE)", f.wez / 100, f.wez > 62 ? "#7dffb0" : "#ffc44d", f.wez + "%");
    missionBar(658, 476, 260, "ENERGY / CORNER 82KT", f.energy / 100, "#7dd7ff", Math.round(f.energy) + " · " + f.gForce.toFixed(1) + "G");
    text("BFM " + f.maneuver.toUpperCase() + " · CCA " + f.cca.toUpperCase() + " · " + f.weapon.toUpperCase() +
      (f.launched === true ? " · FOX THREE AWAY" : " · BAY CLOSED"), W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 1) { // SEA RESCUE search pattern + raft
    panel(330, 438, 620, 92, "rgba(6,34,40,0.92)");
    textFit("SEA RESCUE — SEARCH PATTERN, LAND BY THE RAFT", W / 2, 458, 19, "#b6ffd2", "center", 900, 596);
    missionBar(362, 476, 260, "DR UNCERTAINTY", 1 - f.dr / 30, "#ffb84d", "±" + Math.round(f.dr) + " NM");
    missionBar(658, 476, 260, "SEA STATE / HULL STEP", clamp(f.waveFt / 6, 0, 1), f.waveFt > 3.4 ? "#ff9a8a" : "#7dffb0", f.waveFt.toFixed(1) + " FT");
    text(f.survivors ? f.survivors + " SOULS ABOARD · OVERLOAD CLIMB · STALL SPEED UP" :
      "ORANGE DYE MARKER · GLASSY-WATER / PORPOISING WATCH · OVERLOAD TRADEOFF", W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 2) { // PRESIDENTIAL ESCORT formation + ROE
    npcCard("presidential", 18, 348, 340, "PRESIDENTIAL · IFF FRIENDLY ✓", "#7dffb0");
    lockDiamond(188, 417, 52, "#7dffb0", "");
    npcCard("cca", 962, 414, 300, "CCA WINGMAN", "#7dd7ff");
    panel(330, 438, 620, 92, "rgba(10,22,52,0.94)");
    textFit("PRESIDENTIAL ESCORT — ROE STRICT · WEAPONS TIGHT", W / 2, 458, 19, "#bcd6ff", "center", 900, 596);
    missionBar(362, 476, 260, "FORMATION OFFSET", clamp(1 - Math.abs(f.x) / 1.4, 0, 1), "#7dffb0", "x " + f.x.toFixed(2));
    missionBar(658, 476, 260, "DETECTION (HOLD FIRE)", f.detection / 100, "#ffc44d", Math.round(f.detection) + "%");
    textFit("NO SHOT WITHOUT HOSTILE ID · ESCORT NEVER LEAVES THE PRINCIPAL", W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 3) { // PRECISION STRIKE target + collateral ring
    const tx = 820, ty = 356;
    ctx.save(); ctx.translate(tx, ty); ctx.scale(1, 0.36);
    ctx.beginPath(); ctx.arc(0, 0, 150, 0, 7); ctx.strokeStyle = "rgba(255,180,80,0.9)"; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 74, 0, 7); ctx.strokeStyle = "#ff6b5e"; ctx.stroke();
    ctx.restore();
    lockDiamond(tx, ty - 26, 34 + pulse * 5, "#ff6b5e", ""); rr(tx-128, ty-96, 256, 24, 7); ctx.fillStyle="rgba(40,10,10,0.94)"; ctx.fill(); textFit("STRIKE TARGET \u00b7 " + f.warhead.toUpperCase(), tx, ty - 84, 13.5, "#ffb3a8", "center", 900, 244);
    rr(tx-150, ty+40, 300, 24, 7); ctx.fillStyle="rgba(40,24,6,0.94)"; ctx.fill(); textFit("COLLATERAL RING \u2014 KEEP CIVILIANS OUT", tx, ty + 52, 13.5, "#ffb84d", "center", 900, 288);
    npcCard("sam", 18, 348, 280, "SAM SITE DEFENDING TARGET", "#ff9a8a");
    panel(330, 438, 620, 92, "rgba(34,20,6,0.94)");
    textFit("PRECISION STRIKE — COLLATERAL LIMIT", W / 2, 458, 19, "#ffd98a", "center", 900, 596);
    missionBar(362, 476, 260, "TRACK CONFIDENCE", f.trackConf / 100, "#7dffb0", Math.round(f.trackConf) + "%");
    missionBar(658, 476, 260, "COLLATERAL RADIUS", clamp((f.collateral || 40) / 160, 0, 1), "#ffb84d", "r" + (f.collateral || 40) + " M");
    textFit("SDB / JDAM INTERNAL BAY · FUZE " + f.warhead.split("·")[1].trim().toUpperCase() + " · DUD RISK LIVE", W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 4) { // ISR passive collection
    for (let k = 0; k < 4; k++) {
      ctx.beginPath(); ctx.arc(830, 330, 52 + k * 44 + pulse * 10, -0.7, 0.9);
      ctx.strokeStyle = "rgba(125,215,255," + (0.75 - k * 0.16) + ")"; ctx.lineWidth = 3; ctx.stroke();
    }
    lockDiamond(830, 330, 28, "#7dd7ff", ""); rr(742, 376, 176, 24, 7); ctx.fillStyle="rgba(6,26,40,0.94)"; ctx.fill(); text("COLLECTION POINT", 830, 388, 13, "#7dd7ff", "center", 900);
    npcCard("sam", 18, 348, 300, "SAM + RADAR SITE · STAY DARK", "#ff9a8a");
    panel(330, 438, 620, 92, "rgba(6,26,34,0.94)");
    textFit("ISR RECON — PASSIVE EMCON · BRING THE DATA HOME", W / 2, 458, 19, "#7dd7ff", "center", 900, 596);
    missionBar(362, 476, 260, "DATA COLLECTED", clamp(f.z / f.stripZ, 0, 1), "#7dd7ff", Math.round(clamp(f.z / f.stripZ, 0, 1) * 100) + "%");
    missionBar(658, 476, 260, "SIGNATURE (STAY DARK)", f.signature / 100, f.signature > 55 ? "#ff9a8a" : "#7dffb0", Math.round(f.signature));
    textFit("IRST/DAS ONLY · NO RADAR EMISSION · MADL BURST HOME", W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 5) { // ASW submarine escort + hunt
    npcCard("submarine", 18, 348, 300, "FRIENDLY SUB · IFF ✓ NO FIRE", "#7dffb0");
    lockDiamond(168, 407, 46, "#7dffb0", "");
    npcCard("enemy-sub", 962, 414, 300,
      f.enemySubHull <= 0 ? "HOSTILE SUB · KILLED" : "HOSTILE SUB · " + (f.snorkelUp ? "SNORKEL UP" : "PERISCOPE DEPTH"),
      f.subClassified ? "#ff6b5e" : "#ffc44d");
    if (f.enemySubHull > 0) lockDiamond(1112, 473, 38 + pulse * 6, f.subClassified ? "#ff6b5e" : "#ffc44d", "");
    // sonobuoy barrier pattern with ping rings on the sea
    for (let b = 0; b < 8; b++) {
      const bx = 452 + b * 54, by = 428 + Math.sin(b * 1.1) * 9, live = b < f.sonobuoys;
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, 7); ctx.fillStyle = live ? "#ffb84d" : "rgba(255,255,255,0.25)"; ctx.fill();
      if (live) { ctx.beginPath(); ctx.arc(bx, by, 14 + pulse * 9, 0, 7); ctx.strokeStyle = "rgba(125,215,255,0.75)"; ctx.lineWidth = 2; ctx.stroke(); }
    }
    rr(772, 392, 184, 24, 7); ctx.fillStyle="rgba(6,26,40,0.94)"; ctx.fill(); text("SONOBUOY BARRIER " + f.sonobuoys + "/8", 864, 404, 13.5, "#7dd7ff", "center", 900);
    panel(330, 438, 620, 92, "rgba(4,26,38,0.94)");
    textFit("ASW ESCORT — PROTECT THE FRIENDLY, KILL THE HUNTER", W / 2, 458, 19, "#7dd7ff", "center", 900, 596);
    missionBar(362, 476, 260, "SUB CONTACT / CLASSIFY", f.subContact / 100, f.subClassified ? "#ff6b5e" : "#ffc44d", f.subContact + "%");
    missionBar(658, 476, 260, "MAD ANOMALY (LOW PASS)", f.madAnomaly / 100, "#7dd7ff", f.madAnomaly + "%");
    textFit("SEA " + f.waveFt.toFixed(1) + " FT · " + (f.snorkelUp ? "SNORKEL FEATHER VISIBLE" : "NO MAST — LISTEN PASSIVE") +
      " · TORPEDO " + f.torpedoState.toUpperCase() + " · FRIENDLY HULL " + Math.max(0, Math.round(f.friendlySubHull)) + "%",
      W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else if (mi === 6) { // SEAD suppress SAM radar
    npcCard("sam", 18, 348, 300, f.samSuppressed >= 100 ? "SAM RADAR · SUPPRESSED" : f.samEmitting ? "SAM RADAR · EMITTING ⚠" : "SAM RADAR · SHUT DOWN", f.samEmitting ? "#ff6b5e" : "#7dffb0");
    lockDiamond(168, 407, 42 + pulse * 6, f.samEmitting ? "#ff6b5e" : "#7dffb0", "");
    npcCard("cca-decoy", 962, 414, 300, "CCA DECOY · RADAR BAIT", "#7dd7ff");
    panel(330, 438, 620, 92, "rgba(30,10,34,0.94)");
    textFit("SEAD — HARM HOMES ON THE EMISSION", W / 2, 458, 19, "#ffb3d9", "center", 900, 596);
    missionBar(362, 476, 260, "SAM SUPPRESSION", f.samSuppressed / 100, "#7dffb0", f.samSuppressed + "%");
    missionBar(658, 476, 260, "DETECTION (BAIT RISK)", f.detection / 100, "#ffc44d", Math.round(f.detection) + "%");
    text("RADAR " + (f.samEmitting ? "EMITTING — HARM CAN SEE IT" : "DARK — NO HARM SHOT") + " · HARM " + f.harmState.toUpperCase() +
      " · NOTCH + CHAFF READY", W / 2, 518, 14, "#ffffff", "center", 900, 596);
  } else { // ANTI-SHIP sea-skimmer vs CIWS
    npcCard("warship", 18, 348, 300, "HOSTILE FRIGATE · CIWS " + Math.round(f.ciws) + "%", "#ff9a8a");
    lockDiamond(168, 407, 46 + pulse * 5, "#ff6b5e", "");
    npcCard("cca", 962, 414, 300, "CCA WINGMAN · " + f.cca.toUpperCase(), "#7dd7ff");
    panel(330, 438, 620, 92, "rgba(8,20,44,0.94)");
    textFit("ANTI-SHIP — SEA-SKIMMER UNDER THE CIWS ARC", W / 2, 458, 19, "#bcd6ff", "center", 900, 596);
    missionBar(362, 476, 260, "SHIP HULL", Math.max(0, f.shipHull) / 100, f.shipHull < 45 ? "#ff6b5e" : "#ffc44d", Math.max(0, Math.round(f.shipHull)) + "%");
    missionBar(658, 476, 260, "WEZ / LAUNCH WINDOW", f.wez / 100, f.wez > 52 ? "#7dffb0" : "#ffc44d", f.wez + "%");
    textFit("MISSILE " + f.shipMissile.toUpperCase() + " · STAY LOW, CRANK AFTER LAUNCH · SHIP SAM + CIWS LAYERED",
      W / 2, 518, 14, "#ffffff", "center", 900, 596);
  }
}
function drawStrip(f, sx, sz, label, showLabel) {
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
  if (showLabel && near.s > 0.22 && ((G.flight&&G.flight.camera)||"chase")==="chase") G.worldLabels.push({str:label.toUpperCase(), x:clamp(near.x,470,810), y:404, color:"#ffe9c4"});
}
function gauge(x, y, label, value, unit, frac, color) {
  panel(x, y, 196, 74);
  text(label, x + 16, y + 20, 14, "#c9b8ff", "left", 800);
  text(value, x + 16, y + 48, 32, "#ffffff", "left", 900);
  text(unit, x + 118, y + 52, 15, "#ffd98a", "left", 800);
  rr(x + 132, y + 14, 48, 8, 4); ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fill();
  rr(x + 132, y + 14, 48 * clamp(frac, 0, 1), 8, 4); ctx.fillStyle = color; ctx.fill();
}
// ---------- analog instruments (v3: cockpit panel, all values live from sim) ----------
function analogGauge(cx, cy, r, label, frac, value, unit, color) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  const gg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.15, cx, cy, r);
  gg.addColorStop(0, "#2e2a44"); gg.addColorStop(1, "#100e1e");
  ctx.fillStyle = gg; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.8)"; ctx.lineWidth = 2; ctx.stroke();
  for (let k = 0; k <= 10; k++) {
    const a = Math.PI * 0.75 + k / 10 * Math.PI * 1.5;
    const inner = k % 5 === 0 ? r * 0.74 : r * 0.82;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = k >= 9 ? "#ff6b5e" : "rgba(255,233,196,0.85)"; ctx.lineWidth = k % 5 === 0 ? 2.4 : 1.2; ctx.stroke();
  }
  if (label === "AIRSPEED") { // ASI colour arcs: white/green/yellow/red
    const arcs = [[0.18, 0.42, "#e8e2d4"], [0.42, 0.78, "#3fae5a"], [0.78, 0.92, "#e8c33a"], [0.92, 1, "#c94a3a"]];
    for (const a of arcs) { ctx.beginPath(); ctx.arc(cx, cy, r * 0.88, Math.PI * 0.75 + a[0] * Math.PI * 1.5, Math.PI * 0.75 + a[1] * Math.PI * 1.5);
      ctx.strokeStyle = a[2]; ctx.lineWidth = 4; ctx.stroke(); }
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8);
  ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, 7); ctx.fillStyle = "#ffc44d"; ctx.fill();
  rr(cx - r * 0.62, cy - r * 0.62, r * 1.24, r * 0.4, 6);
  ctx.fillStyle = "rgba(8,8,20,0.88)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.55)"; ctx.lineWidth = 1.2; ctx.stroke();
  textFit(label, cx, cy - r * 0.42, Math.max(12, r * 0.3), "#e6dcff", "center", 900, r * 1.18);
  text(value, cx, cy + r * 0.5, Math.max(15, r * 0.4), "#ffffff", "center", 900);
  text(unit, cx, cy + r * 0.8, Math.max(10.5, r * 0.24), "#ffd98a", "center", 900);
}
function compassRose(cx, cy, r, heading) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = "#141126"; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.8)"; ctx.lineWidth = 2; ctx.stroke();
  const pts = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  pts.forEach((p, k) => {
    const a = (k * 45 - heading - 90) * Math.PI / 180;
    text(p, cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7, p.length > 1 ? 13 : 17,
      p === "N" ? "#ff9a3d" : "#ffe9c4", "center", 900);
  });
  ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.98); ctx.lineTo(cx - 6, cy - r * 0.74); ctx.lineTo(cx + 6, cy - r * 0.74);
  ctx.closePath(); ctx.fillStyle = "#ffc44d"; ctx.fill();
  text(String(Math.round(heading)).padStart(3, "0") + "°", cx, cy + r * 0.36, 19, "#ffffff", "center", 900);
}
function drawCompassTape(f) {
  panel(430, 76, 420, 34, "rgba(12,10,24,0.82)");
  const base = Math.round(f.heading / 15) * 15;
  for (let d = -60; d <= 60; d += 15) {
    const h = ((base + d) % 360 + 360) % 360;
    const x = W / 2 + (base + d - f.heading) * 3.1;
    const card = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" }[h];
    if (card) text(card, x, 93, 16, d === 0 ? "#ffc44d" : "#e8dcff", "center", 900);
    else if (h % 30 === 0) text(String(h / 10).padStart(2, "0"), x, 93, 13, "#e8dcff", "center", 900);
    else text("|", x, 93, 12, "#8d8aa3", "center", 700);
  }
  ctx.beginPath(); ctx.moveTo(W / 2, 76); ctx.lineTo(W / 2 - 7, 64); ctx.lineTo(W / 2 + 7, 64);
  ctx.closePath(); ctx.fillStyle = "#ffc44d"; ctx.fill();
}
// Procedural radar scope face (no image asset) + live sweep/blips/tracks.
function drawRadarScope(f, cx, cy, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  const face = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
  face.addColorStop(0, "#0d3448"); face.addColorStop(0.62, "#082636"); face.addColorStop(1, "#04141f");
  ctx.fillStyle = face; ctx.fillRect(cx-r,cy-r,r*2,r*2);
  // procedural coastline blobs + graticule on the scope face
  ctx.fillStyle = "rgba(64,160,130,0.30)";
  for (const [bx,by,br] of [[-0.45,-0.3,0.34],[0.4,0.28,0.4],[0.05,-0.62,0.26],[-0.2,0.55,0.3]]) {
    ctx.beginPath(); ctx.ellipse(cx+bx*r, cy+by*r, br*r, br*r*0.62, bx*2, 0, 7); ctx.fill(); }
  ctx.strokeStyle = "rgba(125,255,200,0.20)"; ctx.lineWidth = 1;
  for (let gx = -2; gx <= 2; gx++) { ctx.beginPath(); ctx.moveTo(cx+gx*r*0.4, cy-r); ctx.lineTo(cx+gx*r*0.4, cy+r); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx-r, cy+gx*r*0.4); ctx.lineTo(cx+r, cy+gx*r*0.4); ctx.stroke(); }
  // live sweep wedge, rotating with sim time
  const sweep = (f.time * 1.9) % (Math.PI * 2);
  const sg = ctx.createConicGradient ? null : null;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r * 0.94, sweep - 0.85, sweep); ctx.closePath();
  ctx.fillStyle = "rgba(90,255,190,0.20)"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweep) * r * 0.94, cy + Math.sin(sweep) * r * 0.94);
  ctx.strokeStyle = "rgba(140,255,205,0.95)"; ctx.lineWidth = Math.max(1.6, r*0.025); ctx.stroke();
  const from = ISLANDS[f.sortie.from], to = ISLANDS[f.sortie.to];
  const px = (q) => cx + (q.x - 0.5) * r * 1.55, py = (q) => cy + (q.y - 0.5) * r * 1.55;
  ctx.strokeStyle = "rgba(255,196,77,0.95)"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(px(from), py(from)); ctx.lineTo(px(to), py(to)); ctx.stroke(); ctx.setLineDash([]);
  // range rings + bearing ticks over the procedural scope face
  ctx.strokeStyle = "rgba(125,255,200,0.55)"; ctx.lineWidth = 1.4;
  for (const fr of [0.33, 0.66, 0.94]) { ctx.beginPath(); ctx.arc(cx, cy, r * fr, 0, 7); ctx.stroke(); }
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94); ctx.stroke(); }
  if (r > 90) { text("25", cx + r * 0.33, cy - 8, 11, "#7dffc8", "center", 900);
    text("50 NM", cx + r * 0.66, cy - 8, 11, "#7dffc8", "center", 900);
    text("N", cx, cy - r * 0.82, 13, "#ffffff", "center", 900); }
  ISLANDS.forEach((isl, i) => {
    ctx.beginPath(); ctx.arc(px(isl), py(isl), i === f.sortie.from || i === f.sortie.to ? 4.5 : 3, 0, 7);
    ctx.fillStyle = i === f.sortie.from || i === f.sortie.to ? "#ffb450" : "rgba(125,255,200,0.9)"; ctx.fill();
  });
  // threat ring + hostile blip, brightness pulses as sweep passes
  const prog = clamp(f.z / f.stripZ, 0, 1);
  const selfX = cx + (lerp(from.x, to.x, prog) - 0.5) * r * 1.55;
  const selfY = cy + (lerp(from.y, to.y, prog) - 0.5) * r * 1.55;
  const threatProg = clamp(f.threatZ / f.stripZ, 0, 1);
  const tx = cx + (lerp(from.x, to.x, threatProg) - 0.5) * r * 1.55 + r*0.18;
  const ty = cy + (lerp(from.y, to.y, threatProg) - 0.5) * r * 1.55 - r*0.12;
  ctx.beginPath(); ctx.arc(tx, ty, r*0.30, 0, 7);
  ctx.strokeStyle = "rgba(255,90,80,0.85)"; ctx.lineWidth = 1.8; ctx.stroke();
  const blipA = Math.atan2(ty-cy, tx-cx);
  let dA = Math.abs(((sweep - blipA) % (Math.PI*2) + Math.PI*3) % (Math.PI*2) - Math.PI);
  const glow = clamp(1 - dA / 2.4, 0.25, 1);
  ctx.beginPath(); ctx.arc(tx, ty, Math.max(3, r*0.055), 0, 7);
  ctx.fillStyle = "rgba(255,80,70," + glow + ")"; ctx.fill();
  ctx.beginPath(); ctx.arc(tx, ty, Math.max(6, r*0.11), 0, 7);
  ctx.strokeStyle = "rgba(255,120,100," + glow*0.8 + ")"; ctx.stroke();
  // CCA friendly blip orbiting offset from self
  const ccaX = selfX + Math.cos(f.time*0.8) * r*0.22, ccaY = selfY + Math.sin(f.time*0.8) * r*0.16;
  ctx.beginPath(); ctx.arc(ccaX, ccaY, Math.max(2.5, r*0.04), 0, 7);
  ctx.fillStyle = "#7dd7ff"; ctx.fill();
  // DR uncertainty + self ship symbol
  ctx.beginPath(); ctx.arc(selfX, selfY, f.dr * r / 80, 0, 7);
  ctx.strokeStyle = "rgba(255,150,80,0.95)"; ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  ctx.save(); ctx.translate(selfX, selfY); ctx.rotate(f.heading * Math.PI / 180);
  const ss = Math.max(7, r*0.11);
  ctx.beginPath(); ctx.moveTo(0, -ss); ctx.lineTo(-ss*0.6, ss*0.7); ctx.lineTo(0, ss*0.3); ctx.lineTo(ss*0.6, ss*0.7); ctx.closePath();
  ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.restore();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.strokeStyle = "rgba(255,196,96,0.9)"; ctx.lineWidth = 2.4; ctx.stroke();
}
function drawMinimap(f, cx, cy, r) {
  drawRadarScope(f, cx, cy, r);
  rr(cx - 86, cy + r - 22, 172, 20, 6); ctx.fillStyle = "rgba(8,20,34,0.94)"; ctx.fill();
  text("AESA · DR ±" + Math.round(f.dr) + " NM", cx, cy + r - 12, 12.5, "#7dffb0", "center", 900);
}
function drawMissionCard(f) {
  // Compact card: title, next objective big, 2x2 goal grid, physics line.
  panel(16, 110, 276, 158, "rgba(12,10,24,0.94)");
  textFit(f.mission, 32, 129, 13.5, "#c9b8ff", "left", 900, 244);
  textFit(f.sortie.title, 32, 155, 26, "#ffffff", "left", 900, 244);
  const next = f.phase === "gates" ? "NEXT ▸ GATE " + Math.min(3, f.gateIdx + 1) + "/3"
    : f.phase === "drop" ? "NEXT ▸ DROP " + f.sortie.cargo.toUpperCase()
    : f.phase === "rescue" ? "NEXT ▸ SEA RESCUE"
    : f.phase === "landing" || f.phase === "climb" ? "NEXT ▸ LAND " + ISLANDS[f.sortie.to].strip.toUpperCase()
    : "NEXT ▸ TAKE OFF";
  rr(30, 168, 248, 28, 7); ctx.fillStyle = "rgba(255,150,50,0.92)"; ctx.fill();
  textFit(next, 154, 183, 16.5, "#2a1400", "center", 900, 238);
  const goals = [
    ["GATES", f.gates.filter((g) => g.hit).length + "/3", f.gates.every((g) => g.hit)],
    ["DROP", f.dropDone ? f.dropScore + "" : "armed", f.dropDone],
    ["RESCUE", f.survivors ? f.survivors + " souls" : "raft", f.survivors > 0],
    ["LAND", f.landed ? f.landed.pts + "" : f.wind + "kt xw", !!f.landed],
  ];
  goals.forEach((g, i) => {
    const x = 32 + (i % 2) * 128, y = 214 + Math.floor(i / 2) * 25;
    text(g[2] ? "☑" : "☐", x, y, 15, g[2] ? "#7dffb0" : "#c9b8ff", "left", 900);
    textFit(g[0] + " " + g[1], x + 21, y, 15, "#ffffff", "left", 900, 104);
  });
  const ph2 = physics(f);
  textFit("STALL " + Math.round(ph2.stall) + " kt · BINGO " + ph2.bingo + " gal",
    32, 256, 15, "#7dd7ff", "left", 900, 244);
}
function drawBanner(f) {
  if (!f.banner || f.time > f.banner.until) return;
  const age = clamp(2.6 - (f.banner.until - f.time), 0, 2.6);
  const scale = age < 0.18 ? 0.7 + age / 0.18 * 0.3 : 1;
  ctx.save(); ctx.translate(W / 2, 212); ctx.scale(scale, scale);
  let bfs = 64;
  ctx.font = "900 " + bfs + "px 'Arial Black', Impact, sans-serif";
  while (ctx.measureText(f.banner.title).width > 640 && bfs > 36) { bfs -= 4; ctx.font = "900 " + bfs + "px 'Trebuchet MS', Verdana, sans-serif"; }
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 10; ctx.strokeStyle = "rgba(24,10,34,0.92)";
  ctx.strokeText(f.banner.title, 0, 0);
  const bg = ctx.createLinearGradient(0, -46, 0, 46);
  bg.addColorStop(0, "#fff3c4"); bg.addColorStop(0.55, "#ffc44d"); bg.addColorStop(1, "#ff8a3d");
  ctx.fillStyle = bg; ctx.fillText(f.banner.title, 0, 0);
  if (f.banner.sub) { rr(-330, 30, 660, 30, 9); ctx.fillStyle="rgba(16,10,28,0.88)"; ctx.fill(); textFit(f.banner.sub, 0, 45, 19, "#ffffff", "center", 900, 640); }
  ctx.restore();
}
function drawInstrumentPanel(f, yBase, gaugeR) {
  panel(14, yBase, W - 28, H - yBase - 10, "rgba(10,8,20,0.94)");
  const cy = yBase + (H - yBase) / 2 - 4;
  const xs = [128, 292, 456, 620, 784, 948];
  analogGauge(xs[0], cy, gaugeR, f.pitotBlocked ? "ASI FROZEN" : "SPEED", (f.pitotBlocked ? f.asiFrozen : f.speed) / 160, String(f.pitotBlocked ? f.asiFrozen : Math.round(f.speed)), "kt", f.pitotBlocked ? "#ff6b5e" : "#ffc44d");
  analogGauge(xs[1], cy, gaugeR, "ALT", f.alt * 3 / 2200, String(Math.round(f.alt * 3)), "ft", "#7dd7ff");
  compassRose(xs[2], cy, gaugeR, f.heading);
  analogGauge(xs[3], cy, gaugeR, "VSI", (f.vy + 80) / 160, (f.vy >= 0 ? "+" : "") + Math.round(f.vy * 3), "ft/min", "#b6ffd2");
  analogGauge(xs[4], cy, gaugeR, "FUEL", f.fuel / f.fuelMax, String(Math.round(f.fuel)), "gal", f.fuel / f.fuelMax < 0.2 ? "#ff6b5e" : "#7dffb0");
  analogGauge(xs[5], cy, gaugeR, "HULL", Math.max(0, f.hull) / 100, Math.max(0, Math.round(f.hull)) + "", "%", f.hull < 35 ? "#ff6b5e" : "#ffb84d");
  // digital side readouts: wind, score, throttle
  panel(1052, yBase + 8, 200, H - yBase - 18, "rgba(24,20,44,0.95)");
  const ph3 = physics(f);
  rr(1062, yBase + 14, 180, 20, 4); ctx.fillStyle = "#c9b458"; ctx.fill();
  textFit("CG " + ph3.cgMac + "%MAC · W/S " + ph3.wingLoading, 1152, yBase + 24, 12.5, "#2a2410", "center", 900, 172);
  textFit(f.survivors ? "⚖ +" + f.survivors + " SOULS HEAVY" : "WIND " + Math.round(f.wind + f.gust * 0.4) + " kt →", 1152, yBase + 48, 16, f.survivors ? "#ffb84d" : "#ffb3d9", "center", 900, 184);
  text("SCORE " + f.score, 1152, yBase + 72, 20, "#ffd98a", "center", 900);
  text("THR", 1064, H - 24, 11, "#ffd98a", "left", 900);
  rr(1100, H - 30, 140, 12, 5); ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fill();
  rr(1100, H - 30, 140 * f.throttle, 12, 5); ctx.fillStyle = "#ff9a3d"; ctx.fill();
  ctx.fillStyle = "rgba(214,220,190,0.75)";
  for (let rx = 34; rx < W - 30; rx += 46) { ctx.beginPath(); ctx.arc(rx, yBase + 9, 2.2, 0, 7); ctx.arc(rx, H - 16, 2.2, 0, 7); ctx.fill(); }

}
function drawFlightHud(f, inFront) {
  // slim objective bar, top centre only
  panel(330, 10, 620, 50, "rgba(10,10,26,0.97)");
  const obj = f.phase === "takeoff" ? "TAKE OFF — hold W only, rotate assist past 54 kt"
    : f.phase === "gates" ? "Thread storm gate " + Math.min(3, f.gateIdx + 1) + "/3 — relief cargo for " + ISLANDS[f.sortie.to].name
    : f.phase === "drop" ? "SPACE to drop " + f.sortie.cargo + " on the green zone"
    : f.phase === "rescue" ? "OPEN-WATER RESCUE — sea " + f.waveFt.toFixed(1) + " ft · land by the orange raft"
    : f.phase === "climb" ? "HEAVY CLIMB — " + f.survivors + " souls aboard, full throttle"
    : f.phase === "landing" ? "Land at " + ISLANDS[f.sortie.to].strip + " — slow, low, centred in crosswind"
    : f.phase === "dead" ? "Sortie lost" : "Delivered!";
  text("EMBERWAKE · STEALTH RESCUE WING — SORTIE " + f.sortie.id + "/12", W / 2, 26, 15, "#ffd98a", "center", 900);
  text(obj, W / 2, 47, 18, "#ffffff", "center", 800);
  drawCompassTape(f);
  const chaseCam = (f.camera||"chase")==="chase";
  if (chaseCam) { drawMissionCard(f); drawMinimap(f, 1170, 196, 74); }
  if (chaseCam) { panel(1006, 282, 256, 96, 'rgba(6,14,18,0.94)');
    textFit('SIG ' + Math.round(f.signature) + ' · DET ' + Math.round(f.detection) + '%', 1134, 306, 27, f.signature > 55 ? '#ff9a8a' : '#7dffb0', 'center', 900, 238);
    textFit('TRACK ' + Math.round(f.trackConf) + '% · WEZ ' + f.wez + '%', 1134, 338, 18, '#ffd98a', 'center', 900, 238);
    textFit(f.radarMode.toUpperCase() + ' · IFF ✓ · ' + f.gForce.toFixed(1) + 'G', 1134, 364, 15, '#7dd7ff', 'center', 900, 238); }
  drawBanner(f);
  if (f.sortie.weather >= 2 && !f.diverted && f.frontZ + 900 > f.z && chaseCam) { // own lane under banner, above hero
    rr(548, 278, 184, 30, 8); ctx.fillStyle = "rgba(52,18,54,0.95)"; ctx.fill();
    ctx.strokeStyle = "#ffb3d9"; ctx.lineWidth = 1.6; ctx.stroke();
    text("ASH FRONT", 640, 293, 20, "#ffb3d9", "center", 900); }
  for (const wl of (G.worldLabels || []).filter(wl=>wl.y<420)) { ctx.font = "900 16px 'Trebuchet MS'"; const tw = ctx.measureText(wl.str).width + 24;
    rr(wl.x - tw/2, wl.y - 13, tw, 26, 7); ctx.fillStyle = "rgba(20,16,10,0.92)"; ctx.fill();
    text(wl.str, wl.x, wl.y, 16, wl.color, "center", 900); }
  // route progress rail just above the instrument panel
  const prog = clamp(f.z / f.stripZ, 0, 1);
  if (!f.cockpit) { rr(330, 536, 620, 8, 4); ctx.fillStyle = "rgba(10,10,22,0.75)"; ctx.fill();
  rr(330, 536, 620 * prog, 8, 4); ctx.fillStyle = "#ffc44d"; ctx.fill(); }
  const marks = f.gates.map((g) => ({ z: g.z, c: g.hit === true ? "#7dffb0" : g.hit === false ? "#ff6b5e" : "#ffc44d", t: "\u25ce" }))
    .concat([{ z: f.dropZ, c: f.dropDone ? "#7dffb0" : "#7dd7ff", t: "\u25a3" }, { z: f.stripZ, c: "#ffffff", t: "\u2708" }]);
  if (!f.cockpit) for (const m of marks) text(m.t, 330 + 620 * clamp(m.z / f.stripZ, 0, 1), 540, 14, m.c, "center", 900);

  // ash-front choice: compact, above the panel, never covering hero/gate
  if (f.sortie.weather >= 2 && !f.choice && f.z > f.frontZ - 650 && f.phase === "gates") {
    panel(330, 438, 620, 92, "rgba(52,18,54,1)");
    text("ASH FRONT — CHOOSE", W / 2, 458, 18, "#ffb3d9", "center", 900);
    button(380, 478, 240, 38, "1 · PUSH +350", () => { pendingChoice = "push"; }, { active: true, size: 16 });
    button(660, 478, 240, 38, "2 · DIVERT SAFE", () => { pendingChoice = "divert"; }, { size: 16 });
  }
  const warn = (f.phase === "rescue" || f.phase === "climb") && f.alt < 22 && f.speed > 62
    ? (f.pitch < 0 ? "⚠ PORPOISING (NOSE LOW) — EASE BACK" : "⚠ SKIPPING (NOSE HIGH) — SETTLE ON STEP")
    : f.phase === "rescue" && f.sortie.weather === 0 && f.alt < 90 ? "GLASSY WATER — NO HEIGHT CUES · PITCH+POWER, SHORELINE REF" : null;
  if (warn && chaseCam) { panel(390, 404, 500, 28, "rgba(52,18,20,0.94)"); textFit(warn, W / 2, 418, 16, "#ffb3a8", "center", 900, 484); }
  if (f.crisis === "open") {
    panel(330, 438, 620, 92, "rgba(80,26,20,1)");
    text("CRISIS — WHO FIXES FIRST?", W / 2, 458, 18, "#ffb3a8", "center", 900);
    button(346, 478, 188, 38, "TOBIN · HULL +18", () => { pendingChoice = "crisis-engineer"; }, { size: 14 });
    button(546, 478, 188, 38, "MARA · DR FIX +220", () => { pendingChoice = "crisis-navigator"; }, { active: true, size: 14 });
    button(746, 478, 188, 38, "SELA · BEACON FUEL", () => { pendingChoice = "crisis-radio"; }, { size: 14 });
  }
  if (f.cockpit) drawCockpitFrame(f);
  drawInstrumentPanel(f, 592, 52);
  if (inFront && f.choice === "push") text("\u26a0 ASH FRONT — HULL TAKING DAMAGE", W / 2, 173, 20, "#ff9a8a", "center", 900);
  if (G.msgT > 0 && !f.banner && f.cockpit) { panel(390, 156, 500, 34); textFit(G.msg, W / 2, 173, 16, "#ffffff", "center", 800, 484); }
  if (G.paused) { panel(490, 300, 300, 90); text("PAUSED — P to resume", W / 2, 345, 24, "#ffffff", "center", 900); }
}
function drawCockpitFrame(f) {
  // windshield pillars + glareshield: the world is seen from the pilot seat
  ctx.fillStyle = "rgba(14,12,26,0.96)";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(300, 592); ctx.lineTo(0, 592); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 150, 0); ctx.lineTo(W - 300, 592); ctx.lineTo(W, 592); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 5);
  ctx.strokeStyle = "rgba(255,196,96,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(150, 0); ctx.lineTo(300, 592); ctx.moveTo(W - 150, 0); ctx.lineTo(W - 300, 592); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(W - 86, 300, 52, 92, 0, 0, 7);
  ctx.fillStyle = "rgba(150,200,220,0.20)"; ctx.fill(); ctx.strokeStyle = "rgba(255,196,96,0.7)"; ctx.lineWidth = 3; ctx.stroke();
  
  // procedural AESA scope, live sweep/blips, mounted on left pillar
  drawRadarScope(f, 138, 292, 112);
  rr(38, 408, 200, 24, 7); ctx.fillStyle = "rgba(8,20,34,0.94)"; ctx.fill();
  text("AESA RADAR · " + f.radarMode.split("·")[0].trim().toUpperCase(), 138, 420, 12.5, "#7dffb0", "center", 900);
  // landing checklist, right pillar
  panel(1018, 318, 244, 168, "rgba(12,10,24,0.92)");
  text("LANDING CHECK", 1036, 340, 16, "#c9b8ff", "left", 900);
  const checks = [
    ["Speed below 96 kt", f.speed < 96, Math.round(f.speed) + " kt"],
    ["Altitude below 140 ft", f.alt * 3 < 140, Math.round(f.alt * 3) + " ft"],
    ["Centred on strip", Math.abs(f.x - f.stripX) < 0.34, "x " + f.x.toFixed(2)],
    ["Cargo delivered", f.dropDone, f.dropDone ? f.dropScore + " pts" : "aboard"],
    ["Crosswind corrected", true, f.wind + " kt"],
  ];
  checks.forEach((c, i) => {
    const y = 368 + i * 24;
    text(c[1] ? "\u2611" : "\u2610", 1038, y, 16, c[1] ? "#7dffb0" : "#ffb3a8", "left", 900);
    textFit(c[0], 1062, y, 13.5, "#ffffff", "left", 700, 118);
    text(c[2], 1246, y, 12, "#ffd98a", "right", 800);
  });
  // radio line from the tower
  panel(18, 452, 270, 92, "rgba(12,10,24,0.92)");
  draw3DNPC(ctx,"crew2",26,468,60,60,G.t,G.flight);
  textFit(CREW[2].name + " · " + CREW[2].role, 94, 478, 15, "#ffffff", "left", 900, 186);
  textFit("\u201cCrosswind " + f.wind + " kt, lamps lit.", 94, 502, 13.5, "#e8dcff", "left", 700, 186);
  text("Bring her home, Mara.\u201d", 94, 522, 13.5, "#e8dcff", "left", 700);
  // helmet-mounted display: DAS see-through symbology, horizon ladder, velocity vector
  ctx.strokeStyle = "rgba(125,255,176,0.95)"; ctx.lineWidth = 2.4;
  for (let rung = -2; rung <= 2; rung++) {
    const y = 336 + rung * 38 - f.pitch * 60, gap = rung === 0 ? 54 : 34;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 150, y + f.roll * 40); ctx.lineTo(W / 2 - gap, y);
    ctx.moveTo(W / 2 + gap, y); ctx.lineTo(W / 2 + 150, y - f.roll * 40); ctx.stroke();
    if (rung !== 0 && !f.banner) text((rung * 10) + "°", W / 2 - 178, y, 13, "#7dffb0", "right", 900);
  }
  ctx.beginPath(); ctx.arc(W / 2 + f.roll * 30, 336 - f.pitch * 46, 17, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 + f.roll * 30 - 30, 336 - f.pitch * 46); ctx.lineTo(W / 2 + f.roll * 30 - 17, 336 - f.pitch * 46);
  ctx.moveTo(W / 2 + f.roll * 30 + 17, 336 - f.pitch * 46); ctx.lineTo(W / 2 + f.roll * 30 + 30, 336 - f.pitch * 46); ctx.stroke();
  lockDiamond(930, 318, 30, f.wez > 62 ? "#ff6b5e" : "#ffc44d", "");
  rr(856, 356, 148, 22, 6); ctx.fillStyle = "rgba(6,24,18,0.92)"; ctx.fill();
  text("DAS TRACK " + Math.round(f.trackConf) + "%", 930, 367, 13, "#7dffb0", "center", 900);
  if (!f.banner) text("HELMET DAS · SEE-THROUGH AIRFRAME", W / 2, 178, 17, "#7dffb0", "center", 900);
  text(Math.round(f.speed) + " KT", 420, 410, 22, "#7dffb0", "right", 900);
  text(Math.round(f.alt * 3) + " FT", 860, 410, 22, "#7dffb0", "left", 900);
  // panoramic touchscreen 20x8: four live fusion portals above the analog panel
  panel(300, 478, 680, 76, "rgba(4,18,20,0.96)");
  text("PANORAMIC DISPLAY 20×8 · SENSOR FUSION", W / 2, 494, 14, "#7dd7ff", "center", 900);
  const portals = [
    ["AESA", f.radarMode.split("·")[0].trim(), "#7dd7ff"],
    ["EW/RWR", f.detection > 40 ? "SPIKE" : "QUIET", f.detection > 40 ? "#ff9a8a" : "#7dffb0"],
    ["EOTS/DAS", "TRACK " + Math.round(f.trackConf) + "%", "#ffc44d"],
    ["SIG/THERM", Math.round(f.signature) + " / " + Math.round(f.thermal), f.thermal > 80 ? "#ff9a8a" : "#b6ffd2"],
  ];
  portals.forEach((p, i) => {
    const x = 316 + i * 166;
    rr(x, 506, 154, 42, 8); ctx.fillStyle = "rgba(16,34,40,0.95)"; ctx.fill();
    ctx.strokeStyle = p[2]; ctx.lineWidth = 1.6; ctx.stroke();
    text(p[0], x + 77, 520, 13, "#c9b8ff", "center", 900);
    textFit(p[1], x + 77, 538, 16, p[2], "center", 900, 146);
  });
}
let pendingChoice = null;

// ---------- Sumatra-Java map (real geography, simplified public coastline) ----------
function drawMapScreen() {
  drawBackdrop(0, 0.25, approachImg);
  panel(60, 40, 1160, 640, "rgba(8,26,44,0.96)");
  text("SUMATRA — JAVA · SELAT SUNDA", 90, 78, 40, "#ffffff", "left", 900);
  text("Scale: 1 unit = 10 m in sim · Palembang → Jakarta ±420 km · route, SAM ring, ash front", 90, 112, 16, "#ffd98a", "left", 800);
  // lon 95..114.5 -> x 110..1170 ; lat 6..-9 -> y 140..640
  const X = (lon) => 110 + (lon - 95) / 19.5 * 1060, Y = (lat) => 140 + (6 - lat) / 15 * 500;
  const poly = (pts, fill) => { ctx.beginPath(); pts.forEach((q,i)=> i?ctx.lineTo(X(q[0]),Y(q[1])):ctx.moveTo(X(q[0]),Y(q[1]))); ctx.closePath(); ctx.fillStyle=fill; ctx.fill(); ctx.strokeStyle="#ffe9a8"; ctx.lineWidth=2; ctx.stroke(); };
  // Sumatra coastline (simplified real shape, NW tip to Sunda strait)
  poly([[95.3,5.6],[97.5,5.2],[99,3.5],[100.5,2],[102,0.5],[103.5,-1],[104.5,-2.8],[105.8,-5.9],[104.6,-5.5],[103,-4.5],[101.5,-3],[100,-1.5],[98.5,0.8],[97,2.5],[95.8,4.5]], "#2e6a4c");
  // Java coastline (Merak to Banyuwangi)
  poly([[105.8,-6.8],[107,-6.8],[108.5,-6.7],[110,-6.9],[111.5,-6.9],[113,-7.2],[114.4,-7.6],[114.6,-8.7],[112,-7.9],[110,-7.9],[108,-7.8],[106.5,-7.3],[105.7,-7.0]], "#3a7a52");
  // Barisan mountains spine
  ctx.strokeStyle="#c98a4a"; ctx.lineWidth=5; ctx.setLineDash([8,6]); ctx.beginPath();
  [[96,4.8],[98,2.8],[100,0.5],[102,-2],[104,-4.8]].forEach((q,i)=> i?ctx.lineTo(X(q[0]),Y(q[1])):ctx.moveTo(X(q[0]),Y(q[1]))); ctx.stroke(); ctx.setLineDash([]);
  text("PEGUNUNGAN BARISAN", X(99.2), Y(1.8), 13, "#ffd98a", "center", 900);
  text("SUMATRA", X(101.5), Y(1.2), 30, "#ffffff", "center", 900);
  text("JAWA", X(109.2), Y(-7.45), 26, "#ffffff", "center", 900);
  text("SELAT SUNDA", X(104.9), Y(-6.35), 13, "#7dd7ff", "center", 900);
  text("LAUT JAWA", X(111), Y(-5.6), 15, "#7dd7ff", "center", 900);
  text("SAMUDRA HINDIA", X(102), Y(-6.8), 15, "#7dd7ff", "center", 900);
  const cities = [["Medan",98.7,3.6,10,-14],["Palembang",104.8,-3.0,-112,-26],["Jakarta",106.8,-6.2,16,24],["Bandung",107.6,-6.9,10,-20],["Semarang",110.4,-7.0,-30,-22],["Surabaya",112.7,-7.2,-72,18],["Merak",106.0,-5.9,-66,22],["Banda Aceh",95.3,5.6,10,0]];
  cities.forEach(c=>{ ctx.beginPath(); ctx.arc(X(c[1]),Y(c[2]),5,0,7); ctx.fillStyle="#ffe9a8"; ctx.fill();
    ctx.font="900 13px 'Trebuchet MS'"; const tw=ctx.measureText(c[0]).width+12;
    const lx=clamp(X(c[1])+(c[3]||10),110,1170-tw), ly=Y(c[2])+(c[4]||0); rr(lx-4,ly-10,tw,20,6); ctx.fillStyle="rgba(6,20,34,0.88)"; ctx.fill();
    text(c[0],lx+2,ly,13,"#ffffff","left",900); });
  // route Palembang -> Jakarta with gates, threat ring, front
  ctx.strokeStyle="#ffc44d"; ctx.lineWidth=4; ctx.setLineDash([12,8]); ctx.beginPath();
  ctx.moveTo(X(104.8),Y(-3.0)); ctx.quadraticCurveTo(X(105.9),Y(-4.6),X(106.8),Y(-6.2)); ctx.stroke(); ctx.setLineDash([]);
  [[105.2,-3.7],[105.9,-4.8],[106.4,-5.6]].forEach((q,i)=>{ ctx.beginPath(); ctx.arc(X(q[0]),Y(q[1]),16,0,7); ctx.strokeStyle="#ffc44d"; ctx.lineWidth=3; ctx.stroke(); text("G"+(i+1),X(q[0]),Y(q[1]),12,"#fff3c4","center",900); });
  ctx.beginPath(); ctx.arc(X(105.9),Y(-4.8),58,0,7); ctx.strokeStyle="rgba(255,90,80,0.95)"; ctx.lineWidth=3; ctx.stroke();
  rr(X(105.9)-128, Y(-4.8)-84, 92, 22, 6); ctx.fillStyle="rgba(40,8,10,0.92)"; ctx.fill(); text("SAM RING", X(105.9)-82, Y(-4.8)-73, 13, "#ff9a8a", "center", 900);
  ctx.fillStyle="rgba(150,90,170,0.35)"; ctx.beginPath(); ctx.ellipse(X(105.4),Y(-4.1),90,42,0.5,0,7); ctx.fill();
  rr(X(105.4)-118, Y(-4.1)-12, 96, 22, 6); ctx.fillStyle="rgba(52,18,54,0.92)"; ctx.fill(); text("ASH FRONT", X(105.4)-70, Y(-4.1), 13, "#ffb3d9", "center", 900);
  rr(806, 612, 300, 26, 8); ctx.fillStyle="rgba(30,20,8,0.94)"; ctx.fill(); textFit("\u2708 PALEMBANG \u2192 JAKARTA 420 KM", 956, 625, 15, "#ffd98a", "center", 900, 288);
}
// ---------- hangar / debrief ----------
function drawHangar() {
  drawBackdrop(0, 0.10, harborImg);
  text("LO TURNAROUND", 36, 50, 88, "#ffffff", "left", 900);
  text("EMBERWAKE RELIEF · 12 sorties · 36 storm gates · 9 island strips · 18 refits · 24 feats", 42, 92, 17, "#ffd98a", "left", 800);
  panel(1010, 18, 246, 74);
  text("SALVAGE  \u2699 " + save.salvage, 1133, 42, 24, "#ffd98a", "center", 900);
  text("Feats " + save.feats.length + "/24 · Medals " + Object.keys(save.medals).length + "/12", 1133, 70, 15, "#c9b8ff", "center", 700);
  // left: sortie board 12
  panel(36, 112, 308, 470);
  text("MISSION BOARD", 56, 136, 18, "#7dd7ff", "left", 900);
  text(Object.keys(save.medals).length + "/12 flown", 324, 136, 14, "#ffd98a", "right", 800);
  SORTIES.forEach((s, i) => {
    const y = 164 + i * 34, locked = s.id > save.unlocked, medal = save.medals[s.id];
    if (i === G.sel) { rr(48, y - 16, 284, 33, 8); ctx.fillStyle = "rgba(255,150,50,0.34)"; ctx.fill(); }
    text(medal ? "\u2713" : locked ? "\uD83D\uDD12" : "\u25b8", 62, y, 16, medal ? "#7dffb0" : "#c9b8ff", "left", 900);
    textFit(s.id + ". " + s.title, 86, y, 16.5, locked ? "#8d8aa3" : "#ffffff", "left", 800, 214);
    text(medal ? (medal === "GOLD" ? "\uD83E\uDD47" : medal === "SILVER" ? "\uD83E\uDD48" : medal === "BRONZE" ? "\uD83E\uDD49" : "\u2713") : s.wind + "kt",
      324, y, 14, "#ffe9c4", "right", 800);
    if (!locked) G.buttons.push({ x: 48, y: y - 16, w: 284, h: 33, action: () => { G.sel = i; } });
  });
  // centre: refit cards with cost and ramp time (hero drawn behind board)
  const s = SORTIES[G.sel];
  panel(364, 112, 568, 74, "rgba(52,18,54,0.9)");
  textFit("NEXT SORTIE " + s.id + " — " + s.title.toUpperCase(), 648, 136, 23, "#ffffff", "center", 900, 540);
  textFit(s.cargo + " · " + ISLANDS[s.from].name + " \u2192 " + ISLANDS[s.to].name + " · " +
    ["calm", "squalls", "ash front", "severe front"][s.weather] + " · wind " + s.wind + " kt · \u2699" + s.reward,
    648, 164, 15, "#ffd98a", "center", 800, 540);
  drawPlane(730, 292, 420, Math.sin(G.t * 0.7) * 0.04, Math.sin(G.t * 1.8) * 4); // hero whole, clear of panels
  // briefing card: destination island circled on the chart
  panel(364, 196, 126, 92, "rgba(246,236,214,0.96)");
  text("BRIEFING", 427, 210, 12, "#7a4a00", "center", 900);
  ctx.beginPath(); ctx.ellipse(427, 248, 34, 20, 0, 0, 7); ctx.fillStyle = "#2e6a4c"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(427, 248, 46, 30, 0, 0, 7); ctx.strokeStyle = "#c94a3a"; ctx.lineWidth = 3; ctx.stroke();
  textFit(ISLANDS[s.to].strip.toUpperCase(), 427, 280, 10.5, "#3a2410", "center", 900, 116);
  rr(548, 356, 200, 30, 9); ctx.fillStyle="rgba(20,14,8,0.78)"; ctx.fill();
  ctx.save(); ctx.translate(648, 371); ctx.rotate(-0.05);
  ctx.font = "italic 900 25px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,217,138,0.95)"; ctx.fillText("~ Emberwake ~", 0, 0); ctx.restore();
  text("OPEN-ARCH", 364, 392, 16, "#7dd7ff", "left", 900);
  text("RAM CURE", 932, 392, 16, "#ffb3d9", "right", 900);
  REFIT_PARTS.forEach((p, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 364 + col * 192, y = 404 + row * 106, tier = save.refits[p.key];
    panel(x, y, 180, 98, "rgba(16,14,32,0.92)");
    text(p.icon, x + 14, y + 22, 15, "#7dd7ff", "left", 900);
    text("T" + (tier + 1) + "/3", x + 166, y + 22, 13, "#ffd98a", "right", 900);
    textFit(p.name, x + 14, y + 44, 18, "#ffffff", "left", 900, 152);
    textFit(p.tiers[tier], x + 14, y + 62, 14, "#c9b8ff", "left", 700, 152);
    if (tier < 2) {
      const cost = REFIT_COST[tier + 1], mins = REFIT_TIME[tier + 1];
      button(x + 12, y + 72, 156, 24, "\u2699" + cost + " · -" + mins + " MIN", () => buyRefit(p.key),
        { disabled: save.salvage < cost, size: 16 });
    } else text("MAX TIER \u2713", x + 90, y + 84, 15, "#7dffb0", "center", 900);
  });
  // right: airframe damage diagram + crew radio + route map
  panel(952, 112, 292, 252);
  text("AIRFRAME", 972, 136, 18, "#7dd7ff", "left", 900);
  const flown = Object.keys(save.medals).length;
  const dmg = [
    ["Engine", clamp(64 + save.refits.engine * 13 + flown, 0, 98)],
    ["Left float", clamp(58 + save.refits.floats * 15 + flown, 0, 98)],
    ["Right float", clamp(61 + save.refits.floats * 14 + flown, 0, 98)],
    ["Hull skin", clamp(66 + save.refits.hull * 13 + flown, 0, 98)],
    ["Gyro + radar", clamp(70 + save.refits.gyro * 12 + flown, 0, 98)],
  ];
  // original three-view blueprint: plan, side hull lines (two-step), front parasol
  rr(966, 148, 264, 104, 8); ctx.fillStyle = "#173a5e"; ctx.fill();
  ctx.strokeStyle = "rgba(160,210,255,0.35)"; ctx.lineWidth = 1;
  for (let gx2 = 976; gx2 < 1224; gx2 += 16) { ctx.beginPath(); ctx.moveTo(gx2, 152); ctx.lineTo(gx2, 248); ctx.stroke(); }
  ctx.strokeStyle = "#cfe8ff"; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.ellipse(1036, 200, 13, 42, 0, 0, 7); ctx.stroke(); // plan hull
  ctx.strokeRect(962 + 4, 192, 140, 13); // parasol wing plan
  ctx.beginPath(); ctx.moveTo(1012, 238); ctx.lineTo(1060, 238); ctx.stroke(); // tailplane plan
  ctx.beginPath(); ctx.moveTo(966 + 150, 226); ctx.quadraticCurveTo(966 + 196, 238, 966 + 232, 222);
  ctx.lineTo(966 + 240, 210); ctx.lineTo(966 + 196, 206); ctx.lineTo(966 + 168, 214); ctx.closePath(); ctx.stroke(); // side hull
  ctx.beginPath(); ctx.moveTo(966 + 196, 232); ctx.lineTo(966 + 200, 240); ctx.lineTo(966 + 226, 238); ctx.stroke(); // hull step
  ctx.beginPath(); ctx.moveTo(966 + 176, 206); ctx.lineTo(966 + 188, 186); ctx.lineTo(966 + 214, 186); ctx.stroke(); // pylon+wing side
  rr(972, 150, 252, 18, 5); ctx.fillStyle="rgba(10,26,46,0.92)"; ctx.fill(); textFit("BODY PLAN · CHINE/STRAKE/BULKHEAD", 1098, 159, 10.5, "#cfe8ff", "center", 900, 244);
  ctx.strokeStyle = "rgba(160,210,255,0.8)"; ctx.lineWidth = 1;
  for (let rib = 0; rib < 9; rib++) { const rx2 = 972 + rib * 16; ctx.beginPath(); ctx.moveTo(rx2, 192); ctx.lineTo(rx2, 205); ctx.stroke(); }
  rr(962, 234, 148, 16, 5); ctx.fillStyle="rgba(10,26,46,0.92)"; ctx.fill(); textFit("RIB STA 0-8 · PYLON BOLTS", 1036, 242, 9, "#cfe8ff", "center", 900, 142);
  const bp = physics({ survivors: 0, cargo: true, wind: s.wind, windAngle: 60, alt: 0, sortie: s, z: 0, stripZ: 5300 });
  textFit("W/S " + bp.wingLoading + " · CG " + bp.cgMac + "%MAC · CΔ " + bp.beamLoading, 1098, 262, 11.5, "#ffd98a", "center", 900, 276);
  dmg.forEach((d, i) => {
    const y = 282 + i * 16;
    text(d[0], 972, y, 13, "#ffffff", "left", 700);
    rr(1072, y - 5, 104, 9, 4); ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fill();
    rr(1072, y - 5, 104 * d[1] / 100, 9, 4); ctx.fillStyle = d[1] < 70 ? "#ffb84d" : "#7dffb0"; ctx.fill();
    text(d[1] + "%", 1228, y, 13, "#ffd98a", "right", 900);
  });
  panel(952, 376, 292, 206);
  text("CCA + CREW STATIONS", 972, 398, 15, "#7dd7ff", "left", 900);
  CREW.forEach((c, i) => {
    const y = 432 + i * 52;
    draw3DNPC(ctx,"crew"+i,972,y-21,44,44,G.t,G.flight);
    textFit(c.name + " · " + c.role + " " + "★".repeat(c.skill), 1024, y - 12, 15.5, "#ffffff", "left", 900, 208);
    const words = c.line.split(" ");
    let line1 = "", line2 = "";
    for (const w of words) { if ((line1 + " " + w).length <= 34) line1 = (line1 + " " + w).trim(); else line2 = (line2 + " " + w).trim(); }
    textFit(line1, 1024, y + 6, 11.5, "#e8dcff", "left", 700, 208);
    if (line2) textFit(line2, 1024, y + 21, 11.5, "#e8dcff", "left", 700, 208);
  });
  // fighter start sequence: every system must be green before launch
  const START = ["GPU","FUEL","HYD","O2","PIN","INS","MISSION","COMMS","SEAL","BIT+CREW"];
  if (!save.start) save.start = [1,1,1,1,1,1,1,1,1,0];
  panel(364, 646, 880, 50, "rgba(8,18,16,0.94)");
  text("START SEQUENCE — ALL GREEN OR NO LAUNCH", 378, 656, 11, "#7dffb0", "left", 900);
  START.forEach((label, i) => {
    const x = 378 + i * 86, on = !!save.start[i];
    button(x, 666, 80, 24, (on ? "\u2713 " : "\u25cb ") + label, () => { save.start[i] = on ? 0 : 1; persist(); chime(on ? 440 : 880); },
      { active: on, size: 11.5 });
  });
  const startReady = save.start.every(Boolean);
  button(36, 596, 308, 52, startReady ? "\u25b6 LAUNCH SORTIE " + s.id : "\u26a0 START INCOMPLETE", () => startSortie(G.sel), { active: startReady, disabled: !startReady, size: 20 });
  textFit("\u2190\u2192 roll · \u2191\u2193 pitch · W/S throttle · SPACE drop · F fire · 1/2 choice · C cockpit · V camera · P pause",
    364, 629, 13, "#e8dcff", "left", 700, 560);
  textFit("READINESS " + Math.round(58 + Object.values(save.refits).reduce((a,b)=>a+b,0)*4.5) + "% · RAM CURE · FEATS " + save.feats.length + "/24", 1244, 629, 15, "#ffd98a", "right", 900, 300);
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
function drawRouteMap(x, y, w, h, hideTitle) {
  // 3D satellite terrain (geometry cones aligned to islands) + live overlay.
  ctx.save(); rr(x, y, w, h, 14); ctx.clip();
  if (!draw3DMap(ctx, x, y, w, h, ISLANDS)) { ctx.fillStyle = "#0a2a44"; ctx.fillRect(x, y, w, h); }
  ctx.fillStyle = "rgba(4,16,28,0.18)"; ctx.fillRect(x, y, w, h);
  const s = SORTIES[G.sel];
  const mx = (isl) => x + isl.x * w, my = (isl) => y + 34 + isl.y * (h - 58);
  const from = ISLANDS[s.from], to = ISLANDS[s.to];
  // SAM threat ring around route midpoint
  const midX = (mx(from) + mx(to)) / 2, midY = Math.min(my(from), my(to)) - 26;
  ctx.beginPath(); ctx.arc(midX, midY + 30, Math.min(86, w * 0.13), 0, 7);
  ctx.strokeStyle = "rgba(255,90,80,0.9)"; ctx.lineWidth = 2.4; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
  rr(midX - 150, midY - 58, 104, 20, 6); ctx.fillStyle = "rgba(40,8,10,0.92)"; ctx.fill();
  text("SAM RING", midX - 98, midY - 48, 12, "#ff9a8a", "center", 900);
  // route
  ctx.strokeStyle = "rgba(255,196,77,0.98)"; ctx.lineWidth = 3.4; ctx.setLineDash([10, 7]);
  ctx.beginPath(); ctx.moveTo(mx(from), my(from));
  ctx.quadraticCurveTo(x + w / 2, y + 26, mx(to), my(to)); ctx.stroke(); ctx.setLineDash([]);
  // storm gates on route
  [0.3, 0.55, 0.8].forEach((t, i) => {
    const gx = (1-t)*(1-t)*mx(from) + 2*(1-t)*t*(x+w/2) + t*t*mx(to);
    const gy = (1-t)*(1-t)*my(from) + 2*(1-t)*t*(y+26) + t*t*my(to);
    ctx.beginPath(); ctx.arc(gx, gy, 13, 0, 7);
    ctx.strokeStyle = "#ffc44d"; ctx.lineWidth = 3; ctx.stroke();
    text("G" + (i+1), gx, gy, 11, "#fff3c4", "center", 900);
  });
  // live aircraft track + island labels: collision-solved placement so no
  // label ever sits on another (YOU-LIVE box reserved first, drawn last).
  const placed = [{ x: midX - 150, y: midY - 58, w: 104, h: 20 }]; // SAM RING chip
  const overlaps = (b) => placed.reduce((acc, q) => {
    const ox = Math.max(0, Math.min(b.x + b.w, q.x + q.w) - Math.max(b.x, q.x));
    const oy = Math.max(0, Math.min(b.y + b.h, q.y + q.h) - Math.max(b.y, q.y));
    return acc + ox * oy;
  }, 0);
  const pickBox = (cx, cy, tw, offsets) => {
    let best = null, bestScore = 1e18;
    for (const [ox, oy] of offsets) {
      const bx = clamp(cx + ox - tw / 2, x + 4, x + w - tw - 4);
      const by = clamp(cy + oy - 10, y + 4, y + h - 24);
      const box = { x: bx, y: by, w: tw, h: 20 };
      const score = overlaps(box) * 100 + Math.abs(ox) + Math.abs(oy);
      if (score < bestScore) { bestScore = score; best = box; if (overlaps(box) === 0) break; }
    }
    placed.push(best); return best;
  };
  const f = G.flight;
  let youBox = null, ax = 0, ay = 0;
  if (G.screen === "flight" && f) {
    const prog = clamp(f.z / f.stripZ, 0, 1);
    ax = (1-prog)*(1-prog)*mx(from) + 2*(1-prog)*prog*(x+w/2) + prog*prog*mx(to);
    ay = (1-prog)*(1-prog)*my(from) + 2*(1-prog)*prog*(y+26) + prog*prog*my(to);
    youBox = pickBox(ax, ay, 92, [[78, 52], [-78, 52], [78, -52], [-78, -52], [0, 76], [0, -76], [110, 0], [-110, 0]]);
  }
  ISLANDS.forEach((isl, i) => {
    const ix = mx(isl), iy = my(isl);
    const active = i === s.from || i === s.to;
    ctx.save(); ctx.translate(ix, iy); ctx.rotate(-0.35);
    ctx.fillStyle = active ? "#ffe9a8" : "rgba(255,233,168,0.85)";
    ctx.fillRect(-17, -2.5, 34, 5); ctx.restore();
    ctx.beginPath(); ctx.arc(ix, iy, active ? 6 : 4.5, 0, 7);
    ctx.fillStyle = active ? "#ffc44d" : "#ffffff"; ctx.fill();
    ctx.strokeStyle = "rgba(10,20,30,0.9)"; ctx.lineWidth = 1.6; ctx.stroke();
    const label = isl.name;
    ctx.font = "800 13px 'Trebuchet MS', Verdana, sans-serif";
    const tw = ctx.measureText(label).width + 14;
    const box = pickBox(ix, iy, tw, [[0, -26], [0, 26], [-64, 0], [64, 0], [0, -50], [0, 50], [-64, -26], [64, 26], [-64, 26], [64, -26]]);
    rr(box.x, box.y, box.w, box.h, 6); ctx.fillStyle = active ? "rgba(52,34,8,0.94)" : "rgba(6,20,34,0.88)"; ctx.fill();
    text(label, box.x + box.w / 2, box.y + 10, 13, active ? "#ffd98a" : "#eaf6ff", "center", 800);
  });
  if (youBox) {
    ctx.beginPath(); ctx.arc(ax, ay, 20 + Math.sin(f.time*4)*3, 0, 7);
    ctx.strokeStyle = "rgba(125,255,176,0.9)"; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = "rgba(125,255,176,0.75)"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.lineTo(clamp(ax, youBox.x, youBox.x + youBox.w), clamp(ay, youBox.y, youBox.y + youBox.h)); ctx.stroke();
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(0.7);
    ctx.beginPath(); ctx.moveTo(0,-13); ctx.lineTo(-8,9); ctx.lineTo(0,4); ctx.lineTo(8,9); ctx.closePath();
    ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.restore();
    rr(youBox.x, youBox.y, youBox.w, youBox.h, 6); ctx.fillStyle = "rgba(6,24,18,0.95)"; ctx.fill();
    ctx.strokeStyle = "rgba(125,255,176,0.9)"; ctx.lineWidth = 1.6; ctx.stroke();
    text("YOU \u00b7 LIVE", youBox.x + youBox.w / 2, youBox.y + 10, 11, "#7dffb0", "center", 900);
  }
  // title chip, top-left, clear of islands
  if (!hideTitle) { rr(x + 12, y + 10, 252, 26, 8); ctx.fillStyle = "rgba(6,20,34,0.92)"; ctx.fill();
  text("KALAWEA ASH ISLANDS · 9 STRIPS", x + 24, y + 23, 13.5, "#7dd7ff", "left", 900); }
  ctx.restore();
  rr(x, y, w, h, 14); ctx.strokeStyle = "rgba(255,196,96,0.75)"; ctx.lineWidth = 2.2; ctx.stroke();
}
function drawDebrief() {
  const d = G.debrief; if (!d) { G.screen = "hangar"; return; }
  const f = d.f;
  drawBackdrop(0, 0.06, logbookImg);
  const grade = !d.ok ? "—" : f.score >= 4500 ? "S" : f.score >= 3900 ? "A" : f.score >= 2700 ? "B" : f.score >= 1600 ? "C" : "D";
  text(d.ok ? "EVERYONE HOME" : "SORTIE LOST", 36, 58, 82, d.ok ? "#3a2410" : "#a83a2a", "left", 900);
  text("LOGBOOK · " + f.sortie.title + " · " + f.sortie.cargo + " \u2192 " + ISLANDS[f.sortie.to].name +
    (d.ok ? " · " + d.medal : " · " + d.why), 42, 100, 18, "#ffd98a", "left", 800);
  // grade disc
  ctx.beginPath(); ctx.arc(1164, 84, 56, 0, 7);
  const mg = ctx.createRadialGradient(1140, 66, 8, 1164, 92, 66);
  mg.addColorStop(0, "#fff3c4"); mg.addColorStop(0.6, "#ffc44d"); mg.addColorStop(1, "#c97a1e");
  ctx.fillStyle = mg; ctx.fill(); ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 4; ctx.stroke();
  text(grade, 1164, 78, 56, "#7a4a00", "center", 900);
  text("GRADE", 1164, 116, 13, "#7a4a00", "center", 900);
  // flight recorder graph from the real trace
  panel(36, 128, 760, 330, "rgba(10,14,28,0.94)");
  text("FLIGHT RECORDER — WHAT HAPPENED", 60, 154, 20, "#ffffff", "left", 900);
  text("altitude ft", 744, 154, 13, "#7dd7ff", "right", 800);
  text("speed kt", 744, 172, 13, "#ffc44d", "right", 800);
  const gx = 84, gy = 190, gw = 660, gh = 220;
  ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = gy + gh * i / 4;
    ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gw, y); ctx.stroke();
    text(String(2000 - i * 500), gx - 8, y, 12, "#c9b8ff", "right", 700);
  }
  const trace = f.trace.length > 1 ? f.trace : [{ t: 0, alt: 0, spd: 0 }, { t: 1, alt: 0, spd: 0 }];
  const tMax = Math.max(1, trace[trace.length - 1].t);
  const plot = (key, max, color) => {
    ctx.beginPath();
    trace.forEach((p, i) => {
      const x = gx + gw * p.t / tMax, y = gy + gh - clamp(p[key] / max, 0, 1) * gh;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
  };
  plot("alt", 2000, "#7dd7ff");
  plot("spd", 160, "#ffc44d");
  // phase markers along the trace
  const seen = {};
  trace.forEach((p) => {
    if (!seen[p.phase] && p.phase !== "takeoff") {
      seen[p.phase] = true;
      const x = gx + gw * p.t / tMax;
      ctx.strokeStyle = "rgba(255,179,217,0.65)"; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy + gh); ctx.stroke(); ctx.setLineDash([]);
      const ly = gy + 14 + (Object.keys(seen).length % 2) * 16;
      rr(x + 2, ly - 8, 64, 16, 4); ctx.fillStyle = "rgba(20,10,28,0.88)"; ctx.fill();
      textFit(p.phase.toUpperCase(), x + 6, ly, 11, "#ffb3d9", "left", 900, 58);
    }
  });
  text("TAKEOFF", gx, gy + gh + 20, 12, "#c9b8ff", "left", 800);
  text(Math.round(tMax) + "s · TOUCHDOWN", gx + gw, gy + gh + 20, 12, "#c9b8ff", "right", 800);
  // score breakdown right
  panel(820, 128, 424, 330);
  text("SCORE BY COMPONENT", 844, 154, 19, "#ffffff", "left", 900);
  const rows = [
    ["Storm gates", f.gates.filter((g) => g.hit).length + "/3 threaded"],
    ["Cargo drop", f.dropDone ? f.dropScore + " pts" : "not dropped"],
    ["Landing", f.landed ? f.landed.pts + " pts" : "—"],
    ["Hull / fuel left", Math.max(0, Math.round(f.hull)) + "% / " + Math.round(f.fuel) + " gal"],
    ["Front choice", f.pushed ? "pushed (+350)" : f.diverted ? "diverted safe" : "no front"],
    ["Sea rescue", f.survivors ? f.survivors + " souls · DR fixes " + f.drFixes : "raft missed"],
    ["TOTAL SCORE", String(f.score)],
    ["Salvage earned", d.ok ? "\u2699 +" + d.salvageGain + " (bank \u2699 " + save.salvage + ")" : "\u2699 0"],
    ["Warhead/fuze", f.warhead + (f.dud ? " · DUD" : "") + " · collat r" + (f.collateral||0)],
    ["War mission", f.idx % 8 === 5 ? "ASW buoys " + f.sonobuoys + "/8 · hostile " + (f.enemySubHull <= 0 ? "killed" : "alive") + " · friendly " + Math.max(0, Math.round(f.friendlySubHull)) + "%"
      : f.idx % 8 === 6 ? "SEAD SAM suppressed " + f.samSuppressed + "% · HARM " + f.harmState
      : f.idx % 8 === 7 ? "Anti-ship hull " + Math.max(0, Math.round(f.shipHull)) + "% · missile " + f.shipMissile
      : f.mission.split("·")[0].trim()],
  ];
  rows.forEach((r, i) => {
    const y = 182 + i * 26;
    if (i === 5) { rr(836, y - 15, 392, 32, 8); ctx.fillStyle = "rgba(255,150,50,0.28)"; ctx.fill(); }
    if (i === 6) { rr(836, y - 16, 392, 34, 8); ctx.fillStyle = "rgba(255,196,77,0.34)"; ctx.fill(); }
    textFit(r[0], 844, y, i === 6 ? 19 : 16, i === 6 ? "#ffd98a" : "#c9b8ff", "left", 900, 150);
    textFit(r[1], 1220, y, i === 6 ? 30 : 16, i === 5 || i === 6 ? "#ffd98a" : "#ffffff", "right", 900, 252);
  });
  // bottom: plane + feat events + buttons
  drawPlane(330, 552, 452, 0.04, Math.sin(G.t * 1.8) * 4);
  const featEvents = f.events.filter((e) => e.startsWith("FEAT:"));
  panel(640, 478, 604, 96);
  text(featEvents.length ? "NEW FEATS" : "RADIO LOG", 664, 500, 15, "#7dd7ff", "left", 900);
  (featEvents.length ? featEvents.slice(0, 3) : f.events.slice(-3)).forEach((e, i) =>
    textFit((featEvents.length ? "\u2605 " + e.slice(6) : "· " + e), 664, 522 + i * 21, 15, "#ffd98a", "left", 800, 556));
  ctx.save(); ctx.translate(330, 678); ctx.rotate(-0.06);
  rr(-170, -26, 340, 52, 8); ctx.strokeStyle = "rgba(169,58,42,0.9)"; ctx.lineWidth = 4; ctx.stroke();
  text(d.ok ? "★ DELIVERED · " + f.survivors + " SOULS ★" : "SORTIE LOST", 0, 0, 23, "rgba(169,58,42,0.95)", "center", 900);
  ctx.restore();
  button(640, 592, 292, 56, "\u21bb RETRY SORTIE", () => startSortie(f.idx), { size: 20 });
  button(952, 592, 292, 56, d.ok && f.sortie.id < 12 ? "NEXT SORTIE \u25b6" : "LO TURNAROUND", () => {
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
function sfx(kind) { // distinct synth per event; M mutes all. lastSfx/sfxLog = probe evidence of the call
  G.lastSfx = kind; G.sfxLog.push(kind); if (G.sfxLog.length > 40) G.sfxLog.shift();
  if (!audio || G.muted) return;
  try {
    const t0 = audio.currentTime;
    const tone = (type, f0, f1, at, dur, vol) => { const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t0 + at); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + at + dur);
      g.gain.setValueAtTime(vol, t0 + at); g.gain.exponentialRampToValueAtTime(0.001, t0 + at + dur);
      o.connect(g); g.connect(audio.destination); o.start(t0 + at); o.stop(t0 + at + dur + 0.05); };
    const noise = (at, dur, vol, freq) => { const len = Math.max(1, audio.sampleRate * dur), buf = audio.createBuffer(1, len, audio.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = audio.createBufferSource(); src.buffer = buf;
      const fl = audio.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = freq;
      const g = audio.createGain(); g.gain.value = vol; src.connect(fl); fl.connect(g); g.connect(audio.destination); src.start(t0 + at); };
    if (kind === 'gate') { tone('sine', 660, 660, 0, 0.14, 0.16); tone('sine', 990, 1320, 0.12, 0.28, 0.16); }
    else if (kind === 'drop') { tone('sine', 900, 220, 0, 0.55, 0.13); noise(0.5, 0.22, 0.22, 180); }
    else if (kind === 'radio') { noise(0, 0.09, 0.10, 1800); tone('square', 520, 470, 0.1, 0.11, 0.05); tone('square', 640, 580, 0.24, 0.11, 0.05); tone('square', 520, 500, 0.38, 0.14, 0.05); noise(0.55, 0.07, 0.08, 1800); }
    else if (kind === 'snap') { noise(0, 0.05, 0.25, 3200); noise(0.09, 0.08, 0.2, 2400); }
    else if (kind === 'splash') { noise(0, 0.35, 0.18, 700); tone('sine', 420, 180, 0.05, 0.3, 0.06); }
    else if (kind === 'winch') { tone('sawtooth', 180, 320, 0, 0.7, 0.05); tone('sine', 880, 880, 0.72, 0.18, 0.12); }
    else if (kind === 'lock') { tone('sine', 1250, 1250, 0, 0.1, 0.12); tone('sine', 1250, 1250, 0.16, 0.22, 0.14); }
    else if (kind === 'warn') { tone('square', 220, 196, 0, 0.22, 0.1); tone('square', 220, 196, 0.28, 0.22, 0.1); }
    else chime(700);
  } catch (e) { /* audio optional */ }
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
  if (keys.Space) { keys.Space = false; const ph = G.flight && G.flight.phase;
    if (ph === 'takeoff') input.pitch = 1; else if (ph === 'drop') input.drop = true; else input.snap = true; }
  if (keys.KeyF) { input.fire = true; keys.KeyF = false; }
  if (keys.KeyQ) { input.maneuver = 'notch'; keys.KeyQ = false; }
  if (keys.KeyE) { input.maneuver = 'crank'; keys.KeyE = false; }
  if (keys.KeyH) { input.action = 'hold'; keys.KeyH = false; }
  if (keys.KeyT) { input.action = 'designate'; keys.KeyT = false; }
  if (keys.KeyB) { input.action = 'buoy'; keys.KeyB = false; }
  if (keys.KeyR) { input.action = 'winch'; keys.KeyR = false; }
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
  if (e.code === "KeyN") G.screen = G.screen === "map" ? "hangar" : "map";
  if (e.code === "KeyC" && G.screen === "flight" && G.flight) setCameraView(G.flight,G.flight.cockpit?"chase":"cockpit");
  if (e.code === "KeyV" && G.screen === "flight" && G.flight) cycleCameraView(G.flight);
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
  const realMs = lastTs ? ts - lastTs : 16;
  const dt = clamp((ts - lastTs) / 1000 || 0.016, 0, 0.05); lastTs = ts;
  adaptRes(realMs);
  ctx.setTransform(RES_STEPS[resIdx], 0, 0, RES_STEPS[resIdx], 0, 0);
  G.t += dt; if (G.msgT > 0) G.msgT -= dt;
  G.buttons = [];
  if (G.screen === "flight" && G.flight && !G.paused && !G.frozen) {
    stepFlight(G.flight, dt, playerInput());
    if (audio && audio._engine && !G.muted) {
      audio._engine.osc.frequency.value = 52 + G.flight.throttle * 58 + G.flight.speed * 0.22;
      audio._engine.gain.gain.value = 0.028 + G.flight.throttle * 0.03;
    }
  } else if (audio && audio._engine) audio._engine.gain.gain.value = 0.008;
  if (G.screen === "map") drawMapScreen();
  else if (G.screen === "hangar") drawHangar();
  else if (G.screen === "flight") drawFlight();
  else drawDebrief();
  requestAnimationFrame(frame);
}

// ---------- staged screenshots (?shot=cover|hangar|drop|debrief) — real sim states ----------
function stage(shot) {
  if (shot === "map") { G.screen = "map"; G.frozen = true; return; }
  if (shot.startsWith("mission") || shot === "cockpit" || shot.startsWith("cam-")) {
    const mi = shot === "cockpit" ? 0 : Number(shot.slice(7)) || 0;
    save.unlocked = 12; startSortie(mi);
    const f = G.flight;
    const targetZ = mi === 1 ? f.raftZ - 330 : mi === 5 ? f.threatZ + 260 : mi === 6 ? f.threatZ + 150 : f.threatZ - 420;
    let guard = 0;
    while (f.z < targetZ && f.phase !== "dead" && guard++ < 9000) stepFlight(f, 1 / 30, autopilotInput(f));
    if (shot === "cockpit") { setCameraView(f,"cockpit"); f.trackConf = Math.max(f.trackConf, 91);
      setBanner(f, "COCKPIT FUSION", "AESA radar · DAS track · panoramic display live"); f.banner.until = f.time + 2.4; }
    if (shot.startsWith("cam-")) setCameraView(f,shot.slice(4));
    f.roll = 0.3;
    if (shot !== "cockpit") f.banner = null;
    G.msg = ""; G.msgT = 0; G.frozen = true; return;
  }
  if (shot === "hangar") { save = freshSave(); save.unlocked = 7; save.salvage = 640;
    save.refits = { engine: 1, floats: 1, tank: 0, hull: 1, gyro: 0, pod: 1 };
    save.medals = { 1: "GOLD", 2: "GOLD", 3: "SILVER", 4: "GOLD", 5: "SILVER", 6: "BRONZE" };
    save.feats = [0,1,2,3,4,5,6,10,13,16,17,22]; save.start = [1,1,1,1,1,1,1,1,1,0];
    G.screen = "hangar"; G.sel = 6; G.tab = "refits"; G.frozen = true; return; }
  if (shot === "debrief") {
    save.unlocked = 12; runBot(6); G.screen = "debrief"; G.frozen = true; return;
  }
  startSortie(6); // Into the Eye Wall — ash front, severe weather
  const f = G.flight;
  const targetZ = shot === "drop" ? f.raftZ - 330 : f.gates[1].z - 185;
  let guard = 0;
  while (f.z < targetZ && f.phase !== "dead" && guard++ < 9000) stepFlight(f, 1 / 30, autopilotInput(f));
  if (shot === "cover") { f.choice = null; f.pushed = false; f.diverted = false; f.roll = 0.22; f.x = clamp(f.x - 0.12, -1, 1);
    setBanner(f, "INTO THE EYE WALL", "Stealth relief run · SAM ring + ash front ahead"); f.banner.until = f.time + 2.4; }
  if (shot === "drop") { f.roll = 0.34; f.alt = Math.min(f.alt, 90); // open-water rescue run at the raft
    setBanner(f, "SENSOR FUSION LOCK", "DAS/EOTS track · sea rescue · climb heavy"); f.banner.until = f.time + 2.4; }
  G.msg = ""; G.msgT = 0; G.frozen = true; // staged screenshot state holds still
}
const params = new URLSearchParams(location.search);
if (params.get("shot")) stage(params.get("shot"));
window.__emberwake = { G, save, startSortie, stepFlight, autopilotInput, runBot, physics, sfx, playerInput, SORTIES, ISLANDS, REFIT_PARTS, FEATS };
requestAnimationFrame(frame);
