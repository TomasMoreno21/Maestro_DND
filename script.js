const STORAGE_KEY = 'pagina_combate_dnd_state';
let state = loadState();
let undoStack = [];
let flipOn = false;
let selectedId = null; // combatiente que se ve en el detalle; null = el del turno

const combatListEl = document.getElementById('combat-list');
const combatEmptyEl = document.getElementById('combat-empty');
const partyListEl = document.getElementById('party-list');
const partyEmptyEl = document.getElementById('party-empty');
const partySummaryEl = document.getElementById('party-summary');
const roundNumberEl = document.getElementById('round-number');
const currentTurnNameEl = document.getElementById('current-turn-name');
const currentTurnDotEl = document.getElementById('current-turn-dot');

const focusSectionEl = document.getElementById('focus-section');

const nameInput = document.getElementById('inp-name');
const typeSelect = document.getElementById('inp-type');
const maxHpInput = document.getElementById('inp-maxhp');
const initInput = document.getElementById('inp-init');

const CONDITIONS = ['Derribado', 'Apresado', 'Cegado', 'Asustado', 'Envenenado', 'Paralizado', 'Aturdido', 'Concentrado', 'Inconsciente', 'Incapacitado'];

const LIB_KEY = 'pagina_combate_dnd_library';
let library = loadLibrary();

function loadLibrary() {
  try {
    const raw = localStorage.getItem(LIB_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach((t) => {
          if (!Array.isArray(t.attacks)) {
            t.attacks = t.attack ? [{ name: 'Ataque', mod: '', dmg: t.attack }] : [];
          }
          delete t.attack;
          normalizeMonster(t);
        });
        return arr;
      }
    }
  } catch (e) {}
  return [];
}

function saveLibrary() {
  localStorage.setItem(LIB_KEY, JSON.stringify(library));
}

function statChips(c) {
  const parts = [];
  if (c.ac) parts.push(`<span class="stat-chip" title="Clase de Armadura — tocá para editar">🛡 <b class="editable" data-field="ac">${c.ac}</b></span>`);
  if (c.speed) parts.push(`<span class="stat-chip" title="Velocidad — tocá para editar">🏃 <b class="editable" data-field="speed">${c.speed}</b></span>`);
  return parts.join('');
}

function atkModText(mod) {
  if (mod === '' || mod === undefined || mod === null) return '';
  const n = Number(mod);
  if (!Number.isFinite(n)) return '';
  return (n >= 0 ? '+' : '') + n;
}

function atkChips(c) {
  if (!c.attacks || !c.attacks.length) return '';
  return `
    <div class="atk-row">
      ${c.attacks.map((a) => `
        <button class="atk-chip" data-act="ficha" title="Ataque: ${escapeAttr(a.name || 'Ataque')} ${atkModText(a.mod)} · ${escapeAttr(a.dmg || '—')} — tocá para editar">
          ⚔ ${escapeHtml(a.name || 'Ataque')} ${atkModText(a.mod)} · ${escapeHtml(a.dmg || '—')}
        </button>
      `).join('')}
    </div>`;
}

function atkChipsCenter(c) {
  if (!c.attacks || !c.attacks.length) return '';
  return `
    <div class="atk-row center">
      ${c.attacks.map((a) => `
        <button class="atk-chip" data-act="ficha" title="Ataque: ${escapeAttr(a.name || 'Ataque')} ${atkModText(a.mod)} · ${escapeAttr(a.dmg || '—')} — tocá para editar">
          ⚔ ${escapeHtml(a.name || 'Ataque')} ${atkModText(a.mod)} · ${escapeHtml(a.dmg || '—')}
        </button>
      `).join('')}
    </div>`;
}

function saveToLibrary(c) {
  const tpl = {
    id: makeId(),
    name: c.name.trim(),
    type: 'enemigo',
    maxHp: c.maxHp,
    ac: c.ac || 0,
    attacks: (c.attacks || []).map((a) => ({ ...a })),
    speed: c.speed || 0,
    ficha: c.ficha || '',
    resist: c.resist || '',
    ...monsterExtras(c),
  };
  const idx = library.findIndex((t) => t.name.toLowerCase() === tpl.name.toLowerCase());
  if (idx >= 0) {
    const keep = library[idx];
    library[idx] = { ...tpl, id: keep.id };
    showToast(`💾 ${tpl.name} actualizado en biblioteca`);
  } else {
    library.push(tpl);
    showToast(`💾 ${tpl.name} guardado en biblioteca`);
  }
  saveLibrary();
  renderLibrary();
}

function addFromLibrary(tpl) {
  const copies = Math.max(1, Math.min(20, toInt(document.getElementById('lib-copies').value) || 1));
  const added = Array.from({ length: copies }, (_, i) => {
    const name = copies > 1 && i > 0 ? `${tpl.name} ${i + 1}` : tpl.name;
    return {
      id: makeId(),
      name,
      type: tpl.type,
      maxHp: tpl.maxHp,
      hp: tpl.maxHp,
      initiative: 0,
      ficha: tpl.ficha || '',
      temp: 0,
      conditions: [],
      resist: tpl.resist || '',
      ac: tpl.ac || 0,
      attacks: (tpl.attacks || []).map((a) => ({ ...a })),
      speed: tpl.speed || 0,
      ...monsterExtras(tpl),
    };
  });
  state.combatants.push(...added);
  if (!getCombatant(state.currentTurnId)) state.currentTurnId = added[0].id;
  saveState();
  render();
  showToast(`Añadido ${copies > 1 ? copies + ' enemigos' : tpl.name}`);
}

function renderLibrary() {
  const libList = document.getElementById('lib-list');
  const libEmpty = document.getElementById('lib-empty');
  libList.innerHTML = '';
  libEmpty.hidden = library.length > 0;
  library.forEach((tpl) => {
    const meta = [
      tpl.maxHp ? tpl.maxHp + ' PG' : '',
      tpl.ac ? 'CA ' + tpl.ac : '',
      tpl.attacks && tpl.attacks.length ? '⚔ ' + tpl.attacks.map((a) => a.dmg || a.name || '').filter(Boolean).join(' · ') : '',
    ].filter(Boolean).join(' · ');
    const el = document.createElement('div');
    el.className = 'lib-item';
    el.innerHTML = `
      <div class="lib-info">
        <span class="lib-name">${escapeHtml(tpl.name)}</span>
        ${meta ? `<span class="lib-meta">${escapeHtml(meta)}</span>` : ''}
      </div>
      <div class="lib-actions">
        <button class="btn mini custom" data-lib-act="add" title="Añadir al combate">＋ Añadir</button>
        <button class="btn mini custom" data-lib-act="edit" title="Editar monstruo">✏️</button>
        <button class="btn mini custom" data-lib-act="dup" title="Duplicar y modificar">⧉</button>
        <button class="btn mini custom danger" data-lib-act="remove" title="Borrar de la biblioteca">✕</button>
      </div>
    `;
    libList.appendChild(el);
  });
}

