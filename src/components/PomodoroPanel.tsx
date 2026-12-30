import React from 'react';
import type { PomodoroMode, PomodoroSession, PomodoroSettings, Project, Task } from '../types';
import { formatClock, formatHoursMinutes, getTaskWorkStats, parseIsoDateKey, toDateKey } from '../utils/time';

interface PomodoroPanelProps {
  mode: PomodoroMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  cycleCount: number;
  pendingPlusFive: boolean;
  settings: PomodoroSettings;
  activeTask: Task | null;
  activeProject: Project | null;
  sessions: PomodoroSession[];
  onSwitchMode: (mode: PomodoroMode) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onSkip: () => void;
  onNudgeMinutes: (delta: number) => void;
  onApplyPreset: (workMin: number, shortMin: number, longMin: number) => void;
  onOpenSettings: () => void;
  onCompleteActiveTask: (taskId: string) => void;
  onAcceptPlusFive: () => void;
  onDismissPlusFive: () => void;
}

const PRESETS = [
  { label: '25 / 5', work: 25, short: 5, long: 15 },
  { label: '50 / 10', work: 50, short: 10, long: 20 },
  { label: '90 / 15', work: 90, short: 15, long: 30 },
];

export const PomodoroPanel: React.FC<PomodoroPanelProps> = ({
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  cycleCount,
  pendingPlusFive,
  settings,
  activeTask,
  activeProject,
  sessions,
  onSwitchMode,
  onToggleRun,
  onReset,
  onSkip,
  onNudgeMinutes,
  onApplyPreset,
  onOpenSettings,
  onCompleteActiveTask,
  onAcceptPlusFive,
  onDismissPlusFive,
}) => {
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds)) : 0;
  const activeTaskStats = activeTask ? getTaskWorkStats(activeTask.id, sessions) : { minutes: 0, count: 0 };

  // Today's sessions for horizontal dot-matrix
  const todayKey = toDateKey(new Date());
  const todaySessions = sessions
    .filter((s) => parseIsoDateKey(s.endedAt) === todayKey)
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());

  const todayWorkMinutes = todaySessions
    .filter((s) => s.mode === 'work')
    .reduce((acc, s) => acc + s.durationMinutes, 0);

  const dotSlots = 32;
  const dots: Array<'work' | 'shortBreak' | 'longBreak' | 'ghost'> = [];
  for (let i = 0; i < Math.max(dotSlots, todaySessions.length); i++) {
    const s = todaySessions[i];
    dots.push(s ? s.mode : 'ghost');
  }

  // SVG progress ring coordinates (Work mode orbital ring)
  const r = 92;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - progress);
  const angle = -Math.PI / 2 + progress * 2 * Math.PI;
  const dotX = 174 + r * Math.cos(angle);
  const dotY = 113 + r * Math.sin(angle);

  const modeLabel =
    mode === 'work'
      ? `Bloque ${(cycleCount % settings.longBreakInterval) + 1} de ${settings.longBreakInterval} · ${Math.round(totalSeconds / 60)} min`
      : mode === 'shortBreak'
      ? `Pausa breve · ${Math.round(totalSeconds / 60)} min`
      : `Descanso profundo · ${Math.round(totalSeconds / 60)} min`;

  const actionButtonText = isRunning
    ? mode === 'work'
      ? 'Pausar foco'
      : 'Pausar descanso'
    : mode === 'work'
    ? 'Iniciar foco'
    : 'Iniciar descanso';

  return (
    <div className="redy-left-col">
      <section className={`redy-pomo-card mode-${mode}`}>
        {/* Top: Mode Switcher + Linked Active Task */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="redy-mode-tabs" role="tablist" aria-label="Modo Pomodoro">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'work'}
              className={`redy-mode-tab ${mode === 'work' ? 'is-active' : ''}`}
              onClick={() => onSwitchMode('work')}
            >
              Trabajo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'shortBreak'}
              className={`redy-mode-tab ${mode === 'shortBreak' ? 'is-active' : ''}`}
              onClick={() => onSwitchMode('shortBreak')}
            >
              Descanso
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'longBreak'}
              className={`redy-mode-tab ${mode === 'longBreak' ? 'is-active' : ''}`}
              onClick={() => onSwitchMode('longBreak')}
            >
              Largo
            </button>
          </div>

          <div className="redy-active-task-banner">
            <span className="redy-active-dot" />
            <div className="redy-active-task-meta">
              <div className="redy-micro-label">
                {activeTask
                  ? `TAREA ACTIVA · ${(activeProject?.name ?? 'SIN PROYECTO').toUpperCase()}`
                  : 'SIN TAREA SELECCIONADA'}
              </div>
              <div className="redy-active-task-title">
                {activeTask ? activeTask.title : 'Haz clic en una tarjeta del tablero'}
              </div>
            </div>
            {activeTask && (
              <>
                <span className="redy-active-task-hrs">{formatHoursMinutes(activeTaskStats.minutes)}</span>
                {activeTask.status !== 'done' && (
                  <button
                    type="button"
                    className="redy-quick-check-btn"
                    title="Pasar tarea activa a Listas"
                    onClick={() => onCompleteActiveTask(activeTask.id)}
                  >
                    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                      <path d="M2.5 6.8L5.2 9.5L10.5 3.8" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="square" />
                    </svg>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Center: Geometric SVG Ring / Breathing Rings / Horizon Arcs + Countdown */}
        <div className="redy-timer-stage">
          {mode === 'work' && (
            <svg viewBox="0 0 348 226" fill="none">
              <circle cx="174" cy="113" r="106" stroke="#0B0B0B" strokeOpacity="0.14" strokeWidth="1" />
              <circle cx="174" cy="113" r="92" stroke="#0B0B0B" strokeOpacity="0.22" strokeWidth="1" />
              <circle cx="174" cy="113" r="78" stroke="#0B0B0B" strokeOpacity="0.12" strokeWidth="1" />
              <circle
                cx="174"
                cy="113"
                r={r}
                stroke="#0B0B0B"
                strokeOpacity="0.88"
                strokeWidth="2"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 174 113)"
              />
              <circle cx={dotX} cy={dotY} r="7" fill="#0B0B0B" fillOpacity="0.2" />
              <circle cx={dotX} cy={dotY} r="3.5" fill="#0B0B0B" />
            </svg>
          )}
          {mode === 'shortBreak' && (
            <svg viewBox="0 0 348 226" fill="none">
              <circle cx="174" cy="76" r="56" stroke="#0B0B0B" strokeOpacity="0.16" strokeWidth="1" />
              <circle cx="174" cy="76" r="42" stroke="#0B0B0B" strokeOpacity="0.12" strokeWidth="1" />
              <circle cx="174" cy="150" r="56" stroke="#0B0B0B" strokeOpacity="0.16" strokeWidth="1" />
              <circle cx="174" cy="150" r="42" stroke="#0B0B0B" strokeOpacity="0.12" strokeWidth="1" />
              <circle cx="174" cy="113" r="92" stroke="#0B0B0B" strokeOpacity="0.22" strokeWidth="1" />
              <circle
                cx="174"
                cy="113"
                r={r}
                stroke="#0B0B0B"
                strokeOpacity="0.85"
                strokeWidth="2"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 174 113)"
              />
              <circle cx={dotX} cy={dotY} r="3.8" fill="#0B0B0B" />
            </svg>
          )}
          {mode === 'longBreak' && (
            <svg viewBox="0 0 348 226" fill="none">
              <path d="M44 182 A130 130 0 0 1 304 182" stroke="#0B0B0B" strokeOpacity="0.22" strokeWidth="1.2" />
              <path d="M74 182 A100 100 0 0 1 274 182" stroke="#0B0B0B" strokeOpacity="0.3" strokeWidth="1.2" />
              <path d="M104 182 A70 70 0 0 1 244 182" stroke="#0B0B0B" strokeOpacity="0.15" strokeWidth="1" />
              <line x1="34" y1="182" x2="314" y2="182" stroke="#0B0B0B" strokeOpacity="0.25" strokeWidth="1" />
              {[90, 146, 202, 258].map((cx, i) => (
                <circle
                  key={cx}
                  cx={cx}
                  cy={182}
                  r={i === 3 ? 4.5 : 3}
                  fill="#0B0B0B"
                  fillOpacity={i === 3 ? 0.9 : 0.4}
                />
              ))}
            </svg>
          )}

          <div className="redy-timer-readout">
            <div className="redy-timer-digits">{formatClock(secondsLeft)}</div>
            <div className="redy-timer-sub">{modeLabel}</div>
          </div>
        </div>

        {/* Bottom: Quick on-the-fly adjust + Transport */}
        <div>
          {pendingPlusFive && (
            <div className="redy-plus-five-prompt">
              <span>Bloque terminado. ¿Sumar +5 min?</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={onAcceptPlusFive}>+5 min</button>
                <button
                  type="button"
                  style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
                  onClick={onDismissPlusFive}
                >
                  Seguir
                </button>
              </div>
            </div>
          )}

          <div className="redy-adjust-head">
            <span className="redy-micro-label">AJUSTAR AL VUELO</span>
            <div className="redy-nudge-group">
              <button type="button" className="redy-nudge-btn" onClick={() => onNudgeMinutes(-5)}>
                −5m
              </button>
              <button type="button" className="redy-nudge-btn" onClick={() => onNudgeMinutes(5)}>
                +5m
              </button>
            </div>
          </div>

          <div className="redy-presets-row">
            {PRESETS.map((pr) => {
              const isActive =
                settings.workMinutes === pr.work && settings.shortBreakMinutes === pr.short;
              return (
                <button
                  key={pr.label}
                  type="button"
                  className={`redy-preset-chip ${isActive ? 'is-active' : ''}`}
                  onClick={() => onApplyPreset(pr.work, pr.short, pr.long)}
                >
                  {pr.label}
                </button>
              );
            })}
            <button type="button" className="redy-preset-chip" onClick={onOpenSettings}>
              Ajustar
            </button>
          </div>

          <div className="redy-transport-row">
            <button type="button" className="redy-icon-square-btn" title="Reiniciar bloque" onClick={onReset}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path
                  d="M3.5 9a5.5 5.5 0 1 0 1.4-3.7L3.5 6.8M3.5 3.5v3.3h3.3"
                  stroke="#0B0B0B"
                  strokeWidth="1.6"
                  strokeLinecap="square"
                />
              </svg>
            </button>

            <button type="button" className="redy-main-play-btn" onClick={onToggleRun}>
              {isRunning ? (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <rect x="2.5" y="2" width="3.2" height="10" fill="#FFFFFF" />
                  <rect x="8.3" y="2" width="3.2" height="10" fill="#FFFFFF" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 12 12" fill="none">
                  <path d="M2.8 1.8L10 6L2.8 10.2V1.8Z" fill="#FFFFFF" />
                </svg>
              )}
              <span>{actionButtonText}</span>
            </button>

            <button
              type="button"
              className="redy-icon-square-btn"
              title="Completar y pasar al siguiente bloque"
              onClick={onSkip}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M4.5 4.2L11 9L4.5 13.8V4.2Z" fill="#0B0B0B" />
                <rect x="12.5" y="4.2" width="1.8" height="9.6" fill="#0B0B0B" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* Bottom-Left Bento Card: Hoy · Pomodoros (Horizontal dot matrix + rubric) */}
      <section className="redy-today-card">
        <div className="redy-today-head">
          <span className="redy-today-title">Hoy · Pomodoros</span>
          <span className="redy-today-hrs">{formatHoursMinutes(todayWorkMinutes)}</span>
        </div>

        <div className="redy-dot-matrix" aria-label="Pomodoros realizados hoy">
          {dots.slice(0, 32).map((kind, idx) => (
            <span
              key={idx}
              className={`redy-pomo-dot dot-${kind}`}
              title={
                kind === 'work'
                  ? 'Bloque de trabajo'
                  : kind === 'shortBreak'
                  ? 'Descanso corto'
                  : kind === 'longBreak'
                  ? 'Descanso largo'
                  : 'Disponible'
              }
            />
          ))}
        </div>

        <div className="redy-rubric">
          <span className="redy-rubric-item">
            <span className="redy-rubric-dot" style={{ background: 'var(--redy-work)' }} />
            Trabajo ({settings.workMinutes} min)
          </span>
          <span className="redy-rubric-item">
            <span className="redy-rubric-dot" style={{ background: 'var(--redy-short)' }} />
            Descanso ({settings.shortBreakMinutes} min)
          </span>
          <span className="redy-rubric-item">
            <span className="redy-rubric-dot" style={{ background: 'var(--redy-long)' }} />
            Descanso largo ({settings.longBreakMinutes} min)
          </span>
        </div>
      </section>
    </div>
  );
};
