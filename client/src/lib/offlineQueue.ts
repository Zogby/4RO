export type OfflineOperation = {
  id: string;
  type: "customer.create" | "maintenance.createDraft" | "maintenance.createSmartDraft" | "file.upload";
  payload: Record<string, unknown>;
  createdAt: number;
  attempts: number;
  syncState: "pending" | "conflict";
  lastError?: string;
};

type StoredOperation = Omit<OfflineOperation, "payload"> & { encryptedPayload: string; iv: string };

const DB_NAME = "ro-filter-offline";
const STORE_NAME = "operations";
const KEY_STORE = "keys";
const KEY_NAME = "payload-key";

function bytesToBase64(bytes: Uint8Array) { let value = ""; bytes.forEach(byte => { value += String.fromCharCode(byte); }); return btoa(value); }
function base64ToBytes(value: string) { return Uint8Array.from(atob(value), char => char.charCodeAt(0)); }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function encryptionKey(db: IDBDatabase): Promise<CryptoKey> {
  const stored = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const request = db.transaction(KEY_STORE, "readonly").objectStore(KEY_STORE).get(KEY_NAME);
    request.onsuccess = () => resolve(request.result as CryptoKey | undefined); request.onerror = () => reject(request.error);
  });
  if (stored) return stored;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await new Promise<void>((resolve, reject) => { const tx = db.transaction(KEY_STORE, "readwrite"); tx.objectStore(KEY_STORE).put(key, KEY_NAME); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  return key;
}

async function encryptPayload(db: IDBDatabase, payload: Record<string, unknown>) {
  const key = await encryptionKey(db); const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { encryptedPayload: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) };
}

async function decryptPayload(db: IDBDatabase, operation: StoredOperation | OfflineOperation): Promise<OfflineOperation> {
  if (!("encryptedPayload" in operation)) return operation;
  const key = await encryptionKey(db);
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(operation.iv) }, key, base64ToBytes(operation.encryptedPayload));
  return { id: operation.id, type: operation.type, payload: JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown>, createdAt: operation.createdAt, attempts: operation.attempts, syncState: operation.syncState ?? "pending", lastError: operation.lastError };
}

export async function enqueueOfflineOperation(type: OfflineOperation["type"], payload: Record<string, unknown>) {
  const operation: OfflineOperation = { id: crypto.randomUUID(), type, payload, createdAt: Date.now(), attempts: 0, syncState: "pending" };
  const db = await openDb(); const cipher = await encryptPayload(db, payload);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ id: operation.id, type: operation.type, createdAt: operation.createdAt, attempts: operation.attempts, syncState: operation.syncState, ...cipher } satisfies StoredOperation);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
  db.close();
  return operation;
}

export async function listOfflineOperations(): Promise<OfflineOperation[]> {
  const db = await openDb();
  const items = await new Promise<Array<StoredOperation | OfflineOperation>>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as Array<StoredOperation | OfflineOperation>).sort((a, b) => a.createdAt - b.createdAt));
    request.onerror = () => reject(request.error);
  });
  const decrypted = await Promise.all(items.map(item => decryptPayload(db, item))); db.close();
  return decrypted;
}

export async function removeOfflineOperation(id: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE_NAME, "readwrite"); tx.objectStore(STORE_NAME).delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  db.close();
}

export async function incrementOfflineAttempt(id: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite"); const store = tx.objectStore(STORE_NAME); const request = store.get(id);
    request.onsuccess = () => { if (request.result) store.put({ ...request.result, attempts: request.result.attempts + 1 }); };
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function markOfflineOperationConflict(id: string, reason: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite"); const store = tx.objectStore(STORE_NAME); const request = store.get(id);
    request.onsuccess = () => { if (request.result) store.put({ ...request.result, syncState: "conflict", lastError: reason, attempts: request.result.attempts + 1 }); };
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function resetOfflineOperationForOwnerReview(id: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite"); const store = tx.objectStore(STORE_NAME); const request = store.get(id);
    request.onsuccess = () => { if (request.result) store.put({ ...request.result, syncState: "pending", lastError: undefined }); };
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
  db.close();
}