document.getElementById('lib-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-lib-act]');
  if (!btn) return;
  const row = btn.closest('.lib-item');
  const idx = [...row.parentElement.children].indexOf(row);
  const tpl = library[idx];
  if (!tpl) return;
  if (btn.dataset.libAct === 'add') {
    addFromLibrary(tpl);
  } else if (btn.dataset.libAct === 'edit') {
    openMonsterEditor(tpl, onLibraryMonsterSaved);
  } else if (btn.dataset.libAct === 'dup') {
    const copy = normalizeMonster({
      ...tpl, id: makeId(), name: uniqueName(tpl.name, library.map((t) => t.name)),
      attacks: (tpl.attacks || []).map((a) => ({ ...a })), ...monsterExtras(tpl),
    });
    openMonsterEditor(copy, onLibraryMonsterSaved);
  } else {
    if (confirm(`¿Borrar a ${tpl.name} de la biblioteca?`)) {
      library.splice(idx, 1);
      saveLibrary();
      renderLibrary();
      showToast('Borrado de la biblioteca');
    }
  }
});

function sortedConds(c) {
  return c.conditions.slice().sort((a, b) => CONDITIONS.indexOf(a) - CONDITIONS.indexOf(b));
}

function arrayToggle(arr, val) {
  return arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];
}

document.getElementById('btn-add').addEventListener('click', addCombatant);
document.getElementById('btn-roll').addEventListener('click', () => {
  initInput.value = Math.floor(Math.random() * 20) + 1;
});
document.getElementById('btn-next').addEventListener('click', () => moveTurn(1));
document.getElementById('btn-prev').addEventListener('click', () => moveTurn(-1));
document.getElementById('btn-reset').addEventListener('click', resetCombat);
document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-init-all').addEventListener('click', rollAllInitiative);

function rollAllInitiative() {
  const missing = state.combatants.filter((c) => !c.initiative);
  if (!state.combatants.length) {
    showToast('No hay combatientes');
    return;
  }
  if (!missing.length) {
    showToast('Todos ya tienen iniciativa');
    return;
  }
  missing.forEach((c) => {
    c.initiative = Math.floor(Math.random() * 20) + 1;
  });
  saveState();
  render();
  showToast(`🎲 Iniciativas tiradas: ${missing.length}`);
}

['inp-name', 'inp-type', 'inp-maxhp', 'inp-init'].forEach((id) => {
  document.getElementById(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addCombatant();
  });
});

document.addEventListener('click', onPageClick);

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.combatants)) {
        if (typeof s.round !== 'number') s.round = 1;
        s.combatants.forEach((c) => {
          if (typeof c.ficha !== 'string') c.ficha = '';
          if (typeof c.temp !== 'number') c.temp = 0;
          if (!Array.isArray(c.conditions)) c.conditions = [];
          if (typeof c.resist !== 'string') c.resist = '';
          if (typeof c.ac !== 'number') c.ac = 0;
          if (typeof c.speed !== 'number') c.speed = 0;
          if (!Array.isArray(c.attacks)) {
            c.attacks = typeof c.attack === 'string' && c.attack ? [{ name: 'Ataque', mod: '', dmg: c.attack }] : [];
          }
          delete c.attack;
          normalizeMonster(c);
        });
        return s;
      }
    }
  } catch (e) {}
  return { combatants: [], currentTurnId: null, round: 1 };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

function clampInit(v) {
  return Math.max(0, Math.min(999, v));
}

function makeId() {
  return (crypto.randomUUID && crypto.randomUUID()) ||
    'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2);
}

function getCombatant(id) {
  return state.combatants.find((c) => c.id === id);
}

function addCombatant() {
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.focus();
    return;
  }
  const hp = Math.max(1, toInt(maxHpInput.value) || 1);
  const c = {
    id: makeId(),
    name,
    type: typeSelect.value,
    maxHp: hp,
    hp,
    initiative: clampInit(toInt(initInput.value)),
    ficha: '',
    temp: 0,
    conditions: [],
    resist: '',
    ac: 0,
    attacks: [],
    speed: 0,
  };
  normalizeMonster(c);
  state.combatants.push(c);
  if (!getCombatant(state.currentTurnId)) {
    state.currentTurnId = c.id;
  }
  nameInput.value = '';
  initInput.value = '';
  saveState();
  render();
  nameInput.focus();
}

function removeCombatant(id) {
  state.combatants = state.combatants.filter((c) => c.id !== id);
  if (!getCombatant(state.currentTurnId)) {
    state.currentTurnId = state.combatants.length ? state.combatants[0].id : null;
  }
  if (selectedId === id) selectedId = null;
  saveState();
  render();
}

function damage(id, amount) {
  const c = getCombatant(id);
  if (!c || amount <= 0) return;
  pushUndo(c);
  let remaining = amount;
  let absorbed = 0;
  if (c.temp > 0) {
    absorbed = Math.min(c.temp, remaining);
    c.temp -= absorbed;
    remaining -= absorbed;
  }
  c.hp -= remaining;
  showToast(`−${amount} · ${c.name}` + (absorbed ? ` (⬡${absorbed})` : ''), 'damage');
  saveState();
  render();
}

function heal(id, amount) {
  const c = getCombatant(id);
  if (!c || amount <= 0) return;
  pushUndo(c);
  if (c.hp <= 0) {
    c.hp += amount;
  } else {
    c.hp = Math.min(c.maxHp, c.hp + amount);
  }
  showToast(`+${amount} · ${c.name}`, 'heal');
  saveState();
  render();
}

function cloneCombatant(c) {
  return {
    id: c.id,
    name: c.name,
    type: c.type,
    maxHp: c.maxHp,
    hp: c.hp,
    initiative: c.initiative,
    ficha: c.ficha,
    temp: c.temp,
    conditions: [...c.conditions],
    resist: c.resist,
    ac: c.ac,
    attacks: (c.attacks || []).map((a) => ({ ...a })),
    speed: c.speed,
  };
}

function pushUndo(c) {
  undoStack.push({ id: c.id, snap: cloneCombatant(c) });
  if (undoStack.length > 50) undoStack.shift();
}

function undo() {
  const u = undoStack.pop();
  if (!u) {
    showToast('Nada para deshacer');
    return;
  }
  const c = getCombatant(u.id);
  if (!c) {
    undo();
    return;
  }
  const s = u.snap;
  c.name = s.name;
  c.maxHp = s.maxHp;
  c.hp = s.hp;
  c.initiative = s.initiative;
  c.ficha = s.ficha;
  c.temp = s.temp;
  c.conditions = s.conditions;
  c.resist = s.resist;
  c.ac = s.ac;
  c.attacks = (s.attacks || []).map((a) => ({ ...a }));
  c.speed = s.speed;
  showToast('↩ Deshecho');
  saveState();
  render();
}

function statusOf(c) {
  if (c.hp <= 0) return { label: c.type === 'jugador' ? 'Caído' : 'Derrotado', cls: 'dead' };
  const pct = c.hp / c.maxHp;
  if (pct < 0.25) return { label: 'Crítico', cls: 'critical' };
  if (pct < 0.5) return { label: 'Herido', cls: 'wounded' };
  if (pct < 1) return { label: 'Tocado', cls: 'touched' };
  return { label: 'Ileso', cls: 'healthy' };
}

function sortedByInitiative() {
  return [...state.combatants].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return (b.type === 'jugador' ? 1 : 0) - (a.type === 'jugador' ? 1 : 0);
  });
}

