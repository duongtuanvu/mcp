import type { WorldZoneId } from '../game/world-hub/CityHubScene';
import { useId } from 'react';

export function AdventureZoneArt({ zone }: { zone: WorldZoneId }) {
  const uid = useId().replace(/:/g, '');
  const url = (n: string) => 'url(#' + uid + n + ')';
  const palette = {
    builder: ['#ffe5a2','#e99746'], dance: ['#ffc0e0','#df6cae'],
    driving: ['#b9eff8','#5bbacb'], arena: ['#d9c9ff','#9482d1']
  }[zone];
  return <svg viewBox="0 0 220 166" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={uid+'wall'} x2=".3" y2="1"><stop stopColor={palette[0]}/><stop offset="1" stopColor={palette[1]}/></linearGradient>
      <linearGradient id={uid+'base'} x2="0" y2="1"><stop stopColor="#f6f0fe"/><stop offset="1" stopColor="#b6a6d4"/></linearGradient>
    </defs>
    <ellipse cx="110" cy="149" rx="94" ry="13" fill="#267752" opacity=".23"/>
    <g stroke="#584065" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 133V143Q33 160 110 160Q185 160 200 143V133Z" fill="#a393c1"/>
    <ellipse cx="110" cy="133" rx="90" ry="20" fill={url('base')}/>
    {zone==='builder' ? <>
      <path d="M45 77L45 133H177V77L110 26Z" fill={url('wall')}/>
      <path d="M155 59V27H172V73" fill="#d58c54"/>
      <path d="M30 81L110 15 192 81 177 95 110 39 45 95Z" fill="#ed7752"/>
      <path d="M51 74L110 25 169 74" stroke="#ffb081" strokeWidth="5" fill="none"/>
      <rect x="95" y="92" width="33" height="41" rx="13" fill="#925c44"/><circle cx="120" cy="116" r="3" fill="#ffda64" stroke="none"/>
      <rect x="57" y="88" width="29" height="29" rx="5" fill="#b5eaff"/><rect x="138" y="88" width="29" height="29" rx="5" fill="#b5eaff"/>
      <path d="M71 89V116M58 102H85M152 89V116M139 102H166" stroke="#fff9e6" strokeWidth="3"/>
      <path d="M32 138L44 119 61 128 56 144Z" fill="#c78048"/><path d="M166 142L177 123 190 126 195 142Z" fill="#ffc752"/>
      <path d="M176 127V116M181 126V115" stroke="#ffe7a2" strokeWidth="3"/>
    </>:zone==='dance' ? <>
      <path d="M40 71Q40 25 110 24Q180 25 180 71V135H40Z" fill={url('wall')}/>
      <path d="M33 69Q41 22 110 18Q179 22 187 69L169 82Q161 46 110 45Q59 46 51 82Z" fill="#a065d7"/>
      <path d="M56 72Q110 54 165 72V133H56Z" fill="#573b87"/>
      <path d="M58 75Q77 79 83 133H58ZM163 75Q143 79 137 133H163Z" fill="#f17eae"/>
      <path d="M92 88V122M92 88L129 79V112" stroke="#ffe779" strokeWidth="6" fill="none"/>
      <ellipse cx="82" cy="123" rx="12" ry="8" fill="#ffe779"/><ellipse cx="118" cy="114" rx="12" ry="8" fill="#ffe779"/>
      {[45,75,110,145,175].map((x,i)=><circle key={x} cx={x} cy={i===2?32:i===1||i===3?39:58} r="5" fill={i%2?'#9df0ff':'#fff2a7'}/>)}
      <path d="M29 133H191L180 145H41Z" fill="#f3b5de"/>
    </>:zone==='driving' ? <>
      <path d="M42 76L55 37H166L180 76V132H42Z" fill={url('wall')}/>
      <path d="M36 80L49 31H172L187 80Z" fill="#3c9cb8"/><path d="M54 40H165" stroke="#9ae6f1" strokeWidth="5"/>
      <path d="M64 132V88Q110 76 156 88V132Z" fill="#42627b"/>
      <path d="M69 93H151M69 101H151M69 109H151" stroke="#668da4" strokeWidth="3"/>
      <g transform="translate(19 91)"><path d="M20 36L33 15Q38 5 59 5H96Q114 6 124 25L142 29Q154 36 152 48L146 52H19Q8 49 10 40Z" fill="#ffc34d"/>
      <path d="M39 17Q45 10 61 10H91Q106 10 116 27H33Z" fill="#b9f2ff"/>
      <path d="M76 10V26M19 36H31M139 36H151" stroke="#fff3cc"/>
      <circle cx="42" cy="50" r="12" fill="#52445c"/><circle cx="123" cy="50" r="12" fill="#52445c"/><circle cx="42" cy="50" r="5" fill="#e5e5ef"/><circle cx="123" cy="50" r="5" fill="#e5e5ef"/></g>
      <path d="M97 50L111 42 126 50 111 62Z" fill="#fff2b2"/>
    </>:<>
      <path d="M36 132V66L57 42H76V57L88 41 101 57 118 41 132 57 144 42H164L184 66V132Z" fill={url('wall')}/>
      <path d="M40 58L29 35 52 42M178 58L191 35 168 42" fill="#9a82cc"/>
      <path d="M76 132V98Q110 55 144 98V132Z" fill="#5a427b"/>
      <path d="M84 133V102Q110 70 136 102V133Z" fill="#8f60c3"/>
      <path d="M93 132Q83 112 101 103Q111 91 124 103Q141 111 128 132Z" fill="#a275e0"/>
      <circle cx="111" cy="113" r="9" fill="#fff9ef"/><circle cx="113" cy="113" r="4" fill="#443154"/>
      <path d="M104 125Q111 130 118 125" fill="none" strokeWidth="2.5"/>
      <path d="M48 86H62M155 86H169M47 111H61M156 111H171" stroke="#8a73be"/>
      <path d="M87 43L110 10 133 43Z" fill="#7b62c7"/><path d="M110 10V-1L137 7 110 15Z" fill="#ffd75f"/>
      <path d="M39 64H72M148 64H181" stroke="#efe2ff" strokeWidth="5"/>
    </>}
    </g>
  </svg>;
}
