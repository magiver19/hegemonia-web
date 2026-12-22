// Dedicated Background IndexedDB Persistence Worker
// Writes snapshots asynchronously without blocking simulation ticks or the main UI thread.

import { saveWorldState } from '../db/indexeddb.js';

let pendingDbState = null;
let dbWriteRunning = false;

async function flushDbQueue() {
  if (dbWriteRunning) return;
  dbWriteRunning = true;
  try {
    while (pendingDbState) {
      const snap = pendingDbState;
      pendingDbState = null;
      try {
        await saveWorldState(snap);
      } catch {
        // segue vivo mesmo se uma gravação falhar
      }
    }
  } finally {
    dbWriteRunning = false;
  }
}

async function handleDbMessage(data, replyTarget) {
  const { type, payload, reqId } = data || {};
  if (type === 'SYNC_DB' && payload) {
    pendingDbState = payload;
    await flushDbQueue();
    replyTarget.postMessage({ type: 'DB_SYNCED', syncedAt: Date.now(), reqId });
  }
}

let simDbPort = null;

self.onmessage = async (ev) => {
  const data = ev.data || {};
  if (data.type === 'SET_DB_PORT' && data.port) {
    simDbPort = data.port;
    simDbPort.onmessage = (portEv) => {
      handleDbMessage(portEv.data, simDbPort);
    };
    return;
  }
  await handleDbMessage(data, self);
};
