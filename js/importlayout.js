// Indeling importeren: geplakte tekst → blokken (gangpaden) en secties.
//
// Formaat, één blok per regel:
//   0: Kruiden > Kruiden & sauzen, Olijfolie en azijn > Kruiden & sauzen
//   Fruit > Groente & fruit          (geen dubbele punt = blok met één sectie van dezelfde naam)
//   # opmerking                      (wordt overgeslagen)
//
// ":" scheidt bloknaam en secties, "," scheidt secties, ">" = valt onder (naam van een standaardsectie).
//
// Puur: geen Firestore en geen DOM. app.js geeft de huidige stand mee en schrijft het plan weg.

export const MAX_NAME = 40;

const squash = (s) => (s || '').trim().replace(/\s+/g, ' ');
export const norm = (s) => squash(s).toLocaleLowerCase('nl');
const cap = (s) => {
  const t = squash(s);
  return t ? t[0].toLocaleUpperCase('nl') + t.slice(1) : t;
};

// Stap 1: tekst → { blocks: [{ name, line, sections: [{ name, parentName, line }] }], errors }
export function parseLayoutText(text) {
  const blocks = [];
  const errors = [];
  (text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const t = raw.trim();
    if (!t || t.startsWith('#')) return;

    const colon = t.indexOf(':');
    let blockName;
    let parts;
    if (colon >= 0) {
      blockName = squash(t.slice(0, colon));
      const rest = t.slice(colon + 1).trim();
      parts = rest ? rest.split(',') : [];
    } else {
      if (t.includes(',')) {
        errors.push({ line, msg: 'Komma zonder dubbele punt. Meerdere secties? Zet de bloknaam ervoor met ":".' });
        return;
      }
      blockName = squash(t.split('>')[0]);
      parts = [t];
    }
    if (!blockName) {
      errors.push({ line, msg: colon >= 0 ? 'Bloknaam ontbreekt vóór de dubbele punt.' : 'Naam ontbreekt vóór de ">".' });
      return;
    }
    if (blockName.length > MAX_NAME) errors.push({ line, msg: `Bloknaam "${blockName}" is langer dan ${MAX_NAME} tekens.` });

    const sections = [];
    for (const p of parts) {
      const bits = p.split('>');
      const name = cap(bits[0]);
      if (!name) {
        errors.push({ line, msg: 'Lege sectienaam. Staat er een komma te veel?' });
        continue;
      }
      if (bits.length > 2) {
        errors.push({ line, msg: `Meer dan één ">" bij ${name}.` });
        continue;
      }
      if (name.length > MAX_NAME) errors.push({ line, msg: `Sectienaam "${name}" is langer dan ${MAX_NAME} tekens.` });
      const parentName = bits.length === 2 ? squash(bits[1]) : '';
      sections.push({ name, parentName, line });
    }
    blocks.push({ name: blockName, line, sections });
  });
  return { blocks, errors };
}

