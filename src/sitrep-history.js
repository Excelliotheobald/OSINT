'use strict';

const crypto = require('crypto');

const TTL_MS = 48 * 3600e3;
const MAX_SESSIONS = 500;
const MAX_MESSAGES = 32;
const MAX_MESSAGE_CHARS = 12000;

function titleFromMessage(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Percakapan baru';
  return text.length > 72 ? text.slice(0, 69).replace(/\s+\S*$/, '') + '…' : text;
}

function ownerKey(ownerId) {
  const value = String(ownerId || '').trim();
  return value && value.length <= 100 ? value : 'unknown';
}

function sessionIsRelevant(session) {
  const relevance = session && session.relevance;
  if (relevance && relevance.known === true) return relevance.followUpPossible !== false;
  return true;
}

function createConversationStore({ fs, path, filePath, now = () => Date.now(), idFactory = () => crypto.randomUUID(), ttlMs = TTL_MS } = {}) {
  if (!fs || !path || !filePath) throw new Error('conversation store membutuhkan fs, path, dan filePath');
  let loaded = false;
  let sessions = new Map();

  function readDisk() {
    if (loaded) return;
    loaded = true;
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const rows = raw && raw.sessions && typeof raw.sessions === 'object' ? Object.values(raw.sessions) : [];
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || typeof row.ownerId !== 'string') continue;
        if (!Array.isArray(row.messages)) row.messages = [];
        if (!Array.isArray(row.turns)) row.turns = [];
        sessions.set(row.id, row);
      }
    } catch (e) {}
    cleanup(false);
  }

  function persist() {
    const payload = JSON.stringify({ version: 1, sessions: Object.fromEntries(sessions), savedAt: now() });
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temp = filePath + '.' + process.pid + '.tmp';
    fs.writeFileSync(temp, payload, { mode: 0o600 });
    fs.renameSync(temp, filePath);
  }

  function cleanup(write = true) {
    const cutoff = now() - ttlMs;
    let changed = false;
    for (const [id, session] of sessions) {
      const active = Number(session.lastActivityAt || session.createdAt || 0);
      if (!sessionIsRelevant(session) || !Number.isFinite(active) || active <= 0 || active <= cutoff) { sessions.delete(id); changed = true; }
    }
    if (sessions.size > MAX_SESSIONS) {
      const keep = [...sessions.values()].sort((a, b) => Number(b.lastActivityAt || 0) - Number(a.lastActivityAt || 0)).slice(0, MAX_SESSIONS);
      sessions = new Map(keep.map(s => [s.id, s])); changed = true;
    }
    if (changed && write) persist();
    return changed;
  }

  function create(ownerId, at = now()) {
    readDisk(); cleanup();
    const session = { id: idFactory(), ownerId: ownerKey(ownerId), title: 'Percakapan baru', createdAt: at, lastActivityAt: at, messages: [], turns: [], locations: [], intent: '', relevance: { known: false } };
    sessions.set(session.id, session); persist(); return session;
  }

  function get(ownerId, id) {
    readDisk(); cleanup();
    const session = sessions.get(String(id || ''));
    if (!session || session.ownerId !== ownerKey(ownerId)) return null;
    return session;
  }

  function list(ownerId) {
    readDisk(); cleanup();
    return [...sessions.values()].filter(s => s.ownerId === ownerKey(ownerId)).sort((a, b) => Number(b.lastActivityAt || 0) - Number(a.lastActivityAt || 0)).map(s => ({ id: s.id, title: s.title, createdAt: s.createdAt, lastActivityAt: s.lastActivityAt, preview: s.messages.length ? String(s.messages[s.messages.length - 1].content || '').slice(0, 160) : '' }));
  }

  function append(ownerId, id, userMessage, response, context = {}) {
    const session = get(ownerId, id);
    if (!session) return null;
    const at = now();
    if (!session.messages.length) session.title = titleFromMessage(userMessage);
    session.messages.push({ role: 'user', content: String(userMessage || '').slice(0, MAX_MESSAGE_CHARS), at });
    session.messages.push({ role: 'assistant', content: String(response && response.text || '').slice(0, MAX_MESSAGE_CHARS), response: response && typeof response === 'object' ? response : undefined, at });
    if (session.messages.length > MAX_MESSAGES) session.messages.splice(0, session.messages.length - MAX_MESSAGES);
    session.lastActivityAt = at;
    session.intent = String(context.intent || session.intent || '').slice(0, 80);
    session.locations = Array.isArray(context.locations) ? context.locations.slice(0, 8) : session.locations;
    session.turns = Array.isArray(context.turns) ? context.turns.slice(-8) : session.turns;
    persist();
    return session;
  }

  function remove(ownerId, id) {
    readDisk(); cleanup();
    const session = sessions.get(String(id || ''));
    if (!session || session.ownerId !== ownerKey(ownerId)) return false;
    sessions.delete(session.id); persist(); return true;
  }

  function removeAll(ownerId) {
    readDisk(); cleanup();
    let count = 0;
    for (const [id, session] of sessions) if (session.ownerId === ownerKey(ownerId)) { sessions.delete(id); count++; }
    if (count) persist();
    return count;
  }

  function cleanupExpired() { readDisk(); return cleanup(true); }

  return { create, get, list, append, remove, removeAll, cleanupExpired, titleFromMessage, sessionIsRelevant, TTL_MS: ttlMs };
}

module.exports = { TTL_MS, MAX_MESSAGES, createConversationStore, titleFromMessage, sessionIsRelevant };
