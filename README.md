# Emberwake — Stealth Rescue Wing

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/arukh89/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/arukh89/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Entered in [make.fun best-flight-game-20261219-1200](https://make.fun/bounty/best-flight-game-20261219-1200).


One stealth rescue jet and its CCA loyal wingman fly medicine and survivors
through SAM rings and ash fronts over the Kalawea ash islands — relief runs
in contested airspace, where signature, thermal and emission discipline
decide who comes home.

**12 sorties · 8 war missions · 36 storm gates · 9 island strips · 18 modules · 24 feats**

- EVERY ASSET FULL 3D (Three.js geometry, zero sprite/image assets):
  hero airframe (game/src/hero3d.js) faceted lofted fuselage, swept wings
  with winglets, canted tails, DSI intakes, serrated nozzles, 360-degree
  orbit; world (game/src/world3d.js) volcanic terrain backdrop, NPC
  interceptor / presidential airliner / CCA + decoy drones / SAM launcher
  + rotating radar / submarines / frigate, crew busts, satellite terrain
  map — all geometry; radar scope face is live procedural drawing
- Chase view + pilot-seat cockpit (C) over a volcanic archipelago at dusk:
  six analog gauges (airspeed / altitude / heading rose / vertical speed /
  fuel / hull), compass tape, minimap, mission card, event banners
- Fighter start sequence gates launch: GPU/APU, fuel/oil, hydraulics,
  OBOGS oxygen, ejection-seat pin, INS alignment, mission-data load,
  comms/crypto, canopy LO seal, BIT + ground crew — all green or no launch
- Turnaround screen between sorties: 12-sortie board, 18 refit cards with
  salvage cost and ramp minutes, airframe condition diagram, crew radio
- Logbook debrief after every sortie: flight-recorder altitude/speed trace
  from the real sim, S/A/B/C grade, score by component
- Safety: FBW AoA limiter, GCAS, TCAS, fire extinguisher, OBOGS,
  anti-G, armed ejection seat. BFM maneuvers (lead/lag pursuit, yo-yo,
  scissors, barrel roll, Immelmann, Split-S, break, notch, crank, drag,
  post-stall) trade real energy/signature/G in the sim
- Radar/weapons (game estimates): AESA RWS/TWS/STT/SAR/GMTI, LPI,
  IRST/EOTS, DAS MAWS, RWR/jammer/chaff/flare/towed decoy, MADL/Link 16,
  IFF, internal-bay AIM-120/AIM-9X/JDAM/SDB/gun, WEZ launch acceptability,
  crank/notch after launch; beast-mode externals raise signature
- Warhead effects (general public model only): blast-fragmentation
  proximity fuze, shaped-charge impact, penetrator delay, SDB area
  airburst; arming safety, dud chance, collateral radius in debrief
- Eight war-mission types rotate across sorties, each with its own live
  screen: dogfight vs NPC interceptor, sea rescue, presidential escort
  (strict ROE), precision strike, passive ISR, ASW submarine escort
  (8-sonobuoy barrier pattern, MAD anomaly low pass, periscope/snorkel
  windows, sea-state masking, acoustic IFF so the friendly submarine is
  never engaged, torpedo drop, friendly-sub-under-attack fail state),
  SEAD (bait the SAM radar, HARM homes on emission, shutdown suppresses),
  and anti-ship (sea-skimmer under the CIWS arc vs layered ship defence).
  CSAR/CAP/CAS/tanker-AWACS escort were audited and left out: they overlap
  rescue/dogfight/strike/presidential escort without new systems
- Each sortie: take off, thread 3 storm gates, choose to push through the
  ash front (+350, hull damage) or divert safe (extra fuel), drop the cargo
  on the green zone, then land on the destination strip in crosswind
- Earn salvage, buy 18 refits (6 parts × 3 tiers), chase 24 feats and
  gold medals across all 12 sorties and 9 named island strips
- Keyboard + mouse, offline static files, deterministic per-sortie seed,
  localStorage save, synthesized engine + distinct gate/drop/radio-crew/action audio (M to mute)

Controls: hold W alone to take off (rotate assist past 54 kt, or ↑/SPACE) ·
←→ roll · ↑↓ pitch · W/S throttle · SPACE photo-snap (ISR) / drop cargo ·
mission verb per sortie, coach shows the window: Q/E notch·crank (dogfight) ·
H ROE hold (escort, F breaks ROE) · T designate then F (strike) ·
B sonobuoy (ASW) · F HARM timing (SEAD) · F low sea-skimmer (anti-ship) ·
R hover winch (rescue) · 1 push / 2 divert at the ash front ·
C cockpit · V camera · mouse hold to steer · P pause · M mute · Esc turnaround

Play: open `game/index.html` in a desktop browser, or `node serve.ts`
then http://localhost:8080. Entry program: `node main.ts` (Node 22).
