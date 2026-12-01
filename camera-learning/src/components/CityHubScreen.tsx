import { useEffect, useRef, useState } from 'react';
import type { Profile } from '../types';
import {
  CITY_ZONES,
  mountCityHub,
  type CityHubController,
  type CityZoneDef,
  type WorldZoneId,
} from '../game/world-hub/CityHubScene';
import {
  OUTFIT_CATALOG,
  getHeroLevel,
  useProgressionStore,
} from '../progression/progressionStore';
import { sfx } from '../game/soundEffects';
import { movementToday, STICKERS } from '../progression/goals.mjs';

export function CityHubScreen({
  profile,
  onEnterMode,
  onExit,
  onOpenTutorial,
}: {
  profile: Profile;
  onEnterMode: (mode: WorldZoneId) => void;
  onExit: () => void;
  onOpenTutorial: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<CityHubController | null>(null);
  const [nearZone, setNearZone] = useState<CityZoneDef | null>(null);
  const [fps, setFps] = useState(60);
  const [showWardrobe, setShowWardrobe] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [toast, setToast] = useState('');

  const { data, selectOrBuyOutfit } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];
  const level = getHeroLevel(data.xp);
  // Today's movement counter and the live day streak (yesterday's count is not today's progress).
  const today = movementToday(data.movement);
  const goalPct = Math.min(100, Math.round((today.moves / Math.max(1, data.dailyGoal)) * 100));

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountCityHub(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      gender: profile.gender,
      onNearZone: setNearZone,
      onFps: setFps,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    ctrlRef.current?.setOutfit(activeOutfit.suitColor, activeOutfit.capeColor);
  }, [activeOutfit.suitColor, activeOutfit.capeColor]);

  const holdMove = (vx: number, vz: number) => () => {
    ctrlRef.current?.setInputVector(vx, vz);
  };
  const stopMove = () => {
    ctrlRef.current?.setInputVector(0, 0);
  };

  const handleOutfitClick = (id: string) => {
    sfx.playPop();
    const res = selectOrBuyOutfit(id);
    setToast(res.message);
    setTimeout(() => setToast(''), 2400);
  };

  return (
    <main className="game-page world-hub-page">
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={onExit} aria-label="Quay về trang chủ">
            ←
          </button>
          <span className="mark">W</span>
          <strong>MONSTER WORLD 3D · THÀNH PHỐ TRUNG TÂM</strong>
          <span className="muted mobile-hide">/ 🦸 {profile.name} · Lớp {profile.grade}</span>
        </div>
        <div className="toolbar-right">
          <span className="hud-chip gold">💰 {data.coins} xu</span>
          <span className="hud-chip">⭐ Lv.{level} ({data.xp} XP)</span>
          <button
            type="button"
            className={'hud-chip goal-chip' + (today.goalMet ? ' gold' : '')}
            onClick={() => {
              sfx.playPop();
              setShowWardrobe(false);
              setShowStickers((v) => !v);
            }}
            title="Mục tiêu vận động hôm nay và sổ sticker"
          >
            🤸 {today.moves}/{data.dailyGoal}
            {today.streak > 0 ? ` · 🔥${today.streak}` : ''}
          </button>
          <button
            type="button"
            className="sound-pill"
            onClick={() => {
              sfx.playPop();
              setShowStickers(false);
              setShowWardrobe((v) => !v);
            }}
          >
            👕 Tủ Đồ
          </button>
          <button
            type="button"
            className="sound-pill"
            onClick={() => {
              sfx.playPop();
              onOpenTutorial();
            }}
          >
            🎓 Tập cử chỉ
          </button>
          <span className="camera-pill mobile-hide">{fps} FPS</span>
        </div>
      </div>

      <section className="game-viewport world-hub-viewport" aria-label="Thành phố 3D Monster World">
        <div className="phaser-stage" ref={stageRef} />

        <div className="hub-top-bar">
          <span className="hud-chip">
            🏙️ Di chuyển bằng phím WASD / Mũi tên hoặc nút bên dưới để khám phá Thành Phố!
          </span>
          {data.builtHouses.length > 0 && (
            <span className="hud-chip">🏠 Đã xây: {data.builtHouses.length} ngôi nhà</span>
          )}
        </div>

        {toast && <div className="world-toast">{toast}</div>}

        {showWardrobe && (
          <div className="wardrobe-modal" role="dialog" aria-label="Tủ đồ siêu anh hùng">
            <div className="wardrobe-head">
              <strong>👕 Tủ Đồ Siêu Anh Hùng (💰 {data.coins} xu)</strong>
              <button type="button" onClick={() => setShowWardrobe(false)}>
                ✕
              </button>
            </div>
            <div className="wardrobe-grid">
              {OUTFIT_CATALOG.map((o) => {
                const owned = data.unlockedOutfits.includes(o.id);
                const selected = data.selectedOutfit === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    className={'wardrobe-item' + (selected ? ' selected' : '')}
                    onClick={() => handleOutfitClick(o.id)}
                  >
                    <span className="wardrobe-emoji">{o.emoji}</span>
                    <strong>{o.name}</strong>
                    <small>
                      {selected ? '✅ Đang mặc' : owned ? 'Mặc ngay' : `💰 ${o.price} xu`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {showStickers && (
          <div className="wardrobe-modal sticker-modal" role="dialog" aria-label="Mục tiêu vận động và sổ sticker">
            <div className="wardrobe-head">
              <strong>
                🤸 Hôm nay: {today.moves}/{data.dailyGoal} động tác
                {today.goalMet ? ' — ĐẠT MỤC TIÊU! 🎉' : ''}
              </strong>
              <button type="button" onClick={() => setShowStickers(false)} aria-label="Đóng sổ sticker">
                ✕
              </button>
            </div>
            <div className="goal-meter" aria-hidden="true">
              <div style={{ width: goalPct + '%' }} />
            </div>
            <p className="goal-line">
              🔥 Chuỗi {today.streak} ngày · Kỷ lục {today.bestStreak} ngày · Tổng cộng {today.totalMoves}{' '}
              động tác. Đấm, giơ tay, nhảy và lái xe bằng tay đều được tính!
            </p>
            <div className="sticker-grid">
              {STICKERS.map((s: { id: string; emoji: string; name: string; hint: string }) => {
                const owned = today.stickers.includes(s.id);
                return (
                  <div key={s.id} className={'sticker' + (owned ? ' owned' : '')} title={s.hint}>
                    <span className="sticker-emoji">{owned ? s.emoji : '🔒'}</span>
                    <strong>{s.name}</strong>
                    <small>{s.hint}</small>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {nearZone && (
          <div className="hub-enter-banner">
            <div>
              <strong>
                {nearZone.emoji} {nearZone.title}
              </strong>
              <small>{nearZone.subtitle}</small>
            </div>
            <button
              type="button"
              className="btn btn-gold btn-3d-pulse"
              onClick={() => {
                sfx.playPop();
                onEnterMode(nearZone.id);
              }}
            >
              ▶ VÀO CHƠI NGAY!
            </button>
          </div>
        )}

        {/* Touch D-Pad for Mobile / Tablet */}
        <div className="touch-dpad" aria-label="Điều khiển di chuyển nhân vật">
          <button
            type="button"
            className="dpad-btn dpad-up"
            onPointerDown={holdMove(0, -1)}
            onPointerUp={stopMove}
            onPointerLeave={stopMove}
            aria-label="Đi lên"
          >
            ▲
          </button>
          <button
            type="button"
            className="dpad-btn dpad-left"
            onPointerDown={holdMove(-1, 0)}
            onPointerUp={stopMove}
            onPointerLeave={stopMove}
            aria-label="Sang trái"
          >
            ◀
          </button>
          <button
            type="button"
            className="dpad-btn dpad-right"
            onPointerDown={holdMove(1, 0)}
            onPointerUp={stopMove}
            onPointerLeave={stopMove}
            aria-label="Sang phải"
          >
            ▶
          </button>
          <button
            type="button"
            className="dpad-btn dpad-down"
            onPointerDown={holdMove(0, 1)}
            onPointerUp={stopMove}
            onPointerLeave={stopMove}
            aria-label="Đi xuống"
          >
            ▼
          </button>
        </div>
      </section>

      {/* Quick Zone Bar below viewport */}
      <div className="hub-zones-dock">
        {CITY_ZONES.map((z) => (
          <div key={z.id} className="hub-zone-card" style={{ borderColor: z.cssColor }}>
            <div className="hub-zone-info">
              <span className="hub-zone-emoji">{z.emoji}</span>
              <div>
                <strong>{z.title}</strong>
                <small>{z.subtitle}</small>
              </div>
            </div>
            <div className="hub-zone-btns">
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => ctrlRef.current?.walkToZone(z.id)}
              >
                🚶 Đi tới
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  sfx.playPop();
                  onEnterMode(z.id);
                }}
              >
                ▶ Vào
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
