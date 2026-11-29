// Tekst-hulpjes: snel-toevoegen ontleden, productsleutels, sectie raden.

export const UNITS = [
  { id: 'st', label: 'stuks' },
  { id: 'g', label: 'gram' },
  { id: 'kg', label: 'kilo' },
  { id: 'ml', label: 'ml' },
  { id: 'l', label: 'liter' },
  { id: 'pak', label: 'pak' },
  { id: 'blik', label: 'blik' },
  { id: 'fles', label: 'fles' },
  { id: 'pot', label: 'pot' },
  { id: 'zak', label: 'zak' },
  { id: 'bos', label: 'bos' },
  { id: 'doos', label: 'doos' },
];

const UNIT_ALIASES = {
  st: 'st', stuk: 'st', stuks: 'st', x: 'st',
  g: 'g', gr: 'g', gram: 'g',
  kg: 'kg', kilo: 'kg',
  ml: 'ml',
  l: 'l', liter: 'l', ltr: 'l',
  pak: 'pak', pakken: 'pak', pakje: 'pak', pakjes: 'pak',
  blik: 'blik', blikken: 'blik', blikje: 'blik', blikjes: 'blik',
  fles: 'fles', flessen: 'fles', flesje: 'fles', flesjes: 'fles',
  pot: 'pot', potten: 'pot', potje: 'pot', potjes: 'pot',
  zak: 'zak', zakken: 'zak', zakje: 'zak', zakjes: 'zak',
  bos: 'bos', bossen: 'bos', bosje: 'bos',
  doos: 'doos', dozen: 'doos', doosje: 'doos',
};

export function capitalize(s) {
  const t = s.trim();
  return t ? t[0].toLocaleUpperCase('nl') + t.slice(1) : t;
}

// "500 g wortels" → { qty: 500, unit: 'g', name: 'Wortels' }
// "2 melk"        → { qty: 2, unit: null, name: 'Melk' }
// "melk"          → { qty: null, unit: null, name: 'Melk' }
// "gehakt 500g"   → { qty: 500, unit: 'g', name: 'Gehakt' }
// "1 meel 500g"   → { qty: 1, unit: null, name: 'Meel 500g' } (vooraan gaat voor)
export function parseQuickAdd(raw) {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  const m = text.match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?\s+(.+)$/);
  if (!m) {
    // Hoeveelheid achteraan, alleen mét eenheid: "gehakt 500g", "paprika 2x".
    // Een los getal achteraan ("Paprika 2", "Fanta 1.5") hoort bij de naam.
    const t = text.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)$/);
    const unit = t && UNIT_ALIASES[t[3].toLowerCase()];
    if (unit) return { qty: parseFloat(t[2].replace(',', '.')), unit, name: capitalize(t[1]) };
    return { qty: null, unit: null, name: capitalize(text) };
  }
  const qty = parseFloat(m[1].replace(',', '.'));
  const word = (m[2] || '').toLowerCase();
  if (word && UNIT_ALIASES[word]) return { qty, unit: UNIT_ALIASES[word], name: capitalize(m[3]) };
  const name = word ? `${m[2]} ${m[3]}` : m[3];
  return { qty, unit: null, name: capitalize(name) };
}

// Voor suggesties tijdens het typen: hoeveelheid vooraan of achteraan apart
// houden, zodat "2 mel" zoekt op "mel" en "2 " blijft staan.
// → { before, query, after }
export function splitForSuggest(raw) {
  const text = String(raw || '').replace(/^\s+/, '');
  let before = '';
  let rest = text;
  const lead = rest.match(/^(\d+(?:[.,]\d+)?)(\s*)([a-zA-Z]+)?(\s+)/);
  if (lead) {
    const word = (lead[3] || '').toLowerCase();
    if (!word || UNIT_ALIASES[word]) {
      before = lead[0];
      rest = rest.slice(lead[0].length);
    } else {
      // "2 melk ...": het woord na het getal is geen eenheid maar de naam.
      before = lead[1] + lead[2];
      rest = rest.slice(before.length);
    }
  }
  let after = '';
  if (!before) {
    const tail = rest.match(/^(.+?)(\s+\d+(?:[.,]\d+)?\s*([a-zA-Z]*))$/);
    if (tail && (!tail[3] || UNIT_ALIASES[tail[3].toLowerCase()])) {
      rest = tail[1];
      after = tail[2];
    }
  }
  return { before, query: rest.trim(), after };
}

