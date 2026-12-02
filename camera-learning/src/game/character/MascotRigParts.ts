import * as THREE from 'three';
import type { ToonKit } from '../core/threeCore';
import { mascotOf } from './mascots';

type Mood = 'open' | 'blink' | 'happy' | 'hurt';

/** The existing hero controller drives these same joints and hand anchors.
 * Geometry is low-poly toon-shaded, so it works from any camera angle. */
export function createMascotRigParts(ctx: ToonKit, suit: number, cape: number, index?: number) {
  const { id, fur, muzzle, dark } = mascotOf(index);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group(); root.add(bodyPivot);
  const joint = (parent: THREE.Group, x: number, y: number, z = 0) => {
    const g = new THREE.Group(); g.position.set(x,y,z); parent.add(g); return g;
  };
  const color = (hex: string) => Number.parseInt(hex.slice(1),16);
  const furMat = ctx.toonMat(color(fur), color(fur), .045);
  const darkMat = ctx.toonMat(color(dark));
  const muzzleMat = ctx.toonMat(color(muzzle));
  const scarfMat = ctx.toonMat(cape);
  const suitMat = ctx.toonMat(suit);
  const goldMat = ctx.toonMat(0xffcd39,0xffa801,.2);
  const whiteMat = ctx.toonMat(0xfff5e5);
  const inkMat = ctx.toonMat(0x392738);
  const packMat = ctx.toonMat(0xb16c38);
  const rollMat = ctx.toonMat(0xffd894);
  const tongueMat = ctx.toonMat(0xf88494);
  const blushMat = ctx.toonMat(0xf38989);
  const materials = [furMat,darkMat,muzzleMat,scarfMat,suitMat,goldMat,whiteMat,inkMat,blushMat,packMat,rollMat,tongueMat];
  const geometries = new Set<THREE.BufferGeometry>();
  const ball = (parent: THREE.Group, mat: THREE.Material, x:number,y:number,z:number, sx:number,sy:number,sz:number, outline=.016) => {
    const geo = new THREE.SphereGeometry(1,28,20);
    geo.scale(sx,sy,sz); geo.translate(x,y,z); geometries.add(geo);
    return ctx.addCartoonMesh(parent,geo,mat,outline);
  };
  const block = (parent: THREE.Group, mat: THREE.Material, x:number,y:number,z:number, sx:number,sy:number,sz:number) => {
    const geo = new THREE.BoxGeometry(sx,sy,sz); geo.translate(x,y,z); geometries.add(geo);
    return ctx.addCartoonMesh(parent,geo,mat,.018);
  };
  const cone = (parent: THREE.Group, mat: THREE.Material, x:number,y:number,z:number,r:number,h:number) => {
    const geo = new THREE.ConeGeometry(r,h,9); geo.translate(x,y,z); geometries.add(geo);
    ctx.addCartoonMesh(parent,geo,mat,.02);
  };
  const capy = id === 'capybara', rabbit = id === 'rabbit', owl = id === 'owl';
  const dino = id === 'dino' || id === 'dragon';
  const pointed = id === 'fox' || id === 'unicorn' || owl;
  const headGroup = joint(bodyPivot,0,1.77);
  const leftLegPivot = joint(bodyPivot,-.24,.48);
  const rightLegPivot = joint(bodyPivot,.24,.48);
  const leftArmPivot = joint(bodyPivot,-.48,1.13);
  const rightArmPivot = joint(bodyPivot,.48,1.13);
  const capePivot = joint(bodyPivot,0,1.2,-.37);
  // Short rounded limbs and a pear-shaped body, unlike the previous human rig.
  ball(bodyPivot,furMat,0,.94,0,.59,.66,.43);
  const bellyMat = capy ? ctx.toonMat(0xffc98c) : muzzleMat;
  if(capy) materials.push(bellyMat);
  ball(bodyPivot,bellyMat,0,.88,.32,.38,.46,.16,.012);
  ball(bodyPivot,scarfMat,0,1.31,.025,.54,.13,.45);
  ball(bodyPivot,goldMat,0,1.21,.46,.14,.14,.045);
  block(bodyPivot,whiteMat,0,1.21,.505,.15,.035,.022);
  block(bodyPivot,whiteMat,0,1.21,.506,.035,.15,.022);
  if(capy) {
    // A rounded adventure pack and rolled blanket, matching the illustrated buddy.
    ball(capePivot,packMat,0,-.23,-.16,.37,.42,.25,.014);
    ball(capePivot,suitMat,0,-.18,-.34,.29,.27,.075,.012);
    ball(capePivot,rollMat,0,.12,-.19,.40,.14,.15,.012);
    ball(capePivot,goldMat,0,-.29,-.40,.09,.095,.035,.008);
    for(const side of [-1,1]) ball(bodyPivot,packMat,side*.36,1.09,.29,.055,.25,.045,.006);
  } else {
    ball(capePivot,suitMat,0,-.25,-.10,.38,.48,.14);
  }
  if(dino || id === 'fox' || id === 'tiger') ball(bodyPivot,furMat,0,.66,-.56,.19,.18,.49);
  for(const leg of [leftLegPivot,rightLegPivot]) {
    ball(leg,furMat,0,-.16,0,.17,.21,.17);
    ball(leg,darkMat,0,-.32,.09,.22,.145,.27);
  }
  const arm = (pivot: THREE.Group) => {
    ball(pivot,furMat,0,-.21,0,owl ? .19:.17,.31,.18);
    ball(pivot,furMat,0,-.51,0,.17,.16,.16);
    return joint(pivot,0,-.55,0);
  };
  const leftHand=arm(leftArmPivot), rightHand=arm(rightArmPivot);
  if(id==='lion') ball(headGroup,darkMat,0,0,-.06,.73,.70,.47);
  if(id==='robot') block(headGroup,furMat,0,0,0,1.03,1.03,.86);
  else if(capy) ball(headGroup,furMat,0,.02,.12,.61,.56,.71,.014);
  else ball(headGroup,furMat,0,0,0,.60,.59,.49);
  for(const side of [-1,1]) {
    const x=side*.44;
    if(rabbit) {
      ball(headGroup,furMat,x*.73,.65,-.05,.15,.39,.13);
      ball(headGroup,darkMat,x*.73,.66,.055,.07,.28,.045,.008);
    } else if(pointed) {
      cone(headGroup,furMat,x,.48,-.02,.17,.38);
    } else if(!dino) {
      const earX = capy ? side*.37 : x;
      const earZ = capy ? -.23 : -.04;
      ball(headGroup,id==='panda'?darkMat:furMat,earX,.44,earZ,capy ? .105:.15,capy ? .13:.16,.12);
      ball(headGroup,darkMat,earX,.46,earZ+.085,.055,.065,.035,.008);
    }
    if(owl) ball(headGroup,muzzleMat,side*.23,.02,.37,.27,.31,.15);
    if(id==='panda') ball(headGroup,darkMat,side*.23,.02,.40,.17,.23,.09,.01);
    ball(headGroup,blushMat,side*.38,-.13,capy ? .55:.36,.085,.045,.04,0);
  }
  if(dino) {
    for(let j=0;j<3;j++) cone(headGroup,darkMat,0,.39-j*.08,-.25-j*.12,.14,.30);
  }
  if(id==='unicorn') cone(headGroup,goldMat,0,.64,.20,.11,.39);
  if(id==='tiger') for(const side of [-1,1]) ball(headGroup,darkMat,side*.37,.27,.30,.065,.11,.045,0);
  if(capy) ball(headGroup,muzzleMat,0,-.095,.61,.43,.36,.35,0);
  else if(!owl) ball(headGroup,muzzleMat,0,-.20,.39,.29,.20,.15,.015);
  if(owl) {
    const beak = joint(headGroup,0,-.12,.49); beak.rotation.x=Math.PI;
    cone(beak,goldMat,0,0,0,.12,.20);
  } else {
    if(capy) for(const side of [-1,1]) ball(headGroup,inkMat,side*.12,.055,.93,.043,.035,.028,0);
    else ball(headGroup,inkMat,0,-.13,.55,.085,.055,.035,0);
  }
  // Discrete facial expressions, allocated once; the animation loop only toggles visibility.
  const eyes = new Map<Mood,THREE.Group>();
  for(const mood of ['open','blink','happy','hurt'] as const) {
    const g=joint(headGroup,0,0,0); eyes.set(mood,g);
    for(const side of [-1,1]) {
      const x=side*(capy ? .29:.23), z=capy ? .68:owl ? .52:.43, y=capy ? .17:.065;
      if(mood==='open'||mood==='hurt') {
        if(owl) ball(g,whiteMat,x,y,z,.13,.16,.045,.01);
        ball(g,inkMat,x,y,z+.04,mood==='hurt'?.064:.061,mood==='hurt'?.09:.087,.045,0);
        ball(g,whiteMat,x-.018,y+.029,z+.078,.019,.022,.012,0);
      } else {
        const arc = new THREE.TorusGeometry(.064,.013,5,12,Math.PI);
        if(mood==='blink') arc.rotateZ(Math.PI);
        arc.translate(x,y,z+.055); geometries.add(arc);
        ctx.addCartoonMesh(g,arc,inkMat,0);
      }
    }
    if(capy && mood==='happy') {
      ball(g,inkMat,0,-.25,.922,.12,.079,.029,0);
      ball(g,tongueMat,0,-.281,.949,.064,.028,.012,0);
    } else if(!owl) {
      const smile = new THREE.TorusGeometry(mood==='happy' ? .105 : .075,.015,6,18,Math.PI);
      smile.rotateZ(Math.PI); smile.translate(0,-.22,capy ? .954 : .54); geometries.add(smile);
      ctx.addCartoonMesh(g,smile,inkMat,0);
    }
  }
  const showMood = (mood: Mood) => { for(const [key,group] of eyes) group.visible=key===mood; };
  const setOutfit = (nextSuit:number,nextCape:number) => { suitMat.color.setHex(nextSuit); scarfMat.color.setHex(nextCape); };
  const dispose = () => { geometries.forEach(g=>g.dispose()); materials.forEach(m=>m.dispose()); };
  return {root,bodyPivot,headGroup,leftArmPivot,rightArmPivot,leftLegPivot,rightLegPivot,leftHand,rightHand,capePivot,showMood,setOutfit,dispose};
}
