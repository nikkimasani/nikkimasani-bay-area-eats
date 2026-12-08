import { createCardEditor, rotatePhoto } from './card-editor.js';
import { readCardPhoto, writeCardPhoto } from './card-storage.js';

export async function initCardPhotos() {
  const $ = (selector) => document.querySelector(selector);
  const dialog = $('#showcard');
  const show = $('#showCard');
  const display = $('#scImg');
  const rotate = $('#scRotate');
  const status = $('#cardPhotoStatus');
  const editor = createCardEditor({
    savePhoto: (side, blob) => changePhoto(side, blob, 'save'),
    usePhoto: (side, blob) => {
      if (!temporary.has(side)) temporary.set(side, photos[side]);
      setPhoto(side, blob);
      render();
      status.textContent = 'Photo available until you leave or reload this page.';
    },
  });
  const viewerStatus = $('#scStatus');
  const sideButtons = { front: $('#scFront'), back: $('#scBack') };
  const photos = { front: null, back: null };
  const temporary = new Map();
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
      let blob = file;
      if (action === 'rotate') {
        try {
          blob = await rotatePhoto(file);
        } catch {
          message.textContent = 'Could not rotate this photo.';
          return;
        }
      }
      if (temporary.has(side) && action !== 'save') {
        if (action === 'remove') {
          setPhoto(side, temporary.get(side));
          temporary.delete(side);
        } else {
          setPhoto(side, blob);
        }
        message.textContent = action === 'remove' ? 'Temporary photo removed.' : 'Photo rotated for this session.';
        return true;
      }
      await writeCardPhoto(side, blob);
      temporary.delete(side);
      setPhoto(side, blob);
      const name = side === 'front' ? 'Front' : 'Back';
      message.textContent = `${name} photo ${blob ? 'saved' : 'removed'}.`;
      return true;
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
    group.querySelector('.take-photo').onclick = () => editor.openCamera(side, camera);
    for (const input of [library, camera]) {
      input.onchange = () => {
        const file = input.files[0];
        input.value = '';
        if (file) editor.openPhoto(side, file);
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
      setPhoto(side, await readCardPhoto(side));
    } catch {
      status.textContent = 'Saved photos may be unavailable in this browser. You can still frame a photo and export it.';
    } finally {
      busy[side] = false;
      render();
    }
  }));
}
