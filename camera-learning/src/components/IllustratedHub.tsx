import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { CITY_ZONES, type CityHubController, type CityZoneDef, type WorldZoneId } from '../game/world-hub/CityHubScene';
import { advanceHub, clampHubPoint, HUB_SPOTS, HUB_START, nearestHubZone } from '../game/world-hub/illustratedMotion.mjs';
import { mascotOf } from '../game/character/mascots';
import { MascotArt } from './MascotArt';
import { AdventureZoneArt } from './AdventureZoneArt';

const keys = new Map([['ArrowUp','up'],['w','up'],['ArrowDown','down'],['s','down'],['ArrowLeft','left'],['a','left'],['ArrowRight','right'],['d','right']]);
const hex = (n: number) => '#' + n.toString(16).padStart(6,'0');

export function IllustratedHub({ avatar, suitColor, capeColor, controllerRef, onNearZone, onEnterZone }: {
  avatar: number; suitColor: number; capeColor: number;
  controllerRef: RefObject<CityHubController | null>;
  onNearZone: (zone: CityZoneDef | null) => void;
  /** Tapping the building the hero already stands at opens that game. */
  onEnterZone?: (zone: WorldZoneId) => void;
}) {
  const worldRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onNearZone);
  callbackRef.current = onNearZone;
  const nearRef = useRef<WorldZoneId | null>(null);
  const initialColors = useRef({suitColor, capeColor});
  initialColors.current = {suitColor,capeColor};
  useEffect(() => {
    const world = worldRef.current, hero = heroRef.current;
    if (!world || !hero) return;
    let point: { x: number; y: number } = { ...HUB_START };
    let inputX = 0, inputY = 0, facing = 1;
    let target: {x:number;y:number} | null = null;
    let frame = 0, last = 0, lastNear: WorldZoneId | null = null;
    let disposed = false, cheeringUntil = 0;
    const held = new Set<string>();
    const reset = () => {held.clear();inputX=0;inputY=0;target=null;};
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('[role="dialog"]')) return;
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      const k = keys.get(e.key) || keys.get(e.key.toLowerCase());
      if (!k) return;
      e.preventDefault(); held.add(k); target=null;
    };
    const onKeyUp = (e: KeyboardEvent) => { const k=keys.get(e.key)||keys.get(e.key.toLowerCase()); if(k) held.delete(k); };
    const walkToZone = (id: WorldZoneId) => { target={...HUB_SPOTS[id]}; };
    const setOutfit = (suit:number,cape:number) => {
      hero.style.setProperty('--buddy-suit',hex(suit));
      hero.style.setProperty('--buddy-scarf',hex(cape));
      cheeringUntil=performance.now()+900;
    };
    const onPointer = (e: PointerEvent) => {
      if(e.button!==0 || (e.target instanceof Element && e.target.closest('button'))) return;
      const bounds=world.getBoundingClientRect();
      if(!bounds.width||!bounds.height)return;
      target=clampHubPoint((e.clientX-bounds.left)/bounds.width,(e.clientY-bounds.top)/bounds.height);
    };
    const draw = (now:number) => {
      if(disposed)return;
      const dt=last?Math.min(.05,(now-last)/1000):0; last=now;
      const ratio=world.clientWidth/Math.max(1,world.clientHeight);
      let vx=inputX+Number(held.has('right'))-Number(held.has('left'));
      let vy=inputY+Number(held.has('down'))-Number(held.has('up'));
      if(target && Math.hypot(vx,vy)<.01){
        const dx=(target.x-point.x)*Math.max(.45,Math.min(3,ratio)),dy=target.y-point.y;
        const d=Math.hypot(dx,dy);
        if(d<.014){point=target;target=null;}else{vx=dx/d;vy=dy/d;}
      }
      const moving=Math.hypot(vx,vy)>.01;
      if(moving){point=advanceHub(point,vx,vy,dt,ratio);if(Math.abs(vx)>.1)facing=vx<0?-1:1;}
      hero.style.left=point.x*100+'%';hero.style.top=point.y*100+'%';
      hero.style.setProperty('--buddy-facing',String(facing));
      // Painterly depth: subtly smaller while walking towards the far hills.
      hero.style.setProperty('--buddy-depth',String(.72+.28*(point.y-.25)/.64));
      hero.classList.toggle('is-walking',moving);
      hero.classList.toggle('is-cheering',now<cheeringUntil);
      const near=nearestHubZone(point,ratio) as WorldZoneId|null;
      if(near!==lastNear){lastNear=near;nearRef.current=near;callbackRef.current(CITY_ZONES.find(z=>z.id===near)||null);}
      frame=requestAnimationFrame(draw);
    };
    const controller: CityHubController = {
      setInputVector(vx,vy){inputX=vx;inputY=vy;if(Math.hypot(vx,vy)>.1)target=null;},
      walkToZone,setOutfit,
      dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);window.removeEventListener('keydown',onKeyDown);window.removeEventListener('keyup',onKeyUp);window.removeEventListener('blur',reset);document.removeEventListener('visibilitychange',reset);world.removeEventListener('pointerdown',onPointer);},
    };
    controllerRef.current=controller;
    setOutfit(initialColors.current.suitColor,initialColors.current.capeColor);
    cheeringUntil=0;
    window.addEventListener('keydown',onKeyDown);window.addEventListener('keyup',onKeyUp);window.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',reset);world.addEventListener('pointerdown',onPointer);
    frame=requestAnimationFrame(draw);
    return () => {controller.dispose();if(controllerRef.current===controller)controllerRef.current=null;};
  },[controllerRef,avatar]);
  useEffect(()=>{controllerRef.current?.setOutfit(suitColor,capeColor);},[controllerRef,suitColor,capeColor]);
  return <div className="illustrated-hub" ref={worldRef} aria-label="Bản đồ phiêu lưu">
    <div className="adventure-backdrop" aria-hidden="true"/>
    <div className="adventure-title"><span className="adventure-title-stars" aria-hidden="true">✦</span><span>Monster</span> Math<span className="adventure-title-stars" aria-hidden="true">✦</span><small>THẾ GIỚI PHIÊU LƯU</small></div>
    <div className="adventure-numbers" aria-hidden="true"><b>2</b><b>+</b><b>5</b><b>×</b></div>
    {CITY_ZONES.map(zone => {
      const spot=HUB_SPOTS[zone.id];
      return <button key={zone.id} type="button" className={'adventure-zone adventure-zone-'+zone.id} style={{left:spot.x*100+'%',top:spot.y*100+'%','--zone-color':zone.cssColor} as CSSProperties} onClick={()=>{if(nearRef.current===zone.id&&onEnterZone)onEnterZone(zone.id);else controllerRef.current?.walkToZone(zone.id);}} aria-label={'Đi đến '+zone.title}>
        <AdventureZoneArt zone={zone.id}/><span>{zone.title}</span>
      </button>;
    })}
    <div className="adventure-npc adventure-npc-one" aria-hidden="true"><MascotArt index={9}/></div>
    <div className="adventure-npc adventure-npc-two" aria-hidden="true"><MascotArt index={6}/></div>
    <div className="adventure-hero" ref={heroRef} style={{left:HUB_START.x*100+'%',top:HUB_START.y*100+'%'}}>
      <div className="adventure-hero-motion"><MascotArt index={avatar}/></div>
      <div className="adventure-hero-name">{mascotOf(avatar).short}</div>
    </div>
  </div>;
}
