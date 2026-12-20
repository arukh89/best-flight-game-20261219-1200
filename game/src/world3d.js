// Emberwake world: EVERY visual asset is real 3D geometry (Three.js) or
// live procedural drawing. No generated sprite/image assets anywhere:
// backdrop terrain, NPC interceptor/president/CCA/decoy/SAM/sub/warship,
// crew busts and the satellite terrain map are geometry rendered offscreen
// and composited into the 2D canvas; radar scope face is procedural.
const THREE = window.THREE;
let renderer = null;
const cache = {}; const slots = {};
const perf = { backdrop: 0, npc: 0, map: 0 };
function perfCount(k) { perf[k]++; if (typeof window !== 'undefined') window.__perf = perf; }
function slotCopy(slot){ if(!slots[slot]) slots[slot]={key:'',copy:document.createElement('canvas')}; return slots[slot]; }
function blit(slot,w,h){ const s=slotCopy(slot); if(s.copy.width!==w||s.copy.height!==h){s.copy.width=w;s.copy.height=h;} s.copy.getContext('2d').drawImage(renderer.domElement,0,0,w,h); return s; }
function init() {
  if (renderer || !THREE) return !!renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }); }
  catch (e) { return false; }
  renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  window.__world3d = { renderer, kinds: [] };
  return true;
}
const M = (c, r = .55, m = .35, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e, flatShading: true });
const MS = (c, r = .35, m = .6) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, flatShading: true });
function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o;
}
const glowTexCache = {};
function glow(col, s) {
  if (!glowTexCache[col]) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    glowTexCache[col] = new THREE.CanvasTexture(c);
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexCache[col], transparent: true, depthWrite: false }));
  sp.scale.set(s, s, 1); return sp;
}
function plan(points, depth, mat) { // x lateral, y forward
  const s = new THREE.Shape(); points.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 1 });
  g.rotateX(Math.PI / 2); return new THREE.Mesh(g, mat);
}
function fin(points, depth, mat) { // x forward, y up
  const s = new THREE.Shape(); points.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 1 });
  g.rotateY(-Math.PI / 2); return new THREE.Mesh(g, mat);
}
function lights(scene, sky, ground, keyC = 0xffe3c2) {
  scene.add(new THREE.HemisphereLight(sky, ground, 1.25));
  const k = new THREE.DirectionalLight(keyC, 1.35); k.position.set(7, 9, 6); scene.add(k);
  const r = new THREE.DirectionalLight(0xff8c3a, 1.15); r.position.set(-8, 3, -9); scene.add(r);
}
// ---------- aircraft builders (geometry only) ----------
function fighter(bodyC, accentC, opts = {}) {
  const g = new THREE.Group(), body = MS(bodyC, .42, .5), acc = MS(accentC, .4, .5), dark = M(0x0a0d12, .5, .5);
  const fus = mesh(new THREE.CapsuleGeometry(.42, 4.6, 6, 14), body, 0, 0, 0, Math.PI / 2); fus.scale.set(1.15, 1, .82); g.add(fus);
  const nose = mesh(new THREE.ConeGeometry(.34, 1.7, 14), body, 0, .02, 3.35, Math.PI / 2); nose.scale.y = 1; g.add(nose);
  const canopy = mesh(new THREE.SphereGeometry(.42, 24, 16), MS(0x101a2a, .06, .95), 0, .38, 1.85);
  canopy.scale.set(.62, .42, 1.7); g.add(canopy);
  [-1, 1].forEach(sd => {
    const wing = plan([[sd * .3, .9], [sd * 2.9, -1.5], [sd * 2.95, -1.95], [sd * .45, -1.7]], .07, body);
    wing.rotation.z = sd * -.06; g.add(wing);
    const tip = fin([[.25, 0], [-.3, 0], [-.22, .5], [.05, .55]], .05, acc);
    tip.position.set(sd * 2.88, .05, -1.7); tip.rotation.z = sd * -.35; g.add(tip);
    const tail = fin([[.7, 0], [-.8, 0], [-.55, 1.0], [.1, 1.05]], .08, opts.twinTail ? body : acc);
    tail.position.set(sd * (opts.twinTail ? .55 : .06), .3, -2.45); tail.rotation.z = sd * (opts.twinTail ? -.32 : -.05); g.add(tail);
    const stab = plan([[sd * .25, -2.0], [sd * 1.5, -2.75], [sd * 1.5, -3.05], [sd * .3, -2.8]], .05, body); g.add(stab);
    const intake = mesh(new THREE.BoxGeometry(.42, .42, 1.5), dark, sd * .62, -.18, .55); g.add(intake);
    const noz = mesh(new THREE.CylinderGeometry(.17, .22, .5, 12, 1, true), M(0x232830, .3, .9), sd * .26, 0, -2.85, Math.PI / 2); g.add(noz);
    const fl = glow('rgba(255,135,45,.95)', .85); fl.position.set(sd * .26, 0, -3.25); g.add(fl);
    const nav = glow(sd > 0 ? 'rgba(70,255,140,.95)' : 'rgba(255,60,60,.95)', .42); nav.position.set(sd * 2.95, .1, -1.75); g.add(nav);
    const stripe = mesh(new THREE.BoxGeometry(.03, .1, 2.2), acc, sd * .5, .18, -.4); g.add(stripe);
  });
  if (opts.missiles) [-1, 1].forEach(sd => {
    const mis = mesh(new THREE.CapsuleGeometry(.09, 1.1, 4, 8), MS(0xd8dee8, .3, .6), sd * 1.7, -.22, -.9, Math.PI / 2); g.add(mis);
    const mtip = mesh(new THREE.ConeGeometry(.09, .35, 8), acc, sd * 1.7, -.22, -.12, Math.PI / 2); g.add(mtip);
  });
  return g;
}
function airliner() {
  const g = new THREE.Group(), white = MS(0xe8edf4, .28, .35), blue = MS(0x2e4a7a, .35, .4), gold = MS(0xc9a83a, .3, .8);
  const fus = mesh(new THREE.CapsuleGeometry(.62, 5.6, 8, 18), white, 0, 0, 0, Math.PI / 2); g.add(fus);
  const belly = mesh(new THREE.CapsuleGeometry(.6, 5.4, 8, 18), blue, 0, -.22, 0, Math.PI / 2); belly.scale.set(.98, .7, 1); g.add(belly);
  const cockpit = mesh(new THREE.SphereGeometry(.5, 20, 14), MS(0x101a2a, .08, .9), 0, .3, 3.15); cockpit.scale.set(.8, .5, 1); g.add(cockpit);
  for (let i = 0; i < 12; i++) [-1, 1].forEach(sd => {
    const win = mesh(new THREE.BoxGeometry(.02, .11, .16), M(0x9fd8ff, .2, .2, 0x1a3a55), sd * .62, .22, 2.4 - i * .42); g.add(win);
  });
  [-1, 1].forEach(sd => {
    const wing = plan([[sd * .4, .7], [sd * 3.6, -1.3], [sd * 3.65, -1.75], [sd * .5, -1.5]], .09, white);
    wing.rotation.z = sd * .07; g.add(wing);
    const eng = mesh(new THREE.CylinderGeometry(.3, .34, .95, 14), blue, sd * 1.9, -.45, -.15, Math.PI / 2); g.add(eng);
    const mouth = mesh(new THREE.CircleGeometry(.26, 14), M(0x0a0d12), sd * 1.9, -.45, .34); g.add(mouth);
    const stab = plan([[sd * .3, -2.9], [sd * 1.7, -3.7], [sd * 1.7, -4.0], [sd * .35, -3.7]], .06, white); g.add(stab);
  });
  const tail = fin([[.9, 0], [-.9, 0], [-.6, 1.6], [.35, 1.65]], .1, blue); tail.position.set(0, .45, -3.3); g.add(tail);
  const seal = mesh(new THREE.CylinderGeometry(.34, .34, .06, 20), gold, .58, .15, 2.2, 0, 0, Math.PI / 2); g.add(seal);
  const stripe = mesh(new THREE.BoxGeometry(1.26, .14, 5.8), gold, 0, -.05, -.2); stripe.scale.x = .99; g.add(stripe);
  return g;
}
function drone(decoy) {
  const g = fighter(decoy ? 0x5a4a3a : 0x3e5a6e, decoy ? 0xffb84d : 0x7dd7ff, {});
  g.scale.set(.92, .92, .92);
  const dome = mesh(new THREE.SphereGeometry(.34, 18, 12), MS(0x14202e, .1, .9), 0, .42, 1.4); dome.scale.set(.8, .55, 1.2); g.add(dome);
  [-1, 1].forEach(sd => {
    const pod = mesh(new THREE.CapsuleGeometry(.14, .9, 4, 10), MS(decoy ? 0xffb84d : 0x9fe8ff, .35, .5), sd * 1.55, -.3, -.8, Math.PI / 2); g.add(pod);
  });
  if (decoy) for (let i = 0; i < 3; i++) {
    const ring = mesh(new THREE.TorusGeometry(1.5 + i * .75, .025, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: .55 - i * .14 }), 0, .2, 0, Math.PI / 2.4);
    ring.userData.pulse = i; g.add(ring);
  }
  return g;
}
function samSite(emitting) {
  const g = new THREE.Group(), green = M(0x5a725c, .65, .25), lite = M(0xb9c8ae, .55, .3);
  const ground = mesh(new THREE.CylinderGeometry(3.9, 4.4, .35, 20), M(0x49624e, .9, .05), 0, -1.55, 0); g.add(ground);
  // rotating radar dish on pedestal
  const ped = mesh(new THREE.BoxGeometry(.8, 1.5, .8), green, -1.9, -.65, 0); g.add(ped);
  const dishG = new THREE.Group(); dishG.position.set(-1.9, .35, 0); dishG.userData.spin = 1;
  const dish = mesh(new THREE.SphereGeometry(1.15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), lite, 0, 0, 0, Math.PI / 2.4);
  dish.material = lite.clone(); dish.material.side = THREE.DoubleSide; dishG.add(dish);
  const feed = mesh(new THREE.CylinderGeometry(.03, .03, 1.0, 6), lite, 0, .35, .45, Math.PI / 3); dishG.add(feed);
  g.add(dishG);
  if (emitting) for (let i = 0; i < 3; i++) {
    const ring = mesh(new THREE.TorusGeometry(1.2 + i * .8, .03, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xff5a50, transparent: true, opacity: .6 - i * .16 }), -1.9, .6, 0, Math.PI / 2.6);
    ring.userData.pulse = i; g.add(ring);
  }
  // launcher truck: cab, bed, 4 elevated tubes with missiles
  const bed = mesh(new THREE.BoxGeometry(3.4, .5, 1.3), green, 1.4, -1.05, 0); g.add(bed);
  const cab = mesh(new THREE.BoxGeometry(1.0, .95, 1.25), green, 3.35, -.85, 0); g.add(cab);
  const glass = mesh(new THREE.BoxGeometry(.06, .4, 1.05), MS(0x9fd8ff, .1, .8), 3.87, -.62, 0); g.add(glass);
  [-.45, .45].forEach(z => [0.2, 2.6].forEach(x => {
    const wheel = mesh(new THREE.CylinderGeometry(.42, .42, .3, 14), M(0x14161c, .8, .2), x, -1.45, z * 1.45, Math.PI / 2); g.add(wheel);
  }));
  const tubes = new THREE.Group(); tubes.position.set(.6, -.8, 0); tubes.rotation.z = .72; tubes.userData.elev = 1;
  for (let i = 0; i < 4; i++) {
    const tube = mesh(new THREE.CylinderGeometry(.21, .21, 2.9, 12), i % 2 ? green : lite, 0, 1.45, -.55 + i * .37); tubes.add(tube);
    const tip = mesh(new THREE.ConeGeometry(.17, .55, 10), MS(0xc9d2c4, .35, .5), 0, 3.15, -.55 + i * .37); tubes.add(tip);
  }
  g.add(tubes);
  return g;
}
function submarine(enemy, dead, snorkel) {
  const g = new THREE.Group(), hullC = enemy ? 0x2e4c66 : 0x36708c;
  const sea = mesh(new THREE.CylinderGeometry(4.5, 4.5, .3, 22), MS(0x12809c, .22, .35), 0, -1.15, 0); g.add(sea);
  for (let i = 0; i < 8; i++) {
    const foam = mesh(new THREE.TorusGeometry(.5 + (i % 4) * .35, .035, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xd8fff4, transparent: true, opacity: .5 }),
      -4 + (i * 1.37) % 8, -.97, -1.6 + (i * .83) % 3.2, Math.PI / 2);
    foam.scale.y = 1; g.add(foam);
  }
  if (dead) {
    const slick = mesh(new THREE.CylinderGeometry(2.6, 2.6, .06, 24), M(0x101218, .3, .6), 0, -.95, 0); slick.scale.z = .45; g.add(slick);
    for (let i = 0; i < 10; i++) {
      const bub = mesh(new THREE.SphereGeometry(.09 + (i % 3) * .05, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xd8fff4, transparent: true, opacity: .65 }),
        -2 + (i * .47) % 4, -.8 + (i % 4) * .22, -.6 + (i * .31) % 1.2);
      bub.userData.bubble = i; g.add(bub);
    }
    return g;
  }
  const hull = mesh(new THREE.CapsuleGeometry(.62, 5.2, 8, 16), MS(hullC, .38, .55), 0, enemy ? -.85 : -.45, 0, 0, 0, Math.PI / 2);
  hull.scale.set(1, 1, .9); g.add(hull);
  const sail = mesh(new THREE.BoxGeometry(1.15, enemy ? .55 : 1.15, .5), MS(hullC, .4, .5), -.4, enemy ? -.45 : .35, 0); g.add(sail);
  const sailTop = mesh(new THREE.CylinderGeometry(.28, .28, 1.15, 12), MS(hullC, .4, .5), -.4, enemy ? -.16 : .95, 0, 0, 0, Math.PI / 2); g.add(sailTop);
  [-1, 1].forEach(sd => {
    const plane1 = plan([[sd * .2, .3], [sd * 1.15, -.25], [sd * 1.15, -.55], [sd * .25, -.4]], .06, MS(hullC, .4, .5));
    plane1.position.set(2.2, enemy ? -.85 : -.45, 0); plane1.rotation.y = Math.PI / 2; g.add(plane1);
    const rud = fin([[.4, 0], [-.5, 0], [-.4, .8], [.15, .8]], .06, MS(hullC, .4, .5));
    rud.position.set(-3.15, (enemy ? -.85 : -.45) + sd * .1, sd * .12); rud.rotation.x = sd * .5; g.add(rud);
  });
  const prop = mesh(new THREE.CylinderGeometry(.4, .4, .08, 7), M(0xc9a83a, .35, .85), -3.35, enemy ? -.85 : -.45, 0, 0, 0, Math.PI / 2);
  prop.userData.prop = 1; g.add(prop);
  if (!enemy) {
    const peri = mesh(new THREE.CylinderGeometry(.05, .05, .95, 8), M(0xcfd6e2, .3, .8), -.15, 1.35, 0); g.add(peri);
    const periHead = mesh(new THREE.BoxGeometry(.42, .14, .14), M(0xcfd6e2, .3, .8), .02, 1.82, 0); g.add(periHead);
    for (let i = 0; i < 7; i++) {
      const port = glow(i % 2 ? 'rgba(255,233,168,.95)' : 'rgba(125,255,176,.95)', .3);
      port.position.set(-2.2 + i * .72, -.3, .58); g.add(port);
    }
  } else if (snorkel) {
    const mast = mesh(new THREE.CylinderGeometry(.06, .06, 1.25, 8), M(0xcfd6e2, .3, .8), .7, -.15, 0); g.add(mast);
    const head = mesh(new THREE.BoxGeometry(.5, .16, .16), M(0xcfd6e2, .3, .8), .92, .48, 0); g.add(head);
    const feather = mesh(new THREE.ConeGeometry(.3, 2.6, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .4 }),
      -.6, -.72, 0, 0, 0, Math.PI / 2.15); feather.scale.z = .3; g.add(feather);
  }
  return g;
}
function warship(hurt, missileAway) {
  const g = new THREE.Group(), hullC = 0x3a5a80;
  const sea = mesh(new THREE.CylinderGeometry(4.7, 4.7, .3, 22), MS(0x12809c, .22, .35), 0, -1.5, 0); g.add(sea);
  const hullShape = plan([[-3.4, -.75], [2.2, -.75], [3.6, 0], [2.2, .75], [-3.4, .75]], .85, MS(hullC, .45, .5));
  hullShape.position.y = -.55; g.add(hullShape);
  const deck = mesh(new THREE.BoxGeometry(5.6, .14, 1.35), M(0x4a5a6e, .6, .4), -.4, -.62, 0); g.add(deck);
  const sup1 = mesh(new THREE.BoxGeometry(2.0, .85, 1.1), MS(0x9ab4cc, .42, .5), -.9, -.12, 0); g.add(sup1);
  const sup2 = mesh(new THREE.BoxGeometry(1.1, .8, .9), MS(0xb4c8dc, .42, .5), -.7, .68, 0); g.add(sup2);
  const bridge = mesh(new THREE.BoxGeometry(.08, .34, .8), MS(0x9fd8ff, .1, .8), -.12, .78, 0); g.add(bridge);
  const mast = mesh(new THREE.CylinderGeometry(.05, .07, 1.5, 8), M(0xcfd6e2, .35, .8), -.9, 1.75, 0); g.add(mast);
  const radarBar = mesh(new THREE.BoxGeometry(1.25, .09, .22), M(0xdfe6f0, .35, .7), -.9, 2.45, 0);
  radarBar.userData.spinY = 1; g.add(radarBar);
  const gunBase = mesh(new THREE.CylinderGeometry(.42, .48, .4, 14), MS(0x54647a, .45, .5), 1.85, -.4, 0); g.add(gunBase);
  const barrel = mesh(new THREE.CylinderGeometry(.07, .09, 1.7, 8), M(0x2c3644, .4, .7), 2.55, -.12, 0, 0, 0, Math.PI / 2.25);
  barrel.userData.track = 1; g.add(barrel);
  const ciws = mesh(new THREE.SphereGeometry(.36, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), MS(0xdfe6f0, .3, .6), -2.35, -.28, 0); g.add(ciws);
  const vls = mesh(new THREE.BoxGeometry(1.1, .22, 1.0), M(0x2c3644, .6, .4), .75, -.5, 0); g.add(vls);
  for (let i = 0; i < 8; i++) {
    const cell = mesh(new THREE.BoxGeometry(.2, .06, .2), M(0x14161c), .42 + (i % 4) * .24, -.37, -.26 + Math.floor(i / 4) * .5); g.add(cell);
  }
  if (missileAway) for (let i = 0; i < 7; i++) {
    const tr = glow('rgba(255,220,140,.95)', .34);
    tr.position.set(-2.35 - i * .28, .1 + i * .3, (i % 3 - 1) * .3); g.add(tr);
  }
  if (hurt < 60) for (let i = 0; i < 6; i++) {
    const sm = mesh(new THREE.IcosahedronGeometry(.24 + i * .09, 0),
      new THREE.MeshStandardMaterial({ color: i < 2 ? 0xff8c3a : 0x2c2a32, transparent: true, opacity: .75, flatShading: true }),
      -.3 + Math.sin(i * 2.1) * .3, .5 + i * .42, Math.cos(i * 1.7) * .25);
    sm.userData.smoke = i; g.add(sm);
  }
  const wake = mesh(new THREE.ConeGeometry(.85, 3.4, 12), new THREE.MeshBasicMaterial({ color: 0xd8fff4, transparent: true, opacity: .35 }),
    -4.6, -1.28, 0, 0, 0, -Math.PI / 2.1); wake.scale.z = .35; g.add(wake);
  return g;
}
function crewBust(idx) {
  const skins = [0xc98a62, 0x8a5a3e, 0xe0aa80], suits = [0x2e6a8a, 0x8a4a2e, 0x3a7a4a], hairs = [0x241a2e, 0x14100c, 0x3a2418];
  const g = new THREE.Group();
  const shoulders = mesh(new THREE.SphereGeometry(.85, 20, 14), MS(suits[idx], .6, .2), 0, -.95, 0); shoulders.scale.set(1.25, .75, .8); g.add(shoulders);
  const harness = mesh(new THREE.BoxGeometry(1.15, .22, .1), M(0xe8e2d4, .7, .1), 0, -.72, .58); g.add(harness);
  const head = mesh(new THREE.SphereGeometry(.52, 24, 18), MS(skins[idx], .55, .05), 0, .12, 0); head.scale.set(.88, 1.05, .95); g.add(head);
  const hair = mesh(new THREE.SphereGeometry(.55, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2.1), M(hairs[idx], .8, .05), 0, .2, -.04);
  hair.scale.set(.9, .95, .98); g.add(hair);
  if (idx !== 1) [-1, 1].forEach(sd => {
    const lock = mesh(new THREE.CapsuleGeometry(.13, .75, 4, 8), M(hairs[idx], .8, .05), sd * .5, -.25, -.05); g.add(lock);
  });
  [-1, 1].forEach(sd => {
    const eye = mesh(new THREE.SphereGeometry(.055, 10, 8), M(0x1c1410, .3, .2), sd * .18, .16, .47); g.add(eye);
    const cup = mesh(new THREE.CylinderGeometry(.17, .17, .12, 14), M(0x14161c, .5, .4), sd * .5, .12, 0, 0, 0, Math.PI / 2); g.add(cup);
  });
  const band = mesh(new THREE.TorusGeometry(.56, .05, 8, 24, Math.PI), M(0x14161c, .5, .4), 0, .16, 0, 0, 0, 0); g.add(band);
  const mic = mesh(new THREE.CylinderGeometry(.025, .025, .55, 6), M(0x14161c, .5, .4), .38, -.18, .42, .5, 0, .7); g.add(mic);
  const micTip = mesh(new THREE.SphereGeometry(.07, 10, 8), M(0x14161c, .5, .4), .2, -.34, .5); g.add(micTip);
  const nose = mesh(new THREE.ConeGeometry(.07, .18, 8), MS(skins[idx], .55, .05), 0, .02, .52, Math.PI / 2); g.add(nose);
  return g;
}
// ---------- backdrop terrain scene ----------
function volcano(x, z, s, lava) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const cone = mesh(new THREE.ConeGeometry(3.2 * s, 4.6 * s, 9), M(0x4a3a44, .9, .05), 0, 2.3 * s - 1.4, 0);
  cone.scale.z = .72; g.add(cone);
  const skirt = mesh(new THREE.CylinderGeometry(3.9 * s, 4.6 * s, .5, 12), M(0x2f5c40, .9, .05), 0, -1.25, 0); skirt.scale.z = .72; g.add(skirt);
  const foam = mesh(new THREE.TorusGeometry(4.35 * s, .09, 6, 36), new THREE.MeshBasicMaterial({ color: 0xd8fff4, transparent: true, opacity: .55 }),
    0, -1.05, 0, Math.PI / 2); foam.scale.y = .72; g.add(foam);
  if (lava) {
    const seam = mesh(new THREE.BoxGeometry(.16, 3.4 * s, .1), new THREE.MeshBasicMaterial({ color: 0xff7828 }), .5 * s, 1.2 * s - .6, 1.55 * s, .32, 0, .18); g.add(seam);
    const crater = mesh(new THREE.CylinderGeometry(.55 * s, .8 * s, .3, 12), new THREE.MeshBasicMaterial({ color: 0xffa040 }), 0, 3.2 * s - 1.35, 0); g.add(crater);
    for (let i = 0; i < 4; i++) {
      const puff = mesh(new THREE.IcosahedronGeometry(.5 * s + i * .22 * s, 0),
        new THREE.MeshStandardMaterial({ color: 0xe8dcd2, transparent: true, opacity: .4, flatShading: true }),
        i * .55 * s, 3.7 * s - 1.2 + i * .5 * s, 0);
      puff.userData.smoke = i; g.add(puff);
    }
  }
  for (let i = 0; i < 4; i++) {
    const tree = mesh(new THREE.ConeGeometry(.22, .7, 6), M(0x2f7a44, .85, .05),
      Math.sin(i * 2.4) * 2.9 * s, -0.75, Math.cos(i * 2.4) * 2.0 * s); g.add(tree);
    const lamp = glow('rgba(255,220,150,.9)', .32);
    lamp.position.set(Math.sin(i * 1.7 + 1) * 3.6 * s, -0.85, Math.cos(i * 1.7 + 1) * 2.5 * s); g.add(lamp);
  }
  return g;
}
function cloud(x, y, z, s, col) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.userData.cloud = s;
  const top = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .05, transparent: true, opacity: .42, flatShading: true, roughness: 1 });
  const base = new THREE.MeshStandardMaterial({ color: 0x6a6486, emissive: 0x2c2a44, emissiveIntensity: .06, transparent: true, opacity: .40, flatShading: true, roughness: 1 });
  // stacked puffs with real height: shaded belly, bright crown (never a flat disc)
  [[0, .18, 0, 1.0, 1], [-1.05, -.02, .25, .72, 0], [1.05, 0, -.2, .78, 0],
   [-.45, .52, -.1, .66, 1], [.55, .48, .15, .6, 1], [0, -.34, .1, .85, 0]].forEach(p => {
    const puff = mesh(new THREE.IcosahedronGeometry(p[3], 0), p[4] ? top : base, p[0], p[1], p[2]);
    puff.scale.set(1.25, .78, .95); puff.rotation.y = p[0] * 1.7; g.add(puff);
  });
  g.scale.setScalar(s); return g;
}
const backdropScenes = {};
function backdropScene(kind) {
  if (backdropScenes[kind]) return backdropScenes[kind];
  const scene = new THREE.Scene();
  const pal = kind === 'harbor' ? { sky: 0x7fb6d9, fog: 0xf2c98a, sea: 0x1c5a66, sun: 0xfff3c4 }
    : kind === 'approach' ? { sky: 0x3a6a8a, fog: 0xffb37a, sea: 0x14424e, sun: 0xffd9a0 }
    : { sky: 0x2b1b4d, fog: 0xc95a3a, sea: 0x123a44, sun: 0xffc98a };
  scene.background = new THREE.Color(pal.sky);
  scene.fog = new THREE.Fog(pal.fog, 26, 78);
  lights(scene, 0xaec6ff, 0x3a2614);
  const sun = glow('rgba(255,210,140,.98)', 13); sun.position.set(kind === 'harbor' ? 9 : 7, kind === 'harbor' ? 6.5 : 3.4, -34); scene.add(sun);
  const sea = mesh(new THREE.PlaneGeometry(150, 80, 24, 12), MS(pal.sea, .22, .45), 0, -1.45, -18, -Math.PI / 2);
  const pos = sea.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * .55) * .09 + Math.cos(pos.getY(i) * .8) * .07);
  sea.geometry.computeVertexNormals(); scene.add(sea);
  scene.add(volcano(-13, -30, 1.55, true));
  scene.add(volcano(11, -36, 1.9, true));
  scene.add(volcano(-4, -44, 2.3, false));
  scene.add(volcano(19, -24, 1.05, false));
  scene.add(volcano(-21, -20, .95, false));
  scene.add(volcano(3.5, -26, .8, true));
  for (let i = 0; i < 5; i++) scene.add(cloud(-30 + i * 15, 12.5 + (i % 3) * 2.4, -48 - (i % 3) * 6, 1.15 + (i % 3) * .3, kind === 'harbor' ? 0xe8eef2 : 0xd8d4e8));
  for (let i = 0; i < 3; i++) scene.add(cloud(-24 + i * 24, 8.2 + (i % 2) * 1.8, -36 - i * 4, .8 + (i % 2) * .25, 0xcfc8e0));
  if (kind === 'harbor') {
    [-11, 12].forEach(cx => {
      const crane = new THREE.Group(); crane.position.set(cx, -1.4, -13);
      const leg = mesh(new THREE.BoxGeometry(.35, 7.5, .35), M(0x22303e, .7, .4), 0, 3.75, 0); crane.add(leg);
      const arm = mesh(new THREE.BoxGeometry(6.5, .35, .35), M(0x22303e, .7, .4), 2.6, 7.4, 0); crane.add(arm);
      const cable = mesh(new THREE.CylinderGeometry(.03, .03, 3.2, 6), M(0x14161c), 5.2, 5.8, 0); crane.add(cable);
      const crate = mesh(new THREE.BoxGeometry(1.1, .9, 1.1), M(0xc96a3a, .8, .1), 5.2, 3.9, 0); crane.add(crate);
      scene.add(crane);
    });
    const ship = warship(100, false); ship.position.set(6, -.4, -15); ship.scale.setScalar(.85); scene.add(ship);
  }
  if (kind === 'approach') {
    const strip = mesh(new THREE.BoxGeometry(3.2, .18, 15), M(0x3c3a44, .85, .1), 4.5, -1.28, -16); strip.rotation.y = .16; scene.add(strip);
    for (let i = 0; i < 7; i++) [-1, 1].forEach(sd => {
      const lamp = glow('rgba(255,240,190,.95)', .5);
      lamp.position.set(4.5 + sd * 1.7 + i * .28, -1.05, -9.5 - i * 2.1); scene.add(lamp);
    });
  }
  const camera = new THREE.PerspectiveCamera(42, 1280 / 720, .1, 220);
  backdropScenes[kind] = { scene, camera };
  return backdropScenes[kind];
}
export function draw3DBackdrop(ctx, kind, parallax, t) {
  if (!init()) return false;
  const { scene, camera } = backdropScene(kind === 'logbook' ? 'dusk' : kind);
  const key = 'bg|' + kind + '|' + Math.round((parallax || 0) / 14) + '|' + Math.round(t * 0.25);
  const slot = slotCopy('bg:' + kind);
  if (slot.key !== key) {
    slot.key = key;
    scene.traverse(o => {
      if (o.userData.cloud) o.position.x += Math.sin(t * .12 + o.position.z) * .004;
      if (o.userData.smoke != null) o.position.y += Math.sin(t * 1.4 + o.userData.smoke) * .01;
    });
    camera.position.set((parallax || 0) * .045, 2.6, 15.5);
    camera.lookAt((parallax || 0) * .02, 1.1, -20);
    renderer.setSize(512, 288); renderer.render(scene, camera); blit('bg:' + kind, 1280, 720); perfCount('backdrop');
  }
  ctx.drawImage(slot.copy, 0, 0);
  return true;
}
// ---------- NPC cards ----------
const npcScenes = {};
function npcScene(kind, f) {
  const stateKey = kind + '|' + (f && f.samEmitting ? 1 : 0) + (f && f.snorkelUp ? 1 : 0) +
    (f && f.enemySubHull <= 0 ? 1 : 0) + (f && f.shipMissile === 'away' ? 1 : 0) +
    (f && f.shipHull < 60 ? 1 : 0) + (kind.startsWith('crew') ? kind : '');
  if (npcScenes[stateKey]) return npcScenes[stateKey];
  const scene = new THREE.Scene();
  const seaKind = ['submarine', 'enemy-sub', 'warship', 'sam'].includes(kind);
  scene.background = new THREE.Color(seaKind ? 0x1d4258 : 0x64488f);
  scene.add(new THREE.AmbientLight(0xffe8cc, .95));
  scene.fog = new THREE.Fog(seaKind ? 0x2c546e : 0xd98a5e, 18, 46);
  lights(scene, 0xaec6ff, 0x3a2614);
  const sun = glow('rgba(255,200,140,.95)', 7); sun.position.set(6, 3.2, -16); scene.add(sun);
  for (let i = 0; i < 3; i++) scene.add(cloud(-9 + i * 9, 5.2 + (i % 2) * 1.4, -18 - i * 2, .85, 0xd8d4e8));
  if (seaKind) {
    const sea = mesh(new THREE.PlaneGeometry(60, 30, 16, 8), MS(0x14424e, .22, .45), 0, -1.62, -4, -Math.PI / 2);
    const pos = sea.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * .8) * .07);
    sea.geometry.computeVertexNormals(); scene.add(sea);
    scene.add(volcano(12, -19, .95, false));
  }
  let model;
  if (kind === 'interceptor') model = fighter(0x4a5878, 0xc94a3a, { twinTail: true, missiles: true });
  else if (kind === 'presidential' || kind === 'president') model = airliner();
  else if (kind === 'cca') model = drone(false);
  else if (kind === 'cca-decoy') model = drone(true);
  else if (kind === 'sam') model = samSite(f && f.samEmitting);
  else if (kind === 'submarine') model = submarine(false, false, false);
  else if (kind === 'enemy-sub') model = submarine(true, f && f.enemySubHull <= 0, f && f.snorkelUp);
  else if (kind === 'warship') model = warship(f ? f.shipHull : 100, f && f.shipMissile === 'away');
  else if (kind.startsWith('crew')) model = crewBust(Number(kind.slice(4)) || 0);
  else model = fighter(0x4a5878, 0xffb84d, { twinTail: true });
  if (kind === 'warship' || kind === 'submarine' || kind === 'enemy-sub') model.scale.setScalar(1.14);
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(38, 600 / 285, .1, 120);
  npcScenes[stateKey] = { scene, camera, model, kind };
  if (window.__world3d) window.__world3d.kinds.push(stateKey);
  return npcScenes[stateKey];
}
export function draw3DNPC(ctx, kind, x, y, w, h, t, f) {
  if (!init()) return false;
  const { scene, camera, model } = npcScene(kind, f);
  const key = 'npc|' + kind + '|' + Math.round(t * 2 + (kind.charCodeAt(0) % 2) * 0.5) + '|' + w;
  const slot = slotCopy('npc:' + kind);
  if (slot.key !== key) {
    slot.key = key;
    const air = ['interceptor', 'presidential', 'president', 'cca', 'cca-decoy'].includes(kind);
    model.rotation.set(0, 0, 0); model.position.set(0, 0, 0);
    if (air) {
      model.rotation.z = Math.sin(t * 1.6) * .17; model.rotation.y = Math.sin(t * .7) * .14;
      model.position.y = Math.sin(t * 2.2) * .14; model.position.x = Math.sin(t * .9) * .35;
      if (kind === 'presidential' || kind === 'president') { camera.position.set(4.35, 1.6, 5.55); }
      else { camera.position.set(3.55, 1.35, 4.55); }
      camera.lookAt(0, .05, -.3);
    } else if (kind.startsWith('crew')) {
      model.rotation.y = Math.sin(t * .8) * .22; model.position.y = Math.sin(t * 1.7) * .05;
      camera.position.set(0, .25, 3.9); camera.lookAt(0, -.05, 0);
    } else {
      model.rotation.y = Math.sin(t * .45) * .1; model.position.y = Math.sin(t * 1.5) * .07;
      if (kind === 'sam') { camera.position.set(4.55, 2.0, 5.75); camera.lookAt(.35, -.25, 0); }
      else { camera.position.set(3.55, 1.55, 4.45); camera.lookAt(0, -.35, 0); }
    }
    scene.traverse(o => {
      if (o.userData.spin) o.rotation.y = t * 1.5;
      if (o.userData.spinY) o.rotation.y = t * 2.6;
      if (o.userData.elev) o.rotation.z = .72 + Math.sin(t * .6) * .07;
      if (o.userData.prop) o.rotation.x = t * 9;
      if (o.userData.pulse != null) { const s = 1 + ((t * .7 + o.userData.pulse * .33) % 1) * .45; o.scale.set(s, s, 1); }
      if (o.userData.bubble != null) o.position.y = -.85 + ((t * .35 + o.userData.bubble * .17) % 1) * .8;
      if (o.userData.smoke != null) o.position.y += Math.sin(t * 2 + o.userData.smoke) * .008;
    });
    const sq = Math.abs(w - h) < 4;
    camera.aspect = sq ? 1 : 600 / 285; camera.updateProjectionMatrix();
    renderer.setSize(sq ? 176 : 400, sq ? 176 : 190); renderer.render(scene, camera); perfCount('npc');
    blit('npc:' + kind, sq ? 176 : 400, sq ? 176 : 190); slot.scaledW = 0;
  }
  if (slot.scaledW !== Math.round(w) || slot.scaledH !== Math.round(h)) {
    slot.scaledW = Math.round(w); slot.scaledH = Math.round(h);
    if (!slot.scaled) slot.scaled = document.createElement('canvas');
    slot.scaled.width = slot.scaledW; slot.scaled.height = slot.scaledH;
    slot.scaled.getContext('2d').drawImage(slot.copy, 0, 0, slot.scaledW, slot.scaledH);
  }
  ctx.save();
  ctx.beginPath();
  const r = 12;
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); ctx.clip();
  ctx.drawImage(slot.scaled, x, y);
  ctx.restore();
  return true;
}
// ---------- satellite terrain map (3D cones aligned to island coords) ----------
let mapCache = null;
export function draw3DMap(ctx, x, y, w, h, islands) {
  if (!init()) return false;
  const key = Math.round(w) + 'x' + Math.round(h);
  if (!mapCache || mapCache.key !== key) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1d6288);
    scene.add(new THREE.AmbientLight(0xe2f2ff, 1.15));
    lights(scene, 0xbfe0ff, 0x14303e);
    const aspect = w / h, frustumH = 12, frustumW = frustumH * aspect;
    const sea = mesh(new THREE.PlaneGeometry(frustumW, frustumH, 20, 12), MS(0x26809f, .3, .35), 0, -0.55, 0, -Math.PI / 2);
    const pos = sea.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 1.4) * Math.cos(pos.getY(i) * 1.8) * .05);
    sea.geometry.computeVertexNormals(); scene.add(sea);
    islands.forEach((isl, i) => {
      const ix = (isl.x - .5) * frustumW, iz = (isl.y - .5) * frustumH;
      const s = .75 + (i % 3) * .22;
      const reef = mesh(new THREE.TorusGeometry(1.05 * s, .1, 6, 28),
        new THREE.MeshBasicMaterial({ color: 0x5ff2dc, transparent: true, opacity: .75 }), ix, -0.42, iz, Math.PI / 2);
      reef.scale.y = .78; scene.add(reef);
      const cone = mesh(new THREE.ConeGeometry(.95 * s, 1.5 * s, 9), M(i % 2 ? 0xa87a5e : 0x54b06a, .9, .05, i % 2 ? 0x2a1408 : 0x0a2a12), ix, .1, iz);
      cone.scale.z = .78; scene.add(cone);
      const cap = mesh(new THREE.ConeGeometry(.42 * s, .7 * s, 8), M(0xd8b49a, .9, .05), ix, .62 * s, iz);
      cap.scale.z = .78; scene.add(cap);
      if (i % 3 === 0) {
        const lava = mesh(new THREE.CylinderGeometry(.14 * s, .2 * s, .16, 10), new THREE.MeshBasicMaterial({ color: 0xffa040 }), ix, .98 * s, iz);
        scene.add(lava);
      }
      const strip = mesh(new THREE.BoxGeometry(.85, .07, .16), M(0x3c3a44, .8, .1), ix, .32, iz + .42 * s);
      strip.rotation.y = -.35; scene.add(strip);
    });
    const camera = new THREE.OrthographicCamera(-frustumW / 2, frustumW / 2, frustumH / 2, -frustumH / 2, .1, 60);
    camera.position.set(0, 22, 5.5); camera.lookAt(0, 0, .4);
    renderer.setSize(Math.round(w), Math.round(h)); renderer.render(scene, camera); perfCount('map');
    const copy = document.createElement('canvas'); copy.width = Math.round(w); copy.height = Math.round(h);
    copy.getContext('2d').drawImage(renderer.domElement, 0, 0);
    mapCache = { key, copy };
  }
  ctx.drawImage(mapCache.copy, x, y, w, h);
  return true;
}
