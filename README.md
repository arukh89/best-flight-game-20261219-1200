# Emberwake Relief

A relief seaplane courier game over the Kalawea ash islands: carry medicine
through ash fronts to island strips that no road reaches.

**12 sorties · 36 storm gates · 9 island strips · 18 refits · 24 feats**

- Chase view over a volcanic archipelago at dusk, instruments lit
  (altitude / airspeed / heading / fuel / hull / crosswind on the HUD)
- Each sortie: take off, thread 3 storm gates, choose to push through the
  ash front (+350, hull damage) or divert safe (extra fuel), drop the cargo
  on the green zone, then land on the destination strip in crosswind
- Earn salvage, buy 18 refits (6 parts × 3 tiers), chase 24 feats and
  gold medals across all 12 sorties and 9 named island strips
- Keyboard + mouse, offline static files, deterministic per-sortie seed,
  localStorage save, synthesized engine/chime audio (M to mute)

Controls: ←→ roll · ↑↓ pitch · W/S throttle · SPACE drop cargo ·
1 push / 2 divert at the ash front · mouse hold to steer · P pause · Esc hangar

Play: open `game/index.html` in a desktop browser, or `node serve.ts`
then http://localhost:8080. Entry program: `node main.ts` (Node 22).
