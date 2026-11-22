import { useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '../types';
import { generateBuilderMissions } from '../learning/learningEngine.mjs';
import {
  mountBuilderScene,
  type BuilderSceneController,
} from '../game/modes/builder/BuilderScene';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { sfx } from '../game/soundEffects';

const WALL_COLORS = [
  { name: 'Vàng Kem', hex: '#ffeaa7' },
  { name: 'Xanh Ngọc', hex: '#81ecec' },
  { name: 'Hồng Phấn', hex: '#fab1a0' },
  { name: 'Tím Nhạt', hex: '#a29bfe' },
];

const ROOF_COLORS = [
  { name: 'Đỏ Gạch', hex: '#ff6b6b' },
  { name: 'Xanh Biển', hex: '#48dbfb' },
  { name: 'Tím Hoàng Gia', hex: '#8e44ad' },
  { name: 'Cam Tươi', hex: '#ff9f1a' },
];

export function BuilderModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: { correct: number; asked: number; mistakes: number; coins: number; durationMs: number }) => void;
}) {
  const missions = useMemo(
    () => generateBuilderMissions(profile.grade, profile.difficulty),
    [profile.grade, profile.difficulty]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<BuilderSceneController | null>(null);
  const startAt = useRef(Date.now());

  const { data, addReward, recordAttempt, saveHouse } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stepIndex, setStepIndex] = useState(0);
  const [wallHex, setWallHex] = useState(WALL_COLORS[0].hex);
  const [roofHex, setRoofHex] = useState(ROOF_COLORS[0].hex);
  const [mistakes, setMistakes] = useState(0);
  const [missedCurrent, setMissedCurrent] = useState(false);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [houseName, setHouseName] = useState(`Ngôi nhà Lớp ${profile.grade} của ${profile.name}`);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountBuilderScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      wallHex,
      roofHex,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  const currentMission = missions[stepIndex];

  const handleChoose = (idx: number) => {
    if (completed || !currentMission) return;
    if (idx !== currentMission.correct) {
      sfx.playWrong();
      setMistakes((m) => m + 1);
      setMissedCurrent(true);
      setWrongChoice(idx);
      recordAttempt(currentMission.topic, false);
      setFeedback('Chưa khớp bản vẽ rồi! ' + currentMission.explanation + ' Con chọn lại nhé!');
      return;
    }

    sfx.playCorrect();
    recordAttempt(currentMission.topic, true);
    const nextFirstTry = firstTryCount + (missedCurrent ? 0 : 1);
    setFirstTryCount(nextFirstTry);
    setWrongChoice(null);
    setMissedCurrent(false);

    const nextStageCount = stepIndex + 1;
    ctrlRef.current?.setStageCompleted(nextStageCount);

    if (nextStageCount >= missions.length) {
      sfx.playChest();
      ctrlRef.current?.celebrate();
      setCompleted(true);
      const earnedCoins = nextFirstTry * 20 + (missions.length - nextFirstTry) * 10;
      addReward('builder', earnedCoins, 60);
      setFeedback(`🎉 Xuất sắc! Ngôi nhà 3D đã hoàn thiện (+${earnedCoins} xu & +60 XP Kiến Trúc Sư)!`);
      onSaveSession({
        correct: nextFirstTry,
        asked: missions.length,
        mistakes,
        coins: earnedCoins,
        durationMs: Date.now() - startAt.current,
      });
    } else {
      setFeedback('✅ ' + currentMission.explanation);
      setStepIndex(nextStageCount);
    }
  };

  const applyColors = (nextWall: string, nextRoof: string) => {
    sfx.playPop();
    setWallHex(nextWall);
    setRoofHex(nextRoof);
    ctrlRef.current?.setColors(nextWall, nextRoof);
  };

  const handleSaveHouse = () => {
    sfx.playCorrect();
    saveHouse({
      name: houseName.trim() || `Nhà của ${profile.name}`,
      wallColor: wallHex,
      roofColor: roofHex,
      grade: profile.grade,
    });
    setSavedNotice(true);
  };

  return (
    <main className="game-page">
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={onBackToHub} aria-label="Về thành phố">
            ←
          </button>
          <span className="mark">🏗️</span>
          <strong>BUILDER WORLD · BÉ LÀM KIẾN TRÚC SƯ</strong>
          <span className="muted mobile-hide">/ Lớp {profile.grade}</span>
        </div>
        <div className="toolbar-right">
          <span className="hud-chip gold">🪙 {data.coins} xu</span>
          <span className="hud-chip">🏗️ Tiến độ: {Math.min(stepIndex + (completed ? 1 : 0), 5)}/5</span>
        </div>
      </div>

      <section className="game-viewport" aria-label="Công trường xây dựng 3D">
        <div className="phaser-stage" ref={stageRef} />

        {/* Live Color Painter Strip */}
        <div className="builder-painter-bar">
          <div className="painter-group">
            <span>🎨 Tường:</span>
            {WALL_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={'color-dot' + (wallHex === c.hex ? ' active' : '')}
                style={{ background: c.hex }}
                title={c.name}
                onClick={() => applyColors(c.hex, roofHex)}
              />
            ))}
          </div>
          <div className="painter-group">
            <span>🏠 Mái:</span>
            {ROOF_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={'color-dot' + (roofHex === c.hex ? ' active' : '')}
                style={{ background: c.hex }}
                title={c.name}
                onClick={() => applyColors(wallHex, c.hex)}
              />
            ))}
          </div>
        </div>

        <div className="question-card">
          {!completed && currentMission ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">📐 {currentMission.stageTitle}</span>
                <span className="badge-phase">TRẢ LỜI ĐÚNG ĐỂ THI CÔNG 3D!</span>
              </div>
              <h2>{currentMission.prompt}</h2>
              <div className="answer-grid">
                {currentMission.options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={
                      'answer answer-color-' + idx + (wrongChoice === idx ? ' answer-wrong' : '')
                    }
                    onClick={() => handleChoose(idx)}
                  >
                    <span className="answer-letter">{'ABCD'[idx]}</span>
                    <span className="answer-text">{opt}</span>
                  </button>
                ))}
              </div>
              {feedback && <div className="question-hint">💡 {feedback}</div>}
            </>
          ) : (
            <div className="action-prompt builder-complete-box">
              <div className="action-emoji">🏡</div>
              <div className="action-copy">
                <h2>{feedback}</h2>
                <div className="builder-save-row">
                  <input
                    className="builder-name-input"
                    value={houseName}
                    maxLength={40}
                    onChange={(e) => setHouseName(e.target.value)}
                    placeholder="Đặt tên ngôi nhà của bé…"
                  />
                  {!savedNotice ? (
                    <button type="button" className="btn btn-gold" onClick={handleSaveHouse}>
                      💾 Lưu công trình
                    </button>
                  ) : (
                    <span className="hud-chip gold">✅ Đã lưu vào Thành Phố!</span>
                  )}
                  <button type="button" className="btn btn-primary" onClick={onBackToHub}>
                    🏙️ Về Thành Phố
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
