import type { PomodoroSession, Project, ProjectColorKey, RedyStore, Task } from '../types';

export const PROJECT_COLORS: Record<
  ProjectColorKey,
  { main: string; soft: string; dark: string; textOnMain: string; textOnSoft: string }
> = {
  blue: {
    main: '#5B9DF4',
    soft: '#E7F1FE',
    dark: '#3E82DE',
    textOnMain: '#0B0B0B',
    textOnSoft: '#266FD6',
  },
  green: {
    main: '#69B368',
    soft: '#EAF6EA',
    dark: '#4F9B4E',
    textOnMain: '#0B0B0B',
    textOnSoft: '#2C752B',
  },
  pink: {
    main: '#E34AA8',
    soft: '#FCEAF5',
    dark: '#C7358E',
    textOnMain: '#0B0B0B',
    textOnSoft: '#B82980',
  },
  black: {
    main: '#0B0B0B',
    soft: '#E4E5E2',
    dark: '#2A2B2A',
    textOnMain: '#FFFFFF',
    textOnSoft: '#0B0B0B',
  },
};

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatHoursMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${pad2(m)}m`;
}

export function formatDecimalHours(totalMinutes: number): string {
  const hrs = totalMinutes / 60;
  return hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1);
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseIsoDateKey(iso: string): string {
  return toDateKey(new Date(iso));
}

export function formatTimeRange(startedAt: string, endedAt: string): string {
  const s = new Date(startedAt);
  const e = new Date(endedAt);
  return `${pad2(s.getHours())}:${pad2(s.getMinutes())} – ${pad2(e.getHours())}:${pad2(e.getMinutes())}`;
}

export function formatRelativeDay(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const dk = toDateKey(d);
  if (dk === toDateKey(today)) return 'Hoy';
  if (dk === toDateKey(yest)) return 'Ayer';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export function formatShortDueDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getTaskWorkStats(taskId: string, sessions: PomodoroSession[]): { minutes: number; count: number } {
  let minutes = 0;
  let count = 0;
  for (const s of sessions) {
    if (s.taskId === taskId && s.mode === 'work') {
      minutes += s.durationMinutes;
      count += 1;
    }
  }
  return { minutes, count };
}

export function computeActiveStreak(sessions: PomodoroSession[]): number {
  const activeDays = new Set<string>();
  for (const s of sessions) {
    if (s.mode === 'work' && s.durationMinutes > 0) {
      activeDays.add(parseIsoDateKey(s.endedAt));
    }
  }
  let streak = 0;
  const cursor = new Date();
  // If no work yet today, allow counting streak up through yesterday
  if (!activeDays.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDays.has(toDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getMondayOfWeek(ref: Date): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function estimateStorageKB(store: RedyStore): string {
  try {
    const bytes = new Blob([JSON.stringify(store)]).size;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  } catch {
    return '12 KB';
  }
}

export function downloadJsonBackup(store: RedyStore): void {
  const payload = JSON.stringify(store, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `redy-respaldo-${toDateKey(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadHoursCsv(tasks: Task[], projects: Project[], sessions: PomodoroSession[]): void {
  const projById = new Map(projects.map((p) => [p.id, p.name]));
  const statusLabels: Record<Task['status'], string> = {
    todo: 'Por hacer',
    inProgress: 'En progreso',
    review: 'En revisión',
    done: 'Listas',
  };

  const header = ['Tarea', 'Proyecto', 'Tipo', 'Estado', 'Pomodoros', 'Minutos totales', 'Horas (decimal)', 'Formato horas', 'Fecha límite'];
  const rows = tasks.map((t) => {
    const st = getTaskWorkStats(t.id, sessions);
    return [
      t.title,
      projById.get(t.projectId) ?? 'Sin proyecto',
      t.type,
      statusLabels[t.status],
      st.count,
      st.minutes,
      (st.minutes / 60).toFixed(2),
      formatHoursMinutes(st.minutes),
      t.dueDate || '',
    ].map(escapeCsv).join(',');
  });

  // Add UTF-8 BOM so Excel opens Spanish accents cleanly
  const csv = '\uFEFF' + [header.map(escapeCsv).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `redy-horas-${toDateKey(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