function moveTurn(step) {
  if (!state.combatants.length) return;
  const order = sortedByInitiative();
  const idx = order.findIndex((c) => c.id === state.currentTurnId);
  const prevRound = state.round;
  let next;
  if (idx === -1) {
    next = 0;
  } else {
    next = (idx + step + order.length) % order.length;
    if (step > 0 && next === 0) state.round += 1;
    if (step < 0 && next === order.length - 1 && state.round > 1) state.round -= 1;
  }
  const target = order[next];
  flipOn = true;
  selectedId = null;
  state.currentTurnId = target.id;
  if (state.round !== prevRound) flashRound();
  saveState();
  render();
  announceTurn(target.name, target.type);
}

function resetCombat() {
  if (!confirm('¿Borrar todo el combate actual? Esta acción no se puede deshacer.')) return;
  state = { combatants: [], currentTurnId: null, round: 1 };
  selectedId = null;
  undoStack = [];
  saveState();
  render();
}

function viewedCombatant() {
  return getCombatant(selectedId) || getCombatant(state.currentTurnId) || null;
}

function render() {
  const order = sortedByInitiative();
  const cur = state.currentTurnId ? getCombatant(state.currentTurnId) : null;
  if (selectedId && !getCombatant(selectedId)) selectedId = null;

  renderCombatList(order, flipOn);
  flipOn = false;
  renderPartyList(order.filter((c) => c.type === 'jugador'));

  const viewed = viewedCombatant();
  if (viewed) renderFocusCard(viewed);
  else focusSectionEl.innerHTML = `<div class="empty-state detail-empty">${order.length ? 'Elegí un combatiente de la lista para ver su detalle.' : 'Añadí combatientes desde el panel de la derecha para empezar.'}</div>`;

  roundNumberEl.textContent = state.round;
  currentTurnNameEl.textContent = cur ? cur.name : '—';
  if (currentTurnDotEl) {
    currentTurnDotEl.style.background = cur ? (cur.type === 'jugador' ? 'var(--blue)' : 'var(--orange)') : 'var(--muted)';
  }

  combatEmptyEl.hidden = order.length > 0;
  combatListEl.style.display = order.length ? '' : 'none';

  updateOpenWindows();
}

function renderCombatList(order, doFlip) {
  const firstRects = new Map();
  if (doFlip) {
    combatListEl.querySelectorAll('.init-row').forEach((el) => {
      firstRects.set(el.dataset.id, el.getBoundingClientRect());
    });
  }
  combatListEl.innerHTML = '';
  const viewedId = (viewedCombatant() || {}).id;
  order.forEach((c) => {
    const hpWidth = Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100));
    const barColor = c.hp <= 0 ? '#dc2626' : c.type === 'jugador' ? '#3b82f6' : '#f59e0b';
    const el = document.createElement('div');
    el.className = 'init-row type-row-' + c.type
      + (c.id === state.currentTurnId ? ' turn' : '')
      + (c.id === viewedId ? ' sel' : '')
      + (c.hp <= 0 ? ' down' : '');
    el.dataset.id = c.id;
    el.innerHTML = `
      <span class="ir-init">${c.initiative}</span>
      <div class="ir-main">
        <div class="ir-top">
          <span class="ir-name">${escapeHtml(c.name)}</span>
          ${c.ac ? `<span class="ir-ac" title="Clase de armadura">🛡 ${c.ac}</span>` : ''}
          <span class="ir-hp">${c.hp}${c.temp > 0 ? ' <small>+' + c.temp + '</small>' : ''} / ${c.maxHp}</span>
        </div>
        <div class="hp-bar small"><div class="hp-fill" style="width:${hpWidth}%; background:${barColor};"></div></div>
        ${c.conditions.length ? `<div class="ir-conds">${sortedConds(c).map((cond) => `<span>${escapeHtml(cond)}</span>`).join('')}</div>` : ''}
      </div>
    `;
    combatListEl.appendChild(el);
  });

  if (doFlip) {
    combatListEl.querySelectorAll('.init-row').forEach((el) => {
      const f = firstRects.get(el.dataset.id);
      if (!f) return;
      const l = el.getBoundingClientRect();
      const dx = f.left - l.left;
      const dy = f.top - l.top;
      if (!dx && !dy) return;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      void el.offsetWidth;
      el.style.transition = 'transform .45s cubic-bezier(.22,.9,.32,1)';
      el.style.transform = '';
      el.addEventListener('transitionend', () => { el.style.transition = ''; }, { once: true });
    });
  }
}

combatListEl.addEventListener('click', (e) => {
  const row = e.target.closest('.init-row');
  if (!row) return;
  selectedId = row.dataset.id;
  render();
});

function renderFocusCard(c) {
  const st = statusOf(c);
  const hpWidth = Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100));
  const barColor = c.hp <= 0 ? '#dc2626' : c.type === 'jugador' ? '#3b82f6' : '#f59e0b';
  focusSectionEl.innerHTML = `
    <div class="focus-grid">
      <article class="focus-card" data-id="${c.id}">
        <header class="focus-head">
          <span class="badge ${'type-' + c.type}">${c.type === 'jugador' ? 'Jugador' : 'Enemigo'}</span>
          <h2 class="editable" data-field="name" title="Tocá para editar">${escapeHtml(c.name)}</h2>
          ${c.id === state.currentTurnId ? '<span class="turn-chip">▶ Turno</span>' : ''}
          <span class="badge status ${'status-' + st.cls}">${st.label}</span>
          <span class="focus-actions">
            <button class="btn mini custom" data-act="edit" title="Cambiar nombre o vida máxima">Editar</button>
            <button class="btn mini custom danger" data-act="remove" title="Quitar del combate">✕</button>
          </span>
        </header>
        ${c.id !== state.currentTurnId ? `<div class="viewing-note">Viendo a ${escapeHtml(c.name)}${getCombatant(state.currentTurnId) ? ` · <button class="btn mini" data-act="back-to-turn">Volver al turno de ${escapeHtml(getCombatant(state.currentTurnId).name)}</button>` : ''}</div>` : ''}
        <div class="focus-meta">
          <span class="init editable" data-field="initiative" title="Tocá para editar">🎲 ${c.initiative}</span>
          <span class="temp-tag big${c.temp > 0 ? ' on' : ''} editable" data-field="temp" title="PG temporales — tocá para editar">⬡ <span>${c.temp}</span></span>
        </div>
        ${statChips(c) ? `<div class="stat-row center">${statChips(c)}</div>` : ''}
        ${atkChipsCenter(c)}
        <div class="cond-row center">
          ${sortedConds(c).map((cond) => `
            <button class="cond-chip" data-act="cond-remove" data-cond="${escapeAttr(cond)}" title="Quitar condición">${escapeHtml(cond)} ✕</button>
          `).join('')}
          <button class="btn mini cond-add${c.conditions.length ? ' has-cond' : ''}" data-act="conditions" title="Añadir/editar condiciones">🏷️ Condiciones</button>
        </div>
        <div class="focus-hp">
          <div class="hp-bar huge">
            <div class="hp-fill" style="width:${hpWidth}%; background:${barColor};"></div>
          </div>
          <div class="focus-nums hp-edit" title="Tocá los números para editarlos">
            <span class="cur editable" data-field="hp">${c.hp}</span>
            <span class="sep">/</span>
            <span class="max editable" data-field="maxhp" title="Tocá para cambiar la vida máxima">${c.maxHp}</span>
          </div>
        </div>
        <div class="focus-controls">
          <div class="amount-field">
            <span class="amount-ico dmg">🩸</span>
            <input type="number" class="amount-box dmg" placeholder="Daño" min="1" step="1" aria-label="Daño recibido">
            <button class="btn mini apply-btn dmg" data-act="apply-damage" title="Aplicar daño">−</button>
          </div>
          <div class="amount-field">
            <span class="amount-ico heal">💚</span>
            <input type="number" class="amount-box heal" placeholder="Cura" min="1" step="1" aria-label="Cura">
            <button class="btn mini apply-btn heal" data-act="apply-heal" title="Aplicar cura">+</button>
          </div>
        </div>
      </article>
      <div class="focus-ficha" id="focus-ficha"></div>
    </div>`;
  renderFocusFicha(c);
}

