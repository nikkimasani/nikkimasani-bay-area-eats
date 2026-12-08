const keys = { front: 'cardFront', back: 'cardBack' };
const localKey = (side) => 'bae_card_photo_' + side;
let database;

function openPhotoDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('bae');
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error('Card storage is blocked'));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = null;
      };
      resolve(db);
    };
  }).catch((error) => {
    database = null;
    throw error;
  });
  return database;
}

async function transaction(mode, operation) {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const request = operation(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

function readLocal(side) {
  try {
    return localStorage.getItem(localKey(side));
  } catch {
    return undefined;
  }
}

function asDataURL(photo) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(photo);
  });
}

export async function readCardPhoto(side) {
  const local = readLocal(side);
  if (local === '') return null;
  if (local?.startsWith('data:image/jpeg;base64,')) {
    const bytes = Uint8Array.from(atob(local.slice(local.indexOf(',') + 1)), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: 'image/jpeg' });
  }
  try {
    return await transaction('readonly', (store) => store.get(keys[side]));
  } catch (error) {
    if (local === undefined) throw error;
    return null;
  }
}

export async function writeCardPhoto(side, photo) {
  const local = readLocal(side);
  if (local == null) {
    try {
      await transaction('readwrite', (store) => photo ? store.put(photo, keys[side]) : store.delete(keys[side]));
      return;
    } catch {
      // Some embedded browsers refuse IndexedDB transactions while allowing localStorage.
    }
  }
  // Keep an empty record after deleting a fallback photo so an older IndexedDB copy stays hidden.
  localStorage.setItem(localKey(side), photo ? await asDataURL(photo) : '');
  if (!photo) {
    // The removal is visible immediately, even when the original store is still inaccessible.
    void transaction('readwrite', (store) => store.delete(keys[side])).catch(() => {});
  }
}
