import React, { useState } from 'react';
import type { PomodoroMode, PomodoroSession, PomodoroSettings, Project, Task } from '../types';
import {
  PROJECT_COLORS,
  formatHoursMinutes,
  formatRelativeDay,
  formatTimeRange,
  getTaskWorkStats,
  pad2,
} from '../utils/time';
import { playChime } from '../utils/sound';
import {
  getNotificationPermission,
  requestNotificationPermission,
  sendSystemNotification,
} from '../utils/notifications';

interface ModesAndDetailViewProps {
  settings: PomodoroSettings;
  activeTask: Task | null;
  tasks: Task[];
  projects: Project[];
  sessions: PomodoroSession[];
  onUpdateSettings: (patch: Partial<PomodoroSettings>) => void;
  onStartMode: (mode: PomodoroMode) => void;
  onSelectTask: (taskId: string) => void;
  onEditTask: (task: Task) => void;
  onStartTaskPomodoro: (taskId: string) => void;
  onMarkTaskDone: (taskId: string) => void;
  onAddManualSession: (taskId: string, minutes: number) => void;
  onDeleteSession: (sessionId: string) => void;
}

export const ModesAndDetailView: React.FC<ModesAndDetailViewProps> = ({
  settings,
  activeTask,
  tasks,
  projects,
  sessions,
  onUpdateSettings,
  onStartMode,
  onSelectTask,
  onEditTask,
  onStartTaskPomodoro,
  onMarkTaskDone,
  onAddManualSession,
  onDeleteSession,
}) => {
  const [addingManual, setAddingManual] = useState(false);
  const [manualMins, setManualMins] = useState(25);

  const selectedTask = activeTask ?? tasks[0] ?? null;
  const projById = new Map(projects.map((p) => [p.id, p]));
  const selectedProj = selectedTask ? projById.get(selectedTask.projectId) : null;
  const projPalette = PROJECT_COLORS[selectedProj?.colorKey ?? 'blue'];

  const taskStats = selectedTask ? getTaskWorkStats(selectedTask.id, sessions) : { minutes: 0, count: 0 };
  const taskSessions = selectedTask
    ? sessions
        .filter((s) => s.taskId === selectedTask.id && s.mode === 'work')
        .sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime())
    : [];

  const avgMin = taskStats.count > 0 ? Math.round(taskStats.minutes / taskStats.count) : settings.workMinutes;

  const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

  const presets = [
    { label: 'Clásico 25/5', w: 25, s: 5, l: 15 },
    { label: 'Deep Work 50/10', w: 50, s: 10, l: 20 },
    { label: 'Sprint 15/3', w: 15, s: 3, l: 10 },
  ];

  const statusLabels: Record<Task['status'], string> = {
    todo: 'Por hacer',
    inProgress: 'En progreso',
    review: 'En revisión',
    done: 'Listas',
  };

  return (
    <div className="redy-modes-layout">
      {/* LEFT: Short Break + Long Break + Flexible Tuner */}
      <div className="redy-modes-left">
        <div className="redy-breaks-row">
          {/* Short Break Card (Green -> White) */}
          <section className="redy-break-tile is-short">
            <div className="redy-tile-top-row">
              <span className="redy-white-tag" style={{ color: 'var(--redy-short-text)' }}>
                <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--redy-short)' }} />
                Descanso corto
              </span>
              <span style={{ fontSize: 12, color: 'rgba(11,11,11,0.72)' }}>
                Pausa breve · {settings.shortBreakMinutes} min
              </span>
            </div>

            <div className="redy-timer-stage" style={{ height: 210 }}>
              <svg viewBox="0 0 396 210" fill="none">
                <circle cx="198" cy="70" r="56" stroke="#0B0B0B" strokeOpacity="0.16" strokeWidth="1" />
                <circle cx="198" cy="70" r="42" stroke="#0B0B0B" strokeOpacity="0.12" strokeWidth="1" />
                <circle cx="198" cy="140" r="56" stroke="#0B0B0B" strokeOpacity="0.16" strokeWidth="1" />
                <circle cx="198" cy="140" r="42" stroke="#0B0B0B" strokeOpacity="0.12" strokeWidth="1" />
                <circle cx="198" cy="105" r="88" stroke="#0B0B0B" strokeOpacity="0.24" strokeWidth="1.2" />
                <circle cx="198" cy="17" r="4" fill="#0B0B0B" />
              </svg>
              <div className="redy-timer-readout">
                <div className="redy-timer-digits" style={{ fontSize: 54 }}>
                  {pad2(settings.shortBreakMinutes)}:00
                </div>
                <div className="redy-timer-sub">Estira los hombros y bebe agua</div>
              </div>
            </div>

            <div className="redy-tile-top-row">
              <span style={{ fontSize: 11, color: 'rgba(11,11,11,0.75)' }}>
                Siguiente: {selectedTask?.title ?? 'Tu tarea activa'}
              </span>
              <button
                type="button"
                className="redy-btn-black"
                style={{ padding: '8px 14px', fontSize: 12 }}
                onClick={() => onStartMode('shortBreak')}
              >
                Iniciar {settings.shortBreakMinutes}m
              </button>
            </div>
          </section>

          {/* Long Break Card (Pink -> White) */}
          <section className="redy-break-tile is-long">
            <div className="redy-tile-top-row">
              <span className="redy-white-tag" style={{ color: 'var(--redy-long-text)' }}>
                <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--redy-long)' }} />
                Descanso largo
              </span>
              <span style={{ fontSize: 12, color: 'rgba(11,11,11,0.72)' }}>
                Ciclo {settings.longBreakInterval}/{settings.longBreakInterval} · {settings.longBreakMinutes} min
              </span>
            </div>

            <div className="redy-timer-stage" style={{ height: 210 }}>
              <svg viewBox="0 0 396 210" fill="none">
                <path d="M58 175 A140 140 0 0 1 338 175" stroke="#0B0B0B" strokeOpacity="0.2" strokeWidth="1" />
                <path d="M90 175 A108 108 0 0 1 306 175" stroke="#0B0B0B" strokeOpacity="0.28" strokeWidth="1.2" />
                <path d="M122 175 A76 76 0 0 1 274 175" stroke="#0B0B0B" strokeOpacity="0.14" strokeWidth="1" />
                <line x1="48" y1="175" x2="348" y2="175" stroke="#0B0B0B" strokeOpacity="0.22" strokeWidth="1" />
                {[110, 168, 228, 286].map((cx, i) => (
                  <circle
                    key={cx}
                    cx={cx}
                    cy="175"
                    r={i === 3 ? 4.5 : 3}
                    fill="#0B0B0B"
                    fillOpacity={i === 3 ? 0.9 : 0.4}
                  />
                ))}
              </svg>
              <div className="redy-timer-readout" style={{ marginTop: -24 }}>
                <div className="redy-timer-digits" style={{ fontSize: 54 }}>
                  {pad2(settings.longBreakMinutes)}:00
                </div>
                <div className="redy-timer-sub">
                  {settings.longBreakInterval} bloques completados · Desconecta
                </div>
              </div>
            </div>

            <div className="redy-tile-top-row">
              <span style={{ fontSize: 11, color: 'rgba(11,11,11,0.75)' }}>
                Reiniciar ciclo tras pausa
              </span>
              <button
                type="button"
                className="redy-btn-black"
                style={{ padding: '8px 14px', fontSize: 12 }}
                onClick={() => onStartMode('longBreak')}
              >
                Iniciar {settings.longBreakMinutes}m
              </button>
            </div>
          </section>
        </div>

        {/* Flexible Pomodoro Tuner */}
        <section className="redy-tuner-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Ajuste flexible de Pomodoros</div>
              <div style={{ fontSize: 12, color: 'var(--redy-ink-secondary)', marginTop: 3 }}>
                Ajusta minutos al vuelo: las horas se calculan con la duración real de cada sesión
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {presets.map((pr) => {
                const active = settings.workMinutes === pr.w && settings.shortBreakMinutes === pr.s;
                return (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        workMinutes: pr.w,
                        shortBreakMinutes: pr.s,
                        longBreakMinutes: pr.l,
                      })
                    }
                    style={{
                      padding: '6px 12px',
                      fontSize: 11,
                      fontWeight: active ? 700 : 400,
                      background: active ? 'var(--redy-ink)' : 'var(--redy-bg-canvas)',
                      color: active ? '#FFFFFF' : 'var(--redy-ink-secondary)',
                    }}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="redy-steppers-grid">
            {[
              {
                title: 'Trabajo',
                val: settings.workMinutes,
                unit: 'min',
                bg: 'var(--redy-work-soft)',
                accent: 'var(--redy-work)',
                textAccent: 'var(--redy-work-text)',
                step: 5,
                onChange: (v: number) => onUpdateSettings({ workMinutes: clamp(v, 5, 120) }),
              },
              {
                title: 'Descanso corto',
                val: settings.shortBreakMinutes,
                unit: 'min',
                bg: 'var(--redy-short-soft)',
                accent: 'var(--redy-short)',
                textAccent: 'var(--redy-short-text)',
                step: 1,
                onChange: (v: number) => onUpdateSettings({ shortBreakMinutes: clamp(v, 1, 30) }),
              },
              {
                title: 'Descanso largo',
                val: settings.longBreakMinutes,
                unit: 'min',
                bg: 'var(--redy-long-soft)',
                accent: 'var(--redy-long)',
                textAccent: 'var(--redy-long-text)',
                step: 5,
                onChange: (v: number) => onUpdateSettings({ longBreakMinutes: clamp(v, 5, 60) }),
              },
              {
                title: 'Ciclo largo cada',
                val: settings.longBreakInterval,
                unit: 'bloques',
                bg: 'var(--redy-bg-subtle)',
                accent: 'var(--redy-ink)',
                textAccent: 'var(--redy-ink)',
                step: 1,
                onChange: (v: number) => onUpdateSettings({ longBreakInterval: clamp(v, 2, 8) }),
              },
            ].map((st) => (
              <div key={st.title} className="redy-stepper-box" style={{ background: st.bg }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: st.textAccent }}>
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: st.accent }} />
                  {st.title}
                </div>
                <div className="redy-stepper-ctrl">
                  <button
                    type="button"
                    className="redy-step-btn"
                    onClick={() => st.onChange(st.val - st.step)}
                  >
                    −
                  </button>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span className="redy-step-val">{pad2(st.val)}</span>
                    <span style={{ fontSize: 11, color: 'var(--redy-ink-secondary)' }}>{st.unit}</span>
                  </div>
                  <button
                    type="button"
                    className="redy-step-btn"
                    onClick={() => st.onChange(st.val + st.step)}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="redy-toggles-row">
            <label className="redy-toggle-label">
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoStartBreaks}
                className={`redy-switch ${settings.autoStartBreaks ? 'is-on' : ''}`}
                onClick={() => onUpdateSettings({ autoStartBreaks: !settings.autoStartBreaks })}
              >
                <span className="redy-switch-knob" />
              </button>
              <span>Auto-iniciar descansos y pomodoros</span>
            </label>

            <label className="redy-toggle-label">
              <button
                type="button"
                role="switch"
                aria-checked={settings.soundEnabled}
                className={`redy-switch ${settings.soundEnabled ? 'is-on' : ''}`}
                onClick={() => {
                  const next = !settings.soundEnabled;
                  onUpdateSettings({ soundEnabled: next });
                  if (next) playChime('work', 1);
                }}
              >
                <span className="redy-switch-knob" />
              </button>
              <span>Campana fuerte (3 veces)</span>
            </label>

            <label className="redy-toggle-label">
              <button
                type="button"
                role="switch"
                aria-checked={settings.notificationsEnabled && getNotificationPermission() === 'granted'}
                className={`redy-switch ${
                  settings.notificationsEnabled && getNotificationPermission() === 'granted' ? 'is-on' : ''
                }`}
                onClick={async () => {
                  if (!settings.notificationsEnabled || getNotificationPermission() !== 'granted') {
                    const perm = await requestNotificationPermission();
                    if (perm === 'granted') {
                      onUpdateSettings({ notificationsEnabled: true });
                      sendSystemNotification('Notificaciones activadas en Redy', 'Te avisaremos aunque estés en otra pestaña.');
                    } else {
                      onUpdateSettings({ notificationsEnabled: false });
                    }
                  } else {
                    onUpdateSettings({ notificationsEnabled: false });
                  }
                }}
              >
                <span className="redy-switch-knob" />
              </button>
              <span>Notificación del navegador</span>
            </label>

            <label className="redy-toggle-label">
              <button
                type="button"
                role="switch"
                aria-checked={settings.offerPlusFive}
                className={`redy-switch ${settings.offerPlusFive ? 'is-on' : ''}`}
                onClick={() => onUpdateSettings({ offerPlusFive: !settings.offerPlusFive })}
              >
                <span className="redy-switch-knob" />
              </button>
              <span>Ofrecer +5 min al terminar</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              className="redy-btn-subtle"
              style={{ padding: '7px 12px', fontSize: 11, fontWeight: 700 }}
              onClick={async () => {
                playChime('work', 3);
                const perm = await requestNotificationPermission();
                if (perm === 'granted') {
                  onUpdateSettings({ notificationsEnabled: true });
                  sendSystemNotification(
                    '¡Pomodoro terminado! (Prueba)',
                    'Así te avisará Redy incluso cuando estés en otra pestaña o app.'
                  );
                }
              }}
            >
              Probar sonido (×3) + notificación
            </button>
          </div>
        </section>
      </div>

      {/* RIGHT: Task Detail + Session History */}
      <aside className="redy-detail-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {selectedProj && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: projPalette.soft,
                  color: projPalette.textOnSoft,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: 999, background: projPalette.main }} />
                {selectedProj.name}
              </span>
            )}
            {selectedTask && (
              <span style={{ background: 'var(--redy-bg-canvas)', padding: '4px 10px', fontSize: 11 }}>
                {statusLabels[selectedTask.status]}
              </span>
            )}
          </div>
          {selectedTask && (
            <button
              type="button"
              style={{ fontSize: 11, fontWeight: 700, color: 'var(--redy-work-text)' }}
              onClick={() => onEditTask(selectedTask)}
            >
              Editar tarea
            </button>
          )}
        </div>

        {/* Task Switcher Dropdown */}
        {tasks.length > 0 ? (
          <>
            <div>
              <select
                className="redy-select"
                style={{ fontSize: 18, fontWeight: 700, padding: '8px 10px', background: 'var(--redy-bg-warm)' }}
                value={selectedTask?.id ?? ''}
                onChange={(e) => onSelectTask(e.target.value)}
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              {selectedTask?.description && (
                <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--redy-ink-secondary)' }}>
                  {selectedTask.description}
                </p>
              )}
            </div>

            {/* Auto-calculated time summary box */}
            <div className="redy-summary-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div className="redy-micro-label">TIEMPO TOTAL EN ESTA TAREA</div>
                  <div style={{ fontSize: 36, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    {formatHoursMinutes(taskStats.minutes)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{taskStats.count} pomodoros</div>
                  <div style={{ fontSize: 11, color: 'rgba(11,11,11,0.72)' }}>Media {avgMin}m / sesión</div>
                </div>
              </div>

              <button
                type="button"
                className="redy-btn-black"
                style={{ width: '100%' }}
                onClick={() => selectedTask && onStartTaskPomodoro(selectedTask.id)}
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                  <path d="M3 2L10 6L3 10V2Z" fill="#FFFFFF" />
                </svg>
                <span>Iniciar pomodoro en esta tarea</span>
              </button>

              {selectedTask && selectedTask.status !== 'done' && (
                <button
                  type="button"
                  className="redy-btn-surface"
                  style={{ width: '100%', justifyContent: 'center', padding: '10px 14px' }}
                  onClick={() => onMarkTaskDone(selectedTask.id)}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M2 6.3L4.7 9L10 3.2" stroke="#0B0B0B" strokeWidth="1.8" strokeLinecap="square" />
                  </svg>
                  <span>Pasar a listas</span>
                </button>
              )}
            </div>

            {/* Session History */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>
                Historial de pomodoros ({taskSessions.length})
              </span>
              <button
                type="button"
                style={{ fontSize: 12, fontWeight: 700, color: 'var(--redy-work-text)' }}
                onClick={() => setAddingManual((v) => !v)}
              >
                {addingManual ? 'Cancelar' : '+ Añadir manual'}
              </button>
            </div>

            {addingManual && selectedTask && (
              <div className="redy-manual-form">
                <span style={{ fontSize: 12 }}>Minutos:</span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={manualMins}
                  onChange={(e) => setManualMins(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="redy-btn-black"
                  style={{ padding: '7px 12px', fontSize: 11, marginLeft: 'auto' }}
                  onClick={() => {
                    if (manualMins > 0) {
                      onAddManualSession(selectedTask.id, manualMins);
                      setAddingManual(false);
                    }
                  }}
                >
                  Guardar sesión
                </button>
              </div>
            )}

            <div className="redy-session-list">
              {taskSessions.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--redy-ink-muted)', padding: '14px 0' }}>
                  Aún no hay sesiones registradas en esta tarea. Pulsa «Iniciar pomodoro» o añade una sesión manual.
                </div>
              ) : (
                taskSessions.map((s) => (
                  <div key={s.id} className="redy-session-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--redy-work)' }} />
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700 }}>
                          {formatRelativeDay(s.endedAt)} · {formatTimeRange(s.startedAt, s.endedAt)}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--redy-ink-secondary)' }}>
                          {s.manual ? 'Registro manual' : `Bloque ${s.presetLabel ?? 'Trabajo'}`}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          background: '#FFFFFF',
                          padding: '4px 9px',
                          fontSize: 11,
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {s.durationMinutes} min
                      </span>
                      <button
                        type="button"
                        style={{ color: 'var(--redy-ink-muted)', fontSize: 14 }}
                        title="Eliminar sesión"
                        onClick={() => onDeleteSession(s.id)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--redy-ink-muted)' }}>
            Crea tu primera tarea en el tablero para ver su detalle y sesiones aquí.
          </div>
        )}
      </aside>
    </div>
  );
};