function renderFocusFicha(c) {
  const panel = document.getElementById('focus-ficha');
  if (!panel) return;
  panel.dataset.id = c.id;
  panel.innerHTML = `
    <div class="focus-ficha-head">
      <span class="fw-title">📜 Ficha y acciones</span>
      <button class="btn mini custom" data-win-act="editMonster">🧬 Editar monstruo</button>
    </div>
    <div class="focus-ficha-body">
      <div class="fw-block">${statBlockHtml(c, escapeHtml)}</div>
      <div class="fw-text-panel">
        <div class="fw-content">${escapeHtml(c.ficha) || 'Sin notas. Tocá "✏️ Editar notas" para escribirlas.'}</div>
        <textarea class="fw-edit" rows="6" hidden aria-label="Editar notas"></textarea>
      </div>
      <div class="fw-actions">
        <button class="btn mini custom" data-win-act="edit">✏️ Editar notas</button>
        <button class="btn mini custom" data-win-act="save" hidden>Guardar</button>
        <button class="btn mini custom danger" data-win-act="cancel" hidden>Cancelar</button>
      </div>
      <details class="fw-quick">
        <summary>Ajustes rápidos: CA, velocidad, resistencias y ataques</summary>
        <div class="fw-stats">
          <label class="fw-stat"><span>🛡 CA</span><input type="number" data-fw="ac" value="${c.ac || ''}" min="0" max="99"></label>
          <label class="fw-stat"><span>🏃 Vel</span><input type="number" data-fw="speed" value="${c.speed || ''}" min="0"></label>
          <label class="fw-stat wide"><span>🛡 Resistencias / Debilidades</span><input type="text" data-fw="resist" value="${escapeAttr(c.resist)}" placeholder="Ej: Resistencia a fuego, vulnerable a radiante"></label>
        </div>
        <div class="fw-atks" data-atks></div>
      </details>
    </div>
  `;
  renderFichaAttacks(panel, c);
  bindFichaStats(panel);
  bindFichaAttacks(panel);
}

function renderPartyList(players) {
  partyListEl.innerHTML = '';
  const standing = players.filter((c) => c.hp > 0).length;
  partySummaryEl.textContent = players.length
    ? `En pie: ${standing} / ${players.length}`
    : '';
  partyEmptyEl.hidden = players.length > 0;

  players.forEach((c) => {
    const st = statusOf(c);
    const hpWidth = Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100));
    const barColor = c.hp <= 0 ? '#dc2626' : '#3b82f6';
    const el = document.createElement('div');
    el.className = 'party-card';
    el.innerHTML = `
      <span class="party-name">${escapeHtml(c.name)}</span>
      <span class="badge status ${'status-' + st.cls}">${st.label}</span>
      <span class="party-hp">${c.hp} / ${c.maxHp}${c.temp > 0 ? ' <span class="tmp-tag">⬡' + c.temp + '</span>' : ''}</span>
      <div class="hp-bar small">
        <div class="hp-fill" style="width:${hpWidth}%; background:${barColor};"></div>
      </div>
      ${sortedConds(c).length ? `<div class="party-conds">${sortedConds(c).map((cond) => `<span>${escapeHtml(cond)}</span>`).join('')}</div>` : ''}
    `;
    partyListEl.appendChild(el);
  });
}

function onPageClick(e) {
  const editable = e.target.closest('.editable');
  if (editable) {
    startInlineEdit(editable);
    return;
  }

  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  e.preventDefault();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

  const card = btn.closest('article[data-id]');
  const c = card ? getCombatant(card.dataset.id) : null;
  const act = btn.dataset.act;

  if (act === 'remove') {
    if (c && confirm(`¿Quitar a ${c.name} del combate?`)) removeCombatant(c.id);
    return;
  }

  if (act === 'back-to-turn') {
    selectedId = null;
    render();
    return;
  }

  if (!c) return;

  if (act === 'edit') {
    editCombatant(c);
    return;
  }

  if (act === 'damage' || act === 'heal') {
    const amount = toInt(btn.dataset.amount);
    if (act === 'damage') damage(c.id, amount);
    else heal(c.id, amount);
    return;
  }

  if (act === 'apply-damage' || act === 'apply-heal') {
    const input = card.querySelector(act === 'apply-damage' ? '.amount-box.dmg' : '.amount-box.heal');
    const amount = Math.max(1, toInt(input.value) || 1);
    if (act === 'apply-damage') damage(c.id, amount);
    else heal(c.id, amount);
    return;
  }

  if (act === 'ficha') {
    openFicha(c.id);
    return;
  }

  if (act === 'save-lib') {
    if (c.type === 'enemigo') saveToLibrary(c);
    return;
  }

  if (act === 'conditions') {
    if (!condPop.hidden) {
      closeCondPop();
    } else {
      openCondPop(btn, c);
    }
    return;
  }

  if (act === 'cond-remove') {
    c.conditions = arrayToggle(c.conditions, btn.dataset.cond);
    saveState();
    render();
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeCondPop();
    return;
  }
  if (e.key !== 'Enter') return;
  const input = e.target.classList && e.target.classList.contains('amount-box');
  if (!input) return;
  e.preventDefault();
  const card = e.target.closest('article[data-id]');
  const c = card ? getCombatant(card.dataset.id) : null;
  if (!c) return;
  const amount = Math.max(1, toInt(e.target.value) || 1);
  if (e.target.classList.contains('dmg')) damage(c.id, amount);
  else heal(c.id, amount);
});

