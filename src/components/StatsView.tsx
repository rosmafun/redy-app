import React, { useRef, useState } from 'react';
import type { PomodoroSession, PomodoroSettings, Project, RedyStore, Task } from '../types';
import {
  PROJECT_COLORS,
  computeActiveStreak,
  downloadHoursCsv,
  downloadJsonBackup,
  estimateStorageKB,
  formatDecimalHours,
  formatHoursMinutes,
  formatRelativeDay,
  getMondayOfWeek,
  parseIsoDateKey,
  toDateKey,
} from '../utils/time';

interface StatsViewProps {
  store: RedyStore;
  tasks: Task[];
  projects: Project[];
  sessions: PomodoroSession[];
  settings: PomodoroSettings;
  isGitHubConnected: boolean;
  onOpenGitHubSync: () => void;
  onImportBackup: (jsonText: string) => void;
  onBackupExported: () => void;
  onResetToSeed: () => void;
  onClearAllData: () => void;
}

type Period = 'today' | 'week' | 'month';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const StatsView: React.FC<StatsViewProps> = ({
  store,
  tasks,
  projects,
  sessions,
  settings,
  isGitHubConnected,
  onOpenGitHubSync,
  onImportBackup,
  onBackupExported,
  onResetToSeed,
  onClearAllData,
}) => {
  const [period, setPeriod] = useState<Period>('week');
  const [calDate, setCalDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const now = new Date();
  const todayKey = toDateKey(now);
  const monday = getMondayOfWeek(now);

  const workSessions = sessions.filter((s) => s.mode === 'work');

  // Filter sessions by selected period
  const periodSessions = workSessions.filter((s) => {
    const d = new Date(s.endedAt);
    if (period === 'today') return toDateKey(d) === todayKey;
    if (period === 'week') {
      const diff = (d.getTime() - monday.getTime()) / 86400000;
      return diff >= 0 && diff < 7;
    }
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });

  const periodTotalMinutes = periodSessions.reduce((acc, s) => acc + s.durationMinutes, 0);

  // Weekly 7-day bars (L..D of current week)
  const dayNames = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const weekDays = dayNames.map((label, i) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const dk = toDateKey(dt);
    const mins = workSessions
      .filter((s) => parseIsoDateKey(s.endedAt) === dk)
      .reduce((acc, s) => acc + s.durationMinutes, 0);
    return { label, dk, mins };
  });
  const maxDayMins = Math.max(60, ...weekDays.map((d) => d.mins));
  const peakDayIdx = weekDays.reduce((best, cur, idx) => (cur.mins > weekDays[best].mins ? idx : best), 0);

  // Active daily average across days with work in selected period
  const minutesByDay = new Map<string, number>();
  for (const s of workSessions) {
    const dk = parseIsoDateKey(s.endedAt);
    minutesByDay.set(dk, (minutesByDay.get(dk) ?? 0) + s.durationMinutes);
  }

  const periodDaysWithWork = new Set(periodSessions.map((s) => parseIsoDateKey(s.endedAt)));
  const dailyAvgMinutes =
    periodDaysWithWork.size > 0 ? Math.round(periodTotalMinutes / periodDaysWithWork.size) : 0;
  const goalPct = Math.min(100, Math.round((dailyAvgMinutes / Math.max(30, settings.dailyGoalMinutes)) * 100));

  // Hours per project in selected period
  const projById = new Map(projects.map((p) => [p.id, p]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  const projectTotals = projects
    .map((p) => {
      const pSessions = periodSessions.filter((s) => {
        const pid = s.projectId ?? (s.taskId ? taskById.get(s.taskId)?.projectId : null);
        return pid === p.id;
      });
      return {
        project: p,
        minutes: pSessions.reduce((acc, s) => acc + s.durationMinutes, 0),
        count: pSessions.length,
      };
    })
    .sort((a, b) => b.minutes - a.minutes);
  const maxProjMins = Math.max(1, ...projectTotals.map((p) => p.minutes));

  // Top tasks ranked by accumulated pomodoro hours (in selected period, fallback to all-time if period empty)
  const taskMinutesMap = new Map<string, { minutes: number; count: number }>();
  const rankingSource = periodSessions.length > 0 ? periodSessions : workSessions;
  for (const s of rankingSource) {
    if (!s.taskId) continue;
    const prev = taskMinutesMap.get(s.taskId) ?? { minutes: 0, count: 0 };
    taskMinutesMap.set(s.taskId, { minutes: prev.minutes + s.durationMinutes, count: prev.count + 1 });
  }
  const rankedTasks = [...taskMinutesMap.entries()]
    .map(([taskId, st]) => ({ task: taskById.get(taskId), ...st }))
    .filter((item): item is { task: Task; minutes: number; count: number } => Boolean(item.task))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5);

  // Monthly streak calendar cells (Mon-Sun, 35 or 42 cells)
  const streakDays = computeActiveStreak(sessions);
  const calYear = calDate.getFullYear();
  const calMonth = calDate.getMonth();
  const firstOfMonth = new Date(calYear, calMonth, 1);
  const startDow = firstOfMonth.getDay() === 0 ? 6 : firstOfMonth.getDay() - 1; // 0=Mon..6=Sun
  const gridStart = new Date(calYear, calMonth, 1 - startDow);
  const calCells = Array.from({ length: 35 }, (_, i) => {
    const dt = new Date(gridStart);
    dt.setDate(gridStart.getDate() + i);
    const dk = toDateKey(dt);
    const mins = minutesByDay.get(dk) ?? 0;
    const inMonth = dt.getMonth() === calMonth;
    const isToday = dk === todayKey;
    let state: 'muted' | 'idle' | 'ring' | 'solid' | 'today' = 'idle';
    if (!inMonth) state = 'muted';
    else if (isToday) state = 'today';
    else if (mins >= settings.dailyGoalMinutes * 0.6) state = 'solid';
    else if (mins > 0) state = 'ring';
    return {
      day: dt.getDate(),
      dk,
      state,
      mins,
      monthTag: dt.getDate() === 1 && inMonth ? MONTH_SHORT[calMonth] : null,
    };
  });

  // Orbital gauge progress dot along SVG elliptical arch M28 78 A167 66 0 0 1 362 78
  const gaugeT = Math.min(1, Math.max(0.05, goalPct / 100));
  const gaugeAngle = Math.PI * (1 - gaugeT); // PI (left) -> 0 (right)
  const gx = 195 + 167 * Math.cos(gaugeAngle);
  const gy = 78 - 66 * Math.sin(gaugeAngle);

  const periodTitle =
    period === 'today' ? 'HORAS HOY' : period === 'week' ? 'HORAS ESTA SEMANA' : 'HORAS ESTE MES';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
      {/* Period Selector Sub-bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--redy-ink-secondary)' }}>
          Resumen automático calculado desde tus sesiones de Pomodoro guardadas en local
        </div>
        <div style={{ display: 'inline-flex', gap: 4, padding: 4, background: 'var(--redy-bg-surface)' }}>
          {(
            [
              ['today', 'Hoy'],
              ['week', 'Esta semana'],
              ['month', 'Este mes'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              style={{
                padding: '6px 14px',
                fontSize: 12,
                fontWeight: period === id ? 700 : 400,
                background: period === id ? 'var(--redy-ink)' : 'transparent',
                color: period === id ? '#FFFFFF' : 'var(--redy-ink-secondary)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Asymmetric Bento Grid */}
      <div className="redy-stats-grid">
        {/* LEFT COLUMN: Weekly Hours (Green) + Daily Activity Calendar (Pure Black) */}
        <div className="redy-stats-left">
          <section className="redy-weekly-tile">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="redy-micro-label">{periodTitle}</span>
              <span style={{ background: 'rgba(255,255,255,0.52)', padding: '4px 10px', fontSize: 11, fontWeight: 700 }}>
                {periodSessions.length} pomodoros
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 64, lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
                  {formatDecimalHours(periodTotalMinutes)}
                </span>
                <span style={{ fontSize: 20, color: 'rgba(11,11,11,0.72)' }}>horas</span>
              </div>
              <div style={{ fontSize: 12, color: 'rgba(11,11,11,0.72)', marginTop: 6 }}>
                {formatHoursMinutes(periodTotalMinutes)} enfocados · {projects.length} proyectos activos
              </div>
            </div>

            <div className="redy-weekly-bars">
              {weekDays.map((d, idx) => {
                const heightPct = d.mins > 0 ? Math.max(12, Math.round((d.mins / maxDayMins) * 100)) : 6;
                const isPeak = idx === peakDayIdx && d.mins > 0;
                return (
                  <div key={d.label} className="redy-bar-col">
                    <span style={{ fontSize: 10, fontVariantNumeric: 'tabular-nums', opacity: isPeak ? 1 : 0.72, fontWeight: isPeak ? 700 : 400 }}>
                      {d.mins > 0 ? `${(d.mins / 60).toFixed(1)}h` : '0h'}
                    </span>
                    <div
                      className={`redy-bar-fill ${isPeak ? 'is-peak' : ''}`}
                      style={{ height: `${heightPct}%` }}
                      title={`${d.label}: ${formatHoursMinutes(d.mins)}`}
                    />
                    <span style={{ fontSize: 11, fontWeight: isPeak ? 700 : 400 }}>{d.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Black Streak Calendar Card */}
          <section className="redy-streak-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }}>Actividad diaria</span>
                  <span
                    style={{
                      background: 'rgba(105, 179, 104, 0.22)',
                      color: '#8CE08A',
                      padding: '3px 8px',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    {streakDays} días
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.56)', marginTop: 2 }}>
                  Racha de pomodoros · Objetivo {formatHoursMinutes(settings.dailyGoalMinutes)}/día
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setCalDate(new Date(calYear, calMonth - 1, 1))}
                  style={{ width: 26, height: 28, background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 12 }}
                  title="Mes anterior"
                >
                  ‹
                </button>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    background: 'rgba(255,255,255,0.08)',
                    padding: '6px 10px',
                    fontSize: 11,
                  }}
                >
                  <span style={{ fontWeight: 700 }}>{MONTH_NAMES[calMonth]}</span>
                  <span style={{ opacity: 0.28 }}>|</span>
                  <span style={{ opacity: 0.72 }}>{calYear}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCalDate(new Date(calYear, calMonth + 1, 1))}
                  style={{ width: 26, height: 28, background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 12 }}
                  title="Mes siguiente"
                >
                  ›
                </button>
              </div>
            </div>

            <div className="redy-streak-grid">
              {calCells.map((cell) => (
                <div key={cell.dk} className="redy-cal-cell" title={`${cell.dk}: ${formatHoursMinutes(cell.mins)}`}>
                  {cell.monthTag && <span className="redy-cal-month-tag">{cell.monthTag}</span>}
                  <span className={`redy-cal-circle state-${cell.state}`}>{cell.day}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'rgba(255,255,255,0.68)', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--redy-short)' }} />
                Objetivo cumplido
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, border: '1.6px solid var(--redy-long)' }} />
                Sesión ligera
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--redy-work)' }} />
                Hoy ({now.getDate()} {MONTH_SHORT[now.getMonth()].toLowerCase()})
              </span>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <div className="redy-stats-right">
          <div className="redy-stats-top-row">
            {/* Blue Daily Average Tile */}
            <section className="redy-daily-tile">
              <span className="redy-micro-label">ENFOQUE DIARIO MEDIO</span>
              <div style={{ fontSize: 46, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>
                {formatHoursMinutes(dailyAvgMinutes)}
              </div>
              <svg viewBox="0 0 390 86" fill="none" style={{ width: '100%', height: 86 }}>
                <path d="M28 78 A167 66 0 0 1 362 78" stroke="#0B0B0B" strokeOpacity="0.2" strokeWidth="1.4" />
                <path d="M62 78 A133 50 0 0 1 328 78" stroke="#0B0B0B" strokeOpacity="0.14" strokeWidth="1" />
                <path d="M96 78 A99 36 0 0 1 294 78" stroke="#0B0B0B" strokeOpacity="0.1" strokeWidth="1" />
                <path
                  d={`M28 78 A167 66 0 0 1 ${gx.toFixed(1)} ${gy.toFixed(1)}`}
                  stroke="#0B0B0B"
                  strokeOpacity="0.9"
                  strokeWidth="2.2"
                />
                <circle cx={gx} cy={gy} r="7" fill="#0B0B0B" fillOpacity="0.22" />
                <circle cx={gx} cy={gy} r="3.4" fill="#0B0B0B" />
                <line x1="20" y1="78" x2="370" y2="78" stroke="#0B0B0B" strokeOpacity="0.18" strokeWidth="1" />
              </svg>
              <div style={{ fontSize: 12, color: 'rgba(11,11,11,0.76)' }}>
                {goalPct}% de tu objetivo diario ({formatHoursMinutes(settings.dailyGoalMinutes)} / día)
              </div>
            </section>

            {/* White Hours by Project Tile */}
            <section className="redy-projects-tile">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 15, fontWeight: 700 }}>Horas por proyecto</span>
                <span style={{ fontSize: 12, color: 'var(--redy-ink-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                  {formatHoursMinutes(periodTotalMinutes)} total
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {projectTotals.map(({ project, minutes, count }) => {
                  const pal = PROJECT_COLORS[project.colorKey];
                  const pct = Math.round((minutes / maxProjMins) * 100);
                  return (
                    <div key={project.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                          <span style={{ width: 8, height: 8, borderRadius: 999, background: pal.main }} />
                          {project.name}
                        </span>
                        <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', fontVariantNumeric: 'tabular-nums' }}>
                          <span style={{ fontSize: 11, color: 'var(--redy-ink-muted)' }}>{count} pomos</span>
                          <span style={{ fontSize: 12, fontWeight: 700 }}>{formatHoursMinutes(minutes)}</span>
                        </span>
                      </div>
                      <div className="redy-progress-track">
                        <div className="redy-progress-fill" style={{ width: `${pct}%`, background: pal.main }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="redy-stats-bottom-row">
            {/* Pink Hours by Task Ranking Tile */}
            <section className="redy-tasks-rank-tile">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>Horas invertidas por tarea</span>
                <span style={{ fontSize: 11, color: 'rgba(11,11,11,0.72)' }}>Calculado desde pomodoros</span>
              </div>

              {rankedTasks.length === 0 ? (
                <div style={{ fontSize: 13, color: 'rgba(11,11,11,0.7)', paddingTop: 12 }}>
                  Completa tu primer pomodoro para ver el ranking de horas por tarea.
                </div>
              ) : (
                rankedTasks.map(({ task, minutes, count }) => (
                  <div key={task.id} className="redy-rank-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {task.title}
                      </div>
                      <div style={{ fontSize: 11, color: 'rgba(11,11,11,0.72)' }}>
                        {projById.get(task.projectId)?.name ?? 'General'} · {count} pomodoros
                      </div>
                    </div>
                    <span className="redy-rank-badge">{formatHoursMinutes(minutes)}</span>
                  </div>
                ))
              )}
            </section>

            {/* White Local Backup Card */}
            <section className="redy-backup-tile">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <span
                  style={{
                    alignSelf: 'flex-start',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'var(--redy-short-soft)',
                    color: 'var(--redy-short-text)',
                    padding: '5px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--redy-short)' }} />
                  100% Local · 0 €/mes
                </span>

                <div style={{ fontSize: 18, fontWeight: 700 }}>Tus datos y copias</div>
                <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--redy-ink-secondary)' }}>
                  Todas tus tareas y sesiones se guardan en este navegador. Exporta una copia cuando quieras o descarga un CSV con tus horas.
                </p>

                <div style={{ background: 'var(--redy-bg-canvas)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--redy-ink-secondary)' }}>Espacio usado</span>
                    <span style={{ fontWeight: 700 }}>{estimateStorageKB(store)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--redy-ink-secondary)' }}>Tareas guardadas</span>
                    <span style={{ fontWeight: 700 }}>{tasks.length} tareas</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--redy-ink-secondary)' }}>Sesiones registradas</span>
                    <span style={{ fontWeight: 700 }}>{sessions.length} bloques</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--redy-ink-secondary)' }}>Última exportación</span>
                    <span style={{ fontWeight: 700 }}>
                      {store.lastBackupAt ? formatRelativeDay(store.lastBackupAt) : 'Pendiente'}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    background: isGitHubConnected ? 'var(--redy-short)' : 'var(--redy-work)',
                    color: 'var(--redy-ink)',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                  onClick={onOpenGitHubSync}
                >
                  {isGitHubConnected ? 'GitHub Sync conectado ✓' : 'Sincronizar en 2 PCs (GitHub)'}
                </button>

                <button
                  type="button"
                  className="redy-btn-black"
                  style={{ width: '100%' }}
                  onClick={() => {
                    downloadJsonBackup(store);
                    onBackupExported();
                  }}
                >
                  Exportar respaldo (.json)
                </button>

                <button
                  type="button"
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    background: 'var(--redy-long-soft)',
                    color: 'var(--redy-long-text)',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                  onClick={() => downloadHoursCsv(tasks, projects, sessions)}
                >
                  Exportar tabla de horas (.csv)
                </button>

                <button
                  type="button"
                  className="redy-btn-subtle"
                  style={{ width: '100%' }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Importar copia de seguridad
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') onImportBackup(reader.result);
                    };
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 4 }}>
                  <button
                    type="button"
                    style={{ fontSize: 11, color: 'var(--redy-ink-muted)' }}
                    onClick={onClearAllData}
                  >
                    Empezar desde cero
                  </button>
                  <button
                    type="button"
                    style={{ fontSize: 11, color: 'var(--redy-ink-muted)' }}
                    onClick={onResetToSeed}
                  >
                    Cargar ejemplo
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
