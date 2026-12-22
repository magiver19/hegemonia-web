// Hierarchical & Linear IndexedDB Persistence Engine for Hegemonia (1900–2026)
// Zero external dependencies — native browser IndexedDB API.

const DB_NAME = 'HegemoniaChronicleDB';
const DB_VERSION = 1;

let cachedDbPromise = null;

function openDB() {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;

      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('continents')) {
        db.createObjectStore('continents', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('countries')) {
        const store = db.createObjectStore('countries', { keyPath: 'id' });
        store.createIndex('continentId', 'continentId', { unique: false });
        store.createIndex('government', 'government', { unique: false });
      }
      if (!db.objectStoreNames.contains('provinces')) {
        const store = db.createObjectStore('provinces', { keyPath: 'id' });
        store.createIndex('idx', 'idx', { unique: true });
        store.createIndex('ownerId', 'ownerId', { unique: false });
        store.createIndex('continentId', 'continentId', { unique: false });
        store.createIndex('rgo', 'rgo', { unique: false });
      }
      if (!db.objectStoreNames.contains('diplomacy')) {
        db.createObjectStore('diplomacy', { keyPath: 'pairKey' });
      }
      if (!db.objectStoreNames.contains('market')) {
        db.createObjectStore('market', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('chronicle')) {
        const store = db.createObjectStore('chronicle', { keyPath: 'seq', autoIncrement: true });
        store.createIndex('year', 'year', { unique: false });
      }
      if (!db.objectStoreNames.contains('saves')) {
        db.createObjectStore('saves', { keyPath: 'slotId' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { cachedDbPromise = null; };
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      cachedDbPromise = null;
      reject(new Error('IndexedDB bloqueado por outra aba ou sessão'));
    };
  });
  return cachedDbPromise;
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorldState(state) {
  if (!state) return;
  const db = await openDB();
  const tx = db.transaction(['meta'], 'readwrite');
  tx.objectStore('meta').put({
    id: 'active',
    year: state.year,
    month: state.month,
    day: state.day || 1,
    playerCountryId: state.playerCountryId,
    eraStart: state.eraStart,
    campaignId: state.campaign?.id || null,
    campaignTitle: state.campaign?.title || null,
    lastSavedAt: Date.now(),
    snapshot: state
  });
  await txPromise(tx);
}

export async function getActiveSaveMeta() {
  const db = await openDB();
  const tx = db.transaction(['meta'], 'readonly');
  const meta = await reqPromise(tx.objectStore('meta').get('active'));
  if (!meta || !meta.snapshot) {
    return null;
  }
  const snap = meta.snapshot;
  const pId = meta.playerCountryId || snap.playerCountryId;
  const cObj = snap.countries?.[pId];
  return {
    year: meta.year || snap.year || 1900,
    month: meta.month || snap.month || 1,
    day: meta.day || snap.day || 1,
    playerCountryId: pId,
    playerCountryName: cObj?.baseName || cObj?.name || pId || '—',
    playerColor: cObj?.color || '#d4a44a',
    eraStart: meta.eraStart || snap.eraStart || 1900,
    campaignId: meta.campaignId || snap.campaign?.id || null,
    campaignTitle: meta.campaignTitle || snap.campaign?.title || `Campanha ${meta.eraStart || snap.year || 1900}`,
    lastSavedAt: meta.lastSavedAt || Date.now()
  };
}

export async function loadWorldState() {
  const db = await openDB();
  const tx = db.transaction(['meta'], 'readonly');
  const meta = await reqPromise(tx.objectStore('meta').get('active'));
  if (!meta || !meta.snapshot) {
    return null;
  }
  return meta.snapshot;
}

export async function saveNamedSlot(slotId, label, stateSnapshot) {
  const db = await openDB();
  const tx = db.transaction(['saves'], 'readwrite');
  const pId = stateSnapshot.playerCountryId;
  const cObj = stateSnapshot.countries?.[pId];
  tx.objectStore('saves').put({
    slotId,
    label,
    year: stateSnapshot.year,
    month: stateSnapshot.month,
    day: stateSnapshot.day || 1,
    playerCountryId: pId,
    playerCountryName: cObj?.baseName || cObj?.name || pId || '—',
    playerColor: cObj?.color || '#d4a44a',
    campaignTitle: stateSnapshot.campaign?.title || null,
    savedAt: Date.now(),
    snapshot: stateSnapshot
  });
  await txPromise(tx);
}

export async function listNamedSlots() {
  const db = await openDB();
  const tx = db.transaction(['saves'], 'readonly');
  const slots = await reqPromise(tx.objectStore('saves').getAll());
  return slots
    .map(({ slotId, label, year, month, day, playerCountryId, playerCountryName, playerColor, campaignTitle, savedAt }) => ({
      slotId,
      label,
      year,
      month,
      day: day || 1,
      playerCountryId,
      playerCountryName: playerCountryName || null,
      playerColor: playerColor || null,
      campaignTitle: campaignTitle || null,
      savedAt
    }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function loadNamedSlot(slotId) {
  const db = await openDB();
  const tx = db.transaction(['saves'], 'readonly');
  const rec = await reqPromise(tx.objectStore('saves').get(slotId));
  return rec ? rec.snapshot : null;
}

export async function deleteNamedSlot(slotId) {
  const db = await openDB();
  const tx = db.transaction(['saves'], 'readwrite');
  tx.objectStore('saves').delete(slotId);
  await txPromise(tx);
}