function clampNum(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const condPop = document.getElementById('cond-pop');
const condBackdrop = document.getElementById('cond-backdrop');

function closeCondPop() {
  condPop.hidden = true;
  condBackdrop.hidden = true;
}

document.getElementById('cond-backdrop').addEventListener('click', closeCondPop);

function refreshCondPop(c) {
  condPop.innerHTML = `
    <div class="cond-pop-head">
      <span>Condiciones</span>
      <button class="cond-pop-close" data-pop-close="1" type="button" title="Cerrar">✕</button>
    </div>
    ${CONDITIONS.map((name) => `
      <button class="cond-opt${c.conditions.includes(name) ? ' active' : ''}" data-cond="${name}" type="button">${name}</button>
    `).join('')}
  `;
}

function openCondPop(btn, c) {
  condPop.dataset.id = c.id;
  refreshCondPop(c);
  condBackdrop.hidden = false;
  condPop.hidden = false;
  const r = btn.getBoundingClientRect();
  condPop.style.left = clampNum(r.left + r.width / 2, 90, window.innerWidth - 90) + 'px';
  condPop.style.top = clampNum(r.bottom + 6, 6, window.innerHeight - 200) + 'px';
}

document.getElementById('cond-pop').addEventListener('click', (e) => {
  if (e.target.closest('[data-pop-close]')) {
    closeCondPop();
    return;
  }
  const opt = e.target.closest('button[data-cond]');
  if (!opt) return;
  const c = getCombatant(condPop.dataset.id);
  if (!c) return;
  c.conditions = arrayToggle(c.conditions, opt.dataset.cond);
  saveState();
  render();
  refreshCondPop(c);
});

const openWins = new Map();
let winCascade = 0;
let winZ = 40;

function buildFichaWin(c) {
  const st = statusOf(c);
  return `
    <div class="ficha-win-head">
      <span class="fw-title">📜 ${escapeHtml(c.name)}</span>
      <button class="fw-close" data-win-act="close" title="Cerrar">✕</button>
    </div>
    <div class="ficha-win-body">
      <span class="fw-sub">${c.type === 'jugador' ? 'Jugador' : 'Enemigo'} · ${c.hp} / ${c.maxHp} · ${st.label}</span>
      <div class="fw-cols">
        <div class="fw-col">
          <div class="fw-stats">
            <label class="fw-stat"><span>🛡 CA</span><input type="number" data-fw="ac" value="${c.ac || ''}" min="0" max="99"></label>
            <label class="fw-stat"><span>🏃 Vel</span><input type="number" data-fw="speed" value="${c.speed || ''}" min="0"></label>
            <label class="fw-stat wide"><span>🛡 Resistencias / Debilidades</span><input type="text" data-fw="resist" value="${escapeAttr(c.resist)}" placeholder="Ej: Resistencia a fuego, vulnerable a radiante"></label>
          </div>
          <div class="fw-atks" data-atks></div>
        </div>
        <div class="fw-col">
          <div class="fw-block">${statBlockHtml(c, escapeHtml)}</div>
          <div class="fw-text-panel">
            <div class="fw-content">${escapeHtml(c.ficha) || 'Sin ficha. Tocá "✏️ Editar ficha" para escribirla.'}</div>
            <textarea class="fw-edit" rows="8" hidden aria-label="Editar ficha"></textarea>
          </div>
        </div>
      </div>
      <div class="fw-actions">
        <button class="btn mini custom" data-win-act="editMonster">🧬 Editar monstruo</button>
        <button class="btn mini custom" data-win-act="edit">✏️ Editar ficha</button>
        <button class="btn mini custom" data-win-act="save" hidden>Guardar</button>
        <button class="btn mini custom danger" data-win-act="cancel" hidden>Cancelar</button>
      </div>
    </div>`;
}

function renderFichaAttacks(win, c) {
  const box = win.querySelector('[data-atks]');
  if (!box) return;
  box.innerHTML = `
    <div class="fw-atks-head">
      <span>⚔ Ataques</span>
      <button class="btn mini custom" data-win-act="addAtk" type="button" title="Añadir otro ataque">＋ Añadir ataque</button>
    </div>
    ${(c.attacks || []).map((a, i) => `
      <div class="fw-atk-row">
        <input type="text" data-atk="name" data-idx="${i}" value="${escapeAttr(a.name || '')}" placeholder="Garra, Mordisco..." aria-label="Nombre del ataque">
        <input type="number" data-atk="mod" data-idx="${i}" value="${a.mod || ''}" placeholder="+0" aria-label="Modificador a la tirada">
        <input type="text" data-atk="dmg" data-idx="${i}" value="${escapeAttr(a.dmg || '')}" placeholder="1d6+3" aria-label="Daño del ataque">
        <button class="btn mini custom danger" data-win-act="removeAtk" data-idx="${i}" type="button" title="Quitar ataque">✕</button>
      </div>
    `).join('')}
    ${(c.attacks || []).length ? '' : '<div class="fw-atks-empty">Sin ataques todavía. Tocá "＋ Añadir ataque".</div>'}
  `;
}

function bindFichaStats(container) {
  container.querySelectorAll('.fw-stat input[data-fw]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const c = getCombatant(container.dataset.id);
      if (!c) return;
      const field = inp.dataset.fw;
      if (field === 'ac') c.ac = Math.max(0, Math.min(99, toInt(inp.value)));
      else if (field === 'speed') c.speed = Math.max(0, toInt(inp.value));
      else if (field === 'resist') c.resist = inp.value.trim();
      saveState();
      render();
      showToast('Stats guardadas');
    });
  });
}

function bindFichaAttacks(container) {
  container.addEventListener('change', (e) => {
    const inp = e.target.closest('input[data-atk]');
    if (!inp) return;
    const c = getCombatant(container.dataset.id);
    if (!c) return;
    const idx = toInt(inp.dataset.idx);
    const a = c.attacks[idx];
    if (!a) return;
    const field = inp.dataset.atk;
    if (field === 'name') a.name = inp.value.trim();
    else if (field === 'mod') a.mod = inp.value.trim();
    else if (field === 'dmg') a.dmg = inp.value.trim();
    saveState();
    render();
  });
}

function openFicha(id) {
  const c = getCombatant(id);
  if (!c) return;
  const existing = openWins.get(id);
  if (existing) {
    bringToFront(existing);
    return;
  }
  const win = document.createElement('div');
  win.className = 'ficha-win';
  win.dataset.id = id;
  const offset = (winCascade % 10) * 26;
  winCascade++;
  win.style.left = clampNum(100 + offset, 8, window.innerWidth - 330) + 'px';
  win.style.top = clampNum(80 + offset, 8, window.innerHeight - 60) + 'px';
  win.innerHTML = buildFichaWin(c);
  renderFichaAttacks(win, c);
  bindFichaStats(win);
  bindFichaAttacks(win);
  document.getElementById('windows').appendChild(win);
  openWins.set(id, win);
  enableDrag(win);
  bringToFront(win);
}

function closeFicha(win) {
  openWins.delete(win.dataset.id);
  win.remove();
}

function bringToFront(win) {
  winZ += 1;
  win.style.zIndex = winZ;
}

