import { useMemo } from 'react';
import type { Profile, Progress } from '../types';
import { LEVELS, MODE_LABELS, SUBJECTS, effectiveLevel } from '../game/rules.mjs';
import { DAILY_GOAL_CHOICES, movementToday, STICKERS } from '../progression/goals.mjs';
import { rankTopics } from '../learning/learningEngine.mjs';
import { TOPIC_LABELS } from '../learning/types';
import { useProgressionStore } from '../progression/progressionStore';

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const DAY_MS = 86400000;

const minutes = (ms: number) => Math.round((ms || 0) / 60000);
const percent = (correct: number, asked: number) =>
  asked > 0 ? Math.round((correct / asked) * 100) : null;

function duration(ms: number) {
  const total = minutes(ms);
  if (total < 60) return total + ' phút';
  return Math.floor(total / 60) + ' giờ ' + (total % 60) + ' phút';
}

function topicLabel(key: string) {
  const scoped = key.match(/^s(\d):(.+)$/);
  if (scoped) {
    const subject = SUBJECTS.find((s: { id: number }) => s.id === Number(scoped[1]));
    return (subject?.name || 'Môn học') + ' · ' + (TOPIC_LABELS[scoped[2]] || scoped[2]);
  }
  return TOPIC_LABELS[key] || key;
}

function Stat({ icon, value, name }: { icon: string; value: string | number; name: string }) {
  return (
    <div className="stat-card">
      <span>{icon}</span>
      <strong>{value}</strong>
      <small>{name}</small>
    </div>
  );
}

