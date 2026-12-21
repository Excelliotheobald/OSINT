'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createConversationStore, TTL_MS } = require('../src/sitrep-history');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sitrep-history-'));
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const filePath = path.join(dir, 'conversations.json');
  const make = () => createConversationStore({ fs, path, filePath, now: () => clock, idFactory: () => 'session-' + Math.random().toString(16).slice(2, 10) });
  return { filePath, advance: ms => { clock += ms; }, now: () => clock, make, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('conversation persists across store reinitialization and keeps message context', () => {
  const f = fixture();
  try {
    const first = f.make();
    const session = first.create('alice');
    first.append('alice', session.id, 'Cari berita banjir di Semarang', { ok: true, text: 'Ditemukan satu laporan.', intent: 'news_search', results: [] }, { intent: 'news_search', locations: ['Semarang'] });
    const second = f.make();
    const restored = second.get('alice', session.id);
    assert.equal(restored.title, 'Cari berita banjir di Semarang');
    assert.equal(restored.messages[0].content, 'Cari berita banjir di Semarang');
    assert.equal(restored.messages[1].response.intent, 'news_search');
    assert.equal(second.list('alice')[0].preview, 'Ditemukan satu laporan.');
  } finally { f.cleanup(); }
});

test('sessions are isolated by owner and delete-all only removes the owner sessions', () => {
  const f = fixture();
  try {
    const store = f.make();
    const alice = store.create('alice');
    const bob = store.create('bob');
    assert.equal(store.get('bob', alice.id), null);
    assert.equal(store.remove('bob', alice.id), false);
    assert.equal(store.removeAll('alice'), 1);
    assert.equal(store.get('alice', alice.id), null);
    assert.ok(store.get('bob', bob.id));
  } finally { f.cleanup(); }
});

test('new activity extends expiry from lastActivityAt and stale sessions expire after 48 hours', () => {
  const f = fixture();
  try {
    const store = f.make();
    const session = store.create('alice');
    f.advance(TTL_MS - 1000);
    store.append('alice', session.id, 'Pesan lanjutan', { ok: true, text: 'Masih aktif.' }, {});
    f.advance(1000);
    assert.ok(store.get('alice', session.id));
    f.advance(TTL_MS);
    assert.equal(store.get('alice', session.id), null);
    assert.equal(store.list('alice').length, 0);
  } finally { f.cleanup(); }
});

test('unknown relevance and temporary empty results are retained, explicit irrelevance is removable', () => {
  const f = fixture();
  try {
    const store = f.make();
    const retained = store.create('alice');
    store.append('alice', retained.id, 'Cari laporan lama', { ok: true, text: 'Tidak ada hasil.' }, { intent: 'news_search', locations: ['Semarang'] });
    assert.ok(store.get('alice', retained.id));
    const irrelevant = store.create('alice');
    irrelevant.relevance = { known: true, followUpPossible: false };
    const disk = JSON.parse(fs.readFileSync(f.filePath, 'utf8'));
    disk.sessions[irrelevant.id] = irrelevant;
    fs.writeFileSync(f.filePath, JSON.stringify(disk));
    const fresh = f.make();
    assert.equal(fresh.get('alice', irrelevant.id), null);
    assert.ok(fresh.get('alice', retained.id));
  } finally { f.cleanup(); }
});

test('storage failures are surfaced instead of silently fabricating a session', () => {
  const f = fixture();
  try {
    const brokenFs = { ...fs, writeFileSync() { throw new Error('disk unavailable'); } };
    const store = createConversationStore({ fs: brokenFs, path, filePath: f.filePath, now: f.now, idFactory: () => 'broken-session' });
    assert.throws(() => store.create('alice'), /disk unavailable/);
  } finally { f.cleanup(); }
});
