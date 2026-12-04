import {focusLabel} from '../game/focus.mjs';
import './focus.css';
import { avatarIndexOf } from './avatars';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { AdventureMode, Profile } from '../types';
import { ADVENTURE_MODES } from '../game/adventure/adventureCatalog.mjs';
import type { CSSProperties } from 'react';
import './adventure-modes.css';
import { AdventureArt } from './AdventureArt';
import {
  CITY_ZONES,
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
import {
  Button,
  Chip,
  ChipButton,
  IconArrowDown,
  IconArrowLeft,
  IconArrowRight,
  IconArrowUp,
  IconBolt,
  IconButton,
  IconCheck,
  IconCoin,
  IconFlame,
  IconHouse,
  IconLock,
  IconOutfit,
  IconPlay,
  IconRunner,
  IconShirt,
  ProgressBar,
  Sheet,
  Toast,
} from '../ui';
import { PlayShell } from './play/PlayShell';
import { IllustratedHub } from './IllustratedHub';
import { JourneyPanel } from './JourneyPanel';
import { journeyView, rankForXp } from '../progression/journey.mjs';

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');

export function CityHubScreen({
  profile,
  onEnterMode,
  onExit,
  onOpenTutorial,
}: {
  profile: Profile;
  onEnterMode: (mode: WorldZoneId | AdventureMode) => void;
  onExit: () => void;
  onOpenTutorial: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<CityHubController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [nearZone, setNearZone] = useState<CityZoneDef | null>(null);
  const [showWardrobe, setShowWardrobe] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showJourney, setShowJourney] = useState(false);
  const [showDistrict,setShowDistrict]=useState(false);
  const [toast, setToast] = useState('');
  /** Result of the last tap in the wardrobe (worn, bought, not enough coins). */
  const [shopNote, setShopNote] = useState('');

  const { data, selectOrBuyOutfit } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];
  const level = getHeroLevel(data.xp);
  const journey = journeyView(data.journey);
  const rank = rankForXp(data.xp).current;
  // Today's movement counter and the live day streak (yesterday's count is not today's progress).
  const today = movementToday(data.movement);

  const showToast = (text: string, ms: number) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(''), ms);
  };

  // The walking tip is shown once per device, and only where there is a keyboard to walk with.
  useEffect(() => {
    if (window.matchMedia?.('(hover: hover)').matches) {
      try {
        if (window.localStorage.getItem('mm-hint-hub-keys') !== '1') {
          window.localStorage.setItem('mm-hint-hub-keys', '1');
          showToast('Dùng phím mũi tên hoặc W A S D để đi dạo quanh thành phố.', 6000);
        }
      } catch {
        /* no storage: skip the tip */
      }
    }
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const holdMove = (vx: number, vz: number) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => { event.currentTarget.setPointerCapture(event.pointerId); ctrlRef.current?.setInputVector(vx, vz); },
    onLostPointerCapture: () => ctrlRef.current?.setInputVector(0, 0),
    onPointerUp: () => ctrlRef.current?.setInputVector(0, 0),
    onPointerLeave: () => ctrlRef.current?.setInputVector(0, 0),
    onPointerCancel: () => ctrlRef.current?.setInputVector(0, 0),
  });

  const handleOutfitClick = (id: string) => {
    sfx.playPop();
    setShopNote(selectOrBuyOutfit(id).message);
  };

  const modeFocus=(zone:WorldZoneId)=>zone==='arena'?focusLabel(data,profile.grade,profile.subject):zone==='dance'&&profile.subject!==0?'Tiếng Anh vận động':focusLabel(data,profile.grade,0);
  const enter = (zone: WorldZoneId) => {
    sfx.playPop();
    onEnterMode(zone);
  };

  return (
    <PlayShell
      className="hub-page illustrated-hub-page"
      label="Thế giới phiêu lưu Monster Math"
      stageRef={stageRef}
      leave={{ kind: 'back', label: 'Quay về trang chủ', onClick: onExit }}
      coins={data.coins}
      onOpenTutorial={onOpenTutorial}
      toast={toast ? <Toast>{toast}</Toast> : undefined}
      trailing={
        <>
          <ChipButton
            className="level-chip"
            icon={<IconBolt size={20} />}
            aria-haspopup="dialog"
            aria-label={`Hành trình, ${rank.name}, cấp ${level}, chuỗi học ${journey.streak} ngày. Mở nhiệm vụ và huy hiệu`}
            title="Hành trình · Nhiệm vụ · Huy hiệu"
            onClick={() => { sfx.playPop(); setShowJourney(true); }}
          >
            <span className="chip-long">Cấp </span>{level}<span className="chip-long"> · 🔥 {journey.streak}</span>
          </ChipButton>
          <ChipButton
            className="goal-chip"
            tone={today.goalMet ? 'good' : 'neutral'}
            icon={<IconRunner size={20} />}
            aria-haspopup="dialog"
            aria-label={
              `Mục tiêu vận động hôm nay: ${today.moves} trên ${data.dailyGoal} động tác` +
              (today.streak > 0 ? `, chuỗi ${today.streak} ngày` : '') +
              '. Mở sổ sticker'
            }
            onClick={() => {
              sfx.playPop();
              setShowStickers(true);
            }}
          >
            {today.moves}/{data.dailyGoal}
            {today.streak > 0 && (
              <span className="goal-streak" data-streak={today.streak}>
                <IconFlame size={18} />
                {today.streak}
              </span>
            )}
          </ChipButton>
          <IconButton
            label="Tủ đồ"
            variant="outline"
            aria-haspopup="dialog"
            className="wardrobe-button"
            onClick={() => {
              sfx.playPop();
              setShopNote('');
              setShowWardrobe(true);
            }}
          >
            <IconShirt />
          </IconButton>
        </>
      }
      hud={
        data.builtHouses.length > 0 ? (
          <Chip icon={<IconHouse size={18} />} aria-label={`Đã xây ${data.builtHouses.length} ngôi nhà`}>
            {data.builtHouses.length}
          </Chip>
        ) : undefined
      }
    >
      {!showDistrict && <>
      <IllustratedHub avatar={avatarIndexOf(profile)} suitColor={activeOutfit.suitColor} capeColor={activeOutfit.capeColor} controllerRef={ctrlRef} onNearZone={setNearZone} onEnterZone={enter} />
      {nearZone && (
        <div className="hub-enter" role="status">
          <span className="hub-enter-text">
            <strong>{nearZone.title}</strong>
            <small>{nearZone.subtitle}</small><small className="focus-mode-label">Hôm nay luyện: {modeFocus(nearZone.id)}</small>
          </span>
          <Button pulse icon={<IconPlay size={20} />} onClick={() => enter(nearZone.id)}>
            Vào chơi
          </Button>
        </div>
      )}

      {/* Touch D-pad: only rendered visibly on touch devices (see play.css). */}
      <div className="touch-dpad" aria-label="Điều khiển di chuyển nhân vật">
        <button type="button" className="dpad-btn dpad-up" aria-label="Đi lên" {...holdMove(0, -1)}>
          <IconArrowUp size={26} />
        </button>
        <button type="button" className="dpad-btn dpad-left" aria-label="Sang trái" {...holdMove(-1, 0)}>
          <IconArrowLeft size={26} />
        </button>
        <button type="button" className="dpad-btn dpad-right" aria-label="Sang phải" {...holdMove(1, 0)}>
          <IconArrowRight size={26} />
        </button>
        <button type="button" className="dpad-btn dpad-down" aria-label="Đi xuống" {...holdMove(0, 1)}>
          <IconArrowDown size={26} />
        </button>
      </div>


      </>}
      <button type="button" className="adventure-district-button" aria-pressed={showDistrict} onClick={()=>{sfx.playPop();setNearZone(null);setShowDistrict(v=>!v);}}>{showDistrict?'← Trung tâm · 4 map':'Khu phiêu lưu · 6 map →'}</button>
      {showDistrict && <section className="adventure-district" aria-label="Khu phiêu lưu Monster">
        <h2 className="adventure-district-heading">Khu phiêu lưu Monster</h2>
        <p className="adventure-district-subtitle">Chọn địa điểm để chơi bằng camera · {focusLabel(data,profile.grade,0)}</p>
        <div className="adventure-district-grid">{ADVENTURE_MODES.map(m=><button key={m.id} type="button" className="adventure-district-card" style={{'--district-color':m.color} as CSSProperties} onClick={()=>{sfx.playPop();onEnterMode(m.id as AdventureMode);}}><AdventureArt mode={m.id as AdventureMode} completed={2} preview/><strong>{m.title}</strong><small>{m.subtitle}</small><small>Cấp nghề {Math.floor(data.careerXp[m.id as AdventureMode]/100)+1}</small></button>)}</div>
      </section>}
      {showJourney && <JourneyPanel data={data} onClose={() => setShowJourney(false)} />}

      {showWardrobe && (
        <Sheet title="Tủ đồ siêu anh hùng" icon={<IconShirt />} size="lg" onClose={() => setShowWardrobe(false)}>
          <p className="shop-wallet">
            <IconCoin size={22} /> Con đang có <strong>{data.coins} xu</strong>
          </p>
          <p className="shop-status" role="status">
            {shopNote}
          </p>
          <div className="shop-grid">
            {OUTFIT_CATALOG.map((o) => {
              const owned = data.unlockedOutfits.includes(o.id);
              const selected = data.selectedOutfit === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  className={'shop-item' + (selected ? ' is-selected' : '')}
                  aria-pressed={selected}
                  onClick={() => handleOutfitClick(o.id)}
                >
                  <IconOutfit size={56} suit={hex(o.suitColor)} cape={hex(o.capeColor)} />
                  <strong>{o.name}</strong>
                  <span className="shop-state">
                    {selected ? (
                      <>
                        <IconCheck size={16} /> Đang mặc
                      </>
                    ) : owned ? (
                      'Mặc ngay'
                    ) : (
                      <>
                        <IconCoin size={18} /> {o.price} xu
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}

      {showStickers && (
        <Sheet
          title={`Hôm nay: ${today.moves}/${data.dailyGoal} động tác`}
          icon={<IconRunner />}
          size="lg"
          className="sticker-sheet"
          onClose={() => setShowStickers(false)}
        >
          <ProgressBar
            value={today.moves}
            max={Math.max(1, data.dailyGoal)}
            label={`Đã vận động ${today.moves} trên ${data.dailyGoal} động tác`}
          />
          <div className="goal-facts">
            {today.goalMet && (
              <Chip tone="good" icon={<IconCheck size={16} />}>
                Đạt mục tiêu
              </Chip>
            )}
            <Chip icon={<IconFlame size={18} />}>Chuỗi {today.streak} ngày</Chip>
            <Chip>Kỷ lục {today.bestStreak} ngày</Chip>
            <Chip>Tổng {today.totalMoves} động tác</Chip>
          </div>
          <p className="ui-field-hint">Đấm, giơ tay, nhảy và lái xe bằng tay đều được tính!</p>
          <div className="sticker-grid">
            {STICKERS.map((s: { id: string; emoji: string; name: string; hint: string }) => {
              const owned = today.stickers.includes(s.id);
              return (
                <div key={s.id} className={'sticker' + (owned ? ' is-owned' : '')}>
                  <span className="sticker-art" aria-hidden="true">
                    {owned ? s.emoji : <IconLock size={26} />}
                  </span>
                  <strong>{s.name}</strong>
                  <small>
                    {owned ? 'Đã có' : 'Chưa mở'} · {s.hint}
                  </small>
                </div>
              );
            })}
          </div>
        </Sheet>
      )}
    </PlayShell>
  );
}