// Hoeveelheid erbij voor een item dat al op de lijst staat.
// - zelfde telbare eenheid (st, pak, …): optellen (4 st + 3 st = 7 st)
// - gewicht/volume (g, kg, ml, l) of andere eenheid: extra regel (1000 g + 250 g)
// - niks opgegeven: één erbij (telbaar +1, bij gewicht nog een pak van hetzelfde)
// - item had nog geen hoeveelheid: wordt de nieuwe
// add: { qty, unit, parts } → geeft { qty, unit, parts }
const MEASURED = new Set(['g', 'kg', 'ml', 'l']);
export function mergeQty(item, add) {
  const cur =
    Array.isArray(item?.parts) && item.parts.length > 1
      ? item.parts.map((p) => ({ qty: p.qty ?? null, unit: p.unit || 'st' }))
      : item?.qty != null && item.qty !== ''
        ? [{ qty: Number(item.qty), unit: item.unit || 'st' }]
        : [];
  let extra =
    Array.isArray(add?.parts) && add.parts.length > 1
      ? add.parts.map((p) => ({ qty: p.qty ?? null, unit: p.unit || 'st' }))
      : add?.qty != null && add.qty !== ''
        ? [{ qty: Number(add.qty), unit: add.unit || cur[0]?.unit || item?.unit || 'st' }]
        : [];
  if (!extra.length) {
    const last = cur[cur.length - 1];
    if (!last) extra = [{ qty: 2, unit: item?.unit || 'st' }];
    else extra = MEASURED.has(last.unit) ? [{ ...last }] : [{ qty: 1, unit: last.unit }];
    if (!cur.length) return { qty: 2, unit: extra[0].unit, parts: null };
  }
  if (!cur.length) {
    return extra.length > 1 ? { qty: extra[0].qty, unit: extra[0].unit, parts: extra } : { qty: extra[0].qty, unit: extra[0].unit, parts: null };
  }
  const out = cur.map((p) => ({ ...p }));
  for (const e of extra) {
    const same = !MEASURED.has(e.unit) ? out.find((p) => p.unit === e.unit && p.qty != null) : null;
    if (same) same.qty = Math.round((Number(same.qty) + Number(e.qty)) * 1000) / 1000;
    else out.push({ ...e });
  }
  return out.length > 1 ? { qty: out[0].qty, unit: out[0].unit, parts: out } : { qty: out[0].qty, unit: out[0].unit, parts: null };
}

// Sleutel voor het productgeheugen: hoofdletterongevoelig, spaties genormaliseerd.
export function productKey(name) {
  return String(name || '')
    .toLocaleLowerCase('nl')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[/\\]/g, '-')
    .slice(0, 120);
}

// Hoeveelheid van een item: één regel ("500 g") of meerdere
// ("1000 g + 250 g + 250 g (1500 g)"; totaal alleen bij dezelfde eenheid).
export function formatItemQty(item) {
  const parts = Array.isArray(item?.parts) && item.parts.length > 1 ? item.parts : null;
  if (!parts) return formatQty(item?.qty, item?.unit);
  const shown = parts.map((x) => formatQty(x.qty, x.unit)).filter(Boolean);
  if (!shown.length) return '';
  const units = new Set(parts.map((x) => x.unit));
  const allNumbers = parts.every((x) => x.qty != null && x.qty !== '');
  if (units.size === 1 && allNumbers && shown.length > 1) {
    const total = Math.round(parts.reduce((s, x) => s + Number(x.qty), 0) * 1000) / 1000;
    return `${shown.join(' + ')} (${formatQty(total, parts[0].unit)})`;
  }
  return shown.join(' + ');
}

export function formatQty(qty, unit) {
  if (qty == null || qty === '') return '';
  const n = Number(qty);
  const num = Number.isInteger(n) ? String(n) : String(n).replace('.', ',');
  return unit ? `${num} ${unit}` : num;
}

