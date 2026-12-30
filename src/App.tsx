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
import {
  getNotificationPermission,
  requestNotificationPermission,
  sendSystemNotification,
  type NotifPermission,
} from './utils/notifications';
import {
  fetchStoreFromGist,
  loadSyncConfig,
  pushStoreToGist,
  saveSyncConfig,
  smartSyncWithGitHub,
  type GitHubSyncConfig,
} from './utils/gistSync';
import { PomodoroPanel } from './components/PomodoroPanel';
import { KanbanBoard } from './components/KanbanBoard';
import { TaskModal } from './components/TaskModal';
import { ModesAndDetailView } from './components/ModesAndDetailView';
import { StatsView } from './components/StatsView';
import { GitHubSyncModal } from './components/GitHubSyncModal';

const LEGACY_STORAGE_KEY = 'redy_productivity_store_v1';
const STORAGE_KEY = 'redy_productivity_store_v2';
const TIMER_STORAGE_KEY = 'redy_timer_state_v1';

interface PersistedTimerState {
  mode: PomodoroMode;
  totalSeconds: number;
  secondsLeft: number;
  isRunning: boolean;
  endTimeMs: number | null;
  sessionStartAt: string | null;
  cycleCount: number;
  pendingPlusFive: boolean;
}

function getDurationForMode(mode: PomodoroMode, settings: PomodoroSettings): number {
  if (mode === 'work') return settings.workMinutes * 60;
  if (mode === 'shortBreak') return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

function writeTimerStorage(state: PersistedTimerState): void {
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function loadInitialStore(): RedyStore {
  try {
    if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RedyStore;
      if (parsed && Array.isArray(parsed.tasks) && parsed.settings) {
        return {
          ...parsed,
          settings: {
            ...parsed.settings,
            notificationsEnabled: parsed.settings.notificationsEnabled ?? true,
          },
        };
      }
    }
  } catch {
    // fallback to clean empty store
  }
  return createEmptyStore();
}

function loadInitialTimerState(settings: PomodoroSettings): PersistedTimerState {
  const fallbackDur = getDurationForMode('work', settings);
  const fallback: PersistedTimerState = {
    mode: 'work',
    totalSeconds: fallbackDur,
    secondsLeft: fallbackDur,
    isRunning: false,
    endTimeMs: null,
    sessionStartAt: null,
    cycleCount: 0,
    pendingPlusFive: false,
  };
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    if (!parsed || !parsed.mode || typeof parsed.totalSeconds !== 'number') return fallback;

    const validMode: PomodoroMode =
      parsed.mode === 'work' || parsed.mode === 'shortBreak' || parsed.mode === 'longBreak'
        ? parsed.mode
        : 'work';

    const safeTotal = Math.max(60, Math.round(parsed.totalSeconds));

    if (parsed.isRunning && typeof parsed.endTimeMs === 'number') {
      const remaining = Math.ceil((parsed.endTimeMs - Date.now()) / 1000);
      return {
        mode: validMode,
        totalSeconds: safeTotal,
        secondsLeft: Math.max(0, remaining),
        isRunning: true,
        endTimeMs: parsed.endTimeMs,
        sessionStartAt: parsed.sessionStartAt ?? null,
        cycleCount: typeof parsed.cycleCount === 'number' ? parsed.cycleCount : 0,
        pendingPlusFive: Boolean(parsed.pendingPlusFive),
      };
    }

    const savedLeft =
      typeof parsed.secondsLeft === 'number' ? Math.max(1, Math.round(parsed.secondsLeft)) : safeTotal;
    return {
      mode: validMode,
      totalSeconds: safeTotal,
      secondsLeft: Math.min(safeTotal, savedLeft),
      isRunning: false,
      endTimeMs: null,
      sessionStartAt: parsed.sessionStartAt ?? null,
      cycleCount: typeof parsed.cycleCount === 'number' ? parsed.cycleCount : 0,
      pendingPlusFive: Boolean(parsed.pendingPlusFive),
    };
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const [store, setStore] = useState<RedyStore>(loadInitialStore);
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  // Notification permission state
  const [notifPermission, setNotifPermission] = useState<NotifPermission>(getNotificationPermission);

  // GitHub Gist Sync state
  const [syncConfig, setSyncConfig] = useState<GitHubSyncConfig | null>(loadSyncConfig);
  const [syncModalOpen, setSyncModalOpen] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const skipNextAutoPushRef = useRef<boolean>(true);
  const syncConfigRef = useRef(syncConfig);
  const storeRef = useRef(store);

  useEffect(() => {
    syncConfigRef.current = syncConfig;
  }, [syncConfig]);
  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  // Helper to mutate store AND stamp updatedAt synchronously
  const updateStore = useCallback((updater: (prev: RedyStore) => RedyStore) => {
    setStore((prev) => {
      const next = { ...updater(prev), updatedAt: new Date().toISOString() };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      storeRef.current = next;
      return next;
    });
  }, []);

  // === SINGLE ATOMIC TIMER STATE (synchronously persisted to localStorage!) ===
  const [timer, setTimer] = useState<PersistedTimerState>(() => loadInitialTimerState(store.settings));
  const timerRef = useRef<PersistedTimerState>(timer);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  const commitTimer = useCallback(
    (updater: PersistedTimerState | ((prev: PersistedTimerState) => PersistedTimerState)) => {
      setTimer((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        timerRef.current = next;
        writeTimerStorage(next);
        return next;
      });
    },
    []
  );

  // Flush exact timer snapshot on pagehide / beforeunload as an extra safeguard
  useEffect(() => {
    const flush = () => writeTimerStorage(timerRef.current);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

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
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist store to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota errors
    }
  }, [store]);

  // === GITHUB GIST AUTO-SYNC ===
  const pullIfRemoteNewer = useCallback(
    async (silent = true) => {
      const cfg = syncConfigRef.current;
      if (!cfg?.token) return;
      setIsSyncing(true);
      try {
        const res = await smartSyncWithGitHub(cfg, storeRef.current);
        saveSyncConfig(res.config);
        setSyncConfig(res.config);
        setSyncError(null);
        if (res.action === 'pulled') {
          skipNextAutoPushRef.current = true;
          setStore(res.store);
          // Only update timer default duration if timer is stopped AND untouched
          const cur = timerRef.current;
          if (!cur.isRunning && cur.secondsLeft === cur.totalSeconds) {
            const dur = getDurationForMode(cur.mode, res.store.settings);
            commitTimer({ ...cur, totalSeconds: dur, secondsLeft: dur });
          }
          showToast('Datos sincronizados desde GitHub ✓');
        } else if (!silent) {
          showToast(
            res.action === 'created' ? 'Gist privado creado y sincronizado ✓' : 'Sincronizado con GitHub ✓'
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al sincronizar con GitHub';
        setSyncError(msg);
        if (!silent) showToast(msg);
      } finally {
        setIsSyncing(false);
      }
    },
    [commitTimer, showToast]
  );

  useEffect(() => {
    if (syncConfigRef.current?.token) {
      pullIfRemoteNewer(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && syncConfigRef.current?.token) {
        pullIfRemoteNewer(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [pullIfRemoteNewer]);

  useEffect(() => {
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const cfg = syncConfigRef.current;
    if (!cfg?.token || !cfg.gistId) return;

    const id = window.setTimeout(async () => {
      setIsSyncing(true);
      try {
        const { syncedAt } = await pushStoreToGist(cfg.token, cfg.gistId, storeRef.current, cfg.passphrase);
        const updatedCfg = { ...cfg, lastSyncedAt: syncedAt };
        saveSyncConfig(updatedCfg);
        setSyncConfig(updatedCfg);
        setSyncError(null);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Error de sincronización');
      } finally {
        setIsSyncing(false);
      }
    }, 2000);

    return () => window.clearTimeout(id);
  }, [store]);

  // Update document title with live timer
  useEffect(() => {
    const label =
      timer.mode === 'work' ? 'Foco' : timer.mode === 'shortBreak' ? 'Descanso' : 'Descanso largo';
    document.title = timer.isRunning
      ? `${formatClock(timer.secondsLeft)} · ${label} — Redy`
      : 'Redy — Tareas & Pomodoros';
  }, [timer.isRunning, timer.secondsLeft, timer.mode]);

  const activeTask = store.tasks.find((t) => t.id === store.activeTaskId) ?? null;
  const activeProject = activeTask ? store.projects.find((p) => p.id === activeTask.projectId) ?? null : null;

  const ensureNotificationPermission = useCallback(async () => {
    if (!storeRef.current.settings.notificationsEnabled) return;
    if (getNotificationPermission() === 'default') {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
    }
  }, []);

  const logCompletedSession = useCallback(
    (finishedMode: PomodoroMode, minutesLogged: number, startedAtHint: string | null) => {
      if (minutesLogged <= 0) return;
      const endedAt = new Date().toISOString();
      const startedAt = startedAtHint ?? new Date(Date.now() - minutesLogged * 60000).toISOString();

      updateStore((prev) => {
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
    [updateStore]
  );

  const advancePhase = useCallback(
    (completedMode: PomodoroMode, logMinutes: number, fromNaturalEnd: boolean) => {
      const cfg = storeRef.current.settings;
      const curTimer = timerRef.current;
      const currentTask = storeRef.current.tasks.find((t) => t.id === storeRef.current.activeTaskId);

      if (logMinutes > 0) logCompletedSession(completedMode, logMinutes, curTimer.sessionStartAt);
      if (cfg.soundEnabled) playChime(completedMode, 3);

      const shouldAutoStart = cfg.autoStartBreaks;

      if (completedMode === 'work') {
        const nextCycle = curTimer.cycleCount + 1;
        const nextMode: PomodoroMode =
          nextCycle % cfg.longBreakInterval === 0 ? 'longBreak' : 'shortBreak';
        const nextDur = getDurationForMode(nextMode, cfg);
        const nowIso = new Date().toISOString();

        commitTimer({
          mode: nextMode,
          totalSeconds: nextDur,
          secondsLeft: nextDur,
          isRunning: shouldAutoStart,
          endTimeMs: shouldAutoStart ? Date.now() + nextDur * 1000 : null,
          sessionStartAt: shouldAutoStart ? nowIso : null,
          cycleCount: nextCycle,
          pendingPlusFive: false,
        });

        const nextLabel =
          nextMode === 'longBreak'
            ? `descanso largo (${cfg.longBreakMinutes} min)`
            : `descanso corto (${cfg.shortBreakMinutes} min)`;

        if (fromNaturalEnd && cfg.notificationsEnabled) {
          const taskPart = currentTask ? ` en «${currentTask.title}»` : '';
          sendSystemNotification(
            '¡Pomodoro terminado!',
            `Has completado ${logMinutes} min${taskPart}. Empieza tu ${nextLabel}.`
          );
        }

        const msgSuffix = logMinutes > 0 ? ` (+${logMinutes}m)` : '';
        showToast(`Bloque completado${msgSuffix} · Empieza ${nextLabel}`);
      } else {
        const nextDur = getDurationForMode('work', cfg);
        const nowIso = new Date().toISOString();

        commitTimer({
          mode: 'work',
          totalSeconds: nextDur,
          secondsLeft: nextDur,
          isRunning: shouldAutoStart,
          endTimeMs: shouldAutoStart ? Date.now() + nextDur * 1000 : null,
          sessionStartAt: shouldAutoStart ? nowIso : null,
          cycleCount: curTimer.cycleCount,
          pendingPlusFive: false,
        });

        if (fromNaturalEnd && cfg.notificationsEnabled) {
          const taskPart = currentTask ? ` con «${currentTask.title}»` : '';
          sendSystemNotification(
            '¡Descanso terminado!',
            `Vuelve al foco${taskPart}: empieza un bloque de ${cfg.workMinutes} min.`
          );
        }

        showToast(
          shouldAutoStart
            ? fromNaturalEnd
              ? 'Descanso terminado · Nuevo pomodoro en marcha'
              : 'Nuevo pomodoro en marcha'
            : 'Descanso terminado · Listo para enfocar'
        );
      }
    },
    [commitTimer, logCompletedSession, showToast]
  );

  // Drift-free timestamp countdown loop
  useEffect(() => {
    if (!timer.isRunning || !timer.endTimeMs) return;

    const tick = () => {
      const cur = timerRef.current;
      if (!cur.isRunning || !cur.endTimeMs) return;
      const remaining = Math.ceil((cur.endTimeMs - Date.now()) / 1000);
      if (remaining <= 0) {
        const actualMinutes = Math.max(1, Math.round(cur.totalSeconds / 60));
        const cfg = storeRef.current.settings;
        if (cur.mode === 'work' && cfg.offerPlusFive) {
          commitTimer({
            ...cur,
            secondsLeft: 0,
            isRunning: false,
            endTimeMs: null,
            pendingPlusFive: true,
          });
          if (cfg.soundEnabled) playChime('work', 3);
          if (cfg.notificationsEnabled) {
            sendSystemNotification('¡Pomodoro terminado!', '¿Quieres añadir +5 min extra o pasar al descanso?');
          }
        } else {
          advancePhase(cur.mode, actualMinutes, true);
        }
      } else if (remaining !== cur.secondsLeft) {
        commitTimer({ ...cur, secondsLeft: remaining });
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [timer.isRunning, timer.endTimeMs, advancePhase, commitTimer]);

  const handleSwitchMode = (nextMode: PomodoroMode) => {
    const dur = getDurationForMode(nextMode, store.settings);
    commitTimer((prev) => ({
      ...prev,
      mode: nextMode,
      totalSeconds: dur,
      secondsLeft: dur,
      isRunning: false,
      endTimeMs: null,
      sessionStartAt: null,
      pendingPlusFive: false,
    }));
  };

  const handleToggleRun = () => {
    ensureNotificationPermission();
    commitTimer((prev) => {
      if (prev.isRunning) {
        const remaining = prev.endTimeMs
          ? Math.max(1, Math.ceil((prev.endTimeMs - Date.now()) / 1000))
          : prev.secondsLeft;
        return {
          ...prev,
          secondsLeft: remaining,
          isRunning: false,
          endTimeMs: null,
          pendingPlusFive: false,
        };
      }
      const startLeft = Math.max(1, prev.secondsLeft);
      return {
        ...prev,
        secondsLeft: startLeft,
        isRunning: true,
        endTimeMs: Date.now() + startLeft * 1000,
        sessionStartAt: prev.sessionStartAt ?? new Date().toISOString(),
        pendingPlusFive: false,
      };
    });
  };

  const handleReset = () => {
    commitTimer((prev) => {
      const dur = getDurationForMode(prev.mode, store.settings);
      return {
        ...prev,
        totalSeconds: dur,
        secondsLeft: dur,
        isRunning: false,
        endTimeMs: null,
        sessionStartAt: null,
        pendingPlusFive: false,
      };
    });
  };

  const handleSkip = () => {
    const cur = timerRef.current;
    const elapsedSec = cur.totalSeconds - cur.secondsLeft;
    const elapsedMins = elapsedSec >= 60 ? Math.round(elapsedSec / 60) : 0;
    advancePhase(cur.mode, elapsedMins, false);
  };

  const handleNudgeMinutes = (deltaMin: number) => {
    const deltaSec = deltaMin * 60;
    commitTimer((prev) => {
      const baseLeft =
        prev.isRunning && prev.endTimeMs
          ? Math.max(1, Math.ceil((prev.endTimeMs - Date.now()) / 1000))
          : prev.secondsLeft;
      const nextLeft = Math.max(60, baseLeft + deltaSec);
      const nextTotal = Math.max(nextLeft, prev.totalSeconds + deltaSec);
      return {
        ...prev,
        secondsLeft: nextLeft,
        totalSeconds: nextTotal,
        endTimeMs: prev.isRunning ? Date.now() + nextLeft * 1000 : null,
      };
    });
  };

  const handleUpdateSettings = (patch: Partial<PomodoroSettings>) => {
    const nextSettings = { ...store.settings, ...patch };
    updateStore((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    commitTimer((prev) => {
      if (prev.isRunning) return prev;
      const dur = getDurationForMode(prev.mode, nextSettings);
      return { ...prev, totalSeconds: dur, secondsLeft: dur, endTimeMs: null };
    });
    setNotifPermission(getNotificationPermission());
  };

  const handleApplyPreset = (workMin: number, shortMin: number, longMin: number) => {
    updateStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        workMinutes: workMin,
        shortBreakMinutes: shortMin,
        longBreakMinutes: longMin,
      },
    }));
    commitTimer((prev) => {
      const nextDur = (prev.mode === 'work' ? workMin : prev.mode === 'shortBreak' ? shortMin : longMin) * 60;
      return {
        ...prev,
        totalSeconds: nextDur,
        secondsLeft: nextDur,
        isRunning: false,
        endTimeMs: null,
        sessionStartAt: null,
        pendingPlusFive: false,
      };
    });
    showToast(`Preset aplicado: ${workMin}/${shortMin} min`);
  };

  // Task operations
  const handleSelectTask = (taskId: string) => {
    updateStore((prev) => ({ ...prev, activeTaskId: taskId }));
  };

  const handleStartTaskPomodoro = (taskId: string) => {
    ensureNotificationPermission();
    updateStore((prev) => ({
      ...prev,
      activeTaskId: taskId,
      tasks: prev.tasks.map((t) => (t.id === taskId && t.status === 'todo' ? { ...t, status: 'inProgress' } : t)),
    }));
    const dur = store.settings.workMinutes * 60;
    commitTimer((prev) => ({
      ...prev,
      mode: 'work',
      totalSeconds: dur,
      secondsLeft: dur,
      isRunning: true,
      endTimeMs: Date.now() + dur * 1000,
      sessionStartAt: new Date().toISOString(),
      pendingPlusFive: false,
    }));
    setActiveTab('board');
    const t = store.tasks.find((item) => item.id === taskId);
    if (t) showToast(`Foco iniciado: ${t.title}`);
  };

  const handleMoveTask = (taskId: string, newStatus: TaskStatus) => {
    updateStore((prev) => ({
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

    updateStore((prev) => ({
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
    updateStore((prev) => {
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
    showToast('Tarea guardada');
  };

  const handleDeleteTask = (taskId: string) => {
    updateStore((prev) => {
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
    updateStore((prev) => ({ ...prev, projects: [...prev.projects, proj] }));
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
    updateStore((prev) => ({ ...prev, sessions: [...prev.sessions, session] }));
    showToast(`+${minutes} min añadidos a la tarea`);
  };

  const handleDeleteSession = (sessionId: string) => {
    updateStore((prev) => ({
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
      updateStore(() => parsed);
      const dur = getDurationForMode(timer.mode, parsed.settings);
      commitTimer((prev) => ({
        ...prev,
        totalSeconds: dur,
        secondsLeft: dur,
        isRunning: false,
        endTimeMs: null,
        sessionStartAt: null,
        pendingPlusFive: false,
      }));
      showToast(`Copia importada (${parsed.tasks.length} tareas)`);
    } catch {
      showToast('Error al leer el archivo JSON');
    }
  };

  // GitHub Sync Modal handlers
  const handleConnectAndSync = async (token: string, passphrase: string) => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const candidate: GitHubSyncConfig = {
        token,
        gistId: syncConfig?.token === token ? syncConfig.gistId : null,
        passphrase,
        lastSyncedAt: null,
      };
      const res = await smartSyncWithGitHub(candidate, storeRef.current);
      saveSyncConfig(res.config);
      setSyncConfig(res.config);
      if (res.action === 'pulled') {
        skipNextAutoPushRef.current = true;
        setStore(res.store);
        const cur = timerRef.current;
        if (!cur.isRunning && cur.secondsLeft === cur.totalSeconds) {
          const dur = getDurationForMode(cur.mode, res.store.settings);
          commitTimer({ ...cur, totalSeconds: dur, secondsLeft: dur });
        }
        showToast(`Conectado · ${res.store.tasks.length} tareas descargadas de GitHub ✓`);
      } else {
        showToast(
          res.action === 'created'
            ? 'Gist privado creado en tu GitHub y sincronizado ✓'
            : 'Conectado y subido a tu Gist privado ✓'
        );
      }
      setSyncModalOpen(false);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'No se pudo conectar con GitHub.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleForcePush = async () => {
    if (!syncConfig?.token) return;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const stamped: RedyStore = { ...storeRef.current, updatedAt: new Date().toISOString() };
      const { gistId, syncedAt } = await pushStoreToGist(
        syncConfig.token,
        syncConfig.gistId,
        stamped,
        syncConfig.passphrase
      );
      const nextCfg = { ...syncConfig, gistId, lastSyncedAt: syncedAt };
      saveSyncConfig(nextCfg);
      setSyncConfig(nextCfg);
      showToast('Datos de este PC subidos a GitHub ✓');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Error al subir datos.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleForcePull = async () => {
    if (!syncConfig?.token || !syncConfig.gistId) return;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const { store: remoteStore } = await fetchStoreFromGist(
        syncConfig.token,
        syncConfig.gistId,
        syncConfig.passphrase
      );
      skipNextAutoPushRef.current = true;
      setStore(remoteStore);
      const cur = timerRef.current;
      if (!cur.isRunning && cur.secondsLeft === cur.totalSeconds) {
        const dur = getDurationForMode(cur.mode, remoteStore.settings);
        commitTimer({ ...cur, totalSeconds: dur, secondsLeft: dur });
      }
      const nextCfg = { ...syncConfig, lastSyncedAt: new Date().toISOString() };
      saveSyncConfig(nextCfg);
      setSyncConfig(nextCfg);
      showToast('Datos descargados desde GitHub ✓');
      setSyncModalOpen(false);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Error al descargar datos.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectGitHub = () => {
    saveSyncConfig(null);
    setSyncConfig(null);
    setSyncError(null);
    showToast('GitHub Sync desconectado (tus datos siguen en local)');
  };

  const isGitHubConnected = Boolean(syncConfig?.token && syncConfig?.gistId);

  const logoColor =
    activeTab === 'stats'
      ? 'var(--redy-long)'
      : activeTab === 'modes'
      ? 'var(--redy-short)'
      : timer.mode === 'work'
      ? 'var(--redy-work)'
      : timer.mode === 'shortBreak'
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
          <button
            type="button"
            className="redy-local-badge"
            onClick={() => setSyncModalOpen(true)}
            title="Configurar o sincronizar con GitHub Gist privado"
          >
            <span>
              {isSyncing
                ? 'Sincronizando...'
                : isGitHubConnected
                ? 'GitHub Sync'
                : 'Local · Conectar GitHub'}
            </span>
            <span
              className="redy-local-check"
              style={{
                background: isGitHubConnected ? 'var(--redy-short)' : 'var(--redy-ink)',
                color: isGitHubConnected ? 'var(--redy-ink)' : '#FFFFFF',
              }}
            >
              <svg width="9" height="9" viewBox="0 0 12 12" fill="none">
                <path
                  d="M2 6.3L4.7 9L10 3.2"
                  stroke={isGitHubConnected ? '#0B0B0B' : '#FFFFFF'}
                  strokeWidth="2"
                  strokeLinecap="square"
                />
              </svg>
            </span>
          </button>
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
          {notifPermission === 'default' && (
            <button
              type="button"
              className="redy-btn-surface"
              style={{ background: 'var(--redy-work-soft)', color: 'var(--redy-ink)' }}
              onClick={async () => {
                const perm = await requestNotificationPermission();
                setNotifPermission(perm);
                if (perm === 'granted') {
                  handleUpdateSettings({ notificationsEnabled: true });
                  sendSystemNotification(
                    'Avisos activados en Redy',
                    'Te notificaremos cuando acabe cada pomodoro o descanso.'
                  );
                  showToast('Notificaciones activadas ✓');
                }
              }}
            >
              <span>Activar avisos</span>
            </button>
          )}
          <button
            type="button"
            className="redy-btn-surface"
            onClick={() => {
              downloadJsonBackup(store);
              updateStore((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }));
              showToast('Copia de seguridad (.json) descargada');
            }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path
                d="M7 2.2V9M7 9L4.4 6.4M7 9L9.6 6.4M2.5 11.4H11.5"
                stroke="#0B0B0B"
                strokeWidth="1.4"
                strokeLinecap="square"
              />
            </svg>
            <span>Exportar copia</span>
          </button>
        </div>
      </header>

      {/* ACTIVE VIEW */}
      {activeTab === 'board' && (
        <main className="redy-board-layout">
          <PomodoroPanel
            mode={timer.mode}
            secondsLeft={timer.secondsLeft}
            totalSeconds={timer.totalSeconds}
            isRunning={timer.isRunning}
            cycleCount={timer.cycleCount}
            pendingPlusFive={timer.pendingPlusFive}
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
              const extraSec = 5 * 60;
              commitTimer((prev) => ({
                ...prev,
                secondsLeft: extraSec,
                totalSeconds: prev.totalSeconds + extraSec,
                isRunning: true,
                endTimeMs: Date.now() + extraSec * 1000,
                pendingPlusFive: false,
              }));
            }}
            onDismissPlusFive={() => {
              advancePhase('work', Math.max(1, Math.round(timerRef.current.totalSeconds / 60)), true);
            }}
          />

          <KanbanBoard
            tasks={store.tasks}
            projects={store.projects}
            sessions={store.sessions}
            activeTaskId={store.activeTaskId}
            isTimerRunning={timer.isRunning && timer.mode === 'work'}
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
              ensureNotificationPermission();
              const dur = getDurationForMode(m, store.settings);
              commitTimer((prev) => ({
                ...prev,
                mode: m,
                totalSeconds: dur,
                secondsLeft: dur,
                isRunning: true,
                endTimeMs: Date.now() + dur * 1000,
                sessionStartAt: new Date().toISOString(),
                pendingPlusFive: false,
              }));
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
            isGitHubConnected={isGitHubConnected}
            onOpenGitHubSync={() => setSyncModalOpen(true)}
            onImportBackup={handleImportBackup}
            onBackupExported={() => {
              updateStore((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }));
              showToast('Copia de seguridad (.json) descargada');
            }}
            onResetToSeed={() => {
              updateStore(() => createSeedStore());
              showToast('Datos de ejemplo restaurados');
            }}
            onClearAllData={() => {
              const empty = createEmptyStore();
              updateStore(() => empty);
              const dur = getDurationForMode('work', empty.settings);
              commitTimer({
                mode: 'work',
                totalSeconds: dur,
                secondsLeft: dur,
                isRunning: false,
                endTimeMs: null,
                sessionStartAt: null,
                cycleCount: 0,
                pendingPlusFive: false,
              });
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
            updateStore((prev) => ({
              ...prev,
              customTypes: prev.customTypes.includes(newType) ? prev.customTypes : [...prev.customTypes, newType],
            }))
          }
          onCreateProject={handleCreateProject}
          onStartFocus={handleStartTaskPomodoro}
        />
      )}

      {/* GITHUB GIST SYNC MODAL */}
      {syncModalOpen && (
        <GitHubSyncModal
          config={syncConfig}
          isSyncing={isSyncing}
          error={syncError}
          onClose={() => setSyncModalOpen(false)}
          onConnectAndSync={handleConnectAndSync}
          onSyncNow={() => pullIfRemoteNewer(false)}
          onForcePush={handleForcePush}
          onForcePull={handleForcePull}
          onDisconnect={handleDisconnectGitHub}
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
