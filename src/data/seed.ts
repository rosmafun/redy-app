import type { PomodoroSession, Project, RedyStore, Task } from '../types';

export const DEFAULT_TYPES = ['Diseño', 'Desarrollo', 'Reunión', 'Entrega', 'Revisión', 'Otro'];

function isoOffset(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function addMins(iso: string, mins: number): string {
  return new Date(new Date(iso).getTime() + mins * 60000).toISOString();
}

export function createSeedStore(): RedyStore {
  const projects: Project[] = [
    { id: 'proj_redy', name: 'Redy App', kind: 'project', colorKey: 'blue' },
    { id: 'proj_client', name: 'Cliente Web', kind: 'client', colorKey: 'green' },
    { id: 'proj_personal', name: 'Personal', kind: 'project', colorKey: 'pink' },
    { id: 'proj_portfolio', name: 'Portfolio', kind: 'project', colorKey: 'black' },
  ];

  const tasks: Task[] = [
    {
      id: 'task_1',
      title: 'Modo descanso con sonido ambiente y aviso suave',
      description: 'Añadir campana suave al cambiar de bloque para no cortar la concentración.',
      status: 'todo',
      type: 'Diseño',
      projectId: 'proj_redy',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [
        { id: 'td_1a', text: 'Probar volumen de campana en navegador', done: true },
        { id: 'td_1b', text: 'Diferenciar tono de foco y descanso', done: false },
      ],
      createdAt: isoOffset(4, 10, 0),
    },
    {
      id: 'task_2',
      title: 'Revisar wireframes de onboarding y textos iniciales',
      description: 'Ajustar microcopy y pantallas de bienvenida para el cliente.',
      status: 'todo',
      type: 'Revisión',
      projectId: 'proj_client',
      links: [{ id: 'lk_2a', label: 'Figma · Wireframes', url: 'https://www.figma.com' }],
      dueDate: '',
      dueTime: '',
      todos: [],
      createdAt: isoOffset(3, 11, 30),
    },
    {
      id: 'task_3',
      title: 'Diseñar sistema de tokens y paleta bento',
      description: 'Definir paleta bento con degradados hacia blanco para Trabajo, Descanso corto y Descanso largo, más componentes base de tarjeta.',
      status: 'inProgress',
      type: 'Diseño',
      projectId: 'proj_redy',
      linkedTaskId: 'task_4',
      links: [
        { id: 'lk_3a', label: 'Figma · Redy UI', url: 'https://www.figma.com' },
        { id: 'lk_3b', label: 'Drive · Referencias', url: 'https://drive.google.com' },
      ],
      dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      dueTime: '18:00',
      todos: [
        { id: 'td_3a', text: 'Unificar paleta azul #5B9DF4, verde y rosa', done: true },
        { id: 'td_3b', text: 'Revisar contraste de textos sobre degradados', done: true },
        { id: 'td_3c', text: 'Exportar guía final a la app local', done: false },
      ],
      createdAt: isoOffset(5, 9, 15),
    },
    {
      id: 'task_4',
      title: 'Conectar temporizador a localStorage sin perder datos',
      description: 'Guardar cada sesión completada automáticamente en el navegador con copia JSON.',
      status: 'inProgress',
      type: 'Desarrollo',
      projectId: 'proj_redy',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [
        { id: 'td_4a', text: 'Persistir historial de pomodoros', done: true },
        { id: 'td_4b', text: 'Botón de exportar CSV con horas', done: false },
      ],
      createdAt: isoOffset(4, 15, 0),
    },
    {
      id: 'task_5',
      title: 'Organizar facturas y gastos del trimestre',
      description: 'Subir recibos recurrentes y revisar herramientas que ya no pago.',
      status: 'inProgress',
      type: 'Otro',
      projectId: 'proj_personal',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [],
      createdAt: isoOffset(2, 16, 0),
    },
    {
      id: 'task_6',
      title: 'Landing estudio creativo y entrega responsive',
      description: 'Maquetación completa desktop y móvil entregada al cliente.',
      status: 'done',
      type: 'Entrega',
      projectId: 'proj_client',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [],
      createdAt: isoOffset(8, 9, 0),
    },
    {
      id: 'task_7',
      title: 'Definir formato de respaldo JSON exportable',
      description: 'Estructura limpia para tareas, proyectos y sesiones de pomodoro.',
      status: 'done',
      type: 'Desarrollo',
      projectId: 'proj_redy',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [],
      createdAt: isoOffset(7, 12, 0),
    },
    {
      id: 'task_8',
      title: 'Propuesta de tarifas y plantilla de presupuesto',
      description: 'Tabla comparativa de servicios y estimación en horas reales.',
      status: 'done',
      type: 'Diseño',
      projectId: 'proj_personal',
      links: [],
      dueDate: '',
      dueTime: '',
      todos: [],
      createdAt: isoOffset(6, 10, 30),
    },
  ];

  // Build authentic sessions across today and the past 11 days (12-day active streak!)
  const sessions: PomodoroSession[] = [];
  let sid = 1;
  const pushSession = (
    daysAgo: number,
    hour: number,
    minute: number,
    mode: PomodoroSession['mode'],
    dur: number,
    taskId: string | null,
    projectId: string | null,
    presetLabel = 'Clásico'
  ) => {
    const start = isoOffset(daysAgo, hour, minute);
    sessions.push({
      id: `sess_${sid++}`,
      taskId,
      projectId,
      mode,
      durationMinutes: dur,
      startedAt: start,
      endedAt: addMins(start, dur),
      presetLabel,
    });
  };

  // Today: 2 clean cycles + 1 extra work block = 9 work blocks (3h 45m), 7 short breaks, 2 long breaks
  const todayPlan: Array<[number, number, PomodoroSession['mode'], number, string | null, string | null]> = [
    [9, 0, 'work', 25, 'task_3', 'proj_redy'],
    [9, 25, 'shortBreak', 5, null, null],
    [9, 30, 'work', 25, 'task_3', 'proj_redy'],
    [9, 55, 'shortBreak', 5, null, null],
    [10, 0, 'work', 25, 'task_3', 'proj_redy'],
    [10, 25, 'shortBreak', 5, null, null],
    [10, 30, 'work', 25, 'task_4', 'proj_redy'],
    [10, 55, 'longBreak', 15, null, null],
    [11, 15, 'work', 25, 'task_4', 'proj_redy'],
    [11, 40, 'shortBreak', 5, null, null],
    [11, 45, 'work', 25, 'task_1', 'proj_redy'],
    [12, 10, 'shortBreak', 5, null, null],
    [12, 15, 'work', 25, 'task_2', 'proj_client'],
    [12, 40, 'shortBreak', 5, null, null],
    [12, 45, 'work', 25, 'task_5', 'proj_personal'],
    [13, 10, 'longBreak', 15, null, null],
    [13, 30, 'work', 25, 'task_3', 'proj_redy'],
    [13, 55, 'shortBreak', 5, null, null],
  ];
  for (const [h, m, mode, dur, tid, pid] of todayPlan) {
    pushSession(0, h, m, mode, dur, tid, pid);
  }

  // Yesterday: Deep work + classic blocks
  pushSession(1, 10, 0, 'work', 50, 'task_3', 'proj_redy', 'Deep Work');
  pushSession(1, 11, 10, 'work', 25, 'task_4', 'proj_redy');
  pushSession(1, 11, 45, 'work', 25, 'task_4', 'proj_redy');
  pushSession(1, 12, 20, 'work', 25, 'task_1', 'proj_redy');
  pushSession(1, 16, 0, 'work', 50, 'task_2', 'proj_client', 'Deep Work');
  pushSession(1, 17, 10, 'work', 50, 'task_6', 'proj_client', 'Deep Work');

  // Past 2..11 days so weekly bars & streak calendar look rich & real
  const pastSchedule: Array<[number, Array<[number, string, string]>]> = [
    [2, [[50, 'task_6', 'proj_client'], [50, 'task_6', 'proj_client'], [50, 'task_8', 'proj_personal'], [50, 'task_8', 'proj_personal'], [25, 'task_7', 'proj_redy']]],
    [3, [[50, 'task_6', 'proj_client'], [50, 'task_6', 'proj_client'], [25, 'task_7', 'proj_redy'], [25, 'task_7', 'proj_redy'], [50, 'task_8', 'proj_personal']]],
    [4, [[25, 'task_6', 'proj_client'], [25, 'task_6', 'proj_client'], [25, 'task_8', 'proj_personal']]], // light day!
    [5, [[50, 'task_6', 'proj_client'], [50, 'task_8', 'proj_personal'], [50, 'task_3', 'proj_redy'], [50, 'task_4', 'proj_redy']]],
    [6, [[50, 'task_6', 'proj_client'], [50, 'task_6', 'proj_client'], [50, 'task_3', 'proj_redy']]],
    [7, [[25, 'task_7', 'proj_redy'], [25, 'task_8', 'proj_personal']]], // light day!
    [8, [[50, 'task_6', 'proj_client'], [50, 'task_6', 'proj_client'], [50, 'task_7', 'proj_redy'], [25, 'task_8', 'proj_personal']]],
    [9, [[50, 'task_6', 'proj_client'], [50, 'task_8', 'proj_personal'], [50, 'task_4', 'proj_redy']]],
    [10, [[50, 'task_6', 'proj_client'], [50, 'task_3', 'proj_redy'], [50, 'task_7', 'proj_redy']]],
    [11, [[25, 'task_6', 'proj_client'], [25, 'task_8', 'proj_personal']]], // light day!
  ];

  for (const [daysAgo, blocks] of pastSchedule) {
    let hr = 10;
    for (const [dur, tid, pid] of blocks) {
      pushSession(daysAgo, hr, 0, 'work', dur, tid, pid, dur >= 50 ? 'Deep Work' : 'Clásico');
      hr += 1;
    }
  }

  return {
    version: 1,
    tasks,
    projects,
    customTypes: [],
    sessions,
    settings: {
      workMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      autoStartBreaks: true,
      soundEnabled: true,
      notificationsEnabled: true,
      offerPlusFive: false,
      dailyGoalMinutes: 240, // 4h/día default goal (matches streak light vs goal-met clearly!)
    },
    updatedAt: new Date().toISOString(),
    activeTaskId: 'task_3',
    lastBackupAt: isoOffset(2, 18, 0),
  };
}

export function createEmptyStore(): RedyStore {
  return {
    version: 1,
    tasks: [],
    projects: [
      { id: 'proj_redy', name: 'General', kind: 'project', colorKey: 'blue' },
      { id: 'proj_client', name: 'Clientes', kind: 'client', colorKey: 'green' },
      { id: 'proj_personal', name: 'Personal', kind: 'project', colorKey: 'pink' },
    ],
    customTypes: [],
    sessions: [],
    settings: {
      workMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      autoStartBreaks: true,
      soundEnabled: true,
      notificationsEnabled: true,
      offerPlusFive: false,
      dailyGoalMinutes: 240,
    },
    updatedAt: new Date(0).toISOString(),
    activeTaskId: null,
    lastBackupAt: null,
  };
}