function enableDrag(win) {
  const head = win.querySelector('.ficha-win-head');
  head.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    bringToFront(win);
    const rect = win.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;
    const onMove = (ev) => {
      win.style.left = clampNum(ev.clientX - offX, 4, window.innerWidth - 120) + 'px';
      win.style.top = clampNum(ev.clientY - offY, 4, window.innerHeight - 40) + 'px';
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

document.getElementById('windows').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-win-act]');
  if (!btn) return;
  const win = btn.closest('.ficha-win');
  if (!win) return;
  const c = getCombatant(win.dataset.id);
  const act = btn.dataset.winAct;
  if (act === 'close') {
    closeFicha(win);
    return;
  }
  if (!c) return;
  if (act === 'editMonster') {
    openMonsterEditor(c, onCombatantMonsterSaved);
    return;
  }
  if (act === 'addAtk') {
    c.attacks.push({ name: '', mod: '', dmg: '' });
    saveState();
    render();
    renderFichaAttacks(win, c);
    const rows = win.querySelectorAll('.fw-atk-row input[data-atk="name"]');
    if (rows.length) rows[rows.length - 1].focus();
    return;
  }
  if (act === 'removeAtk') {
    const idx = toInt(btn.dataset.idx);
    if (c.attacks[idx]) c.attacks.splice(idx, 1);
    saveState();
    render();
    renderFichaAttacks(win, c);
    return;
  }
  if (act === 'edit') {
    enterFichaEdit(win, c);
  } else if (act === 'save') {
    saveFichaEdit(win, c);
  } else if (act === 'cancel') {
    cancelFichaEdit(win);
  }
});

document.getElementById('focus-section').addEventListener('click', (e) => {
  const btn = e.target.closest('#focus-ficha [data-win-act]');
  if (!btn) return;
  const panel = document.getElementById('focus-ficha');
  if (!panel) return;
  const c = getCombatant(panel.dataset.id);
  if (!c) return;
  const act = btn.dataset.winAct;
  if (act === 'editMonster') {
    openMonsterEditor(c, onCombatantMonsterSaved);
  } else if (act === 'edit') {
    enterFichaEdit(panel, c);
  } else if (act === 'save') {
    saveFichaEdit(panel, c);
  } else if (act === 'cancel') {
    cancelFichaEdit(panel);
  } else if (act === 'addAtk') {
    c.attacks.push({ name: '', mod: '', dmg: '' });
    saveState();
    render();
    renderFichaAttacks(panel, c);
    const rows = panel.querySelectorAll('.fw-atk-row input[data-atk="name"]');
    if (rows.length) rows[rows.length - 1].focus();
  } else if (act === 'removeAtk') {
    const idx = toInt(btn.dataset.idx);
    if (c.attacks[idx]) c.attacks.splice(idx, 1);
    saveState();
    render();
    renderFichaAttacks(panel, c);
  }
});

function enterFichaEdit(win, c) {
  win.querySelector('.fw-content').hidden = true;
  const ta = win.querySelector('.fw-edit');
  ta.value = c.ficha;
  ta.hidden = false;
  win.querySelector('[data-win-act="edit"]').hidden = true;
  win.querySelector('[data-win-act="save"]').hidden = false;
  win.querySelector('[data-win-act="cancel"]').hidden = false;
  ta.focus();
}

function saveFichaEdit(win, c) {
  c.ficha = win.querySelector('.fw-edit').value.trim();
  saveState();
  cancelFichaEdit(win);
  updateOpenWindows();
  render();
  showToast('Ficha guardada');
}

function cancelFichaEdit(win) {
  win.querySelector('.fw-content').hidden = false;
  win.querySelector('.fw-edit').hidden = true;
  win.querySelector('[data-win-act="edit"]').hidden = false;
  win.querySelector('[data-win-act="save"]').hidden = true;
  win.querySelector('[data-win-act="cancel"]').hidden = true;
}

function updateOpenWindows() {
  openWins.forEach((win, id) => {
    const c = getCombatant(id);
    if (!c) {
      closeFicha(win);
      return;
    }
    const st = statusOf(c);
    win.querySelector('.fw-sub').textContent =
      `${c.type === 'jugador' ? 'Jugador' : 'Enemigo'} · ${c.hp} / ${c.maxHp} · ${st.label}`;
    win.querySelector('.fw-block').innerHTML = statBlockHtml(c, escapeHtml);
    const editing = !win.querySelector('.fw-content').hidden;
    if (!editing) {
      win.querySelector('.fw-content').textContent =
        c.ficha || 'Sin ficha. Tocá "✏️ Editar ficha" para escribirla.';
    }
  });
}

function editCombatant(c) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const name = prompt('Nombre:', c.name);
  if (name === null) return;
  const maxHp = prompt('Vida máxima:', c.maxHp);
  if (maxHp === null) return;
  pushUndo(c);
  c.name = name.trim() || c.name;
  const nextMax = Math.max(1, toInt(maxHp) || 1);
  c.maxHp = nextMax;
  if (c.hp > nextMax) c.hp = nextMax;
  saveState();
  render();
}

function startInlineEdit(el) {
  if (el.querySelector('input')) return;
  const card = el.closest('article[data-id]');
  if (!card) return;
  const c = getCombatant(card.dataset.id);
  if (!c) return;

  const field = el.dataset.field;
  const current = String(
    field === 'name' ? c.name :
    field === 'initiative' ? c.initiative :
    field === 'maxhp' ? c.maxHp :
    field === 'temp' ? c.temp :
    field === 'ac' ? (c.ac || 0) :
    field === 'speed' ? (c.speed || 0) :
    c.hp
  );
  el.dataset.prev = el.textContent;

  const input = document.createElement('input');
  input.type = field === 'name' ? 'text' : 'number';
  input.className = 'inline-input' + (field === 'name' ? ' wide' : '');
  input.value = current;
  input.setAttribute('aria-label', 'Editar ' + field);
  el.textContent = '';
  el.appendChild(input);
  input.focus();
  input.select();

  const cancel = () => {
    input.removeEventListener('blur', commit);
    input.removeEventListener('keydown', onKey);
    el.textContent = el.dataset.prev || '';
    delete el.dataset.prev;
  };

  const commit = () => {
    input.removeEventListener('keydown', onKey);
    delete el.dataset.prev;
    applyInlineEdit(c.id, field, input.value);
  };

  const onKey = (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      input.blur();
    } else if (ev.key === 'Escape') {
      cancel();
    }
  };

  input.addEventListener('blur', commit);
  input.addEventListener('keydown', onKey);
}

function applyInlineEdit(id, field, raw) {
  const c = getCombatant(id);
  if (!c) return;

  pushUndo(c);

  if (field === 'name') {
    c.name = raw.trim() || c.name;
  } else if (field === 'initiative') {
    c.initiative = clampInit(toInt(raw));
  } else if (field === 'maxhp') {
    const next = Math.max(1, toInt(raw) || 1);
    c.maxHp = next;
    if (c.hp > next) c.hp = next;
  } else if (field === 'temp') {
    c.temp = Math.max(0, toInt(raw));
  } else if (field === 'ac') {
    c.ac = Math.max(0, Math.min(99, toInt(raw)));
  } else if (field === 'speed') {
    c.speed = Math.max(0, toInt(raw));
  } else {
    c.hp = toInt(raw);
  }

  saveState();
  render();
}

let toastTimer;
function showToast(msg, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
}

let announceTimer;
function announceTurn(name, type) {
  const el = document.getElementById('turn-announce');
  el.querySelector('.ta-name').textContent = name;
  const badge = el.querySelector('.ta-type');
  badge.textContent = type === 'jugador' ? 'Jugador' : 'Enemigo';
  badge.className = 'ta-type badge ' + (type === 'jugador' ? 'type-jugador' : 'type-enemigo');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => el.classList.remove('show'), 1500);
}

