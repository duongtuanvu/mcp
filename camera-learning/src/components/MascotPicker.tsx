import { useState } from 'react';
import { DEFAULT_MASCOT, FEATURED_MASCOTS, MASCOTS, isMascotIndex, mascotOf } from '../game/character/mascots';
import { MascotArt } from './MascotArt';

export function MascotPicker({ value, onChange, compact = false }: {
  value: number; onChange: (value: number) => void; compact?: boolean;
}) {
  const selected = isMascotIndex(value) ? value : DEFAULT_MASCOT;
  const [expanded, setExpanded] = useState(false);
  const featured: number[] = [...FEATURED_MASCOTS];
  if (!featured.includes(selected)) featured.push(selected);
  const choices = expanded ? [...featured, ...MASCOTS.map((_, i) => i).filter(i => !featured.includes(i) && MASCOTS[i].id !== 'robot')] : featured;
  return (
    <section className={'mascot-picker' + (compact ? ' mascot-picker-compact' : '')} aria-label="Chọn bạn đồng hành">
      <div className="mascot-landscape">
        <svg className="mascot-scenery mascot-scenery-legacy" viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="800" height="360" fill="#86d9ff"/>
          <circle cx="690" cy="47" r="45" fill="#fff4a8"/>
          <g fill="#fff9ed"><path d="M35 80a20 20 0 0 1 30-18 30 30 0 0 1 55 2 19 19 0 0 1 18 25H35Z"/><path d="M492 61a15 15 0 0 1 24-13 24 24 0 0 1 43 1 17 17 0 0 1 13 21h-80Z"/></g>
          <path d="M0 222L105 105 181 194 286 75 455 222 588 120 800 230V360H0Z" fill="#8eb8e6"/>
          <path d="M0 243Q125 121 280 235Q480 116 800 225V360H0Z" fill="#7ec95d"/>
          <path d="M0 291Q174 218 330 276T800 264V360H0Z" fill="#abd968"/>
          <path d="M222 360Q285 296 400 270Q458 256 467 239Q481 254 427 277Q345 312 390 360Z" fill="#ffe0a3"/>
          <g stroke="#41305b" strokeWidth="3.5" strokeLinejoin="round">
            <path d="M40 240V146H77V123H116V146H149V240Z" fill="#fdf0d5"/><path d="M32 146L59 101 85 146ZM72 123L97 76 122 123ZM113 146L132 101 158 146Z" fill="#a27ade"/><path d="M87 240V206Q97 187 108 206V240Z" fill="#936ab6"/><path d="M93 76V52L118 60 93 68Z" fill="#fa7d78"/>
            <path d="M635 255Q630 196 659 170Q698 137 741 170Q774 197 767 255Z" fill="#8d92c1"/><path d="M658 255V214Q660 180 702 180Q742 181 744 214V255Z" fill="#56436e"/>
            <g fill="#bda8df"><path d="M643 183L630 151 660 167Z"/><path d="M739 167L769 151 757 185Z"/></g>
            <path d="M36 305Q10 267 43 257Q68 228 92 264Q126 260 118 302Z" fill="#43ae74"/><path d="M697 310Q672 277 702 267Q728 236 753 264Q785 249 800 287V329Z" fill="#43ae74"/>
          </g>
          <g fontSize="36" fontWeight="900" stroke="#fff7e8" strokeWidth="2" paintOrder="stroke" aria-hidden="true"><text x="180" y="90" fill="#9c67d4" transform="rotate(-14 180 90)">1</text><text x="244" y="149" fill="#f59b37">+</text><text x="574" y="115" fill="#f26983" transform="rotate(12 574 115)">5</text><text x="528" y="179" fill="#527dd9">×</text></g>
          <ellipse cx="400" cy="313" rx="122" ry="27" fill="#a4a0bd" stroke="#6a587c" strokeWidth="4"/>
          <ellipse cx="400" cy="304" rx="119" ry="21" fill="#e8dced" stroke="#9e8cb1" strokeWidth="3"/>
        </svg>
        <div className="mascot-heading"><span>Monster</span> Math</div>
        <p className="mascot-tagline">Cuộc phiêu lưu toán học</p>
        <MascotArt index={selected} className="mascot-feature"/>
        <span className="mascot-name">{mascotOf(selected).title}</span>
      </div>
      <div className="mascot-choice-panel">
        <strong>Chọn bạn đồng hành</strong>
        <div className="mascot-choices" role="group" aria-label="Linh vật">
          {choices.map(index => <button key={index} type="button" className={'mascot-choice' + (selected === index ? ' is-selected' : '')} aria-pressed={selected === index} onClick={() => onChange(index)}>
            <MascotArt index={index}/><span>{MASCOTS[index].short}</span>
          </button>)}
        </div>
        <button type="button" className="mascot-more" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? 'Thu gọn' : 'Xem thêm bạn'}</button>
      </div>
    </section>
  );
}