export function ParentReport({
  profile,
  progress,
  onBack,
  onPlay,
  onEdit,
}: {
  profile: Profile;
  progress: Progress | null;
  onBack: () => void;
  onPlay: () => void;
  onEdit: () => void;
}) {
  const stats = useProgressionStore((s) => s.data.learningStats);
  const reviewQueue = useProgressionStore((s) => s.data.reviewQueue);
  const storeProfileId = useProgressionStore((s) => s.profileId);
  const movementRaw = useProgressionStore((s) => s.data.movement);
  const dailyGoal = useProgressionStore((s) => s.data.dailyGoal);
  const levels = useProgressionStore((s) => s.data.levels);
  const setDailyGoal = useProgressionStore((s) => s.setDailyGoal);
  const ownState = storeProfileId === profile.id;

  const week = useMemo(() => {
    if (!progress) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const day = progress.today - 6 + i;
      const row = progress.byDay.find((d) => d.day === day);
      const date = new Date(day * DAY_MS);
      return {
        day,
        label: WEEKDAYS[date.getUTCDay()],
        dateLabel: date.getUTCDate() + '/' + (date.getUTCMonth() + 1),
        minutes: minutes(row?.durationMs || 0),
        sessions: row?.sessions || 0,
        accuracy: row ? percent(row.correct, row.asked) : null,
        moves: row?.moves || 0,
        isToday: day === progress.today,
      };
    });
  }, [progress]);

  const peak = Math.max(1, ...week.map((d) => d.minutes));
  const peakDay = week.reduce((best, d) => (d.minutes > best.minutes ? d : best), week[0]);
  const weekMinutes = week.reduce((sum, d) => sum + d.minutes, 0);
  const activeDays = week.filter((d) => d.minutes > 0).length;
  const today = week.find((d) => d.isToday);

  const ranked = ownState ? rankTopics(stats, 3) : [];
  const weak = ranked.filter((t) => t.accuracy < 80).slice(0, 4);
  const strong = ranked
    .filter((t) => t.accuracy >= 80)
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, 3);
  const reviewCount = ownState
    ? Object.values(reviewQueue).reduce((sum, list) => sum + list.length, 0)
    : 0;

  const movement = movementToday(movementRaw);
  const goalPct = Math.min(100, Math.round((movement.moves / Math.max(1, dailyGoal)) * 100));
  const playedLevel = effectiveLevel(profile, ownState ? levels : undefined, profile.subject);
  const levelName = (id: string) => LEVELS.find((l: { id: string }) => l.id === id)?.name || id;

  const summary = progress?.summary;
  const overall = summary ? percent(summary.correct, summary.asked) : null;

  return (
    <main className="container inner-page">
      <button className="back-link" onClick={onBack}>
        ← Quay lại đội quân
      </button>
      <div className="section-heading">
        <div>
          <span className="eyebrow dark">BÁO CÁO DÀNH CHO PHỤ HUYNH</span>
          <h2>Học tập & vận động của {profile.name}</h2>
          <p>
            Lớp {profile.grade} ·{' '}
            {SUBJECTS.find((x: { id: number }) => x.id === profile.subject)?.name} ·{' '}
            {profile.dailyLimitMin > 0
              ? `Giới hạn ${profile.dailyLimitMin} phút/ngày`
              : 'Chưa đặt giới hạn thời gian'}
            {profile.breakEveryMin > 0 ? ` · Nhắc nghỉ mỗi ${profile.breakEveryMin} phút` : ''}
          </p>
          <p>
            Độ khó: <strong>{levelName(playedLevel)}</strong>
            {profile.autoLevel
              ? playedLevel !== profile.difficulty
                ? ` (tự điều chỉnh từ mức ${levelName(profile.difficulty)} phụ huynh chọn)`
                : ' (tự điều chỉnh đang bật)'
              : ' (cố định)'}
          </p>
        </div>
        <div className="report-actions">
          <button className="btn btn-soft" onClick={onEdit}>
            ⚙ Cài đặt hồ sơ
          </button>
          <button className="btn btn-primary" onClick={onPlay}>
            ⚔ Vào chơi
          </button>
        </div>
      </div>

      {!progress || !summary ? (
        <div className="panel">Đang tải báo cáo…</div>
      ) : (
        <>
          <div className="stat-grid report-stats">
            <Stat icon="⏱️" value={duration(summary.durationMs)} name="Tổng thời gian chơi" />
            <Stat icon="🎯" value={overall === null ? '—' : overall + '%'} name="Đúng ngay lần đầu" />
            <Stat icon="🤸" value={summary.moves || 0} name="Động tác vận động" />
            <Stat icon="⚔️" value={summary.sessions || 0} name="Lượt chơi hoàn thành" />
          </div>

          {ownState && (
            <section className="panel report-panel" aria-labelledby="report-move-title">
              <h3 id="report-move-title">🤸 Mục tiêu vận động mỗi ngày</h3>
              <div className="meter-row goal-row">
                <span className="meter-name">Hôm nay</span>
                <span className="meter-track" aria-hidden="true">
                  <span className="meter-fill" style={{ width: goalPct + '%' }} />
                </span>
                <span className="meter-value">
                  {movement.moves}/{dailyGoal} {movement.goalMet ? '✅' : ''}
                </span>
              </div>
              <p className="report-sub">
                🔥 Chuỗi hiện tại: <strong>{movement.streak} ngày</strong> · Kỷ lục:{' '}
                <strong>{movement.bestStreak} ngày</strong> · Tổng cộng:{' '}
                <strong>{movement.totalMoves} động tác</strong> · Sticker:{' '}
                <strong>
                  {movement.stickers.length}/{STICKERS.length}
                </strong>
              </p>
              <div className="goal-picker">
                <span className="tiny-label">MỤC TIÊU MỖI NGÀY</span>
                {DAILY_GOAL_CHOICES.map((goal: number) => (
                  <button
                    key={goal}
                    type="button"
                    aria-pressed={dailyGoal === goal}
                    className={'choose ' + (dailyGoal === goal ? 'selected' : '')}
                    onClick={() => setDailyGoal(goal)}
                  >
                    {goal} động tác
                  </button>
                ))}
              </div>
              <p className="report-sub">
                Một động tác là một cú đấm, một lần giơ tay, một tư thế nhảy, một lần rẽ vô lăng hoặc một
                câu trả lời bằng cả người (đếm ngón tay không tính). Đạt mục tiêu được +30 xu và giữ chuỗi
                ngày.
              </p>
            </section>
          )}

          <div className="report-grid">
            <section className="panel report-panel" aria-labelledby="report-week-title">
              <h3 id="report-week-title">⏱️ Thời gian chơi 7 ngày qua (phút)</h3>
              <p className="report-sub">
                Hôm nay: <strong>{today?.minutes || 0} phút</strong>
                {profile.dailyLimitMin > 0 ? ` / ${profile.dailyLimitMin} phút cho phép` : ''} · Cả tuần:{' '}
                <strong>{weekMinutes} phút</strong> trong {activeDays}/7 ngày
              </p>
              <div className="week-chart" role="img" aria-label="Biểu đồ số phút chơi mỗi ngày trong 7 ngày qua">
                {week.map((d) => {
                  const showValue = d.minutes > 0 && (d.isToday || d.day === peakDay?.day);
                  const tip =
                    `${d.label} ${d.dateLabel}: ${d.minutes} phút` +
                    (d.sessions
                      ? ` · ${d.sessions} lượt` +
                        (d.accuracy === null ? '' : ` · ${d.accuracy}% đúng`) +
                        (d.moves ? ` · ${d.moves} động tác` : '')
                      : ' · chưa chơi');
                  return (
                    <div key={d.day} className="week-col" tabIndex={0} aria-label={tip}>
                      <span className="week-tip" role="tooltip">
                        {tip}
                      </span>
                      <span className="week-value">{showValue ? d.minutes : ''}</span>
                      <span className="week-track">
                        <span
                          className="week-bar"
                          style={{ height: d.minutes > 0 ? Math.max(4, (d.minutes / peak) * 100) + '%' : '0%' }}
                        />
                      </span>
                      <span className={'week-label' + (d.isToday ? ' today' : '')}>
                        {d.isToday ? 'Hôm nay' : d.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              <details className="report-table">
                <summary>Xem bảng số liệu</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Ngày</th>
                      <th>Phút chơi</th>
                      <th>Lượt</th>
                      <th>Đúng lần đầu</th>
                      <th>Động tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {week.map((d) => (
                      <tr key={d.day}>
                        <td>
                          {d.label} {d.dateLabel}
                        </td>
                        <td>{d.minutes}</td>
                        <td>{d.sessions}</td>
                        <td>{d.accuracy === null ? '—' : d.accuracy + '%'}</td>
                        <td>{d.moves}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>

            <section className="panel report-panel" aria-labelledby="report-subject-title">
              <h3 id="report-subject-title">📚 Tỉ lệ đúng ngay lần đầu theo môn</h3>
              {progress.bySubject.length === 0 ? (
                <p className="report-sub">Chưa có dữ liệu. Hãy chơi trận đầu tiên nhé!</p>
              ) : (
                <div className="meter-list">
                  {progress.bySubject.map((row) => {
                    const subject = SUBJECTS.find((s: { id: number }) => s.id === row.subject);
                    const pct = percent(row.correct, row.asked);
                    return (
                      <div className="meter-row" key={row.subject}>
                        <span className="meter-name">{subject?.name || 'Môn ' + row.subject}</span>
                        <span className="meter-track" aria-hidden="true">
                          <span className="meter-fill" style={{ width: (pct ?? 0) + '%' }} />
                        </span>
                        <span className="meter-value">
                          {pct === null ? '—' : pct + '%'}{' '}
                          <small>
                            ({row.correct}/{row.asked})
                          </small>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <h3 className="report-h3-gap">🎮 Theo chế độ chơi</h3>
              <div className="mode-tiles">
                {progress.byMode.map((row) => {
                  const mode = MODE_LABELS[row.mode] || { name: row.mode, icon: '🎮' };
                  return (
                    <div className="mode-tile" key={row.mode}>
                      <strong>
                        {mode.icon} {mode.name}
                      </strong>
                      <small>
                        {row.sessions} lượt · {minutes(row.durationMs)} phút
                        {row.moves ? ` · ${row.moves} động tác` : ''}
                      </small>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <section className="panel report-panel" aria-labelledby="report-topic-title">
            <h3 id="report-topic-title">🧭 Điểm mạnh & phần cần luyện thêm</h3>
            {!ownState || ranked.length === 0 ? (
              <p className="report-sub">
                Cần thêm vài lượt chơi để nhận xét theo từng dạng bài (tối thiểu 3 câu mỗi dạng).
              </p>
            ) : (
              <div className="topic-columns">
                <div>
                  <span className="tiny-label">⚠️ CẦN LUYỆN THÊM</span>
                  {weak.length === 0 ? (
                    <p className="report-sub">Chưa có dạng bài nào dưới 80%. Tuyệt vời!</p>
                  ) : (
                    <ul className="topic-list">
                      {weak.map((t) => (
                        <li key={t.topic}>
                          <span>⚠️ {topicLabel(t.topic)}</span>
                          <strong>
                            {t.accuracy}% <small>({t.total} câu)</small>
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <span className="tiny-label">✅ LÀM TỐT</span>
                  {strong.length === 0 ? (
                    <p className="report-sub">Chưa có dạng bài nào đạt 80% trở lên.</p>
                  ) : (
                    <ul className="topic-list">
                      {strong.map((t) => (
                        <li key={t.topic}>
                          <span>✅ {topicLabel(t.topic)}</span>
                          <strong>
                            {t.accuracy}% <small>({t.total} câu)</small>
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
            {reviewCount > 0 && (
              <p className="report-sub">
                🔁 Có <strong>{reviewCount} câu trả lời sai</strong> đang chờ ôn lại — chúng sẽ tự xuất hiện
                trong các trận Đấu trường tiếp theo cho tới khi bé làm đúng ngay lần đầu.
              </p>
            )}
          </section>

          <section className="panel report-panel">
            <h3>📜 Nhật ký 30 lượt chơi gần nhất</h3>
            {progress.history.length === 0 ? (
              <p>Chưa có lượt chơi nào. Hãy bắt đầu trò chơi đầu tiên nhé!</p>
            ) : (
              <div className="history-list">
                {progress.history.map((h) => {
                  const mode = MODE_LABELS[h.mode] || MODE_LABELS.arena;
                  return (
                    <div className="history-item" key={h.play_id}>
                      <div>
                        <strong>
                          {mode.icon} {mode.name} · Lớp {h.grade} ·{' '}
                          {SUBJECTS.find((s: { id: number }) => s.id === h.subject)?.name || 'Toán'}
                        </strong>
                        <small>
                          {new Date(h.created_at).toLocaleString('vi-VN')} · {Math.max(1, minutes(h.duration_ms))}{' '}
                          phút
                        </small>
                      </div>
                      <span className="history-reward-pill">
                        ✅ {h.correct}/{h.asked} đúng{h.moves ? ` · 🤸 ${h.moves}` : ''} · 💰 +{h.coins}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
