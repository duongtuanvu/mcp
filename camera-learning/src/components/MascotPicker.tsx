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