function flashRound() {
  roundNumberEl.classList.remove('pulse');
  void roundNumberEl.offsetWidth;
  roundNumberEl.classList.add('pulse');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

render();
function onCombatantMonsterSaved() {
  saveState();
  render();
  showToast('Monstruo guardado');
}

// Editor modal para combatientes y plantillas de biblioteca. onSave(target) se llama tras guardar.
function openMonsterEditor(target, onSave) {
  const dlg = document.getElementById('monster-editor');
  const draft = {
    name: target.name || '', maxHp: target.maxHp || 10, ac: target.ac || '', speed: target.speed || '',
    resist: target.resist || '', ...monsterExtras(target),
  };
  const titles = { traits: 'Rasgos', actions: 'Acciones', reactions: 'Reacciones', legendary: 'Acciones legendarias' };
  let showLegendary = draft.legendary.length > 0;

  const val = (f) => dlg.querySelector(`[data-f="${f}"]`).value;
  function readForm() {
    ['name', 'maxHp', 'ac', 'speed', 'resist', 'saves', 'immune', 'vuln'].forEach((f) => { draft[f] = val(f); });
    ABILITIES.forEach((a) => { draft.stats[a] = val('st-' + a); });
    LIST_KEYS.forEach((k) => {
      draft[k] = [...dlg.querySelectorAll(`[data-list="${k}"] .me-row`)].map((row) => ({
        name: row.querySelector('[data-li="name"]').value,
        text: row.querySelector('[data-li="text"]').value,
      }));
    });
  }
  function listHtml(k) {
    return `<div class="me-list" data-list="${k}">
      <div class="me-list-head"><span>${titles[k]}</span>
        <button type="button" class="btn mini custom" data-me="add" data-k="${k}">＋ Añadir</button></div>
      ${draft[k].map((x, i) => `<div class="me-row">
        <input type="text" data-li="name" value="${escapeAttr(x.name)}" placeholder="Nombre" aria-label="Nombre">
        <textarea data-li="text" rows="2" placeholder="Descripción" aria-label="Descripción">${escapeHtml(x.text)}</textarea>
        <button type="button" class="btn mini custom danger" data-me="rm" data-k="${k}" data-i="${i}" title="Quitar">✕</button>
      </div>`).join('')}</div>`;
  }
  function build() {
    const fld = (label, f, v, type = 'text', cls = '') =>
      `<label class="me-fld ${cls}"><span>${label}</span><input type="${type}" data-f="${f}" value="${escapeAttr(v)}"></label>`;
    dlg.innerHTML = `
      <h3>🧬 Monstruo</h3>
      <div class="me-grid">
        ${fld('Nombre', 'name', draft.name, 'text', 'wide')}
        ${fld('Vida máx.', 'maxHp', draft.maxHp, 'number')}
        ${fld('CA', 'ac', draft.ac, 'number')}
        ${fld('Velocidad', 'speed', draft.speed, 'number')}
      </div>
      <div class="me-grid six">${ABILITIES.map((a) => fld(a.toUpperCase(), 'st-' + a, draft.stats[a], 'number')).join('')}</div>
      <div class="me-grid">
        ${fld('Salvaciones', 'saves', draft.saves, 'text', 'wide')}
        ${fld('Resistencias', 'resist', draft.resist, 'text', 'wide')}
        ${fld('Inmunidades', 'immune', draft.immune, 'text', 'wide')}
        ${fld('Vulnerabilidades', 'vuln', draft.vuln, 'text', 'wide')}
      </div>
      ${['traits', 'actions', 'reactions'].map(listHtml).join('')}
      ${showLegendary ? listHtml('legendary')
        : '<button type="button" class="btn mini custom" data-me="legendary">＋ Acciones legendarias</button>'}
      <div class="me-actions">
        <button type="button" class="btn gold" data-me="save">Guardar</button>
        <button type="button" class="btn ghost" data-me="cancel">Cancelar</button>
      </div>`;
  }
  dlg.onclick = (e) => {
    const b = e.target.closest('button[data-me]');
    if (!b) return;
    const act = b.dataset.me;
    if (act === 'cancel') { dlg.close(); return; }
    readForm();
    if (act === 'add') { draft[b.dataset.k].push({ name: '', text: '' }); build(); return; }
    if (act === 'rm') { draft[b.dataset.k].splice(toInt(b.dataset.i), 1); build(); return; }
    if (act === 'legendary') { showLegendary = true; build(); return; }
    if (act === 'save') {
      const name = draft.name.trim();
      if (!name) { dlg.querySelector('[data-f="name"]').focus(); showToast('Poné un nombre'); return; }
      LIST_KEYS.forEach((k) => { draft[k] = draft[k].filter((x) => x.name.trim() || x.text.trim()); });
      const out = normalizeMonster({ ...draft, name });
      Object.assign(target, {
        name, maxHp: Math.max(1, toInt(draft.maxHp) || 1), ac: Math.max(0, toInt(draft.ac)),
        speed: Math.max(0, toInt(draft.speed)), resist: draft.resist.trim(),
        stats: out.stats, saves: draft.saves.trim(), immune: draft.immune.trim(), vuln: draft.vuln.trim(),
        traits: out.traits, actions: out.actions, reactions: out.reactions, legendary: out.legendary,
      });
      if ('hp' in target && target.hp > target.maxHp) target.hp = target.maxHp;
      dlg.close();
      onSave(target);
    }
  };
  build();
  dlg.showModal();
}

// Guarda en biblioteca una plantilla recién editada o creada (nueva si su id no está).
function onLibraryMonsterSaved(tpl) {
  const same = library.findIndex((t) => t.id === tpl.id);
  if (same < 0) {
    const dupName = library.findIndex((t) => t.name.toLowerCase() === tpl.name.toLowerCase());
    if (dupName >= 0) library[dupName] = { ...tpl, id: library[dupName].id };
    else library.push(tpl);
  }
  saveLibrary();
  renderLibrary();
  showToast(`💾 ${tpl.name} guardado en biblioteca`);
}

document.getElementById('lib-new').addEventListener('click', () => {
  openMonsterEditor(
    normalizeMonster({ id: makeId(), name: '', type: 'enemigo', maxHp: 10, ac: 0, speed: 0, attacks: [], ficha: '', resist: '' }),
    onLibraryMonsterSaved,
  );
});

document.getElementById('lib-export').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' }));
  a.download = 'biblioteca-monstruos.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

const libImportEl = document.getElementById('lib-import');
document.getElementById('lib-import-btn').addEventListener('click', () => libImportEl.click());
libImportEl.addEventListener('change', async () => {
  const file = libImportEl.files[0];
  libImportEl.value = '';
  if (!file) return;
  const r = parseLibraryImport(await file.text(), makeId);
  if (!r.ok) { showToast(r.error); return; }
  const m = mergeLibrary(library, r.items);
  library = m.library;
  saveLibrary();
  renderLibrary();
  showToast(`Importados: ${m.added} nuevos, ${m.updated} actualizados`);
});


// Combates guardados (solo enemigos)
const ENC_KEY = 'pagina_combate_dnd_encounters';
let encounters = (() => {
  try {
    const arr = JSON.parse(localStorage.getItem(ENC_KEY));
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
})();
const encListEl = document.getElementById('enc-list');
const encNameEl = document.getElementById('enc-name');

function saveEncounters() {
  localStorage.setItem(ENC_KEY, JSON.stringify(encounters));
}

function renderEncounters() {
  document.getElementById('enc-empty').hidden = encounters.length > 0;
  encListEl.innerHTML = encounters.map((e) => `
    <div class="lib-item">
      <div class="lib-info">
        <span class="lib-name">${escapeHtml(e.name)}</span>
        <span class="lib-meta">${escapeHtml(e.monsters.length + (e.monsters.length === 1 ? ' enemigo' : ' enemigos') + (e.monsters.length ? ': ' + e.monsters.map((m) => m.name).join(', ') : ''))}</span>
      </div>
      <div class="lib-actions">
        <button class="btn mini custom" data-enc-act="load" title="Cargar en la mesa">▶ Cargar</button>
        <button class="btn mini custom" data-enc-act="update" title="Reemplazar con los enemigos de la mesa actual">💾</button>
        <button class="btn mini custom" data-enc-act="rename" title="Renombrar">✏️</button>
        <button class="btn mini custom danger" data-enc-act="remove" title="Borrar">✕</button>
      </div>
    </div>`).join('');
}

function saveCurrentEncounter() {
  const name = encNameEl.value.trim();
  if (!name) { encNameEl.focus(); return; }
  const monsters = encounterSnapshot(state.combatants);
  if (!monsters.length) { showToast('No hay enemigos en la mesa'); return; }
  const idx = encounters.findIndex((e) => e.name.toLowerCase() === name.toLowerCase());
  if (idx >= 0) {
    if (!confirm(`Ya existe "${encounters[idx].name}". ¿Reemplazarlo?`)) return;
    encounters[idx] = { ...encounters[idx], monsters };
  } else {
    encounters.push({ id: makeId(), name, monsters });
  }
  saveEncounters();
  renderEncounters();
  encNameEl.value = '';
  showToast(`💾 Combate "${name}" guardado`);
}

function loadEncounter(enc) {
  const onTable = state.combatants.filter((c) => c.type === 'enemigo').length;
  if (onTable && !confirm(`Se reemplazarán los ${onTable} enemigos de la mesa por "${enc.name}". ¿Seguir?`)) return;
  state.combatants = applyEncounter(state.combatants, enc.monsters, makeId);
  state.round = 1;
  if (!getCombatant(state.currentTurnId)) {
    const first = sortedByInitiative()[0];
    state.currentTurnId = first ? first.id : null;
  }
  selectedId = null;
  undoStack = [];
  saveState();
  render();
  showToast(`Cargado: ${enc.name}`);
}

encListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-enc-act]');
  if (!btn) return;
  const row = btn.closest('.lib-item');
  const enc = encounters[[...row.parentElement.children].indexOf(row)];
  if (!enc) return;
  const act = btn.dataset.encAct;
  if (act === 'load') {
    loadEncounter(enc);
  } else if (act === 'update') {
    const monsters = encounterSnapshot(state.combatants);
    if (!monsters.length) { showToast('No hay enemigos en la mesa'); return; }
    if (!confirm(`¿Reemplazar "${enc.name}" con los ${monsters.length} enemigos de la mesa?`)) return;
    enc.monsters = monsters;
    saveEncounters();
    renderEncounters();
    showToast(`💾 "${enc.name}" actualizado`);
  } else if (act === 'rename') {
    const name = (prompt('Nombre del combate:', enc.name) || '').trim();
    if (!name) return;
    enc.name = name;
    saveEncounters();
    renderEncounters();
  } else if (confirm(`¿Borrar el combate "${enc.name}"?`)) {
    encounters.splice(encounters.indexOf(enc), 1);
    saveEncounters();
    renderEncounters();
  }
});
document.getElementById('enc-save').addEventListener('click', saveCurrentEncounter);
encNameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveCurrentEncounter(); });

