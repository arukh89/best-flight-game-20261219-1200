// Emberwake hero: FULL 3D stealth airframe (Three.js geometry, no sprite).
// Faceted lofted fuselage, swept wings, canted tails, DSI intakes, serrated
// nozzles, panel/RAM texture. Rendered offscreen with alpha, composited into
// the 2D game canvas at the hero layer so HUD stays above. Camera mode, roll,
// pitch and throttle come from live sim state; orbit is a true 360-degree turn.
const THREE = window.THREE;
let renderer=null, scene=null, camera=null, jet=null, flames=[];
const heroCopy=document.createElement('canvas');heroCopy.width=656;heroCopy.height=408;
function glowTex(col){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
const rg=x.createRadialGradient(64,64,2,64,64,64);rg.addColorStop(0,col);rg.addColorStop(1,'rgba(0,0,0,0)');
x.fillStyle=rg;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)}
function initHero3D(){
  if(renderer||!THREE)return !!renderer;
  try{
    renderer=new THREE.WebGLRenderer({antialias:false,alpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  }catch(e){return false}
  renderer.setSize(656,408);renderer.setPixelRatio(1);renderer.setClearColor(0x000000,0);
  renderer.shadowMap.enabled=false; // no ground plane: shadows only cost fps
  renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.14;
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(36,656/408,.1,200);
  scene.add(new THREE.HemisphereLight(0xcfe0ff,0x5a3a20,1.65));
  const key=new THREE.DirectionalLight(0xfff0d6,1.65);key.position.set(7,8,6);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-8;key.shadow.camera.right=8;key.shadow.camera.top=8;key.shadow.camera.bottom=-8;scene.add(key);
  const rim=new THREE.DirectionalLight(0xff9a4a,1.35);rim.position.set(-8,3.5,-9);scene.add(rim);
  
// ---------- panel texture: RAM tiles, panel lines, rivets, rescue markings ----------
function panelTexture(base,line,band=true){const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');g.scale(.5,.5);
g.fillStyle=base;g.fillRect(0,0,1024,1024);
// subtle tonal patches (RAM tile variation)
for(let i=0;i<260;i++){g.fillStyle=`rgba(${95+Math.random()*55|0},${105+Math.random()*50|0},${118+Math.random()*50|0},.18)`;
g.fillRect(Math.random()*1024,Math.random()*1024,40+Math.random()*150,30+Math.random()*110)}
g.strokeStyle=line;g.lineWidth=2;
for(let x=0;x<=1024;x+=128){g.beginPath();g.moveTo(x,0);g.lineTo(x,1024);g.stroke()}
for(let y=0;y<=1024;y+=170){g.beginPath();g.moveTo(0,y);g.lineTo(1024,y);g.stroke()}
// diagonal chine seams
g.lineWidth=3;g.beginPath();g.moveTo(0,1024);g.lineTo(1024,180);g.stroke();
g.beginPath();g.moveTo(0,180);g.lineTo(1024,1024);g.stroke();
// rivet rows
g.fillStyle='rgba(210,220,235,.5)';
for(let x=64;x<1024;x+=128)for(let y=14;y<1024;y+=34){g.beginPath();g.arc(x,y,2.2,0,7);g.fill()}
// rescue stripe + stencil text band
if(band){g.fillStyle='#e86a1e';g.fillRect(0,470,1024,26);
g.fillStyle='rgba(255,240,220,.92)';g.font='700 30px system-ui';g.fillText('RESCUE ▸  EMBERWAKE · STEALTH RESCUE WING  ▸  NO STEP',26,462);
g.font='700 24px system-ui';g.fillStyle='rgba(255,200,150,.85)';g.fillText('EW-01 · KALAWEA',26,545);}
const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=1;return t}
const hullTex=panelTexture('#77828e','rgba(14,17,22,.6)',false);hullTex.repeat.set(2,1);
const wingTex=panelTexture('#6d7884','rgba(12,15,20,.65)',false);wingTex.repeat.set(.9,.9);
const hull=new THREE.MeshStandardMaterial({map:hullTex,roughness:.46,metalness:.30,flatShading:true});
const hullSmooth=new THREE.MeshStandardMaterial({map:hullTex,roughness:.30,metalness:.42});
const wingMat=new THREE.MeshStandardMaterial({map:wingTex,roughness:.44,metalness:.28});
const darkMat=new THREE.MeshStandardMaterial({color:0x0a0d12,roughness:.55,metalness:.45});
const metalMat=new THREE.MeshStandardMaterial({color:0x232830,roughness:.3,metalness:.9});

jet=new THREE.Group();scene.add(jet);

// ---------- faceted lofted fuselage: long, narrow, custom cross-sections ----------
// sections: z (nose +), halfWidth, topH, botH, centerY
const sections=[
 [4.85,.015,.02,.02,.34],[4.55,.10,.09,.07,.33],[4.05,.24,.20,.15,.31],[3.45,.40,.34,.24,.29],
 [2.85,.55,.47,.32,.27],[2.25,.68,.56,.39,.25],[1.55,.80,.62,.45,.22],[.75,.90,.66,.50,.19],
 [-.15,.96,.68,.53,.16],[-1.05,.97,.66,.53,.15],[-1.95,.92,.62,.50,.15],[-2.75,.84,.56,.45,.16],
 [-3.45,.74,.49,.39,.18],[-4.00,.62,.41,.32,.20],[-4.35,.50,.33,.25,.22]];
function loft(sections,seg=14){
 const pos=[],uv=[],idx=[];
 sections.forEach((s,si)=>{const[z,w,th,bh,cy]=s;
  for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2;
   // faceted stealth section: flattened top, chined sides, shallow V bottom
   let x=Math.sin(a)*w, y=Math.cos(a);
   y=y>=0?cy+y*th:cy+y*bh;
   if(Math.abs(Math.sin(a))>.72&&Math.cos(a)>-.2)y-=.05; // chine crease
   pos.push(x,y,z);uv.push(i/seg*2,si/(sections.length-1)*3)}});
 for(let si=0;si<sections.length-1;si++)for(let i=0;i<seg;i++){
  const a=si*(seg+1)+i,b=a+seg+1;idx.push(a,b,a+1,b,b+1,a+1)}
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 geo.setIndex(idx);geo.computeVertexNormals();return geo}
const fuselage=new THREE.Mesh(loft(sections),hull);
fuselage.castShadow=fuselage.receiveShadow=true;jet.add(fuselage);
// spine hump blending canopy to tails (lofted, narrower)
const spine=new THREE.Mesh(loft([[2.6,.30,.30,.05,.55],[1.6,.42,.34,.05,.52],[.4,.46,.33,.05,.50],
 [-1.0,.44,.30,.05,.48],[-2.4,.38,.26,.05,.46],[-3.8,.28,.18,.05,.42]],10),hullSmooth);
spine.castShadow=true;jet.add(spine);

// ---------- swept wings: narrow planform, separate flaperons ----------
function extrudePlan(points,depth,mat,bevel=.035){
 const s=new THREE.Shape();points.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1]));s.closePath();
 const geo=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2});
 geo.rotateX(Math.PI/2);const m=new THREE.Mesh(geo,mat);m.castShadow=m.receiveShadow=true;return m}
