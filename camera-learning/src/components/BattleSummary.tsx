import type { ReactNode } from 'react';
import type { Difficulty } from '../types';
import { LEVELS } from '../game/rules.mjs';
import type { MoveEvents } from '../progression/progressionStore';
import type { SessionResult } from './GameScreen';
import {
  Button,
  IconArrowDown,
  IconArrowUp,
  IconClock,
  IconCoin,
  IconRunner,
  IconStar,
  IconTarget,
  IconTrophy,
} from '../ui';

export interface AfterGame {
  events: MoveEvents | null;
  level: { change: 'up' | 'down'; level: Difficulty } | null;
}

/** What the battle changed: level moved up/down, movement counted, goal reached, stickers unlocked. */
function AfterGameNotes({ info, moves }: { info: AfterGame | null; moves: number }) {
  const levelName = info?.level
    ? LEVELS.find((l: { id: string }) => l.id === info.level?.level)?.name
    : '';
  const events = info?.events;
  const hasNotes =
    Boolean(info?.level) ||
    moves > 0 ||
    Boolean(events && (events.goalReached || events.newStickers.length));
  if (!hasNotes) return null;
  return (
    <ul className="summary-notes">
      {info?.level && (
        <li className={'summary-note ' + info.level.change}>
          {info.level.change === 'up' ? <IconArrowUp size={20} /> : <IconArrowDown size={20} />}
          <span>
            {info.level.change === 'up'
              ? `Con làm rất tốt! Trận sau sẽ lên cấp độ ${levelName}.`
              : `Trận sau sẽ chơi ở cấp độ ${levelName} để con luyện cho thật vững.`}
          </span>
        </li>
      )}
      {moves > 0 && (
        <li className="summary-note">
          <IconRunner size={20} />
          <span>{moves} động tác vận động trong trận này.</span>
        </li>
      )}
      {events?.goalReached && (
        <li className="summary-note goal">
          <IconTrophy size={20} />
          <span>Đạt mục tiêu vận động hôm nay! +{events.bonusCoins} xu thưởng</span>
        </li>
      )}
      {events?.newStickers.map((s) => (
        <li className="summary-note goal" key={s.id}>
          <span className="summary-sticker" aria-hidden="true">
            {s.emoji}
          </span>
          <span>
            Sticker mới: <strong>{s.name}</strong>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Lesson complete": stars, three stat tiles, notes and one primary button. */
export function BattleSummary({
  heading,
  text,
  result,
  afterGame,
  children,
  primary,
  secondary,
}: {
  heading: string;
  text: string;
  result: SessionResult;
  afterGame: AfterGame | null;
  /** Extra content between the notes and the buttons (the demo's "next battle" picker). */
  children?: ReactNode;
  primary: { label: string; onClick: () => void };
  secondary: { label: string; onClick: () => void };
}) {
  return (
    <main className="page summary-page">
      <div className="ui-card summary">
        <div className="summary-hero">
          <IconTrophy size={72} className="summary-trophy" />
          <span className="eyebrow">Hoàn thành trận đấu</span>
          <h1>{heading}</h1>
          <p className="muted">{text}</p>
          <div className="summary-stars" role="img" aria-label={`${result.stars} trên 3 sao`}>
            {Array.from({ length: 3 }, (_, i) => (
              <IconStar key={i} size={44} dim={i >= result.stars} />
            ))}
          </div>
        </div>
        <div className="summary-body">
          <dl className="summary-stats">
            <div className="stat-tile">
              <IconTarget size={26} />
              <dd>
                {result.correct}/{result.asked}
              </dd>
              <dt>Đúng lần đầu</dt>
            </div>
            <div className="stat-tile">
              <IconCoin size={26} />
              <dd>+{result.coins}</dd>
              <dt>Xu nhận được</dt>
            </div>
            <div className="stat-tile">
              <IconClock size={26} />
              <dd>{Math.max(1, Math.ceil(result.durationMs / 60000))} phút</dd>
              <dt>Thời gian</dt>
            </div>
          </dl>
          <AfterGameNotes info={afterGame} moves={result.moves} />
          {children}
          <div className="summary-actions">
            <Button size="lg" wide onClick={primary.onClick} className="summary-continue">
              {primary.label}
            </Button>
            <button type="button" className="ui-link" onClick={secondary.onClick}>
              {secondary.label}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
