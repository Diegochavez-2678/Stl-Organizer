'use strict';

let settingsReturnFocus = null;

function openSettings() {
  settingsReturnFocus = document.activeElement;
  $('open-base-text').textContent = state.baseDir ?? '';
  $('scrim').hidden = false;
  $('settings').hidden = false;
  $('close-settings').focus();
  renderSlicers();
}

function closeSettings() {
  $('settings').hidden = true;
  $('scrim').hidden = true;
  settingsReturnFocus?.focus?.();
}

function slicerStatus(s, manual) {
  if (s.source === 'manual') return `Elegido a mano: ${s.path}`;
  if (s.source === 'detectado') return `Detectado en ${s.path}`;
  if (manual) return `No instalado (no se encontró ${manual})`;
  return 'No instalado';
}

async function renderSlicers() {
  const box = $('slicers');
  let data;
  try {
    data = await api.listSlicers();
  } catch (err) {
    box.replaceChildren(el('li', { class: 'note', text: cleanError(err) }));
    return;
  }
  const { list, preferred, manualPaths } = data;
  box.replaceChildren(...list.map((s) => {
    const manual = manualPaths?.[s.id];
    const radio = el('input', { type: 'radio', name: 'preferred-slicer', value: s.id, 'aria-label': `Usar ${s.name} como preferido` });
    radio.checked = s.id === preferred;
    radio.disabled = !s.path;
    radio.addEventListener('change', async () => {
      await api.setPreferredSlicer(s.id);
      renderSlicers();
    });
    const actions = [
      el('button', {
        class: 'ghost-dark small',
        text: 'Elegir .exe',
        onclick: async () => { await api.chooseSlicerPath(s.id); renderSlicers(); },
      }),
    ];
    if (manual) {
      actions.push(el('button', {
        class: 'link small',
        text: 'Quitar ruta manual',
        onclick: async () => { await api.clearSlicerPath(s.id); renderSlicers(); },
      }));
    }
    return el('li', { class: `slicer${s.path ? '' : ' missing'}`, 'data-id': s.id }, [
      el('label', { class: 'slicer-name' }, [radio, el('strong', { text: s.name }),
        s.id === preferred ? el('span', { class: 'badge', text: 'Preferido' }) : null]),
      el('p', { class: 'slicer-status', text: slicerStatus(s, manual), title: s.path ?? '' }),
      el('div', { class: 'settings-actions' }, actions),
    ]);
  }));
}

function setupSettings() {
  $('open-settings').addEventListener('click', openSettings);
  $('close-settings').addEventListener('click', closeSettings);
  $('scrim').addEventListener('click', closeSettings);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('settings').hidden) closeSettings();
  });
}
