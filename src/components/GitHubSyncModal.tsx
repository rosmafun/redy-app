import React, { useState } from 'react';
import type { GitHubSyncConfig } from '../utils/gistSync';
import { formatRelativeDay } from '../utils/time';

interface GitHubSyncModalProps {
  config: GitHubSyncConfig | null;
  isSyncing: boolean;
  error: string | null;
  onClose: () => void;
  onConnectAndSync: (token: string, passphrase: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onForcePush: () => Promise<void>;
  onForcePull: () => Promise<void>;
  onDisconnect: () => void;
}

const CREATE_TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=gist&description=Redy+Sync';

export const GitHubSyncModal: React.FC<GitHubSyncModalProps> = ({
  config,
  isSyncing,
  error,
  onClose,
  onConnectAndSync,
  onSyncNow,
  onForcePush,
  onForcePull,
  onDisconnect,
}) => {
  const [token, setToken] = useState(config?.token ?? '');
  const [passphrase, setPassphrase] = useState(config?.passphrase ?? '');
  const [showToken, setShowToken] = useState(false);

  const isConnected = Boolean(config?.token && config?.gistId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    await onConnectAndSync(token.trim(), passphrase);
  };

  return (
    <div
      className="redy-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="redy-modal" style={{ maxWidth: 620 }} role="dialog" aria-modal="true" aria-label="Sincronización privada con GitHub">
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 6, height: 26, background: isConnected ? 'var(--redy-short)' : 'var(--redy-work)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Sincronizar con GitHub Gist</h2>
              <div style={{ fontSize: 12, color: 'var(--redy-ink-secondary)', marginTop: 2 }}>
                Mismo tablero y horas en todos tus ordenadores · 0 €/mes · 100 % privado
              </div>
            </div>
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

        {/* Status Banner */}
        {isConnected && config && (
          <div
            style={{
              background: 'var(--redy-grad-short)',
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div className="redy-micro-label">CONECTADO A TU GIST PRIVADO</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                {config.passphrase ? 'Cifrado AES-256 activado · ' : ''}
                Última sincronización:{' '}
                {config.lastSyncedAt ? formatRelativeDay(config.lastSyncedAt) : 'Reciente'}
              </div>
            </div>
            <button
              type="button"
              className="redy-btn-black"
              style={{ padding: '8px 14px', fontSize: 12 }}
              disabled={isSyncing}
              onClick={onSyncNow}
            >
              {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>
          </div>
        )}

        {/* Quick 3-step guide */}
        <div style={{ background: 'var(--redy-bg-canvas)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700 }}>Cómo configurarlo en 1 minuto (una sola vez por PC):</div>
          <div style={{ fontSize: 12, color: 'var(--redy-ink-secondary)', lineHeight: 1.55 }}>
            1. Pulsa el botón de abajo: te abrirá GitHub con el permiso <strong>gist</strong> ya marcado (no da acceso a tus repositorios ni a nada más).
            <br />
            2. Baja al final de GitHub, pulsa <strong>Generate token</strong> y copia el código que empieza por <code>ghp_...</code>
            <br />
            3. Pégalo aquí en el PC 1 y en el PC 2: Redy encuentra tu Gist secreto automáticamente.
          </div>
          <div>
            <a
              href={CREATE_TOKEN_URL}
              target="_blank"
              rel="noreferrer"
              className="redy-btn-surface"
              style={{ textDecoration: 'none', display: 'inline-flex', marginTop: 4 }}
            >
              <span>Crear token solo con permiso «gist» en GitHub</span>
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                <path d="M3.5 8.5L8.5 3.5M4.5 3.5H8.5V7.5" stroke="#0B0B0B" strokeWidth="1.6" strokeLinecap="square" />
              </svg>
            </a>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="redy-field-group">
            <label className="redy-field-label" htmlFor="redy-gh-token">
              Token personal de GitHub (solo permiso gist)
            </label>
            <div style={{ display: 'flex', background: 'var(--redy-bg-canvas)', alignItems: 'center' }}>
              <input
                id="redy-gh-token"
                type={showToken ? 'text' : 'password'}
                className="redy-input"
                style={{ background: 'transparent' }}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                style={{ padding: '0 12px', fontSize: 11, fontWeight: 700, color: 'var(--redy-ink-secondary)' }}
              >
                {showToken ? 'Ocultar' : 'Ver'}
              </button>
            </div>
            <span style={{ fontSize: 11, color: 'var(--redy-ink-muted)' }}>
              El token se guarda solo en este navegador y nunca se incluye en tus copias JSON ni en el Gist.
            </span>
          </div>

          <div className="redy-field-group">
            <label className="redy-field-label" htmlFor="redy-gh-pass">
              Clave secreta de cifrado (opcional · máxima privacidad)
            </label>
            <input
              id="redy-gh-pass"
              type="password"
              className="redy-input"
              placeholder="Déjalo vacío o pon una frase secreta (debe ser igual en ambos PCs)"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoComplete="off"
            />
            <span style={{ fontSize: 11, color: 'var(--redy-ink-muted)' }}>
              Si pones una clave, Redy cifra tus datos con AES-256 antes de enviarlos a GitHub.
            </span>
          </div>

          {error && (
            <div style={{ background: 'var(--redy-long-soft)', color: 'var(--redy-long-text)', padding: '10px 14px', fontSize: 12, fontWeight: 700 }}>
              {error}
            </div>
          )}

          {/* Actions */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isConnected && (
                <>
                  <button
                    type="button"
                    style={{ padding: '9px 12px', background: 'var(--redy-long-soft)', color: 'var(--redy-long-text)', fontSize: 11, fontWeight: 700 }}
                    onClick={onDisconnect}
                  >
                    Desconectar
                  </button>
                  <button
                    type="button"
                    className="redy-btn-subtle"
                    style={{ padding: '9px 12px', fontSize: 11 }}
                    disabled={isSyncing}
                    onClick={onForcePush}
                    title="Sobrescribir GitHub con lo que tienes en este ordenador"
                  >
                    Subir este PC
                  </button>
                  <button
                    type="button"
                    className="redy-btn-subtle"
                    style={{ padding: '9px 12px', fontSize: 11 }}
                    disabled={isSyncing}
                    onClick={onForcePull}
                    title="Traer lo que hay guardado en GitHub"
                  >
                    Descargar de GitHub
                  </button>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="redy-btn-subtle" onClick={onClose}>
                Cerrar
              </button>
              <button
                type="submit"
                className="redy-btn-black"
                disabled={isSyncing || !token.trim()}
              >
                {isSyncing ? 'Conectando...' : isConnected ? 'Guardar y sincronizar' : 'Conectar y sincronizar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
