import { memo, useId } from 'react';
import type { AdventureMode } from '../types';

const PALETTES: Record<AdventureMode, [string,string,string,string]> = {
  football:['#b9e9ff','#f3f9ff','#69bb72','#278a5c'],
  market:['#ffe7a7','#fff4d9','#e6b889','#c88e68'],
  cooking:['#ffccd9','#fff3e5','#e6b9a0','#d48e88'],
  farm:['#c1edff','#f4ffd6','#9bd67b','#65a34f'],
  detective:['#d7cff8','#f4e8ff','#c5afd7','#8b73af'],
  space:['#344f88','#786cbd','#a4a6d9','#62659e'],
};
const STEPS=5;
const items=Array.from({length:STEPS},(_,i)=>i);
function Star({x,y}:{x:number;y:number}) {
  return <path d="M0 -11 3 -3 11 0 3 3 0 11 -3 3 -11 0 -3 -3Z" transform={'translate('+x+' '+y+')'} fill="#fff3ad" stroke="#fff7dc" strokeWidth="1.5"/>;
}
function Ball({x,y,r=22}:{x:number;y:number;r?:number}) {
  return <g transform={'translate('+x+' '+y+') scale('+r/22+')'}><circle r="22" fill="#fff9ea"/><path d="M0 -9 9 -3 6 8 -6 8 -9 -3Z" fill="#5a4970"/><path d="M0 -9V-21M9 -3 20 -9M6 8 13 18M-6 8 -13 18M-9 -3 -20 -9" fill="none"/><path d="M-15 -9Q-10 -18 0 -18" stroke="#fff" strokeWidth="3" fill="none"/></g>;
}
function Apple({x,y}:{x:number;y:number}) {
  return <g transform={'translate('+x+' '+y+')'}><path d="M0 -9Q-18 -23 -22 -3Q-24 18 -6 24L0 22 6 24Q24 18 22 -3Q18 -23 0 -9Z" fill="#ef7771"/><path d="M0 -8Q-4 -20 4 -25M2 -17Q17 -28 20 -16Q10 -8 2 -17Z" fill="#70bb72"/><path d="M-14 -3Q-15 -9 -8 -10" stroke="#ffc7ad" strokeWidth="4" fill="none"/></g>;
}
function Cake({x,y}:{x:number;y:number}) {
  return <g transform={'translate('+x+' '+y+')'}><ellipse cy="22" rx="33" ry="9" fill="#fff5df"/><path d="M-23 -6H23L18 19H-18Z" fill="#eab16b"/><path d="M-25 -7Q-25 -15 -14 -16Q-17 -26 0 -24Q15 -30 18 -15Q30 -13 25 -5Q13 3 4 -4Q-8 5 -15 -4Q-23 0 -25 -7Z" fill="#fff2d5"/><circle cy="-26" r="6" fill="#e96a75"/></g>;
}
function Key({x,y}:{x:number;y:number}) {
  return <g transform={'translate('+x+' '+y+')'}><circle cx="-9" r="10" fill="#f8cf60"/><circle cx="-9" r="3.5" fill="#fff5d3"/><path d="M1 -4H25V3H19V9H12V3H1Z" fill="#f8cf60"/></g>;
}
function Crate({x,y}:{x:number;y:number}) {
  return <g transform={'translate('+x+' '+y+')'}><path d="M-31 -12 -19 -23H32L20 -12Z" fill="#ffe3a5"/><path d="M20 -12 32 -23V10L20 21Z" fill="#b97546"/><rect x="-31" y="-12" width="51" height="33" rx="3" fill="#e5ad62"/><path d="M-25 -5H14M-25 5H14M-25 15H14" stroke="#a96c42" strokeWidth="2"/></g>;
}
function Rocket({done}:{done:boolean}) {
  return <g><ellipse cx="370" cy="291" rx="80" ry="15" fill="#352b63" opacity=".2"/><g className={done?'mm-rocket-launch':undefined}>
    {done&&<path d="M350 254Q353 299 370 316Q387 299 390 254Z" fill="#ffd76f" stroke="#f38c65"/>}
    <path d="M342 205Q311 216 310 263L344 249M398 205Q429 216 430 263L396 249" fill="#eb787a"/>
    <path d="M370 75Q333 102 334 193L342 253H398L406 193Q407 102 370 75Z" fill="#fff5e4"/>
    <path d="M370 75Q346 93 340 130H400Q394 93 370 75Z" fill="#e66f82"/>
    <circle cx="370" cy="169" r="24" fill="#73cce7"/><circle cx="370" cy="169" r="15" fill="#b9eeff"/><path d="M363 157 354 166" stroke="#fff" strokeWidth="5" fill="none"/>
    <path d="M341 237H399V253H341Z" fill="#7180bd"/>
  </g></g>;
}
/** Static environment detail; inexpensive SVG layers, shared by the menu and scene. */
function Environment({mode}:{mode:AdventureMode}){
  switch(mode){
    case 'football': return <g stroke="#584065" strokeWidth="2.5" strokeLinejoin="round">
      <path d="M0 142L67 108H530L600 142V181H0Z" fill="#89accb"/>
      <path d="M0 151L70 123H530L600 151" stroke="#e8f3ff" strokeWidth="7" fill="none"/>
      {Array.from({length:15},(_,i)=><g key={i}><circle cx={22+i*40} cy={148+(i%2)*8} r="6" fill={['#f8d775','#ef9699','#d3e5ff'][i%3]}/><path d={'M'+(15+i*40)+' 165q7 -12 14 0'} fill="#dbe4f0"/></g>)}
      <path d="M24 126V56M576 126V56" stroke="#53678b" strokeWidth="5"/>
      <rect x="7" y="48" width="35" height="17" rx="5" fill="#fff2bc"/><rect x="558" y="48" width="35" height="17" rx="5" fill="#fff2bc"/>
    </g>;
    case 'market': return <g stroke="#b58a78" strokeWidth="2">
      <path d="M0 52H600V215H0Z" fill="#fff3d2"/>
      <path d="M0 215L600 215M0 250H600M0 292H600M90 340L250 215M285 340L300 215M480 340L350 215" fill="none" stroke="#fff0d7" strokeWidth="3"/>
      <path d="M0 52H600V67H0Z" fill="#e9c69a"/>
      <rect x="25" y="87" width="100" height="83" rx="9" fill="#a9dae8"/>
      <path d="M28 133H122M75 88V170" stroke="#fff6df" strokeWidth="5"/>
      <path d="M15 84H137L126 106H26Z" fill="#ef9c79"/>
      <path d="M42 84L38 106M70 84V106M98 84L104 106" stroke="#fff0d7" strokeWidth="8"/>
    </g>;
    case 'cooking': return <g stroke="#c59496" strokeWidth="2">
      <rect y="45" width="600" height="177" fill="#ffece0"/>
      {Array.from({length:7},(_,i)=><path key={i} d={'M0 '+(85+i*19)+'H600'} stroke="#efc6bb" opacity=".6"/>)}
      <path d="M0 222H600M0 270H600M0 312H600M120 340L250 222M390 340L350 222" stroke="#f7d7ba" strokeWidth="3" fill="none"/>
      <path d="M35 75H145M42 77V110M80 77V125M130 77V112" fill="none" stroke="#805f7b" strokeWidth="4"/>
      <ellipse cx="42" cy="117" rx="12" ry="17" fill="#e7aa78"/><rect x="72" y="120" width="16" height="24" rx="5" fill="#a9d8e5"/><circle cx="130" cy="120" r="12" fill="#f5d194"/>
    </g>;
    case 'farm': return <g stroke="#68976b" strokeWidth="2">
      <path d="M0 145L85 60 150 137 226 73 310 155 415 70 600 150V190H0Z" fill="#b3d4b5"/>
      <path d="M53 92L85 60 111 91 86 82Z M194 106L226 73 251 107 226 94Z M387 97L415 70 451 103 415 90Z" fill="#f6f8e9" stroke="none"/>
      <path d="M0 160H600" stroke="#9ac87d" strokeWidth="8"/>
    </g>;
    case 'detective': return <g stroke="#aa92c6" strokeWidth="2">
      <rect y="42" width="600" height="174" fill="#e5d9f0"/>
      {Array.from({length:9},(_,i)=><path key={i} d={'M'+(i*74)+' 42V216'} stroke="#c5aed9" opacity=".4"/>)}
      <rect x="31" y="63" width="100" height="96" rx="9" fill="#d4e5f1"/>
      <path d="M81 65V157M33 111H129" stroke="#fff0d7" strokeWidth="5"/>
      <path d="M17 65H145V82H17Z" fill="#997db8"/>
      <path d="M0 218H600M0 271H600M0 312H600M100 340L260 218M400 340L350 218" fill="none" stroke="#cdbce0" strokeWidth="3"/>
    </g>;
    case 'space': return <g fill="#e5d9ff">
      {Array.from({length:24},(_,i)=><circle key={i} cx={12+(i*83)%578} cy={16+(i*37)%205} r={i%4===0?2.5:1.2} opacity={.35+(i%3)*.2}/>)}
      <path d="M0 218L72 177 140 214 210 183 295 221 360 180 440 218 510 182 600 210V284H0Z" fill="#7277ac"/>
      <path d="M0 248L75 228 150 257 265 222 365 252 478 220 600 249V340H0Z" fill="#8b8dbf"/>
      <ellipse cx="125" cy="280" rx="48" ry="11" fill="#6b6c9f" opacity=".55"/>
    </g>;
  }
}
function SceneProps({mode,count,preview}:{mode:AdventureMode;count:number;preview:boolean}) {
  const done=count===STEPS;
  const action=preview||count===0?undefined:'mm-act mm-act-'+mode;
  switch(mode){
    case 'football': return <>
      <path d="M10 185Q300 105 590 185V340H10Z" fill="#7acb86"/>
      <path d="M80 340 225 192H460L590 340M150 283H530" stroke="#ecffe8" strokeWidth="4" fill="none" opacity=".8"/>
      <ellipse cx="377" cy="273" rx="168" ry="55" stroke="#e4fbe3" strokeWidth="4" fill="none"/>
      <path d="M269 244V110H473V244M269 110 248 133V262H493V133L473 110" fill="#eef9ff" fillOpacity=".24" stroke="#fff7e8" strokeWidth="8"/>
      {items.map(i=><path key={i} d={'M'+(280+i*42)+' 118V245M267 '+(140+i*23)+'H474'} stroke="#eefbf8" strokeWidth="2" fill="none"/>)}
      <rect x="324" y="51" width="96" height="41" rx="12" fill="#554574"/><text x="372" y="78" textAnchor="middle" fill="#fff5cc" stroke="none" fontSize="23" fontWeight="900">{count} / 5</text>
      <ellipse cx="320" cy="293" rx="23" ry="7" fill="#275c48" opacity=".2" stroke="none"/>
      {count>0&&count<STEPS&&!preview&&<g key={'goal-'+count} className="mm-football-goal"><Ball x={372} y={205} r={16}/></g>}
      <g><Ball x={done?372:320} y={done?211:276}/></g>
    </>;
    case 'market': return <>
      <rect x="182" y="66" width="370" height="158" rx="17" fill="#fff3cf"/>
      {[0,1,2].map(i=><g key={i} transform={'translate('+(200+i*112)+' 76)'}><rect width="98" height="140" rx="8" fill="#a1cee0"/><path d="M0 48H98M0 96H98" stroke="#fff7df" strokeWidth="7"/>
      {[0,1,2].map(j=><g key={j}><rect x={12+j*27} y="12" width="20" height="28" rx="6" fill={['#ef8e80','#f8ce62','#8fc989'][j]}/><rect x={12+j*27} y="61" width="20" height="27" rx="4" fill={['#95c7e8','#e8a3cd','#ffd080'][j]}/><rect x={12+j*27} y="110" width="20" height="22" rx="4" fill="#fff0d3"/></g>)}</g>)}
      <path d="M256 230H476L450 286H281Z" fill="#82c6e1"/><path d="M246 215H266L281 286H450M305 236V281M340 236V281M376 236V281M411 236V281" stroke="#5f648c" fill="none" strokeWidth="5"/><circle cx="305" cy="298" r="12" fill="#635371"/><circle cx="432" cy="298" r="12" fill="#635371"/>
      {items.slice(0,count).map(i=><g key={i} className={i===count-1?action:undefined}><rect x={285+i*32} y={207-(i%2)*8} width="29" height="37" rx="6" fill={['#f4a77b','#f2cf62','#9cd095','#e6a7cf','#a0c8e7'][i]}/><path d={'M'+(291+i*32)+' 217h15'} stroke="#fff7e5" strokeWidth="3"/></g>)}
    </>;
    case 'cooking': return <>
      <rect x="190" y="62" width="354" height="156" rx="20" fill="#fff6e7"/><rect x="206" y="77" width="142" height="96" rx="8" fill="#bde9f4"/>
      <path d="M277 77V173M206 124H348" stroke="#fff9eb" strokeWidth="5"/><rect x="380" y="78" width="147" height="95" rx="12" fill="#f1a7b1"/>
      <path d="M395 105H512M395 135H512" stroke="#fff1e2" strokeWidth="4"/><rect x="220" y="183" width="312" height="100" rx="18" fill="#dfa781"/><path d="M207 183 228 165H530L548 183V198H207Z" fill="#ffe1ac"/>
      <rect x="244" y="211" width="80" height="53" rx="10" fill="#806b92"/><rect x="253" y="219" width="62" height="33" rx="7" fill="#f7c6a0"/>
      <ellipse cx="405" cy="284" rx="150" ry="14" fill="#8e6684" opacity=".2"/><path d="M262 273 300 248H510L548 273V292H262Z" fill="#eebc91"/>
      {items.map(i=><g key={i} opacity={i<count?1:.32}>{i<count?<g className={i===count-1?action:undefined}><Cake x={300+i*48} y={257}/></g>:<ellipse cx={300+i*48} cy="278" rx="21" ry="7" fill="#fff9e8"/>}</g>)}
    </>;
    case 'farm': return <>
      <path d="M0 167Q120 86 260 155Q418 72 600 152V340H0Z" fill="#a9d984"/>
      <path d="M15 310Q190 218 570 205L600 340H0Z" fill="#c38d60"/>
      {[0,1,2,3].map(i=><path key={i} d={'M'+(45+i*110)+' 340 '+(290+i*65)+' 205'} stroke="#e9bd7f" strokeWidth="10" fill="none"/>)}
      <path d="M395 114 452 65 518 114V199H395Z" fill="#ed967a"/><path d="M381 115 452 52 532 115 518 127 452 77 395 127Z" fill="#a85b70"/><rect x="433" y="148" width="40" height="50" rx="8" fill="#8a6557"/><rect x="405" y="126" width="23" height="23" rx="5" fill="#bfeefa"/>
      {[0,1,2].map(i=><g key={i} transform={'translate('+(233+i*64)+' 210)'}><path d="M0 18V-8M0 4Q-24 5 -18 -13Q-2 -13 0 4M0 0Q21 -22 23 -5Q17 11 0 0" fill="#6cb870" strokeWidth="3"/><Apple x={0} y={-15}/></g>)}
      {items.slice(0,count).map(i=><g key={i} className={i===count-1?action:undefined}><Crate x={268+i*51} y={280}/><g transform={'translate('+(268+i*51)+' 252) scale(.5)'}><Apple x={0} y={0}/></g></g>)}
    </>;
    case 'detective': return <>
      <rect x="193" y="61" width="360" height="175" rx="19" fill="#f2e2bf"/><rect x="213" y="79" width="318" height="119" rx="11" fill="#bf9276"/>
      {items.map(i=><g key={i} transform={'translate('+(225+i*58)+' 100) rotate('+((i%2)*8-4)+' 23 32)'}><rect width="47" height="64" rx="5" fill={i<count?'#fff5d4':'#e9d0b3'}/><circle cx="24" cy="10" r="4" fill="#e67478"/><path d="M11 24H36M11 34H30M11 44H34" stroke="#a88474" strokeWidth="2"/>{i<count&&<path d="M11 47 20 55 35 38" stroke="#68a878" strokeWidth="5" fill="none"/>}</g>)}
      <ellipse cx="370" cy="290" rx="113" ry="17" fill="#5d487c" opacity=".25"/>
      <rect x="283" y="227" width="176" height="63" rx="15" fill="#d59657"/>
      <g className={done&&!preview?'mm-chest-open':undefined}><path d="M283 229V210Q283 186 309 186H433Q459 186 459 210V229Z" fill="#edbd73"/><path d="M299 189V229M442 189V229" stroke="#f8df94" strokeWidth="9"/></g>
      <rect x="352" y="220" width="38" height="37" rx="8" fill="#f9d46c"/><path d="M371 234V247" stroke="#8e664a" strokeWidth="6"/>
      {items.slice(0,count).map(i=><g key={i} className={i===count-1?action:undefined}><Key x={278+i*45} y={310}/></g>)}
    </>;
    case 'space': return <>
      <circle cx="485" cy="80" r="45" fill="#c3b2ef"/><ellipse cx="485" cy="80" rx="73" ry="12" transform="rotate(-18 485 80)" fill="none" stroke="#f6d4a7" strokeWidth="7"/>
      {items.map(i=><Star key={i} x={210+i*72} y={50+(i%2)*35}/>)}
      <path d="M0 277Q300 213 600 266V340H0Z" fill="#a3a4d4"/><path d="M234 274 266 253H499L533 274V301H234Z" fill="#d9d7ec"/><path d="M234 274H533" stroke="#f9e8a9" strokeWidth="5"/>
      <Rocket done={done&&!preview}/><rect x="494" y="131" width="38" height="116" rx="10" fill="#4b4a79"/>
      {items.map(i=><rect key={i} className={i===count-1?action:undefined} x="501" y={222-i*18} width="24" height="13" rx="4" fill={i<count?'#90e4a5':'#8785ac'}/>)}
    </>;
  }
}
export const AdventureArt=memo(function AdventureArt({mode,completed=0,preview=false,className}:{mode:AdventureMode;completed?:number;preview?:boolean;className?:string}){
  const id=useId().replace(/:/g,'');
  const [sky,horizon,ground,base]=PALETTES[mode];
  const count=Math.max(0,Math.min(STEPS,Math.floor(completed)));
  return <svg className={className} viewBox="0 0 600 340" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id+'sky'} x2="0" y2="1"><stop stopColor={sky}/><stop offset="1" stopColor={horizon}/></linearGradient>
      <linearGradient id={id+'ground'} x2="0" y2="1"><stop stopColor={ground}/><stop offset="1" stopColor={base}/></linearGradient>
      <filter id={id+'depth'} x="-15%" y="-15%" width="130%" height="145%">
        <feDropShadow dx="0" dy="5" stdDeviation="3" floodColor="#302342" floodOpacity=".18"/>
      </filter>
    </defs>
    <rect width="600" height="340" rx="24" fill={'url(#'+id+'sky)'}/>
    {mode!=='space'&&<g fill="#fff8e9" opacity=".8"><ellipse cx="92" cy="70" rx="58" ry="16"/><ellipse cx="85" cy="57" rx="29" ry="20"/><ellipse cx="495" cy="33" rx="46" ry="12"/><ellipse cx="481" cy="25" rx="23" ry="17"/></g>}
    <path d="M0 215Q300 180 600 215V340H0Z" fill={'url(#'+id+'ground)'}/>
    <Environment mode={mode}/>
    <ellipse cx="300" cy="322" rx="265" ry="24" fill="#302342" opacity=".07"/>
    <g stroke="#584065" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" filter={'url(#'+id+'depth)'}>
      <SceneProps mode={mode} count={count} preview={preview}/>
    </g>
  </svg>;
});
