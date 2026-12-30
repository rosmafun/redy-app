import React, { useState } from 'react';
import type { PomodoroSession, Project, Task, TaskStatus } from '../types';
import { PROJECT_COLORS, formatHoursMinutes, formatShortDueDate, getTaskWorkStats } from '../utils/time';

interface KanbanBoardProps {
  tasks: Task[];
  projects: Project[];
  sessions: PomodoroSession[];
  activeTaskId: string | null;
  isTimerRunning: boolean;
  selectedProjectFilter: string;
  onSelectProjectFilter: (projectId: string) => void;
  onSelectTask: (taskId: string) => void;
  onStartTaskPomodoro: (taskId: string) => void;
  onEditTask: (task: Task) => void;
  onCreateTask: (initialStatus?: TaskStatus) => void;
  onMoveTask: (taskId: string, newStatus: TaskStatus) => void;
  onMoveAllInProgressToDone: () => void;
}

const COLUMNS: Array<{ id: 'todo' | 'inProgress' | 'done'; title: string }> = [
  { id: 'todo', title: 'Por hacer' },
  { id: 'inProgress', title: 'En progreso' },
  { id: 'done', title: 'Listas' },
];

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  tasks,
  projects,
  sessions,
  activeTaskId,
  isTimerRunning,
  selectedProjectFilter,
  onSelectProjectFilter,
  onSelectTask,
  onStartTaskPomodoro,
  onEditTask,
  onCreateTask,
  onMoveTask,
  onMoveAllInProgressToDone,
}) => {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const projById = new Map(projects.map((p) => [p.id, p]));

  const filteredTasks =
    selectedProjectFilter === 'all'
      ? tasks
      : tasks.filter((t) => t.projectId === selectedProjectFilter);

  const totalBoardMinutes = filteredTasks.reduce(
    (acc, t) => acc + getTaskWorkStats(t.id, sessions).minutes,
    0
  );

  // Map 'review' status tasks into the "En progreso" column with a crisp badge so no task is ever hidden
  const tasksForColumn = (colId: 'todo' | 'inProgress' | 'done') =>
    filteredTasks.filter((t) => {
      if (colId === 'inProgress') return t.status === 'inProgress' || t.status === 'review';
      return t.status === colId;
    });

  const inProgressCount = tasksForColumn('inProgress').length;

  return (
    <section className="redy-kanban-canvas">
      {/* Header: Crear tarea + | Project Filters & Total Hours */}
      <div className="redy-kanban-header">
        <button
          type="button"
          className="redy-create-trigger"
          onClick={() => onCreateTask('todo')}
        >
          <span>Crear tarea</span>
          <span className="redy-create-plus">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 2.5V11.5M2.5 7H11.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="square" />
            </svg>
          </span>
        </button>

        <div className="redy-filter-strip">
          <button
            type="button"
            className={`redy-filter-pill is-all ${selectedProjectFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => onSelectProjectFilter('all')}
          >
            Todos
          </button>

          {projects.map((proj) => {
            const palette = PROJECT_COLORS[proj.colorKey];
            const isActive = selectedProjectFilter === proj.id;
            return (
              <button
                key={proj.id}
                type="button"
                className={`redy-filter-pill ${isActive ? 'is-active' : ''}`}
                onClick={() => onSelectProjectFilter(proj.id)}
              >
                <span className="redy-filter-bar" style={{ background: palette.main }} />
                <span>{proj.name}</span>
              </button>
            );
          })}

          <span className="redy-total-chip" title="Horas acumuladas en las tareas visibles">
            {formatHoursMinutes(totalBoardMinutes)}
          </span>
        </div>
      </div>

      {/* 3 Floating Columns over Dotted Grid */}
      <div className="redy-kanban-grid">
        {COLUMNS.map((col) => {
          const colTasks = tasksForColumn(col.id);
          return (
            <div
              key={col.id}
              className={`redy-kanban-col ${dragOverCol === col.id ? 'is-drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== col.id) setDragOverCol(col.id);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') || draggedTaskId;
                if (id) onMoveTask(id, col.id);
                setDraggedTaskId(null);
                setDragOverCol(null);
              }}
            >
              <div className="redy-col-head">
                <div className="redy-col-title-group">
                  <span className="redy-col-title">{col.title}</span>
                  <span className="redy-col-count">{colTasks.length}</span>
                </div>

                {col.id === 'inProgress' && inProgressCount > 0 && (
                  <button
                    type="button"
                    className="redy-move-done-btn"
                    title="Mover todas las tareas en progreso a Listas"
                    onClick={onMoveAllInProgressToDone}
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <path d="M2 6.3L4.7 9L10 3.2" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="square" />
                    </svg>
                    <span>Pasar a listas</span>
                  </button>
                )}
              </div>

              {colTasks.map((task) => {
                const proj = projById.get(task.projectId);
                const palette = PROJECT_COLORS[proj?.colorKey ?? 'blue'];
                const stats = getTaskWorkStats(task.id, sessions);
                const isSelected = task.id === activeTaskId;
                const doneTodos = task.todos.filter((td) => td.done).length;

                return (
                  <article
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedTaskId(task.id);
                      e.dataTransfer.setData('text/plain', task.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedTaskId(null);
                      setDragOverCol(null);
                    }}
                    onClick={() => onSelectTask(task.id)}
                    onDoubleClick={() => onEditTask(task)}
                    className={`redy-task-card ${isSelected ? 'is-selected' : ''} ${
                      task.status === 'done' ? 'is-done' : ''
                    }`}
                  >
                    <div className="redy-task-card-top">
                      <span
                        className="redy-task-bar"
                        style={{ background: isSelected ? '#0B0B0B' : palette.main }}
                      />
                      <button
                        type="button"
                        className="redy-task-more-btn"
                        title="Editar tarea"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditTask(task);
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                          <circle cx="3.5" cy="8" r="1.2" fill="currentColor" />
                          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
                          <circle cx="12.5" cy="8" r="1.2" fill="currentColor" />
                        </svg>
                      </button>
                    </div>

                    <div className="redy-task-title">{task.title}</div>

                    <div className="redy-task-meta">
                      <span className="redy-time-chip">{formatHoursMinutes(stats.minutes)}</span>
                      <span className="redy-task-proj-label">{proj?.name ?? 'General'}</span>
                      {task.status === 'review' && (
                        <span className="redy-task-due-chip">En revisión</span>
                      )}
                      {task.todos.length > 0 && (
                        <span className="redy-task-due-chip">
                          {doneTodos}/{task.todos.length}
                        </span>
                      )}
                      {task.dueDate && (
                        <span className="redy-task-due-chip">{formatShortDueDate(task.dueDate)}</span>
                      )}
                    </div>

                    <div className="redy-task-footer">
                      <span className="redy-task-pomos">
                        {isSelected && isTimerRunning
                          ? `● En foco · ${stats.count}`
                          : stats.count === 1
                          ? '1 pomodoro'
                          : `${stats.count} pomodoros`}
                      </span>

                      <div className="redy-task-actions">
                        {(task.status === 'inProgress' || task.status === 'review') && (
                          <button
                            type="button"
                            className="redy-card-check-btn"
                            title="Pasar esta tarea a Listas"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveTask(task.id, 'done');
                            }}
                          >
                            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                              <path d="M2 6.3L4.7 9L10 3.2" stroke="#0B0B0B" strokeWidth="1.8" strokeLinecap="square" />
                            </svg>
                          </button>
                        )}
                        <button
                          type="button"
                          className="redy-card-play-btn"
                          title="Iniciar Pomodoro en esta tarea"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartTaskPomodoro(task.id);
                          }}
                        >
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                            <path d="M3.2 2L9.8 6L3.2 10V2Z" fill="#FFFFFF" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {col.id === 'todo' && (
                <button
                  type="button"
                  className="redy-drop-slot"
                  onClick={() => onCreateTask('todo')}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path d="M7 2.5V11.5M2.5 7H11.5" stroke="#8C8980" strokeWidth="1.5" strokeLinecap="square" />
                  </svg>
                  <span>Arrastra o añade tarea aquí</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