// Sectie raden op basis van woorden. Volgorde telt: specifiek vóór algemeen.
// Korte woorden (≤ 3 tekens) moeten als heel woord voorkomen, langere mogen
// ergens in een samenstelling staan ("rundergehakt" → gehakt).
const RULES = [
  ['vega', ['vega', 'vegetarisch', 'plantaardig', 'tofu', 'tempeh', 'seitan', 'falafel', 'vegan']],
  ['huisdier', ['kattenvoer', 'kattenbak', 'kattengrit', 'kattensnack', 'hondenvoer', 'kat', 'hond', 'brokjes']],
  ['drogisterij', ['shampoo', 'conditioner', 'douchegel', 'zeep', 'tandpasta', 'tandenborstel', 'deo', 'deodorant', 'scheer', 'maandverband', 'tampon', 'wattenschijf', 'zonnebrand', 'paracetamol', 'ibuprofen', 'pleister', 'bodylotion', 'handcrème', 'mondwater', 'flosdraad']],
  ['huishouden', ['toiletpapier', 'wc-papier', 'wc papier', 'keukenrol', 'wasmiddel', 'wasverzachter', 'wasverz', 'vaatwas', 'afwasmiddel', 'schoonmaak', 'allesreiniger', 'vuilniszak', 'afvalzak', 'aluminiumfolie', 'bakpapier', 'vershoudfolie', 'spons', 'batterij', 'lamp', 'theedoek']],
  ['kruiden-sauzen', ['paprikapoeder', 'ketchup', 'mayo', 'mayonaise', 'mosterd', 'saus', 'sambal', 'sojasaus', 'ketjap', 'kokki', 'peper', 'zout', 'kruiden', 'komijn', 'kurkuma', 'oregano', 'pesto', 'dressing', 'curry', 'sriracha', 'kaneel', 'nootmuskaat']],
  ['ontbijt-beleg', ['pindakaas', 'hagelslag', 'jam', 'honing', 'nutella', 'chocopasta', 'cornflakes', 'muesli', 'granola', 'havermout', 'cruesli', 'ontbijtkoek', 'appelstroop', 'vlokken']],
  ['houdbaar', ['kokosmelk', 'tomatenblokjes', 'passata', 'tomatenpuree', 'pasta', 'spaghetti', 'macaroni', 'penne', 'fusilli', 'lasagne', 'rijst', 'noedels', 'mie', 'kikkererwten', 'linzen', 'bouillon', 'meel', 'tarwebloem', 'patentbloem', 'suiker', 'olie', 'azijn', 'tortilla', 'wraps', 'tonijn']],
  ['snacks', ['chips', 'nootjes', 'noten', 'pinda', 'chocolade', 'snoep', 'drop', 'koekjes', 'koek', 'popcorn', 'borrel', 'repen', 'mars', 'snickers']],
  ['dranken', ['appelsap', 'jus', 'cola', 'frisdrank', 'fris', 'water', 'spa', 'sap', 'bier', 'wijn', 'thee', 'koffie', 'energy', 'ranja', 'siroop', 'pepper', 'pepsi', 'fanta', 'sprite', 'ice tea', 'icetea', 'smoothie']],
  ['diepvries', ['diepvries', 'ijs', 'ijsjes', 'pizza', 'friet', 'patat', 'kroket', 'bitterbal', 'loempia', 'doperwten', 'spinazie à la crème']],
  ['groente-fruit', ['sperziebonen', 'appel', 'peer', 'banaan', 'bananen', 'sinaasappel', 'mandarijn', 'citroen', 'limoen', 'druiven', 'aardbei', 'bessen', 'frambo', 'kiwi', 'mango', 'ananas', 'meloen', 'avocado', 'tomaat', 'tomaten', 'trostomaten', 'komkommer', 'paprika', 'ui', 'uien', 'knoflook', 'prei', 'wortel', 'wortels', 'winterpeen', 'broccoli', 'bloemkool', 'spinazie', 'sla', 'rucola', 'courgette', 'aubergine', 'champignon', 'paddenstoel', 'aardappel', 'krieltjes', 'gember', 'peterselie', 'koriander', 'bieslook', 'spruitjes', 'boerenkool', 'andijvie', 'bosui', 'radijs', 'selderij', 'pompoen', 'groente', 'fruit']],
  ['kaas-vleeswaren', ['kaas', 'cheddar', 'mozzarella', 'parmezaan', 'feta', 'brie', 'ham', 'salami', 'rookvlees', 'filet americain', 'leverworst', 'boterhamworst']],
  ['vlees-vis', ['kipfilet', 'kippendij', 'kipnug', 'nuggets', 'kip', 'gehakt', 'biefstuk', 'steak', 'speklap', 'spek', 'bacon', 'rookworst', 'braadworst', 'worst', 'karbonade', 'schnitzel', 'riblap', 'runder', 'varken', 'zalm', 'vis', 'kabeljauw', 'garnalen', 'shoarma', 'hamburger']],
  ['zuivel', ['karnemelk', 'melk', 'yoghurt', 'kwark', 'vla', 'slagroom', 'zure room', 'room', 'roomboter', 'boter', 'margarine', 'eieren', 'ei', 'scharrel', 'crème fraîche', 'creme fraiche', 'skyr', 'chocomel']],
  ['brood', ['brood', 'bolletjes', 'broodjes', 'croissant', 'stokbrood', 'baguette', 'beschuit', 'krentenbol', 'pistolet']],
  ['houdbaar', ['bonen', 'soep', 'blik']],
];