// Stap 2: koppelen aan wat er al is.
// ctx = {
//   standards:   [{ id, key, name }]                     standaardsecties (niet verborgen)
//   candidates:  [{ id, name, custom, key, parentKey }]  hergebruikbaar: eerst de ketensecties, dan algemene
//   disabledIds: [id]                                   staan bij deze winkel uit
// }
// Elke sectie krijgt een kind: 'new' | 'standard' | 'existing' | 'conflict'.
export function analyzeImport(parsed, ctx) {
  const errors = [...parsed.errors];
  const warnings = [];
  const stdByName = new Map(ctx.standards.map((s) => [norm(s.name), s]));
  const stdByKey = new Map(ctx.standards.map((s) => [s.key, s]));
  const candByName = new Map();
  for (const c of ctx.candidates) if (!candByName.has(norm(c.name))) candByName.set(norm(c.name), c);
  const disabled = new Set(ctx.disabledIds || []);
  const seen = new Map();
  let conflicts = 0;

  const blocks = parsed.blocks.map((b) => {
    if (!b.sections.length) warnings.push({ line: b.line, msg: `${b.name} heeft geen secties en blijft dus leeg.` });
    const sections = b.sections.map((s) => {
      const k = norm(s.name);
      if (seen.has(k)) {
        errors.push({ line: s.line, msg: `${s.name} staat ook al in regel ${seen.get(k)}. Een sectie kan maar in één blok.` });
      } else seen.set(k, s.line);

      let parentKey = 'overig';
      let parentNote = null; // null = goed, 'missing' = geen ">", 'unknown' = naam niet gevonden
      if (!s.parentName) parentNote = 'missing';
      else {
        const p = stdByName.get(norm(s.parentName));
        if (p) parentKey = p.key;
        else parentNote = 'unknown';
      }

      const entry = { name: s.name, line: s.line, parentName: s.parentName, parentKey, parentNote };
      const ex = candByName.get(k);
      if (!ex) {
        entry.kind = 'new';
        if (parentNote === 'missing') warnings.push({ line: s.line, msg: `${s.name} heeft geen ">" en komt onder Overig.` });
        if (parentNote === 'unknown')
          warnings.push({ line: s.line, msg: `"${s.parentName}" is geen standaardsectie. ${s.name} komt onder Overig.` });
      } else if (!ex.custom) {
        entry.kind = 'standard';
        entry.id = ex.id;
        entry.key = ex.key;
        entry.name = ex.name;
        if (s.parentName && norm(s.parentName) !== norm(ex.name))
          warnings.push({ line: s.line, msg: `${ex.name} is een standaardsectie. De ">" erachter wordt genegeerd.` });
      } else {
        entry.id = ex.id;
        entry.name = ex.name;
        entry.currentParentKey = ex.parentKey || 'overig';
        entry.currentParentName = stdByKey.get(entry.currentParentKey)?.name || 'Overig';
        entry.general = !ex.chainId;
        if (parentNote === null && parentKey !== entry.currentParentKey) {
          entry.kind = 'conflict';
          entry.conflict = conflicts++;
          entry.newParentName = stdByKey.get(parentKey)?.name || s.parentName;
        } else {
          entry.kind = 'existing';
          if (parentNote === 'unknown')
            warnings.push({ line: s.line, msg: `"${s.parentName}" is geen standaardsectie. ${ex.name} bestaat al en blijft onder ${entry.currentParentName}.` });
        }
      }
      if (entry.id && disabled.has(entry.id)) {
        entry.reenable = true;
        warnings.push({ line: s.line, msg: `${entry.name} stond uit bij deze winkel en wordt weer aangezet.` });
      }
      return entry;
    });
    return { name: b.name, line: b.line, sections };
  });

  return { blocks, errors, warnings, conflicts };
}

