import { useEffect, useState } from 'react';
import type { ProfileWorldData } from '../progression/progressionStore';
import { badgeProgress, journeyView, rankForXp, vietnamDay } from '../progression/journey.mjs';
import { STICKERS, movementToday } from '../progression/goals.mjs';
import { Chip, IconFlame, IconLock, ProgressBar, Sheet } from '../ui';
import './journey.css';
import { MascotArt } from './MascotArt';
import { DEFAULT_MASCOT } from '../game/character/mascots';

export function JourneyPanel({ data, onClose }: { data: ProfileWorldData; onClose: () => void }) {
  const [day, setDay] = useState(vietnamDay);
  useEffect(() => {
    const refresh = () => setDay(vietnamDay());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  const view = journeyView(data.journey, day);
  const rank = rankForXp(data.xp);
  const badges = badgeProgress(data.journey, data.xp);
  const movement = movementToday(data.movement);
  const ownedCount = badges.filter(b => b.owned).length + movement.stickers.length;
  return (
    <Sheet title="Hành trình của con" icon={<IconFlame />} size="lg" onClose={onClose}>
      <div className="journey">
        <section className="journey-hero"><div className="journey-mascot"><MascotArt index={DEFAULT_MASCOT}/></div><div><span className="eyebrow">Hành trình của con</span><strong>{view.streak} ngày chăm học</strong><small>Mỗi buổi học là một bước tiến.</small></div></section>
        <div className="journey-calendar" aria-label="Lịch học tuần này">
          {view.calendar.map((d, i) => (
            <div key={d.day} className={d.today ? 'is-today' : ''}>
              <small>{['T2','T3','T4','T5','T6','T7','CN'][i]}</small>
              <span role="img" aria-label={d.done ? 'Đã học' : 'Chưa học'}>{d.done ? '🔥' : '○'}</span>
            </div>
          ))}
        </div>
        <p className="ui-field-hint">Kỷ lục: {view.best} ngày. Học một buổi để thắp lửa hôm nay. Nghỉ một ngày không làm mất XP hay huy hiệu.</p>
        <section className="journey-rank"><div><strong>{rank.current.emoji} {rank.current.name}</strong><span>{data.xp.toLocaleString('vi-VN')} XP</span></div>
        {rank.next ? <>
          <ProgressBar value={data.xp - rank.current.xp} max={rank.next.xp - rank.current.xp} tone="blue" label="Tiến độ lên hạng" />
          <p className="ui-field-hint">Còn {Math.max(0, rank.next.xp - data.xp)} XP đến {rank.next.name}</p>
        </> : <Chip tone="good">Đã đạt hạng cao nhất</Chip>}</section>
        {(['day','week'] as const).map(period => {
          const missions = view.missions.filter(m => m.period === period);
          return <section key={period}>
            <h3>{period === 'day' ? 'Nhiệm vụ hôm nay' : 'Nhiệm vụ tuần này'} <small>{missions.filter(m => m.progress >= m.target).length}/{missions.length}</small></h3>
            <div className="journey-missions">
              {missions.map(m => <div className={"journey-mission"+(m.progress>=m.target?" is-done":"")} key={m.id}>
                <div><strong>{m.name}</strong><span>{m.progress >= m.target ? '✓ Xong' : Math.min(m.progress,m.target) + '/' + m.target}</span></div>
                <ProgressBar value={m.progress} max={m.target} label={m.name} />
              </div>)}
            </div>
          </section>;
        })}
        <section>
          <h3>Bộ sưu tập huy hiệu <small>{ownedCount}/{badges.length + STICKERS.length}</small></h3>
          <div className="sticker-grid">
            {badges.map(b => <div key={b.id} className={'sticker' + (b.owned ? ' is-owned' : '')}>
              <span className="sticker-art" aria-hidden="true">{b.owned ? b.emoji : <IconLock size={26}/>}</span>
              <strong>{b.name}</strong><small>{b.hint} · {b.owned ? 'Đã có' : b.progress + '/' + b.target}</small>
            </div>)}
            {STICKERS.map((b: {id:string;emoji:string;name:string;hint:string}) => {
              const owned = movement.stickers.includes(b.id);
              return <div key={'move-' + b.id} className={'sticker' + (owned ? ' is-owned' : '')}>
                <span className="sticker-art" aria-hidden="true">{owned ? b.emoji : <IconLock size={26}/>}</span>
                <strong>{b.name}</strong><small>{b.hint} · {owned ? 'Đã có' : 'Chưa mở'}</small>
              </div>;
            })}
          </div>
        </section>
        <button type="button" className="ui-btn ui-btn-primary journey-continue" onClick={onClose}>Tiếp tục khám phá</button>
      </div>
    </Sheet>
  );
}