// shape coords: x lateral, y forward(nose+). Span 7.4, length 9.2 => narrow-long.
[-1,1].forEach(side=>{
 const wing=extrudePlan([[side*.55,1.55],[side*1.55,.55],[side*3.62,-1.72],[side*3.70,-2.08],
  [side*2.55,-2.30],[side*1.15,-2.55],[side*.62,-2.2]],.045,wingMat,.055);
 wing.position.y=.02;wing.rotation.z=side*-.085;jet.add(wing);
 const winglet=finMesh([[.28,0],[-.34,0],[-.30,.42],[.02,.5]],.05,wingMat);
 winglet.position.set(side*3.62,.10,-1.86);winglet.rotation.z=side*-.42;jet.add(winglet);
 // flaperon (separate surface, slight deflection)
 const flap=extrudePlan([[side*1.25,-2.48],[side*2.5,-2.24],[side*3.62,-2.02],[side*3.55,-2.38],
  [side*2.45,-2.62],[side*1.3,-2.85]],.07,hullSmooth,.025);
 flap.position.y=-.03;flap.rotation.x=.10;flap.rotation.z=side*-.045;jet.add(flap);
 // leading-edge slat strip
 const slat=extrudePlan([[side*.7,1.42],[side*1.6,.48],[side*3.5,-1.52],[side*3.42,-1.66],
  [side*1.55,.28],[side*.72,1.2]],.05,metalMat,.02);
 slat.position.y=.10;slat.rotation.z=side*-.045;jet.add(slat);
 // wingtip ECM pod, pointed both ends
 const pod=new THREE.Mesh(new THREE.CapsuleGeometry?new THREE.CapsuleGeometry(.13,.75,4,10):new THREE.CylinderGeometry(.13,.13,1,10),hullSmooth);
 pod.rotation.x=Math.PI/2;pod.position.set(side*3.58,-.06,-1.95);pod.castShadow=true;jet.add(pod);
 const podTip=new THREE.Mesh(new THREE.ConeGeometry(.12,.5,10),metalMat);
 podTip.rotation.x=Math.PI/2;podTip.position.set(side*3.58,-.06,-1.28);jet.add(podTip);
});