document.getElementById('enc-export').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(encounters, null, 2)], { type: 'application/json' }));
  a.download = 'combates-guardados.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
const encImportEl = document.getElementById('enc-import');
document.getElementById('enc-import-btn').addEventListener('click', () => encImportEl.click());
encImportEl.addEventListener('change', async () => {
  const file = encImportEl.files[0];
  encImportEl.value = '';
  if (!file) return;
  const r = parseEncountersImport(await file.text(), makeId);
  if (!r.ok) { showToast(r.error); return; }
  const m = mergeLibrary(encounters, r.items);
  encounters = m.library;
  saveEncounters();
  renderEncounters();
  showToast(`Importados: ${m.added} nuevos, ${m.updated} actualizados`);
});
renderEncounters();

// Pestañas de la columna de armado
const TAB_KEY = 'pagina_combate_dnd_tab';
function showTab(name) {
  if (!['add', 'lib', 'enc', 'party'].includes(name)) name = 'add';
  document.querySelectorAll('.tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
  localStorage.setItem(TAB_KEY, name);
}
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (b) showTab(b.dataset.tab);
});
showTab(localStorage.getItem(TAB_KEY));


// Panel de armado plegable: libera ancho para el detalle durante la partida
const SETUP_KEY = 'pagina_combate_dnd_setup_hidden';
function setSetupHidden(hide) {
  document.body.classList.toggle('setup-hidden', hide);
  document.getElementById('btn-setup').classList.toggle('active', !hide);
  localStorage.setItem(SETUP_KEY, hide ? '1' : '');
}
document.getElementById('btn-setup').addEventListener('click', () => setSetupHidden(!document.body.classList.contains('setup-hidden')));
setSetupHidden(!!localStorage.getItem(SETUP_KEY));

// Atajos: ← / → cambian de turno, D enfoca el daño y C la cura
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.closest && t.closest('input, textarea, select, dialog')) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowright') moveTurn(1);
  else if (k === 'arrowleft') moveTurn(-1);
  else if (k === 'd' || k === 'c') {
    const box = document.querySelector(k === 'd' ? '#focus-section .amount-box.dmg' : '#focus-section .amount-box.heal');
    if (box) { e.preventDefault(); box.focus(); }
  } else return;
});


// Carga la biblioteca y los combates incluidos en el sitio (carpeta datos/)
async function fetchSiteText(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.text() : null;
  } catch (e) { return null; }
}
document.getElementById('site-data').addEventListener('click', async () => {
  const [libTxt, encTxt] = await Promise.all([fetchSiteText('datos/biblioteca.json'), fetchSiteText('datos/combates.json')]);
  if (libTxt === null && encTxt === null) {
    showToast('No se pudieron leer los datos del sitio (solo funciona desde la página publicada)');
    return;
  }
  const parts = [];
  const l = libTxt === null ? null : parseLibraryImport(libTxt, makeId);
  if (l && l.ok) {
    const m = mergeLibrary(library, l.items);
    library = m.library;
    saveLibrary();
    renderLibrary();
    parts.push(`${l.items.length} enemigos`);
  }
  const e = encTxt === null ? null : parseEncountersImport(encTxt, makeId);
  if (e && e.ok) {
    const m = mergeLibrary(encounters, e.items);
    encounters = m.library;
    saveEncounters();
    renderEncounters();
    parts.push(`${e.items.length} combates`);
  }
  showToast(parts.length ? `Cargado del sitio: ${parts.join(' y ')}` : 'Los archivos del sitio no tienen datos válidos');
});