// Stap 3: met de keuzes van de gebruiker een plan maken.
// choices[conflictIndex] = { mode: 'keep' | 'overwrite' | 'new', newName }
// mode = 'replace' | 'merge' (alleen nodig als er al een indeling is)
// ctx = analyzeImport-ctx plus {
//   layout: [{ id, name, sectionIds }]  huidige (opgeschoonde) indeling
//   chainSections: [{ id, parentKey }]  bestaande ketensecties van deze keten
//   sectionName: (id) => naam
//   newId: () => blok-id
// }
export function buildPlan(analysis, choices, mode, ctx) {
  const errors = [];
  const notes = [];
  const newSections = [];
  const parentUpdates = [];
  const takenNames = new Set([...ctx.candidates.map((c) => norm(c.name)), ...analysis.blocks.flatMap((b) => b.sections.map((s) => norm(s.name)))]);
  let tmp = 0;

  const blocks = analysis.blocks.map((b) => ({
    name: b.name,
    refs: b.sections.map((s) => {
      if (s.kind === 'new') {
        const t = `t${tmp++}`;
        newSections.push({ tmp: t, name: s.name, parentKey: s.parentKey });
        return { tmp: t };
      }
      if (s.kind === 'conflict') {
        const c = choices[s.conflict] || {};
        if (c.mode === 'overwrite') {
          parentUpdates.push({ id: s.id, name: s.name, before: s.currentParentKey, after: s.parentKey });
          return { id: s.id };
        }
        if (c.mode === 'new') {
          const name = cap(c.newName);
          if (!name) errors.push({ line: s.line, msg: `Geef de nieuwe sectie naast ${s.name} een naam.` });
          else if (name.length > MAX_NAME) errors.push({ line: s.line, msg: `"${name}" is langer dan ${MAX_NAME} tekens.` });
          else if (takenNames.has(norm(name))) errors.push({ line: s.line, msg: `"${name}" bestaat al. Kies een andere naam.` });
          else {
            takenNames.add(norm(name));
            const t = `t${tmp++}`;
            newSections.push({ tmp: t, name, parentKey: s.parentKey });
            return { tmp: t };
          }
          return null;
        }
        if (c.mode !== 'keep') errors.push({ line: s.line, msg: `Kies wat er met ${s.name} moet gebeuren.` });
      }
      return { id: s.id };
    }),
  }));

  // Ketensecties vervangen hun standaardsectie bij deze keten. Een hergebruikte
  // standaardsectie die daardoor wegvalt, zou stil uit de route verdwijnen.
  const updated = new Map(parentUpdates.map((u) => [u.id, u.after]));
  const replaced = new Set(
    [...ctx.chainSections.map((s) => updated.get(s.id) ?? s.parentKey), ...newSections.map((s) => s.parentKey)].filter(
      (k) => k && k !== 'overig',
    ),
  );
  for (const b of analysis.blocks) {
    for (const s of b.sections) {
      if (s.kind === 'standard' && replaced.has(s.key)) {
        errors.push({
          line: s.line,
          msg: `${s.name} is een standaardsectie, maar deze keten heeft er eigen secties onder. Daardoor valt ${s.name} hier weg. Geef hem een andere naam (dan wordt het een eigen sectie).`,
        });
      }
    }
  }

  if (newSections.length + parentUpdates.length > 450)
    errors.push({ line: 0, msg: 'Te veel nieuwe of gewijzigde secties in één keer (max 450). Splits de import op.' });

  if (mode !== 'replace' && mode !== 'merge') errors.push({ line: 0, msg: 'Kies of de huidige indeling vervangen of samengevoegd wordt.' });

  let layout;
  const clean = blocks.map((b) => ({ name: b.name, refs: b.refs.filter(Boolean) }));
  if (mode === 'merge') {
    layout = ctx.layout.map((g) => ({ id: g.id, name: g.name, refs: g.sectionIds.map((id) => ({ id })) }));
    const refKey = (r) => r.id || r.tmp;
    for (const b of clean) {
      const incoming = new Set(b.refs.map(refKey));
      for (const g of layout) {
        const moved = g.refs.filter((r) => incoming.has(refKey(r)) && g.name !== b.name);
        for (const r of moved) notes.push(`${ctx.sectionName(r.id)} verhuist van ${g.name} naar ${b.name}.`);
        if (g.name !== b.name) g.refs = g.refs.filter((r) => !incoming.has(refKey(r)));
      }
      const same = layout.find((g) => g.name === b.name);
      if (same) {
        const have = new Set(same.refs.map(refKey));
        same.refs.push(...b.refs.filter((r) => !have.has(refKey(r))));
      } else layout.push({ id: ctx.newId(), name: b.name, refs: b.refs });
    }
  } else {
    layout = clean.map((b) => ({ id: ctx.newId(), name: b.name, refs: b.refs }));
  }

  // Samenvoegen houdt bestaande blokken: een standaardsectie daarin die nu door
  // ketensecties wordt vervangen, zou stil verdwijnen.
  if (mode === 'merge') {
    const stdById = new Map(ctx.standards.map((x) => [x.id, x]));
    const typed = new Set(analysis.blocks.flatMap((b) => b.sections.filter((x) => x.kind === 'standard').map((x) => x.id)));
    for (const g of layout) {
      for (const r of g.refs) {
        const std = r.id && stdById.get(r.id);
        if (std && !typed.has(std.id) && replaced.has(std.key))
          errors.push({
            line: 0,
            msg: `${std.name} in ${g.name} valt na deze import weg, omdat deze keten er dan eigen secties onder heeft. Haal hem eerst uit de indeling of kies een andere "valt onder".`,
          });
      }
    }
  }

  const reenable = new Set(analysis.blocks.flatMap((b) => b.sections.filter((s) => s.reenable).map((s) => s.id)));
  const disabledSectionIds = (ctx.disabledIds || []).filter((id) => !reenable.has(id));

  return { errors, notes, newSections, parentUpdates, layout, disabledSectionIds };
}