// ---------- small dark canopy (teardrop, gold-tinted glass, frame) ----------
const canopy=new THREE.Mesh(new THREE.SphereGeometry(.5,24,16),
 new THREE.MeshStandardMaterial({color:0x16263e,roughness:.08,metalness:.9,emissive:0x0a1428}));
canopy.scale.set(.34,.20,1.5);canopy.position.set(0,.63,2.55);canopy.rotation.x=.14;canopy.castShadow=true;jet.add(canopy);
const canopyFrame=new THREE.Mesh(new THREE.TorusGeometry(.30,.022,8,24),metalMat);
canopyFrame.scale.set(.62,.42,1);canopyFrame.position.set(0,.64,2.92);canopyFrame.rotation.x=.35;jet.add(canopyFrame);

// ---------- twin canted tails: shaped fins, not boxes ----------
function finMesh(points,depth,mat){
 const sh=new THREE.Shape();points.forEach((p,i)=>i?sh.lineTo(p[0],p[1]):sh.moveTo(p[0],p[1]));sh.closePath();
 const geo=new THREE.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelThickness:.025,bevelSize:.025,bevelSegments:2});
 geo.rotateY(-Math.PI/2); // shape x = forward(+Z), shape y = up, thickness -> lateral
 const m=new THREE.Mesh(geo,mat);m.castShadow=m.receiveShadow=true;return m}
[-1,1].forEach(side=>{
 const fin=finMesh([[.85,0],[-.95,0],[-.72,1.02],[-.05,1.14],[.45,.42]],.09,wingMat);
 fin.position.set(side*.72,.42,-2.85);fin.rotation.z=side*-.38;jet.add(fin);
 const rudder=finMesh([[-.15,0],[-.85,0],[-.72,.92],[-.28,.98]],.06,hullSmooth);
 rudder.position.set(side*.86,.46,-3.62);rudder.rotation.z=side*-.38;rudder.rotation.y=side*-.10;jet.add(rudder);
 const tl=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex('rgba(160,220,255,.9)'),transparent:true,depthWrite:false}));
 tl.scale.set(.28,.28,1);tl.position.set(side*1.12,1.62,-3.2);jet.add(tl);
});

