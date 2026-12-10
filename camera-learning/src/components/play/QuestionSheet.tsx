import {QuestionCountdown} from './QuestionCountdown';
import './movement-countdown.css';
import {QuestionVisual} from '../QuestionVisual';
import type {QuestionSpeech} from '../../types';
import type { ReactNode } from 'react';
import type { CameraGesturesHandle } from '../../vision/useCameraGestures';
import { speechSupported } from '../../game/speech';
import { Banner, IconBulb, IconButton, IconCheck, IconClose, IconSpeaker, cleanText, cx } from '../../ui';
import { CameraAnswerGrid } from '../CameraAnswerGrid';

export interface SheetFeedback {
  tone: 'good' | 'bad';
  text: string;
}

/**
 * The question sheet shared by the arena, the building site, delivery stops and the dance quiz:
 * tags, a large question with a "read it again" button, answer cards and a feedback banner.
 */
export function QuestionSheet({
  tags,
  question,
  visual,
  speech,
  speechFallback,
  onSpeak,
  tools,
  hint,
  options,
  camera,
  wrongChoice,
  eliminated,
  locked = false,
  onSelect,
  feedback,
  timerKey,
  onTimeout,
  timerPaused=false,
}: {
  /** Small chips above the question (scene context, "Ôn lại", step name). */
  tags?: ReactNode;
  question: string;
  visual?: unknown;
  speech?: QuestionSpeech;
  speechFallback?: boolean;
  /** Replay the question aloud; the speaker button is hidden when speech is unavailable. */
  onSpeak?: () => void;
  /** Lifeline buttons (arena only). */
  tools?: ReactNode;
  /** Strategy hint revealed by the hint lifeline. */
  hint?: string | null;
  options: string[];
  camera: CameraGesturesHandle;
  wrongChoice?: number | null;
  eliminated?: number[];
  locked?: boolean;
  onSelect: (index: number) => void;
  feedback?: SheetFeedback | null;
  timerKey?: string | number;
  onTimeout?:()=>void;
  timerPaused?:boolean;
}) {
  return (
    <div className="qsheet">
      {onTimeout && !locked && <QuestionCountdown key={timerKey} paused={timerPaused||camera.status==='requesting'||camera.status==='loading'} onTimeout={onTimeout}/>}
      <div className={cx('qsheet-top', tags ? 'has-tags' : null, tools ? 'has-tools' : null, question.trim().length <= 24 && 'qsheet-short-prompt')}>
        {tags && <div className="qsheet-tags">{tags}</div>}
        {onSpeak && speechSupported() && speech?.mode && <button type="button" className="qsheet-speak listening-replay" onClick={onSpeak}><IconSpeaker /> Nghe lại</button>}
        {onSpeak && speechSupported() && !speech?.mode && (
          <IconButton label="Nghe lại câu hỏi" variant="solid" onClick={onSpeak} className="qsheet-speak">
            <IconSpeaker />
          </IconButton>
        )}
        <h2 className="qsheet-question">{(speechFallback||!speechSupported())&&speech?.fallbackText?speech.fallbackText:question}</h2>
        {tools && <div className="qsheet-tools">{tools}</div>}
      </div>
      <QuestionVisual visual={visual} compact />
      {hint && !feedback?.text && (
        <Banner tone="reward" icon={<IconBulb />} className="qsheet-banner">
          <strong>Gợi ý:</strong> {cleanText(hint)}
        </Banner>
      )}
      {feedback && feedback.text && (
        <Banner
          tone={feedback.tone}
          icon={feedback.tone === 'good' ? <IconCheck /> : <IconClose />}
          className="qsheet-banner"
        >
          {cleanText(feedback.text)}
        </Banner>
      )}
      {/* Answers come last so they never move when a banner appears above them. */}
      <CameraAnswerGrid
        options={options}
        optionLabels={speech?.optionLabels}
        pictureChoices={speech?.readOptions===false&&!!speech?.mode}
        camera={camera}
        wrongChoice={wrongChoice}
        eliminated={eliminated}
        locked={locked}
        onSelect={onSelect}
      />
    </div>
  );
}

/**
 * One big instruction and (at most) one big button: attack, open the chest, start a song,
 * "lesson complete". `banner` carries the right-answer explanation above the instruction.
 */
export function ActionSheet({
  icon,
  title,
  text,
  banner,
  actions,
  tone = 'plain',
  children,
  className,
}: {
  icon?: ReactNode;
  title: string;
  text?: ReactNode;
  banner?: SheetFeedback | null;
  actions?: ReactNode;
  tone?: 'plain' | 'good' | 'reward';
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('asheet', 'asheet-' + tone, className)}>
      {banner && banner.text && (
        <Banner
          tone={banner.tone}
          icon={banner.tone === 'good' ? <IconCheck /> : <IconClose />}
          className="qsheet-banner"
        >
          {cleanText(banner.text)}
        </Banner>
      )}
      <div className="asheet-main">
        {icon && <span className="asheet-icon">{icon}</span>}
        <div className="asheet-copy">
          <h2 className="asheet-title" role="status">
            {title}
          </h2>
          {text && <p className="asheet-text">{text}</p>}
        </div>
        {actions && <div className="asheet-actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
