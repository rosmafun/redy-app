export type PomodoroMode = 'work' | 'shortBreak' | 'longBreak';

export type TaskStatus = 'todo' | 'inProgress' | 'review' | 'done';

export type ActiveTab = 'board' | 'modes' | 'stats';

export type ProjectColorKey = 'blue' | 'green' | 'pink' | 'black';

export interface Project {
  id: string;
  name: string;
  kind: 'project' | 'client';
  colorKey: ProjectColorKey;
}

export interface TaskLink {
  id: string;
  label: string;
  url: string;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  type: string;
  projectId: string;
  linkedTaskId?: string | null;
  links: TaskLink[];
  dueDate: string; // YYYY-MM-DD or ''
  dueTime: string; // HH:mm or ''
  todos: TodoItem[];
  createdAt: string;
}

export interface PomodoroSession {
  id: string;
  taskId: string | null;
  projectId: string | null;
  mode: PomodoroMode;
  durationMinutes: number;
  startedAt: string; // ISO string
  endedAt: string;   // ISO string
  presetLabel?: string;
  manual?: boolean;
}

export interface PomodoroSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreaks: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  offerPlusFive: boolean;
  dailyGoalMinutes: number;
}

export interface RedyStore {
  version: number;
  updatedAt?: string;
  tasks: Task[];
  projects: Project[];
  customTypes: string[];
  sessions: PomodoroSession[];
  settings: PomodoroSettings;
  activeTaskId: string | null;
  lastBackupAt: string | null;
}
