import type { RedyStore } from '../types';

export interface GitHubSyncConfig {
  token: string;
  gistId: string | null;
  passphrase: string; // optional client-side AES-GCM encryption passphrase
  lastSyncedAt: string | null;
}

const SYNC_CONFIG_KEY = 'redy_github_sync_config_v1';
const GIST_FILENAME = 'redy-sync-data.json';
const GIST_DESCRIPTION = 'Redy — Sincronización privada de tareas y pomodoros';

export function loadSyncConfig(): GitHubSyncConfig | null {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitHubSyncConfig;
    if (!parsed || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSyncConfig(cfg: GitHubSyncConfig | null): void {
  try {
    if (!cfg) {
      localStorage.removeItem(SYNC_CONFIG_KEY);
    } else {
      localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore storage errors
  }
}

// === OPTIONAL CLIENT-SIDE AES-GCM 256-BIT ENCRYPTION (Web Crypto API) ===
interface EncryptedEnvelope {
  redyEncrypted: true;
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encodePayload(store: RedyStore, passphrase: string): Promise<string> {
  const plain = JSON.stringify(store, null, 2);
  if (!passphrase.trim()) return plain;

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase.trim(), salt);
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plain)
  );
  const envelope: EncryptedEnvelope = {
    redyEncrypted: true,
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
  return JSON.stringify(envelope, null, 2);
}

async function decodePayload(rawContent: string, passphrase: string): Promise<RedyStore> {
  const parsed = JSON.parse(rawContent) as Partial<EncryptedEnvelope & RedyStore>;
  if (parsed && parsed.redyEncrypted === true && parsed.salt && parsed.iv && parsed.data) {
    if (!passphrase.trim()) {
      throw new Error('Estos datos están cifrados. Introduce tu clave secreta de cifrado.');
    }
    try {
      const salt = base64ToBytes(parsed.salt);
      const iv = base64ToBytes(parsed.iv);
      const cipher = base64ToBytes(parsed.data);
      const key = await deriveKey(passphrase.trim(), salt);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        cipher as BufferSource
      );
      const decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as RedyStore;
      if (!decoded || !Array.isArray(decoded.tasks) || !decoded.settings) {
        throw new Error('Formato de datos descifrado inválido.');
      }
      return decoded;
    } catch {
      throw new Error('Clave secreta incorrecta o datos dañados.');
    }
  }

  if (!parsed || !Array.isArray(parsed.tasks) || !parsed.settings) {
    throw new Error('El Gist no contiene un archivo válido de Redy.');
  }
  return parsed as RedyStore;
}

// === GITHUB GIST REST API ===
function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
}

interface GistApiResponse {
  id: string;
  updated_at: string;
  files: Record<string, { filename?: string; content?: string; truncated?: boolean; raw_url?: string }>;
}

async function extractFileContent(gist: GistApiResponse, token: string): Promise<string | null> {
  const file = gist.files?.[GIST_FILENAME];
  if (!file) return null;
  if (file.truncated && file.raw_url) {
    const r = await fetch(file.raw_url, { headers: { Authorization: `Bearer ${token.trim()}` } });
    if (!r.ok) throw new Error('No se pudo descargar el contenido completo del Gist.');
    return r.text();
  }
  return file.content ?? null;
}

export async function findExistingRedyGist(token: string): Promise<string | null> {
  const res = await fetch('https://api.github.com/gists?per_page=100', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 401) throw new Error('Token de GitHub inválido o caducado.');
  if (res.status === 403) throw new Error('El token no tiene permiso "gist". Crea uno marcando la casilla gist.');
  if (!res.ok) throw new Error(`Error de GitHub (${res.status}).`);

  const list = (await res.json()) as GistApiResponse[];
  const match = list.find((g) => Boolean(g.files && g.files[GIST_FILENAME]));
  return match ? match.id : null;
}

export async function fetchStoreFromGist(
  token: string,
  gistId: string,
  passphrase: string
): Promise<{ store: RedyStore; gistUpdatedAt: string }> {
  const res = await fetch(`https://api.github.com/gists/${gistId}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 401) throw new Error('Token de GitHub inválido.');
  if (res.status === 404) throw new Error('No se encontró el Gist de sincronización.');
  if (!res.ok) throw new Error(`Error al leer Gist (${res.status}).`);

  const gist = (await res.json()) as GistApiResponse;
  const content = await extractFileContent(gist, token);
  if (!content) throw new Error('El Gist existe pero no contiene datos de Redy.');

  const store = await decodePayload(content, passphrase);
  return { store, gistUpdatedAt: gist.updated_at };
}

export async function pushStoreToGist(
  token: string,
  gistId: string | null,
  store: RedyStore,
  passphrase: string
): Promise<{ gistId: string; syncedAt: string }> {
  const content = await encodePayload(store, passphrase);
  const url = gistId ? `https://api.github.com/gists/${gistId}` : 'https://api.github.com/gists';
  const method = gistId ? 'PATCH' : 'POST';
  const body = gistId
    ? { description: GIST_DESCRIPTION, files: { [GIST_FILENAME]: { content } } }
    : { description: GIST_DESCRIPTION, public: false, files: { [GIST_FILENAME]: { content } } };

  const res = await fetch(url, {
    method,
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('Token de GitHub inválido.');
  if (res.status === 403) throw new Error('El token necesita el permiso "gist".');
  if (!res.ok) throw new Error(`Error al guardar en GitHub (${res.status}).`);

  const saved = (await res.json()) as GistApiResponse;
  return { gistId: saved.id, syncedAt: new Date().toISOString() };
}

/**
 * Smart sync: finds existing Gist or creates one.
 * If remote Gist exists and has newer data (or local is empty), pulls remote;
 * otherwise pushes local changes up.
 */
export async function smartSyncWithGitHub(
  config: GitHubSyncConfig,
  localStore: RedyStore
): Promise<{ action: 'pulled' | 'pushed' | 'created'; store: RedyStore; config: GitHubSyncConfig }> {
  let gistId = config.gistId;
  if (!gistId) {
    gistId = await findExistingRedyGist(config.token);
  }

  if (!gistId) {
    const { gistId: newId, syncedAt } = await pushStoreToGist(
      config.token,
      null,
      localStore,
      config.passphrase
    );
    return {
      action: 'created',
      store: localStore,
      config: { ...config, gistId: newId, lastSyncedAt: syncedAt },
    };
  }

  const { store: remoteStore } = await fetchStoreFromGist(config.token, gistId, config.passphrase);
  const localTs = localStore.updatedAt ? new Date(localStore.updatedAt).getTime() : 0;
  const remoteTs = remoteStore.updatedAt ? new Date(remoteStore.updatedAt).getTime() : 0;
  const localIsEmpty = localStore.tasks.length === 0 && localStore.sessions.length === 0;
  const remoteHasData = remoteStore.tasks.length > 0 || remoteStore.sessions.length > 0;

  if ((localIsEmpty && remoteHasData) || remoteTs > localTs) {
    return {
      action: 'pulled',
      store: remoteStore,
      config: { ...config, gistId, lastSyncedAt: new Date().toISOString() },
    };
  }

  const { syncedAt } = await pushStoreToGist(config.token, gistId, localStore, config.passphrase);
  return {
    action: 'pushed',
    store: localStore,
    config: { ...config, gistId, lastSyncedAt: syncedAt },
  };
}
