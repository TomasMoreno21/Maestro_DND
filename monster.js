// Funciones puras para monstruos personalizados (sin DOM; testeables con Node).
const ABILITIES = ['fue', 'des', 'con', 'int', 'sab', 'car'];
const LIST_KEYS = ['traits', 'actions', 'reactions', 'legendary'];
const LIST_TITLES = { traits: 'Rasgos', actions: 'Acciones', reactions: 'Reacciones', legendary: 'Acciones legendarias' };

function normalizeMonster(m) {
  const old = m.stats && typeof m.stats === 'object' ? m.stats : {};
  m.stats = {};
  ABILITIES.forEach((a) => {
    const n = parseInt(old[a], 10);
    m.stats[a] = Number.isFinite(n) ? n : '';
  });
  ['saves', 'immune', 'vuln'].forEach((k) => {
    if (typeof m[k] !== 'string') m[k] = '';
  });
  LIST_KEYS.forEach((k) => {
    const arr = Array.isArray(m[k]) ? m[k] : [];
    m[k] = arr
      .filter((x) => x && typeof x === 'object')
      .map((x) => ({ name: typeof x.name === 'string' ? x.name : '', text: typeof x.text === 'string' ? x.text : '' }));
  });
  return m;
}

function monsterExtras(m) {
  return {
    stats: { ...m.stats },
    saves: m.saves,
    immune: m.immune,
    vuln: m.vuln,
    traits: m.traits.map((x) => ({ ...x })),
    actions: m.actions.map((x) => ({ ...x })),
    reactions: m.reactions.map((x) => ({ ...x })),
    legendary: m.legendary.map((x) => ({ ...x })),
  };
}

function abilityMod(score) {
  const n = parseInt(score, 10);
  if (!Number.isFinite(n)) return '';
  const mod = Math.floor((n - 10) / 2);
  return (mod >= 0 ? '+' : '') + mod;
}

function statBlockHtml(m, esc) {
  const parts = [];
  const abil = ABILITIES.filter((a) => m.stats[a] !== '');
  if (abil.length) {
    parts.push(`<div class="stat-abilities">${abil.map((a) =>
      `<span>${a.toUpperCase()} ${m.stats[a]} (${abilityMod(m.stats[a])})</span>`).join('')}</div>`);
  }
  [['saves', 'Salvaciones'], ['resist', 'Resistencias'], ['immune', 'Inmunidades'], ['vuln', 'Vulnerabilidades']]
    .forEach(([k, label]) => {
      if (m[k]) parts.push(`<div class="stat-line"><b>${label}:</b> ${esc(m[k])}</div>`);
    });
  LIST_KEYS.forEach((k) => {
    if (!m[k].length) return;
    parts.push(`<div class="stat-section"><h4>${LIST_TITLES[k]}</h4>${m[k].map((x) =>
      `<p><b>${esc(x.name)}${x.name ? '.' : ''}</b> ${esc(x.text)}</p>`).join('')}</div>`);
  });
  return parts.length ? `<div class="stat-block">${parts.join('')}</div>` : '';
}

function uniqueName(base, taken) {
  const lower = taken.map((t) => t.toLowerCase());
  let name = `${base} (copia)`;
  for (let i = 2; lower.includes(name.toLowerCase()); i++) name = `${base} (copia ${i})`;
  return name;
}

function parseLibraryImport(text, makeId) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'El archivo no es un JSON válido' };
  }
  if (!Array.isArray(data)) return { ok: false, error: 'El archivo no contiene una lista de monstruos' };
  const items = data
    .filter((t) => t && typeof t.name === 'string' && t.name.trim())
    .map((t) => normalizeMonster({
      ...t,
      id: makeId(),
      name: t.name.trim(),
      type: 'enemigo',
      maxHp: Math.max(1, parseInt(t.maxHp, 10) || 1),
    }));
  if (!items.length) return { ok: false, error: 'No se encontró ningún monstruo válido en el archivo' };
  return { ok: true, items };
}

function mergeLibrary(lib, items) {
  const library = lib.slice();
  let added = 0;
  let updated = 0;
  items.forEach((t) => {
    const idx = library.findIndex((x) => x.name.toLowerCase() === t.name.toLowerCase());
    if (idx >= 0) {
      library[idx] = { ...t, id: library[idx].id };
      updated++;
    } else {
      library.push(t);
      added++;
    }
  });
  return { library, added, updated };
}

// Combates guardados: solo enemigos, con todos sus datos.
function encounterSnapshot(combatants) {
  return combatants.filter((c) => c.type === 'enemigo').map((c) => ({
    name: c.name, type: 'enemigo', maxHp: c.maxHp, initiative: c.initiative || 0,
    ac: c.ac || 0, speed: c.speed || 0, ficha: c.ficha || '', resist: c.resist || '',
    attacks: (c.attacks || []).map((a) => ({ ...a })), ...monsterExtras(c),
  }));
}

// Reemplaza los enemigos de la mesa por los del combate guardado; los jugadores se conservan.
function applyEncounter(combatants, templates, makeId) {
  const fresh = templates.map((t) => normalizeMonster({
    ...t, ...monsterExtras(normalizeMonster({ ...t })),
    id: makeId(), type: 'enemigo', hp: t.maxHp, temp: 0, conditions: [],
    initiative: t.initiative || 0, attacks: (t.attacks || []).map((a) => ({ ...a })),
  }));
  return combatants.filter((c) => c.type !== 'enemigo').concat(fresh);
}

function parseEncountersImport(text, makeId) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'El archivo no es un JSON válido' };
  }
  if (!Array.isArray(data)) return { ok: false, error: 'El archivo no contiene una lista de combates' };
  const items = data
    .filter((e) => e && typeof e.name === 'string' && e.name.trim())
    .map((e) => ({
      id: makeId(),
      name: e.name.trim(),
      monsters: (Array.isArray(e.monsters) ? e.monsters : [])
        .filter((m) => m && typeof m.name === 'string' && m.name.trim())
        .map((m) => normalizeMonster({ ...m, type: 'enemigo', maxHp: Math.max(1, parseInt(m.maxHp, 10) || 1) })),
    }));
  if (!items.length) return { ok: false, error: 'No se encontró ningún combate válido en el archivo' };
  return { ok: true, items };
}

if (typeof module !== 'undefined') {
  module.exports = { ABILITIES, LIST_KEYS, normalizeMonster, monsterExtras, abilityMod, statBlockHtml, uniqueName, parseLibraryImport, mergeLibrary, encounterSnapshot, applyEncounter, parseEncountersImport };
}
