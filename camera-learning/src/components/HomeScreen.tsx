import type { Profile } from '../types';
import { LEVELS, SUBJECTS } from '../game/rules.mjs';
import { Button, Card, Chip, IconButton, IconChart, IconLevel, IconPencil, IconPlay, IconPlus } from '../ui';
import { HeroAvatar, avatarIndexOf } from './avatars';

const LEVEL_RANK: Record<string, number> = { medium: 1, hard: 2, 'very-hard': 3 };

/** Signed-in home: pick who is learning today. One primary action per child. */
export function HomeScreen({
  profiles,
  onPlay,
  onReport,
  onEdit,
  onAdd,
}: {
  profiles: Profile[];
  onPlay: (profile: Profile) => void;
  onReport: (profile: Profile) => void;
  onEdit: (profile: Profile) => void;
  onAdd: () => void;
}) {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Ai học hôm nay?</h1>
          <p className="muted">Mỗi bé có nhân vật, lớp học và kho báu riêng.</p>
        </div>
        {profiles.length > 0 && (
          <Button variant="secondary" icon={<IconPlus size={20} />} onClick={onAdd}>
            Thêm bé
          </Button>
        )}
      </div>

      {profiles.length === 0 ? (
        <Card className="empty-state">
          <HeroAvatar index={0} size={96} />
          <h2>Chưa có hồ sơ nào</h2>
          <p className="muted">Tạo hồ sơ đầu tiên để bé bắt đầu học và chơi.</p>
          <Button size="lg" icon={<IconPlus size={22} />} onClick={onAdd}>
            Tạo hồ sơ đầu tiên
          </Button>
        </Card>
      ) : (
        <div className="profile-grid">
          {profiles.map((p, i) => {
            const subject = SUBJECTS.find((s: { id: number }) => s.id === p.subject);
            const level = LEVELS.find((l: { id: string }) => l.id === p.difficulty);
            return (
              <Card as="article" className="profile-card" key={p.id}>
                <div className="profile-top">
                  <HeroAvatar index={avatarIndexOf(p, i)} size={72} />
                  <h2 className="profile-name">{p.name}</h2>
                  <div className="profile-tools">
                    <IconButton label={`Báo cáo học tập của ${p.name}`} onClick={() => onReport(p)}>
                      <IconChart />
                    </IconButton>
                    <IconButton label={`Sửa hồ sơ của ${p.name}`} onClick={() => onEdit(p)}>
                      <IconPencil />
                    </IconButton>
                  </div>
                </div>
                <div className="profile-meta">
                  <Chip>Lớp {p.grade}</Chip>
                  <Chip>{subject?.name}</Chip>
                  <Chip icon={<IconLevel size={18} level={LEVEL_RANK[p.difficulty] || 1} />}>{level?.name}</Chip>
                </div>
                <Button wide size="lg" icon={<IconPlay size={22} />} onClick={() => onPlay(p)} className="play-btn">
                  Chơi
                </Button>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