// ---------- intakes: trapezoid DSI-style, dark mouth, splitter ----------
[-1,1].forEach(side=>{
 const intake=extrudePlan([[side*.60,1.12],[side*1.08,.70],[side*1.10,-.45],[side*.74,-.72],[side*.58,-.15]],.22,hullSmooth,.05);
 intake.position.y=-.10;jet.add(intake);
 const mouth=new THREE.Mesh(new THREE.PlaneGeometry(.5,.34),darkMat);
 mouth.position.set(side*.93,.02,1.02);mouth.rotation.y=side*.5;mouth.rotation.x=-.08;jet.add(mouth);
 const lip=extrudePlan([[side*.60,1.22],[side*1.20,.76],[side*1.16,.62],[side*.62,1.02]],.06,metalMat,.02);
 lip.position.y=.16;jet.add(lip);
 // formation light strip (glowing slime light)
 const strip=new THREE.Mesh(new THREE.BoxGeometry(.02,.05,1.2),
  new THREE.MeshBasicMaterial({color:0x6fd8a0}));
 strip.position.set(side*.98,.30,.15);strip.rotation.y=0;jet.add(strip);
});

// ---------- exhausts: serrated nozzles, petals, glow, heat shimmer cone ----------
[-1,1].forEach(side=>{
 const noz=new THREE.Mesh(new THREE.CylinderGeometry(.24,.30,.55,12,1,true),metalMat);
 noz.rotation.x=Math.PI/2;noz.position.set(side*.38,.22,-4.42);jet.add(noz);
 for(let i=0;i<10;i++){const a=i/10*Math.PI*2;
  const petal=new THREE.Mesh(new THREE.BoxGeometry(.10,.025,.26),darkMat);
  petal.position.set(side*.38+Math.cos(a)*.27,.22+Math.sin(a)*.27,-4.72);
  petal.rotation.z=a;petal.rotation.y=Math.cos(a)*.18;jet.add(petal)}
 const core=new THREE.Mesh(new THREE.CircleGeometry(.20,20),
  new THREE.MeshBasicMaterial({color:0xffa040}));
 core.position.set(side*.38,.22,-4.68);core.rotation.y=Math.PI;jet.add(core);
 const fl=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex('rgba(255,135,45,.95)'),transparent:true,depthWrite:false}));
 fl.scale.set(1.05,1.05,1);fl.position.set(side*.38,.22,-4.95);jet.add(fl);
 const plume=new THREE.Mesh(new THREE.ConeGeometry(.20,1.5,16,1,true),
  new THREE.MeshBasicMaterial({color:0xff8c3a,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide}));
 plume.rotation.x=-Math.PI/2;plume.position.set(side*.38,.22,-5.45);jet.add(plume);
});

// ---------- details: pitot, AoA vanes, antennas, bay doors, gear doors, nav/strobe ----------
const pitot=new THREE.Mesh(new THREE.CylinderGeometry(.012,.02,.85,6),metalMat);
pitot.rotation.x=Math.PI/2;pitot.position.set(0,.34,5.2);jet.add(pitot);
[-1,1].forEach(side=>{
 const vane=new THREE.Mesh(new THREE.BoxGeometry(.16,.02,.07),metalMat);
 vane.position.set(side*.34,.38,3.85);vane.rotation.z=side*.3;jet.add(vane);
 const blade=new THREE.Mesh(new THREE.ConeGeometry(.05,.34,4),darkMat);
 blade.position.set(side*.2,.86,-.4);blade.rotation.x=-.25;jet.add(blade);
 // weapons/rescue bay door seams underside
 const bay=new THREE.Mesh(new THREE.BoxGeometry(.62,.03,2.2),hullSmooth);
 bay.position.set(side*.36,-.38,.1);jet.add(bay);
 const seam=new THREE.Mesh(new THREE.BoxGeometry(.66,.015,.05),darkMat);
 seam.position.set(side*.36,-.40,1.18);jet.add(seam);
 const seam2=seam.clone();seam2.position.z=-.98;jet.add(seam2);
 // nav lights wingtips
 const nav=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex(side>0?'rgba(70,255,140,.95)':'rgba(255,60,60,.95)'),transparent:true,depthWrite:false}));
 nav.scale.set(.5,.5,1);nav.position.set(side*3.72,.02,-1.95);jet.add(nav);
});
// dorsal rescue hoist fairing + orange rescue stripe fin flash
const hoist=new THREE.Mesh(new THREE.BoxGeometry(.26,.08,.85),hullSmooth);
hoist.position.set(.5,.56,-1.6);hoist.rotation.z=-.15;jet.add(hoist);
const flash=new THREE.Mesh(new THREE.BoxGeometry(.03,.32,.48),
 new THREE.MeshStandardMaterial({color:0xe86a1e,emissive:0x551f00,roughness:.4}));