export function guessSectionKey(name) {
  const text = ` ${String(name || '').toLocaleLowerCase('nl')} `;
  const words = text.split(/[^a-zà-ÿ-]+/).filter(Boolean);
  for (const [key, keywords] of RULES) {
    for (const kw of keywords) {
      if (kw.length <= 3 ? words.includes(kw) : text.includes(kw)) return key;
    }
  }
  return 'overig';
}

// "Valt onder" raden voor een sectienaam (bijv. een bord in de winkel).
// Eerst woorden die typisch zijn voor schapnamen, daarna de productgok.
const SECTION_NAME_RULES = [
  ['houdbaar', ['conserven', 'conserve']],
  ['vlees-vis', ['koeling (vlees', 'vlees', 'vis']],
  ['zuivel', ['koeling (zuivel', 'zuivel', 'koeling']],
  ['groente-fruit', ['groente', 'fruit', 'aardappel']],
  ['brood', ['afbakbrood', 'broodvervanger', 'brood', 'bakkerij', 'bake off']],
  ['kruiden-sauzen', ['kruiden', 'specerij', 'saus', 'sauzen', 'olie', 'olien', 'oliën', 'vetten', 'azijn']],
  ['houdbaar', ['soep', 'pasta', 'rijst', 'noedel', 'wereldkeuken', 'conserven', 'blik', 'houdbaar', 'meel', 'bakken']],
  ['snacks', ['chips', 'noten', 'chocola', 'koek', 'snoep', 'snack', 'zoutjes']],
  ['dranken', ['drinken', 'drank', 'frisdrank', 'alcohol', 'bier', 'wijn', 'sap', 'water', 'koffie', 'thee']],
  ['diepvries', ['diepvries', 'vries', 'ijs']],
  ['drogisterij', ['verzorging', 'drogist', 'baby', 'hygiëne', 'hygiene']],
  ['huishouden', ['schoonmaak', 'huishoud', 'was', 'papier']],
  ['huisdier', ['dier', 'kat', 'hond']],
  ['ontbijt-beleg', ['ontbijt', 'beleg', 'cereal', 'muesli', 'broodbeleg']],
  ['kaas-vleeswaren', ['kaas', 'vleeswaren']],
  ['overig', ['actie', 'buitenland', 'non-food', 'nonfood', 'aanbieding']],
];

export function guessParentKey(sectionName) {
  const text = String(sectionName || '').toLocaleLowerCase('nl');
  const words = text.split(/[^a-zà-ÿ-]+/).filter(Boolean);
  for (const [key, kws] of SECTION_NAME_RULES) {
    for (const kw of kws) {
      if (kw.length <= 3 ? words.includes(kw) : text.includes(kw)) return key;
    }
  }
  return guessSectionKey(sectionName);
}

// ---------- indeling importeren ----------

// Letterlijk overnemen: alleen spaties aan begin en eind gaan eraf.
// "Gangpad 1: brood, pasta" → { name: 'Gangpad 1', items: ['brood', 'pasta'] }
// "Fruit"                   → { name: 'Fruit', items: ['Fruit'] }
// "Gangpad 6:"              → { name: 'Gangpad 6', items: [] }   (leeg blok blijft bestaan)
export function parseLayoutText(text) {
  const blocks = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i === -1) {
      blocks.push({ name: line, items: [line] });
      continue;
    }
    const name = line.slice(0, i).trim() || `Blok ${blocks.length + 1}`;
    const items = line
      .slice(i + 1)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    blocks.push({ name, items });
  }
  return blocks;
}

const normName = (s) =>
  String(s || '')
    .toLocaleLowerCase('nl')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '');

function levenshtein(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}

const sim = (a, b) => (a && b ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 0);

// Hoe goed lijkt een getypte naam op een bestaande sectienaam (0..1)?
// Vangt typfouten ("verzorginf") en deelnamen ("snoep" ↔ "Snoep/Snacks").
export function nameSimilarity(typed, existing) {
  const a = normName(typed);
  const b = normName(existing);
  if (!a || !b) return 0;
  if (a === b) return 1;
  let best = sim(a, b);
  const parts = String(existing)
    .split(/[^a-zA-Zà-ÿ0-9]+/)
    .map(normName)
    .filter((p) => p.length >= 3);
  for (const p of parts) best = Math.max(best, sim(a, p) * 0.95);
  return best;
}
