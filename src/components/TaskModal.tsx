import React, { useState } from 'react';
import type { PomodoroSession, Project, ProjectColorKey, Task, TaskLink, TaskStatus, TodoItem } from '../types';
import { DEFAULT_TYPES } from '../data/seed';
import { PROJECT_COLORS, formatHoursMinutes, getTaskWorkStats, makeId } from '../utils/time';

interface TaskModalProps {
  task: Task | null; // null = creating new task
  initialStatus?: TaskStatus;
  allTasks: Task[];
  projects: Project[];
  customTypes: string[];
  sessions: PomodoroSession[];
  onClose: () => void;
  onSave: (task: Task) => void;
  onDelete: (taskId: string) => void;
  onAddCustomType: (newType: string) => void;
  onCreateProject: (name: string, kind: 'project' | 'client', colorKey: ProjectColorKey) => Project;
  onStartFocus: (taskId: string) => void;
}

const STATUS_OPTIONS: Array<{ id: TaskStatus; label: string }> = [
  { id: 'todo', label: 'Por hacer' },
  { id: 'inProgress', label: 'En progreso' },
  { id: 'review', label: 'En revisión' },
  { id: 'done', label: 'Listas' },
];

export const TaskModal: React.FC<TaskModalProps> = ({
  task,
  initialStatus = 'todo',
  allTasks,
  projects,
  customTypes,
  sessions,
  onClose,
  onSave,
  onDelete,
  onAddCustomType,
  onCreateProject,
  onStartFocus,
}) => {
  const isEditing = Boolean(task);

  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? initialStatus);
  const [type, setType] = useState(task?.type ?? 'Diseño');
  const [projectId, setProjectId] = useState(task?.projectId ?? projects[0]?.id ?? '');
  const [linkedTaskId, setLinkedTaskId] = useState<string>(task?.linkedTaskId ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [dueTime, setDueTime] = useState(task?.dueTime ?? '');
  const [links, setLinks] = useState<TaskLink[]>(task?.links ?? []);
  const [todos, setTodos] = useState<TodoItem[]>(task?.todos ?? []);

  // Sub-UI state
  const [linkInput, setLinkInput] = useState('');
  const [todoInput, setTodoInput] = useState('');
  const [reorderMode, setReorderMode] = useState(false);
  const [linkTab, setLinkTab] = useState<'project' | 'client' | 'task'>('project');
  const [addingType, setAddingType] = useState(false);
  const [customTypeDraft, setCustomTypeDraft] = useState('');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjColor, setNewProjColor] = useState<ProjectColorKey>('blue');

  const allTypeOptions = [...DEFAULT_TYPES, ...customTypes.filter((c) => !DEFAULT_TYPES.includes(c))];
  const taskStats = task ? getTaskWorkStats(task.id, sessions) : { minutes: 0, count: 0 };

  const visibleFolders = projects.filter((p) =>
    linkTab === 'client' ? p.kind === 'client' : linkTab === 'project' ? p.kind === 'project' || showAllProjects : true
  );
  const folderList = visibleFolders.length > 0 ? visibleFolders : projects;
  const shownFolders = showAllProjects ? folderList : folderList.slice(0, 4);

  const linkableTasks = allTasks.filter((t) => t.id !== task?.id);

  const handleAddLink = () => {
    const raw = linkInput.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let label = raw.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 32);
    if (normalized.includes('figma.com')) label = 'Figma · Enlace';
    else if (normalized.includes('drive.google.com')) label = 'Drive · Archivo';
    else if (normalized.includes('notion.')) label = 'Notion · Documento';
    setLinks((prev) => [...prev, { id: makeId('lk'), label, url: normalized }]);
    setLinkInput('');
  };

  const handleAddTodo = () => {
    const text = todoInput.trim();
    if (!text) return;
    setTodos((prev) => [...prev, { id: makeId('td'), text, done: false }]);
    setTodoInput('');
  };

  const moveTodo = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= todos.length) return;
    const copy = [...todos];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setTodos(copy);
  };

  const handleSubmit = (overrideStatus?: TaskStatus) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const saved: Task = {
      id: task?.id ?? makeId('task'),
      title: cleanTitle,
      description: description.trim(),
      status: overrideStatus ?? status,
      type,
      projectId: projectId || projects[0]?.id || '',
      linkedTaskId: linkedTaskId || null,
      links,
      dueDate,
      dueTime,
      todos,
      createdAt: task?.createdAt ?? new Date().toISOString(),
    };
    onSave(saved);
  };

  const doneCount = todos.filter((t) => t.done).length;

  return (
    <div
      className="redy-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="redy-modal" role="dialog" aria-modal="true" aria-label={isEditing ? 'Editar tarea' : 'Crear tarea'}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 6, height: 26, background: 'var(--redy-work)' }} />
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
              {isEditing ? 'Editar tarea' : 'Crear tarea'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{ width: 34, height: 34, background: 'var(--redy-bg-canvas)', display: 'grid', placeItems: 'center' }}
            title="Cerrar"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M3 3L11 11M11 3L3 11" stroke="#0B0B0B" strokeWidth="1.6" strokeLinecap="square" />
            </svg>
          </button>
        </div>

        {/* 2 Columns */}
        <div className="redy-modal-cols">
          {/* LEFT COLUMN */}
          <div className="redy-field-col">
            <div className="redy-field-group">
              <label className="redy-field-label" htmlFor="redy-task-name">Nombre</label>
              <input
                id="redy-task-name"
                className="redy-input"
                style={{ fontWeight: 700, fontSize: 14 }}
                placeholder="Ej. hacer imágenes VOCC RMB/VLG"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="redy-field-group">
              <label className="redy-field-label" htmlFor="redy-task-desc">Descripción (opcional)</label>
              <textarea
                id="redy-task-desc"
                className="redy-textarea"
                placeholder="Notas, medidas, contexto o entregables..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="redy-field-group">
              <span className="redy-field-label">Enlaces</span>
              <div style={{ display: 'flex', background: 'var(--redy-bg-canvas)', padding: 6, gap: 6, alignItems: 'center' }}>
                <input
                  className="redy-input"
                  style={{ padding: '6px 8px', background: 'transparent' }}
                  placeholder="Pega un enlace (Drive, Figma...)"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddLink();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  style={{ width: 30, height: 30, background: 'var(--redy-ink)', color: '#fff', display: 'grid', placeItems: 'center', flexShrink: 0 }}
                  title="Añadir enlace"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M6 2V10M2 6H10" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="square" />
                  </svg>
                </button>
              </div>
              {links.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  {links.map((lk, idx) => {
                    const bg = idx % 2 === 0 ? 'var(--redy-long-soft)' : 'var(--redy-short-soft)';
                    const dot = idx % 2 === 0 ? 'var(--redy-long)' : 'var(--redy-short)';
                    return (
                      <span
                        key={lk.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: bg,
                          padding: '5px 10px',
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: 999, background: dot }} />
                        <a
                          href={lk.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: 'var(--redy-ink)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          {lk.label}
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                            <path d="M3.5 8.5L8.5 3.5M4.5 3.5H8.5V7.5" stroke="#0B0B0B" strokeWidth="1.5" strokeLinecap="square" />
                          </svg>
                        </a>
                        <button
                          type="button"
                          onClick={() => setLinks((prev) => prev.filter((item) => item.id !== lk.id))}
                          style={{ fontSize: 12, padding: '0 2px', color: 'var(--redy-ink-muted)' }}
                          title="Quitar enlace"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="redy-field-group">
              <span className="redy-field-label">Estado</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {STATUS_OPTIONS.map((st) => {
                  const active = status === st.id;
                  const activeBg =
                    st.id === 'inProgress'
                      ? 'var(--redy-work)'
                      : st.id === 'done'
                      ? 'var(--redy-short)'
                      : st.id === 'review'
                      ? 'var(--redy-long)'
                      : 'var(--redy-ink)';
                  const activeColor = st.id === 'todo' ? '#FFFFFF' : 'var(--redy-ink)';
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatus(st.id)}
                      style={{
                        padding: '8px 14px',
                        fontSize: 12,
                        fontWeight: active ? 700 : 400,
                        background: active ? activeBg : 'var(--redy-bg-canvas)',
                        color: active ? activeColor : 'var(--redy-ink)',
                      }}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="redy-field-group">
              <span className="redy-field-label">Tipo</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {allTypeOptions.map((tp) => {
                  const active = type === tp;
                  return (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setType(tp)}
                      style={{
                        padding: '7px 12px',
                        fontSize: 12,
                        fontWeight: active ? 700 : 400,
                        background: active ? 'var(--redy-ink)' : 'var(--redy-bg-canvas)',
                        color: active ? '#FFFFFF' : 'var(--redy-ink-secondary)',
                      }}
                    >
                      {tp}
                    </button>
                  );
                })}
                {!addingType ? (
                  <button
                    type="button"
                    onClick={() => setAddingType(true)}
                    style={{
                      padding: '6px 12px',
                      fontSize: 11,
                      background: 'var(--redy-bg-warm)',
                      border: '1px dashed #BDBFB9',
                      color: 'var(--redy-ink-secondary)',
                    }}
                  >
                    + Personalizar tipo
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="redy-input"
                      style={{ width: 130, padding: '6px 8px', fontSize: 12 }}
                      placeholder="Nuevo tipo..."
                      value={customTypeDraft}
                      onChange={(e) => setCustomTypeDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customTypeDraft.trim()) {
                          e.preventDefault();
                          onAddCustomType(customTypeDraft.trim());
                          setType(customTypeDraft.trim());
                          setCustomTypeDraft('');
                          setAddingType(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="redy-btn-black"
                      style={{ padding: '6px 10px', fontSize: 11 }}
                      onClick={() => {
                        if (customTypeDraft.trim()) {
                          onAddCustomType(customTypeDraft.trim());
                          setType(customTypeDraft.trim());
                        }
                        setCustomTypeDraft('');
                        setAddingType(false);
                      }}
                    >
                      OK
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="redy-field-group">
              <span className="redy-field-label">Fecha límite</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 124px', gap: 10 }}>
                <input
                  type="date"
                  className="redy-input"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
                <input
                  type="time"
                  className="redy-input"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN */}
          <div className="redy-field-col">
            {/* Vincular a: Proyecto | Cliente | Otra tarea */}
            <div className="redy-field-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="redy-field-label">Vincular a</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(
                    [
                      ['project', 'Proyecto'],
                      ['client', 'Cliente'],
                      ['task', 'Otra tarea'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setLinkTab(id)}
                      style={{
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: linkTab === id ? 700 : 400,
                        background: linkTab === id ? 'var(--redy-ink)' : 'var(--redy-bg-canvas)',
                        color: linkTab === id ? '#FFFFFF' : 'var(--redy-ink-secondary)',
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="redy-folder-tray">
                <div className="redy-folder-grid">
                  {shownFolders.map((fl) => {
                    const pal = PROJECT_COLORS[fl.colorKey];
                    const selected = projectId === fl.id;
                    const count = allTasks.filter((t) => t.projectId === fl.id).length;
                    return (
                      <button
                        key={fl.id}
                        type="button"
                        className={`redy-folder-card ${selected ? 'is-selected' : ''}`}
                        style={{ background: pal.main, color: pal.textOnMain }}
                        onClick={() => setProjectId(fl.id)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ width: 42, height: 10, background: pal.dark }} />
                          {selected && (
                            <span
                              style={{
                                width: 18,
                                height: 18,
                                background: '#0B0B0B',
                                display: 'grid',
                                placeItems: 'center',
                              }}
                            >
                              <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                                <path d="M2 6.3L4.7 9L10 3.2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="square" />
                              </svg>
                            </span>
                          )}
                        </div>
                        <div style={{ padding: '0 10px' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {fl.name}
                          </div>
                          <div style={{ fontSize: 10, opacity: 0.75 }}>{count} tareas</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {creatingProject ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      className="redy-input"
                      style={{ flex: 1, background: '#fff', padding: '7px 10px', fontSize: 12 }}
                      placeholder="Nombre del proyecto..."
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 4 }}>
                      {(['blue', 'pink', 'green', 'black'] as ProjectColorKey[]).map((ck) => (
                        <button
                          key={ck}
                          type="button"
                          onClick={() => setNewProjColor(ck)}
                          style={{
                            width: 22,
                            height: 22,
                            background: PROJECT_COLORS[ck].main,
                            outline: newProjColor === ck ? '2px solid #0B0B0B' : 'none',
                            outlineOffset: 1,
                          }}
                          title={ck}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      className="redy-btn-black"
                      style={{ padding: '7px 12px', fontSize: 11 }}
                      onClick={() => {
                        if (newProjName.trim()) {
                          const created = onCreateProject(
                            newProjName.trim(),
                            linkTab === 'client' ? 'client' : 'project',
                            newProjColor
                          );
                          setProjectId(created.id);
                          setNewProjName('');
                          setCreatingProject(false);
                        }
                      }}
                    >
                      Añadir
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    {projects.length > 4 && (
                      <button
                        type="button"
                        className="redy-btn-surface"
                        style={{ padding: '7px 12px', fontSize: 11 }}
                        onClick={() => setShowAllProjects((v) => !v)}
                      >
                        {showAllProjects ? 'Ver menos' : 'Ver todos los proyectos'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="redy-btn-black"
                      style={{ padding: '7px 12px', fontSize: 11 }}
                      onClick={() => setCreatingProject(true)}
                    >
                      Crear nuevo proyecto
                    </button>
                  </div>
                )}
              </div>

              {/* Explicit "Tarea vinculada" selector */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  background: 'var(--redy-bg-warm)',
                  padding: '8px 12px',
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--redy-ink-muted)', whiteSpace: 'nowrap' }}>
                  Tarea vinculada:
                </span>
                <select
                  className="redy-select"
                  style={{ padding: '4px 8px', background: 'transparent', fontWeight: 700, fontSize: 12 }}
                  value={linkedTaskId}
                  onChange={(e) => setLinkedTaskId(e.target.value)}
                >
                  <option value="">Ninguna</option>
                  {linkableTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Por hacer (To-do list with Reordenar) */}
            <div className="redy-field-group" style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="redy-field-label">Por hacer</span>
                  <span style={{ background: 'var(--redy-short-soft)', padding: '2px 6px', fontSize: 10, fontWeight: 700 }}>
                    {doneCount} / {todos.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReorderMode((r) => !r)}
                  style={{
                    fontSize: 11,
                    fontWeight: reorderMode ? 700 : 400,
                    color: reorderMode ? 'var(--redy-ink)' : 'var(--redy-ink-muted)',
                  }}
                >
                  ↑↓ {reorderMode ? 'Listo reordenar' : 'Reordenar'}
                </button>
              </div>

              <div className="redy-todo-box">
                {todos.map((td, idx) => (
                  <div key={td.id} className="redy-todo-row">
                    <button
                      type="button"
                      className={`redy-checkbox ${td.done ? 'is-checked' : ''}`}
                      onClick={() =>
                        setTodos((prev) =>
                          prev.map((item) => (item.id === td.id ? { ...item, done: !item.done } : item))
                        )
                      }
                    >
                      {td.done && (
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6.3L4.7 9L10 3.2" stroke="#0B0B0B" strokeWidth="1.8" strokeLinecap="square" />
                        </svg>
                      )}
                    </button>
                    <span
                      style={{
                        flex: 1,
                        fontSize: 13,
                        color: td.done ? 'var(--redy-ink-muted)' : 'var(--redy-ink)',
                        textDecoration: td.done ? 'line-through' : 'none',
                      }}
                    >
                      {td.text}
                    </span>

                    {reorderMode ? (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          style={{ background: '#fff', padding: '2px 6px', fontSize: 11 }}
                          onClick={() => moveTodo(idx, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          style={{ background: '#fff', padding: '2px 6px', fontSize: 11 }}
                          onClick={() => moveTodo(idx, 1)}
                        >
                          ↓
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        style={{ color: 'var(--redy-ink-muted)', fontSize: 14, padding: '0 4px' }}
                        onClick={() => setTodos((prev) => prev.filter((item) => item.id !== td.id))}
                        title="Eliminar elemento"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}

                <div className="redy-todo-row">
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      border: '1.2px dashed #9A9D98',
                      flexShrink: 0,
                    }}
                  />
                  <input
                    className="redy-input"
                    style={{ padding: '4px 6px', background: 'transparent', fontSize: 13 }}
                    placeholder="Añadir elemento y pulsar Enter..."
                    value={todoInput}
                    onChange={(e) => setTodoInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTodo();
                      }
                    }}
                  />
                  {todoInput.trim() && (
                    <button
                      type="button"
                      className="redy-btn-black"
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      onClick={handleAddTodo}
                    >
                      Añadir
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Connected Pomodoro Strip */}
            {isEditing && task && (
              <div
                style={{
                  background: 'var(--redy-grad-work)',
                  padding: '14px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div className="redy-micro-label">TIEMPO EN ESTA TAREA</div>
                  <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                    {formatHoursMinutes(taskStats.minutes)} · {taskStats.count} pomodoros
                  </div>
                </div>
                <button
                  type="button"
                  className="redy-btn-black"
                  style={{ padding: '9px 14px', fontSize: 12 }}
                  onClick={() => {
                    onStartFocus(task.id);
                    onClose();
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                    <path d="M3 2L10 6L3 10V2Z" fill="#FFFFFF" />
                  </svg>
                  <span>Iniciar foco</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, flexWrap: 'wrap', gap: 10 }}>
          <div>
            {isEditing && task && (
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                style={{
                  padding: '10px 14px',
                  background: 'var(--redy-long-soft)',
                  color: 'var(--redy-long-text)',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                Eliminar tarea
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="redy-btn-subtle" onClick={onClose}>
              Cancelar
            </button>
            {status !== 'done' && (
              <button
                type="button"
                className="redy-btn-green"
                onClick={() => handleSubmit('done')}
                disabled={!title.trim()}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6.3L4.7 9L10 3.2" stroke="#0B0B0B" strokeWidth="1.8" strokeLinecap="square" />
                </svg>
                <span>Pasar a listas</span>
              </button>
            )}
            <button
              type="button"
              className="redy-btn-black"
              style={{ padding: '10px 24px' }}
              onClick={() => handleSubmit()}
              disabled={!title.trim()}
            >
              Guardar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
