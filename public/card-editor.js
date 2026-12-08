const CARD_RATIO = 1.586;
const $ = (selector) => document.querySelector(selector);

function canvas(width, height) {
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  return output;
}

function jpeg(output) {
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => blob ? resolve(blob) : reject(new Error('JPEG encoding failed')), 'image/jpeg', 0.91);
  });
}

async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  let image;
  try {
    try {
      image = await new Promise((resolve, reject) => {
        const photo = new Image();
        photo.onload = () => resolve(photo);
        photo.onerror = reject;
        photo.src = url;
      });
    } catch (error) {
      if (typeof createImageBitmap !== 'function') throw error;
      image = await createImageBitmap(file);
    }
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
    const output = canvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
    const context = output.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(image, 0, 0, output.width, output.height);
    return output;
  } finally {
    image?.close?.();
    URL.revokeObjectURL(url);
  }
}

function rotateCanvas(source) {
  const output = canvas(source.height, source.width);
  const context = output.getContext('2d');
  context.translate(output.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(source, 0, 0);
  return output;
}

export async function rotatePhoto(file) {
  return jpeg(rotateCanvas(await readPhoto(file)));
}

function cropRect(width, height, zoom = 1, x = 0.5, y = 0.5) {
  const cropWidth = Math.min(width, height * CARD_RATIO) / zoom;
  const cropHeight = cropWidth / CARD_RATIO;
  return { x: (width - cropWidth) * x, y: (height - cropHeight) * y, width: cropWidth, height: cropHeight };
}

function drawCrop(source, output, rect) {
  output.getContext('2d').drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, output.width, output.height);
}