flash.position.set(1.02,1.0,-3.1);flash.rotation.z=-.38;jet.add(flash);
const flash2=flash.clone();flash2.position.x=-1.02;flash2.rotation.z=.38;jet.add(flash2);
[-1,1].forEach(side=>{const rs=new THREE.Mesh(new THREE.BoxGeometry(.02,.09,2.4),
 new THREE.MeshStandardMaterial({color:0xe86a1e,emissive:0x441a00,roughness:.45}));
 rs.position.set(side*.94,.18,-.9);rs.rotation.x=.02;jet.add(rs)});


  jet.traverse(o=>{if(o.isSprite&&o.material.map)flames.push(o)});
  window.__hero3d={renderer,scene,camera,jet};
  return true;
}
// mode: chase|orbit|tower|cca|replay|hangar|debrief ; roll/pitch -1..1, thr 0..1
export function drawFull3DHero(ctx,cx,cy,wdt,roll,bob,mode,time,thr,pitch){
  if(!initHero3D())return false;
  const t=time||0;
  jet.rotation.set(0,0,0); jet.position.y=Math.sin(t*1.3)*.07;
  if(mode==="orbit"){const a=t*.55+.85;camera.position.set(Math.sin(a)*11,1.7,Math.cos(a)*11);camera.lookAt(0,.25,-.2);
    jet.rotation.z=-(roll||0)*.55;}
  else if(mode==="tower"){camera.position.set(11.5,1.4,1.5);camera.lookAt(0,.25,-.2);jet.rotation.z=-(roll||0)*.7;}
  else if(mode==="cca"){camera.position.set(-6.4,2.1,-8.6);camera.lookAt(0,.25,.4);jet.rotation.z=-(roll||0)*.8;jet.rotation.x=(pitch||0)*.18;}
  else if(mode==="hangar"||mode==="debrief"){const a=.72+Math.sin(t*.22)*.16;
    camera.position.set(Math.sin(a)*8.6,2.2,Math.cos(a)*8.6);camera.lookAt(0,.25,-.2);jet.rotation.z=Math.sin(t*.7)*.05;}
  else{ // chase / replay: rear-quarter, nose away into the gate
    camera.position.set(5.7,2.05,6.2);camera.lookAt(0,.15,-.4); // front-quarter: nose/canopy/wing read on cover
    jet.rotation.z=-(roll||0)*.85;jet.rotation.x=(pitch||0)*.22;}
  const fs=.75+(thr==null?.55:thr)*.8;
  flames.forEach((s,i)=>{const b=s.userData.b||(s.userData.b=s.scale.x);s.scale.set(b*fs,b*fs,1)});
  // Hero WebGL re-render capped at 10 Hz (orbit 12 Hz): roll/pitch/throttle
  // are sampled at render time, per-frame frames blit the cached 2D copy.
  const cacheKey=[mode,Math.floor(t*(mode==="orbit"?12:10))].join("|");
  if(cacheKey!==drawFull3DHero._k){drawFull3DHero._k=cacheKey;renderer.render(scene,camera);heroCopy.getContext('2d').drawImage(renderer.domElement,0,0);}
  const sf=mode==="hangar"||mode==="debrief"?1.02:mode==="chase"||mode==="replay"?1.14:1.18;
  const w=wdt*sf,h=w*408/656;
  const lift=mode==="chase"||mode==="replay"?.80:.60;
  ctx.drawImage(heroCopy,cx-w/2,cy+(bob||0)-h*lift,w,h);
  return true;
}
