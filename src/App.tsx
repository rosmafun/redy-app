import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveTab,
  PomodoroMode,
  PomodoroSession,
  PomodoroSettings,
  Project,
  ProjectColorKey,
  RedyStore,
  Task,
  TaskStatus,
} from './types';
import { createEmptyStore, createSeedStore } from './data/seed';
import { downloadJsonBackup, formatClock, makeId } from './utils/time';
import { playChime } from './utils/sound';
import { PomodoroPanel } from './components/PomodoroPanel';
import { KanbanBoard } from './components/KanbanBoard';
import { TaskModal } from './components/TaskModal';
import { ModesAndDetailView } from './components/ModesAndDetailView';
import { StatsView } from './components/StatsView';

const LEGACY_STORAGE_KEY = 'redy_productivity_store_v1';
const STORAGE_KEY = 'redy_productivity_store_v2';

function loadInitialStore(): RedyStore {
  try {
    // Clean up legacy sample seed store so the user starts fresh from zero
    if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RedyStore;
      if (parsed && Array.isArray(parsed.tasks) && parsed.settings) {
        return parsed;
      }
    }
  } catch {
    // fallback to clean empty store
  }
  return createEmptyStore();
}

function getDurationForMode(mode: PomodoroMode, settings: PomodoroSettings): number {
  if (mode === 'work') return settings.workMinutes * 60;
  if (mode === 'shortBreak') return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

export const App: React.FC = () => {
  const [store, setStore] = useState<RedyStore>(loadInitialStore);
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  // Timer state
  const [mode, setMode] = useState<PomodoroMode>('work');
  const [totalSeconds, setTotalSeconds] = useState<number>(() =>
    getDurationForMode('work', loadInitialStore().settings)
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    getDurationForMode('work', loadInitialStore().settings)
  );
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [cycleCount, setCycleCount] = useState<number>(0);
  const [pendingPlusFive, setPendingPlusFive] = useState<boolean>(false);

  const sessionStartRef = useRef<string | null>(null);
  const endTimeRef = useRef<number | null>(null);

  // Keep latest values accessible inside the drift-free timer tick without resetting intervals
  const modeRef = useRef(mode);
  const totalSecondsRef = useRef(totalSeconds);
  const cycleCountRef = useRef(cycleCount);
  const settingsRef = useRef(store.settings);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    totalSecondsRef.current = totalSeconds;
  }, [totalSeconds]);
  useEffect(() => {
    cycleCountRef.current = cycleCount;
  }, [cycleCount]);
  useEffect(() => {
    settingsRef.current = store.settings;
  }, [store.settings]);

  // Modal state
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [createInitialStatus, setCreateInitialStatus] = useState<TaskStatus>('todo');

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist to localStorage automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota errors
    }
  }, [store]);

  // Update document title with live timer
  useEffect(() => {
    const label = mode === 'work' ? 'Foco' : mode === 'shortBreak' ? 'Descanso' : 'Descanso largo';
    document.title = isRunning ? `${formatClock(secondsLeft)} · ${label} — Redy` : 'Redy — Tareas & Pomodoros';
  }, [isRunning, secondsLeft, mode]);

  const activeTask = store.tasks.find((t) => t.id === store.activeTaskId) ?? null;
  const activeProject = activeTask ? store.projects.find((p) => p.id === activeTask.projectId) ?? null : null;

  const logCompletedSession = useCallback(
    (finishedMode: PomodoroMode, minutesLogged: number) => {
      if (minutesLogged <= 0) return;
      const endedAt = new Date().toISOString();
      const startedAt =
        sessionStartRef.current ?? new Date(Date.now() - minutesLogged * 60000).toISOString();
      sessionStartRef.current = null;

      setStore((prev) => {
        const linkedTask = prev.tasks.find((t) => t.id === prev.activeTaskId) ?? null;
        const newSession: PomodoroSession = {
          id: makeId('sess'),
          taskId: finishedMode === 'work' ? linkedTask?.id ?? null : null,
          projectId: finishedMode === 'work' ? linkedTask?.projectId ?? null : null,
          mode: finishedMode,
          durationMinutes: minutesLogged,
          startedAt,
          endedAt,
          presetLabel: minutesLogged >= 45 ? 'Deep Work' : 'Clásico',
        };
        return {
          ...prev,
          sessions: [...prev.sessions, newSession],
        };
      });
    },
    []
  );

  const advancePhase = useCallback(
    (completedMode: PomodoroMode, logMinutes: number, fromNaturalEnd: boolean) => {
      const cfg = settingsRef.current;
      if (logMinutes > 0) logCompletedSession(completedMode, logMinutes);
      if (cfg.soundEnabled) playChime(completedMode, 3);

      const shouldAutoStart = cfg.autoStartBreaks;

      if (completedMode === 'work') {
        const nextCycle = cycleCountRef.current + 1;
        cycleCountRef.current = nextCycle;
        setCycleCount(nextCycle);
        const nextMode: PomodoroMode =
          nextCycle % cfg.longBreakInterval === 0 ? 'longBreak' : 'shortBreak';
        const nextDur = getDurationForMode(nextMode, cfg);
        modeRef.current = nextMode;
        totalSecondsRef.current = nextDur;
        setMode(nextMode);
        setTotalSeconds(nextDur);
        setSecondsLeft(nextDur);

        if (shouldAutoStart) {
          sessionStartRef.current = new Date().toISOString();
          endTimeRef.current = Date.now() + nextDur * 1000;
          setIsRunning(true);
        } else {
          endTimeRef.current = null;
          setIsRunning(false);
        }

        const msgSuffix = logMinutes > 0 ? ` (+${logMinutes}m)` : '';
        showToast(
          nextMode === 'longBreak'
            ? `Bloque completado${msgSuffix} · Empieza descanso largo`
            : `Bloque completado${msgSuffix} · Empieza descanso corto`
        );
      } else {
        const nextDur = getDurationForMode('work', cfg);
        modeRef.current = 'work';
        totalSecondsRef.current = nextDur;
        setMode('work');
        setTotalSeconds(nextDur);
        setSecondsLeft(nextDur);

        if (shouldAutoStart) {
          sessionStartRef.current = new Date().toISOString();
          endTimeRef.current = Date.now() + nextDur * 1000;
          setIsRunning(true);
          showToast(fromNaturalEnd ? 'Descanso terminado · Nuevo pomodoro en marcha' : 'Nuevo pomodoro en marcha');
        } else {
          endTimeRef.current = null;
          setIsRunning(false);
          showToast('Descanso terminado · Listo para enfocar');
        }
      }
    },
    [logCompletedSession, showToast]
  );

  // Drift-free timestamp countdown (continues seamlessly across work <-> breaks and background tabs!)
  useEffect(() => {
    if (!isRunning) {
      endTimeRef.current = null;
      return;
    }

    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }

    const id = window.setInterval(() => {
      if (!endTimeRef.current) return;
      const remaining = Math.ceil((endTimeRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        const finishedMode = modeRef.current;
        const actualMinutes = Math.max(1, Math.round(totalSecondsRef.current / 60));
        const cfg = settingsRef.current;

        if (finishedMode === 'work' && cfg.offerPlusFive) {
          endTimeRef.current = null;
          setSecondsLeft(0);
          setIsRunning(false);
          if (cfg.soundEnabled) playChime('work', 3);
          setPendingPlusFive(true);
        } else {
          advancePhase(finishedMode, actualMinutes, true);
        }
      } else {
        setSecondsLeft(remaining);
      }
    }, 250);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, advancePhase]);

  const handleSwitchMode = (nextMode: PomodoroMode) => {
    setIsRunning(false);
    setPendingPlusFive(false);
    sessionStartRef.current = null;
    endTimeRef.current = null;
    const dur = getDurationForMode(nextMode, store.settings);
    setMode(nextMode);
    setTotalSeconds(dur);
    setSecondsLeft(dur);
  };

  const handleToggleRun = () => {
    setPendingPlusFive(false);
    setIsRunning((prev) => {
      const next = !prev;
      if (next) {
        if (!sessionStartRef.current) {
          sessionStartRef.current = new Date().toISOString();
        }
        endTimeRef.current = Date.now() + secondsLeft * 1000;
      } else {
        endTimeRef.current = null;
      }
      return next;
    });
  };

  const handleReset = () => {
    setIsRunning(false);
    setPendingPlusFive(false);
    sessionStartRef.current = null;
    endTimeRef.current = null;
    const dur = getDurationForMode(mode, store.settings);
    setTotalSeconds(dur);
    setSecondsLeft(dur);
  };

  const handleSkip = () => {
    setPendingPlusFive(false);
    const elapsedSec = totalSeconds - secondsLeft;
    const elapsedMins = elapsedSec >= 60 ? Math.round(elapsedSec / 60) : 0;
    advancePhase(mode, elapsedMins, false);
  };

  const handleNudgeMinutes = (deltaMin: number) => {
    const deltaSec = deltaMin * 60;
    const nextLeft = Math.max(60, secondsLeft + deltaSec);
    const nextTotal = Math.max(nextLeft, totalSeconds + deltaSec);
    setSecondsLeft(nextLeft);
    setTotalSeconds(nextTotal);
    if (isRunning) {
      endTimeRef.current = Date.now() + nextLeft * 1000;
    }
  };

  const handleUpdateSettings = (patch: Partial<PomodoroSettings>) => {
    setStore((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      if (!isRunning) {
        const dur = getDurationForMode(mode, nextSettings);
        setTotalSeconds(dur);
        setSecondsLeft(dur);
      }
      return { ...prev, settings: nextSettings };
    });
  };

  const handleApplyPreset = (workMin: number, shortMin: number, longMin: number) => {
    handleUpdateSettings({
      workMinutes: workMin,
      shortBreakMinutes: shortMin,
      longBreakMinutes: longMin,
    });
    setIsRunning(false);
    endTimeRef.current = null;
    const nextDur = (mode === 'work' ? workMin : mode === 'shortBreak' ? shortMin : longMin) * 60;
    setTotalSeconds(nextDur);
    setSecondsLeft(nextDur);
    showToast(`Preset aplicado: ${workMin}/${shortMin} min`);
  };

  // Task operations
  const handleSelectTask = (taskId: string) => {
    setStore((prev) => ({ ...prev, activeTaskId: taskId }));
  };

  const handleStartTaskPomodoro = (taskId: string) => {
    setStore((prev) => ({
      ...prev,
      activeTaskId: taskId,
      tasks: prev.tasks.map((t) => (t.id === taskId && t.status === 'todo' ? { ...t, status: 'inProgress' } : t)),
    }));
    const dur = store.settings.workMinutes * 60;
    setMode('work');
    setTotalSeconds(dur);
    setSecondsLeft(dur);
    setPendingPlusFive(false);
    sessionStartRef.current = new Date().toISOString();
    endTimeRef.current = Date.now() + dur * 1000;
    setIsRunning(true);
    setActiveTab('board');
    const t = store.tasks.find((item) => item.id === taskId);
    if (t) showToast(`Foco iniciado: ${t.title}`);
  };

  const handleMoveTask = (taskId: string, newStatus: TaskStatus) => {
    setStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)),
    }));
    if (newStatus === 'done') showToast('Tarea pasada a Listas ✓');
  };

  const handleMoveAllInProgressToDone = () => {
    const count = store.tasks.filter(
      (t) =>
        (t.status === 'inProgress' || t.status === 'review') &&
        (projectFilter === 'all' || t.projectId === projectFilter)
    ).length;
    if (count === 0) return;

    setStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        const matchesFilter = projectFilter === 'all' || t.projectId === projectFilter;
        if (matchesFilter && (t.status === 'inProgress' || t.status === 'review')) {
          return { ...t, status: 'done' };
        }
        return t;
      }),
    }));
    showToast(`${count} ${count === 1 ? 'tarea pasada' : 'tareas pasadas'} a Listas ✓`);
  };

  const handleSaveTask = (saved: Task) => {
    setStore((prev) => {
      const exists = prev.tasks.some((t) => t.id === saved.id);
      const nextTasks = exists
        ? prev.tasks.map((t) => (t.id === saved.id ? saved : t))
        : [saved, ...prev.tasks];
      return {
        ...prev,
        tasks: nextTasks,
        activeTaskId: prev.activeTaskId ?? saved.id,
      };
    });
    setModalOpen(false);
    setEditingTask(null);
    showToast('Tarea guardada en local');
  };

  const handleDeleteTask = (taskId: string) => {
    setStore((prev) => {
      const remaining = prev.tasks.filter((t) => t.id !== taskId);
      return {
        ...prev,
        tasks: remaining,
        activeTaskId: prev.activeTaskId === taskId ? remaining[0]?.id ?? null : prev.activeTaskId,
      };
    });
    setModalOpen(false);
    setEditingTask(null);
    showToast('Tarea eliminada');
  };

  const handleCreateProject = (name: string, kind: 'project' | 'client', colorKey: ProjectColorKey): Project => {
    const proj: Project = { id: makeId('proj'), name, kind, colorKey };
    setStore((prev) => ({ ...prev, projects: [...prev.projects, proj] }));
    showToast(`Proyecto «${name}» creado`);
    return proj;
  };

  const handleAddManualSession = (taskId: string, minutes: number) => {
    const task = store.tasks.find((t) => t.id === taskId);
    const endedAt = new Date().toISOString();
    const startedAt = new Date(Date.now() - minutes * 60000).toISOString();
    const session: PomodoroSession = {
      id: makeId('sess'),
      taskId,
      projectId: task?.projectId ?? null,
      mode: 'work',
      durationMinutes: minutes,
      startedAt,
      endedAt,
      manual: true,
    };
    setStore((prev) => ({ ...prev, sessions: [...prev.sessions, session] }));
    showToast(`+${minutes} min añadidos a la tarea`);
  };

  const handleDeleteSession = (sessionId: string) => {
    setStore((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
    }));
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as RedyStore;
      if (!parsed || !Array.isArray(parsed.tasks) || !parsed.settings) {
        showToast('El archivo JSON no tiene un formato válido de Redy');
        return;
      }
      setStore(parsed);
      const dur = getDurationForMode(mode, parsed.settings);
      setTotalSeconds(dur);
      setSecondsLeft(dur);
      setIsRunning(false);
      endTimeRef.current = null;
      showToast(`Copia importada (${parsed.tasks.length} tareas)`);
    } catch {
      showToast('Error al leer el archivo JSON');
    }
  };

  const logoColor =
    activeTab === 'stats'
      ? 'var(--redy-long)'
      : activeTab === 'modes'
      ? 'var(--redy-short)'
      : mode === 'work'
      ? 'var(--redy-work)'
      : mode === 'shortBreak'
      ? 'var(--redy-short)'
      : 'var(--redy-long)';

  return (
    <div className="redy-app">
      {/* TOP BAR */}
      <header className="redy-topbar">
        <div className="redy-brand">
          <div className="redy-logo" style={{ background: logoColor }}>
            <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
              <circle cx="15" cy="15" r="7.5" stroke="#FFFFFF" strokeOpacity="0.92" strokeWidth="1.6" />
              <circle cx="19.5" cy="10.5" r="2.2" fill="#FFFFFF" />
            </svg>
          </div>
          <span className="redy-brand-name">Redy</span>
          <span className="redy-local-badge">
            <span>Guardado en local</span>
            <span className="redy-local-check">
              <svg width="9" height="9" viewBox="0 0 12 12" fill="none">
                <path d="M2 6.3L4.7 9L10 3.2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="square" />
              </svg>
            </span>
          </span>
        </div>

        <nav className="redy-nav-capsule" aria-label="Navegación principal">
          <button
            type="button"
            className={`redy-nav-btn ${activeTab === 'board' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('board')}
          >
            Tablero
          </button>
          <button
            type="button"
            className={`redy-nav-btn ${activeTab === 'modes' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('modes')}
          >
            Modos & Ajustes
          </button>
          <button
            type="button"
            className={`redy-nav-btn ${activeTab === 'stats' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('stats')}
          >
            Estadísticas
          </button>
        </nav>

        <div className="redy-top-actions">
          <button
            type="button"
            className="redy-btn-surface"
            onClick={() => {
              downloadJsonBackup(store);
              setStore((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }));
              showToast('Copia de seguridad (.json) descargada');
            }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 2.2V9M7 9L4.4 6.4M7 9L9.6 6.4M2.5 11.4H11.5" stroke="#0B0B0B" strokeWidth="1.4" strokeLinecap="square" />
            </svg>
            <span>Exportar copia</span>
          </button>
        </div>
      </header>

      {/* ACTIVE VIEW */}
      {activeTab === 'board' && (
        <main className="redy-board-layout">
          <PomodoroPanel
            mode={mode}
            secondsLeft={secondsLeft}
            totalSeconds={totalSeconds}
            isRunning={isRunning}
            cycleCount={cycleCount}
            pendingPlusFive={pendingPlusFive}
            settings={store.settings}
            activeTask={activeTask}
            activeProject={activeProject}
            sessions={store.sessions}
            onSwitchMode={handleSwitchMode}
            onToggleRun={handleToggleRun}
            onReset={handleReset}
            onSkip={handleSkip}
            onNudgeMinutes={handleNudgeMinutes}
            onApplyPreset={handleApplyPreset}
            onOpenSettings={() => setActiveTab('modes')}
            onCompleteActiveTask={(id) => handleMoveTask(id, 'done')}
            onAcceptPlusFive={() => {
              setPendingPlusFive(false);
              const extraSec = 5 * 60;
              setSecondsLeft(extraSec);
              setTotalSeconds((prev) => prev + extraSec);
              endTimeRef.current = Date.now() + extraSec * 1000;
              setIsRunning(true);
            }}
            onDismissPlusFive={() => {
              setPendingPlusFive(false);
              advancePhase('work', Math.max(1, Math.round(totalSeconds / 60)), true);
            }}
          />

          <KanbanBoard
            tasks={store.tasks}
            projects={store.projects}
            sessions={store.sessions}
            activeTaskId={store.activeTaskId}
            isTimerRunning={isRunning && mode === 'work'}
            selectedProjectFilter={projectFilter}
            onSelectProjectFilter={setProjectFilter}
            onSelectTask={handleSelectTask}
            onStartTaskPomodoro={handleStartTaskPomodoro}
            onEditTask={(t) => {
              setEditingTask(t);
              setModalOpen(true);
            }}
            onCreateTask={(initialStatus = 'todo') => {
              setEditingTask(null);
              setCreateInitialStatus(initialStatus);
              setModalOpen(true);
            }}
            onMoveTask={handleMoveTask}
            onMoveAllInProgressToDone={handleMoveAllInProgressToDone}
          />
        </main>
      )}

      {activeTab === 'modes' && (
        <main style={{ display: 'flex', flex: 1 }}>
          <ModesAndDetailView
            settings={store.settings}
            activeTask={activeTask}
            tasks={store.tasks}
            projects={store.projects}
            sessions={store.sessions}
            onUpdateSettings={handleUpdateSettings}
            onStartMode={(m) => {
              const dur = getDurationForMode(m, store.settings);
              setMode(m);
              setTotalSeconds(dur);
              setSecondsLeft(dur);
              setPendingPlusFive(false);
              sessionStartRef.current = new Date().toISOString();
              endTimeRef.current = Date.now() + dur * 1000;
              setIsRunning(true);
              setActiveTab('board');
            }}
            onSelectTask={handleSelectTask}
            onEditTask={(t) => {
              setEditingTask(t);
              setModalOpen(true);
            }}
            onStartTaskPomodoro={handleStartTaskPomodoro}
            onMarkTaskDone={(id) => handleMoveTask(id, 'done')}
            onAddManualSession={handleAddManualSession}
            onDeleteSession={handleDeleteSession}
          />
        </main>
      )}

      {activeTab === 'stats' && (
        <main style={{ display: 'flex', flex: 1 }}>
          <StatsView
            store={store}
            tasks={store.tasks}
            projects={store.projects}
            sessions={store.sessions}
            settings={store.settings}
            onImportBackup={handleImportBackup}
            onBackupExported={() => {
              setStore((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }));
              showToast('Copia de seguridad (.json) descargada');
            }}
            onResetToSeed={() => {
              setStore(createSeedStore());
              showToast('Datos de ejemplo restaurados');
            }}
            onClearAllData={() => {
              setStore(createEmptyStore());
              setIsRunning(false);
              endTimeRef.current = null;
              setCycleCount(0);
              showToast('Espacio limpio listo para empezar desde cero');
            }}
          />
        </main>
      )}

      {/* CREATE / EDIT TASK MODAL */}
      {modalOpen && (
        <TaskModal
          task={editingTask}
          initialStatus={createInitialStatus}
          allTasks={store.tasks}
          projects={store.projects}
          customTypes={store.customTypes}
          sessions={store.sessions}
          onClose={() => {
            setModalOpen(false);
            setEditingTask(null);
          }}
          onSave={handleSaveTask}
          onDelete={handleDeleteTask}
          onAddCustomType={(newType) =>
            setStore((prev) => ({
              ...prev,
              customTypes: prev.customTypes.includes(newType) ? prev.customTypes : [...prev.customTypes, newType],
            }))
          }
          onCreateProject={handleCreateProject}
          onStartFocus={handleStartTaskPomodoro}
        />
      )}

      {/* TOAST */}
      {toast && (
        <div className="redy-toast" role="status">
          <span style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--redy-short)' }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export default App;
