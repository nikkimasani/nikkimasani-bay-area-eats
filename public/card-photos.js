const keys = { front: 'cardFront', back: 'cardBack' };
let database;

function openPhotoDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('bae', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onerror = () => reject(request.error);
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

async function photoTransaction(mode, operation) {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const request = operation(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

async function decodePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
  } catch {
    if (typeof createImageBitmap === 'function') return createImageBitmap(file);
    throw new Error('Unsupported photo');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodePhoto(file, rotate = false) {
  const image = await decodePhoto(file);
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = rotate ? height : width;
  canvas.height = rotate ? width : height;
  try {
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (rotate) {
      context.translate(height, 0);
      context.rotate(Math.PI / 2);
    }
    context.drawImage(image, 0, 0, width, height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Photo encoding failed')), 'image/jpeg', 0.9);
    });
  } finally {
    image.close?.();
    canvas.width = canvas.height = 0;
  }
}

export async function initCardPhotos() {
  const $ = (selector) => document.querySelector(selector);
  const dialog = $('#showcard');
  const show = $('#showCard');
  const display = $('#scImg');
  const rotate = $('#scRotate');
  const status = $('#cardPhotoStatus');
  const viewerStatus = $('#scStatus');
  const sideButtons = { front: $('#scFront'), back: $('#scBack') };
  const photos = { front: null, back: null };
  const urls = { front: null, back: null };
  const busy = { front: true, back: true };
  const groups = [...document.querySelectorAll('[data-card-side]')];
  let active = 'front';
  let wakeLock;
  let viewerSession = 0;

  function setPhoto(side, blob) {
    if (urls[side]) URL.revokeObjectURL(urls[side]);
    photos[side] = blob instanceof Blob && blob.size > 0 ? blob : null;
    urls[side] = photos[side] ? URL.createObjectURL(photos[side]) : null;
  }

  function render() {
    show.hidden = !photos.front && !photos.back;
    for (const group of groups) {
      const side = group.dataset.cardSide;
      const preview = group.querySelector('.wallet-preview');
      const image = preview.querySelector('img');
      const remove = group.querySelector('.remove-photo');
      preview.hidden = !urls[side];
      if (urls[side]) image.src = urls[side];
      else image.removeAttribute('src');
      remove.hidden = !urls[side];
      group.querySelectorAll('button').forEach((button) => {
        button.disabled = busy[side] && button !== preview;
      });
      const choose = group.querySelector('.choose-photo');
      const take = group.querySelector('.take-photo');
      choose.textContent = urls[side] ? 'Replace photo' : 'Choose photo';
      choose.setAttribute('aria-label', `${choose.textContent} for ${side}`);
      take.setAttribute('aria-label', `Take photo of ${side}`);
      sideButtons[side].disabled = !urls[side];
      sideButtons[side].setAttribute('aria-pressed', String(side === active));
    }
    if (dialog.open) {
      display.src = urls[active];
      display.alt = `${active === 'front' ? 'Front' : 'Back'} of my Bay Area Food Lovers card`;
      rotate.disabled = busy[active];
    }
  }

  async function openViewer(side) {
    active = side;
    viewerStatus.textContent = '';
    dialog.showModal();
    render();
    const session = ++viewerSession;
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (dialog.open && session === viewerSession) wakeLock = lock;
      else await lock?.release();
    } catch {}
  }

  async function changePhoto(side, file, action) {
    if (busy[side]) return;
    const message = action === 'rotate' ? viewerStatus : status;
    message.textContent = '';
    busy[side] = true;
    render();
    try {
      let blob = null;
      if (file) {
        try {
          blob = await encodePhoto(file, action === 'rotate');
        } catch {
          message.textContent = action === 'rotate'
            ? 'Could not rotate this photo.'
            : 'This photo could not be opened. Try a JPEG or PNG photo.';
          return;
        }
      }
      await photoTransaction('readwrite', (store) => blob ? store.put(blob, keys[side]) : store.delete(keys[side]));
      setPhoto(side, blob);
      const name = side === 'front' ? 'Front' : 'Back';
      message.textContent = `${name} photo ${blob ? 'saved' : 'removed'}.`;
    } catch {
      message.textContent = 'Could not update this photo. Check that this browser allows site storage and has space.';
    } finally {
      busy[side] = false;
      render();
    }
  }

  for (const group of groups) {
    const side = group.dataset.cardSide;
    const library = group.querySelector('.photo-library');
    const camera = group.querySelector('.photo-camera');
    group.querySelector('.choose-photo').onclick = () => library.click();
    group.querySelector('.take-photo').onclick = () => camera.click();
    for (const input of [library, camera]) {
      input.onchange = () => {
        const file = input.files[0];
        input.value = '';
        if (file) changePhoto(side, file, 'save');
      };
    }
    group.querySelector('.wallet-preview').onclick = () => openViewer(side);
    group.querySelector('.remove-photo').onclick = () => {
      if (confirm(`Remove the ${side} photo from this device?`)) changePhoto(side, null, 'remove');
    };
    sideButtons[side].onclick = () => {
      active = side;
      viewerStatus.textContent = '';
      render();
    };
  }

  show.onclick = () => openViewer(photos.front ? 'front' : 'back');
  $('#scClose').onclick = () => dialog.close();
  rotate.onclick = () => changePhoto(active, photos[active], 'rotate');
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    display.removeAttribute('src');
  });

  await Promise.all(groups.map(async ({ dataset: { cardSide: side } }) => {
    try {
      setPhoto(side, await photoTransaction('readonly', (store) => store.get(keys[side])));
    } catch {
      status.textContent = 'Could not open saved photos. Check that this browser allows site storage.';
    } finally {
      busy[side] = false;
      render();
    }
  }));
}