export function createCardEditor({ savePhoto, usePhoto }) {
  const dialog = $('#cardEditor');
  const title = $('#cardEditorTitle');
  const help = $('#cardEditorHelp');
  const status = $('#cardEditorStatus');
  const video = $('#cardCamera');
  const preview = $('#cardCrop');
  const controls = $('#cardAdjust');
  const zoom = $('#cardZoom');
  const x = $('#cardCropX');
  const y = $('#cardCropY');
  const rotate = $('#rotateCardEdit');
  const native = $('#useNativeCamera');
  const capture = $('#captureCard');
  const save = $('#saveCardCrop');
  const recovery = $('#cardSaveRecovery');
  const exportPhoto = $('#exportCardCrop');
  const useTemporary = $('#useTemporaryCardCrop');
  preview.width = 640;
  preview.height = Math.round(preview.width / CARD_RATIO);
  let source, stream, side, session = 0, drag, exportUrl, pending;

  function clearRecovery() {
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = pending = null;
    exportPhoto.removeAttribute('href');
    recovery.hidden = true;
  }

  function showRecovery(blob) {
    pending = blob;
    exportUrl = URL.createObjectURL(blob);
    const name = `bafl-card-${side}.jpg`;
    exportPhoto.href = exportUrl;
    exportPhoto.download = name;
    exportPhoto.textContent = 'Download cropped JPEG';
    exportPhoto.onclick = null;
    try {
      const files = [new File([blob], name, { type: blob.type })];
      if (navigator.share && navigator.canShare?.({ files })) {
        exportPhoto.textContent = 'Share or save JPEG';
        exportPhoto.onclick = async (event) => {
          event.preventDefault();
          try {
            await navigator.share({ files });
          } catch (error) {
            if (error.name === 'AbortError') return;
            exportPhoto.textContent = 'Download cropped JPEG';
            exportPhoto.onclick = null;
          }
        };
      }
    } catch {}
    recovery.hidden = false;
  }

  useTemporary.onclick = () => {
    if (!pending) return;
    usePhoto(side, pending);
    dialog.close();
  };

  function stopCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
  }

  function open(nextSide, heading, hint) {
    stopCamera();
    clearRecovery();
    source = null;
    side = nextSide;
    title.textContent = heading;
    help.textContent = hint;
    status.textContent = '';
    for (const element of [video, preview, controls, rotate, native, capture, save]) element.hidden = true;
    if (!dialog.open) dialog.showModal();
    return ++session;
  }

  const currentCrop = () => cropRect(source.width, source.height, +zoom.value, +x.value, +y.value);
  function renderCrop() {
    if (pending) {
      clearRecovery();
      status.textContent = '';
    }
    const rect = currentCrop();
    x.disabled = source.width - rect.width < 1;
    y.disabled = source.height - rect.height < 1;
    drawCrop(source, preview, rect);
  }

  function showCrop(photo) {
    source = photo;
    clearRecovery();
    drag = null;
    title.textContent = `Frame the ${side}`;
    help.textContent = 'Drag or zoom to fit all four edges inside the frame.';
    status.textContent = '';
    video.hidden = native.hidden = capture.hidden = true;
    preview.hidden = controls.hidden = rotate.hidden = save.hidden = false;
    save.disabled = false;
    zoom.value = '1';
    x.value = y.value = '0.5';
    renderCrop();
  }

  async function openPhoto(nextSide, file) {
    const request = open(nextSide, `Frame the ${nextSide}`, 'Opening photo…');
    try {
      const photo = await readPhoto(file);
      if (request === session && dialog.open) showCrop(photo);
    } catch {
      if (request !== session || !dialog.open) return;
      help.textContent = '';
      status.textContent = 'This photo could not be opened. Try a JPEG or PNG.';
    }
  }

  async function openCamera(nextSide, fallback) {
    const request = open(nextSide, `Capture the ${nextSide}`, 'Align all four edges of the card inside the frame.');
    native.hidden = false;
    native.onclick = () => {
      stopCamera();
      dialog.close();
      fallback.click();
    };
    status.textContent = 'Opening camera…';
    capture.disabled = true;
    try {
      const live = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } } });
      if (request !== session || !dialog.open) {
        live.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = live;
      video.srcObject = live;
      video.hidden = false;
      await video.play();
      if (request !== session || !dialog.open) return;
      status.textContent = '';
      capture.disabled = false;
      capture.hidden = false;
    } catch {
      if (request !== session || !dialog.open) return;
      stopCamera();
      video.hidden = true;
      status.textContent = 'The in-app camera is unavailable here. Open your phone camera to take the photo, then frame it before saving.';
    }
  }

  capture.onclick = () => {
    if (!video.videoWidth || !video.videoHeight) return;
    const scale = Math.min(1, 2400 / Math.max(video.videoWidth, video.videoHeight));
    const photo = canvas(Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
    photo.getContext('2d').drawImage(video, 0, 0, photo.width, photo.height);
    stopCamera();
    showCrop(photo);
  };
  rotate.onclick = () => showCrop(rotateCanvas(source));
  zoom.oninput = x.oninput = y.oninput = renderCrop;
  preview.onpointerdown = (event) => {
    if (!source || !event.isPrimary) return;
    preview.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, screenX: event.clientX, screenY: event.clientY, x: +x.value, y: +y.value };
  };
  preview.onpointermove = (event) => {
    if (event.pointerId !== drag?.id) return;
    const rect = currentCrop();
    const bounds = preview.getBoundingClientRect();
    if (!x.disabled) x.value = drag.x - (event.clientX - drag.screenX) * rect.width / bounds.width / (source.width - rect.width);
    if (!y.disabled) y.value = drag.y - (event.clientY - drag.screenY) * rect.height / bounds.height / (source.height - rect.height);
    renderCrop();
  };
  preview.onlostpointercapture = () => { drag = null; };

  save.onclick = async () => {
    const request = session;
    const nextSide = side;
    clearRecovery();
    save.disabled = true;
    status.textContent = 'Saving card photo…';
    try {
      const rect = currentCrop();
      const width = Math.max(1, Math.min(1600, Math.round(rect.width)));
      const output = canvas(width, Math.max(1, Math.round(width / CARD_RATIO)));
      drawCrop(source, output, rect);
      const blob = await jpeg(output);
      if (request !== session || !dialog.open) return;
      const saved = await savePhoto(nextSide, blob);
      if (request !== session || !dialog.open) return;
      if (saved) dialog.close();
      else {
        status.textContent = 'This browser could not keep your photo. You can use this crop until you leave the page or save a JPEG to your device.';
        showRecovery(blob);
      }
    } catch {
      if (request === session && dialog.open) status.textContent = 'Could not prepare this photo. Try a JPEG or PNG.';
    } finally {
      if (request === session) save.disabled = false;
    }
  };
  $('#cancelCardEdit').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    ++session;
    stopCamera();
    clearRecovery();
    source = drag = null;
  });

  return { openCamera, openPhoto };
}
