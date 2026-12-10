// js/api-budget.js
import { storage } from './storage.js';
import { BUDGET_CONFIG } from './config.js';

/**
 * Trouve un champ dans le schéma Opendatasoft par son nom technique ou son libellé
 */
function findField(fields, patterns) {
  for (const p of patterns) {
    const exact = fields.find(
      (f) =>
        f.name.toLowerCase() === p.toLowerCase() ||
        (f.label && f.label.toLowerCase() === p.toLowerCase())
    );
    if (exact) return exact;
  }
  for (const p of patterns) {
    const partial = fields.find(
      (f) =>
        f.name.toLowerCase().includes(p.toLowerCase()) ||
        (f.label && f.label.toLowerCase().includes(p.toLowerCase()))
    );
    if (partial) return partial;
  }
  return null;
}

/**
 * Parse un montant (gère les nombres, les chaînes avec espaces/virgules, et "ε" / "nc")
 */
function parseAmount(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const cleaned = String(val).replace(/\s+/g, '').replace('€', '').replace(',', '.').trim();
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Récupère et met en cache les métadonnées (champs) d'un jeu de données
 */
export async function fetchDatasetMeta(datasetId) {
  const cacheKey = `meta_${datasetId}`;
  const cached = storage.getCache(cacheKey);
  if (cached) return cached;

  const res = await fetch(`${BUDGET_CONFIG.odsBaseUrl}/${datasetId}`);
  if (!res.ok) throw new Error(`Erreur catalogue Bercy (${datasetId}): HTTP ${res.status}`);
  const data = await res.json();

  const meta = {
    datasetId,
    modified: data.metas?.default?.modified || '',
    title: data.metas?.default?.title || datasetId,
    fields: data.fields || [],
  };

  storage.setCache(cacheKey, meta, 10080); // 7 jours
  return meta;
}

/**
 * Exécute une requête Explore v2.1 /records
 */
async function queryRecords(datasetId, params) {
  const url = new URL(`${BUDGET_CONFIG.odsBaseUrl}/${datasetId}/records`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });

  const res = await fetch(url.toString());
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`API Bercy HTTP ${res.status} : ${errText.slice(0, 140)}`);
  }
  const json = await res.json();
  return {
    rows: json.results || [],
    totalCount: json.total_count ?? 0,
    apiUrl: url.toString(),
  };
}

/**
 * Résout dynamiquement les colonnes clés du dataset des dépenses (Budget Vert)
 */
async function getDepensesMapping() {
  const datasetId = BUDGET_CONFIG.datasets.depenses.id;
  const meta = await fetchDatasetMeta(datasetId);
  const f = meta.fields;

  const yearFields = {};
  for (const y of BUDGET_CONFIG.years) {
    yearFields[y.year] = findField(f, y.fieldPatterns);
  }

  return {
    datasetId,
    meta,
    typeDepense: findField(f, ['type_depense', 'type_de_depense', 'type dépense']),
    mission: findField(f, ['mission']),
    programme: findField(f, ['programme']),
    cotation: findField(f, ['cotation_globale', 'cotation globale']),
    yearFields,
  };
}

/**
 * Agrège toutes les Missions de l'État (Crédits budgétaires) pour tous les millésimes configurés
 */
export async function fetchMissionsSummary() {
  const datasetId = BUDGET_CONFIG.datasets.depenses.id;
  const cacheKey = `missions_${datasetId}`;
  const cached = storage.getCache(cacheKey);
  if (cached) return cached;

  const m = await getDepensesMapping();
  const whereClause = m.typeDepense ? `${m.typeDepense.name} = 'Crédits budgétaires'` : '';

  const validYears = BUDGET_CONFIG.years.filter((y) => m.yearFields[y.year]);
  const lastYear = validYears[validYears.length - 1];

  const allNumeric = validYears.every((y) =>
    ['double', 'int'].includes(m.yearFields[y.year]?.type)
  );

  let missions = [];
  let apiUrl = '';

  if (allNumeric && validYears.length > 0) {
    const selectParts = [
      `${m.mission.name} as mission`,
      ...validYears.map((y) => `sum(${m.yearFields[y.year].name}) as ${y.key}`),
    ];

    const res = await queryRecords(datasetId, {
      select: selectParts.join(', '),
      where: whereClause,
      group_by: m.mission.name,
      order_by: `${lastYear.key} desc`,
      limit: 100,
    });

    apiUrl = res.apiUrl;
    missions = res.rows
      .filter((r) => r.mission)
      .map((r) => {
        const amounts = {};
        for (const y of validYears) {
          amounts[y.year] = parseAmount(r[y.key]);
        }
        return { name: r.mission, amounts };
      });
  } else {
    // Fallback par pagination si les colonnes sont typées 'text'
    const selectCols = [
      m.mission.name,
      ...validYears.map((y) => m.yearFields[y.year].name),
    ].join(', ');

    const first = await queryRecords(datasetId, {
      select: selectCols,
      where: whereClause,
      limit: 100,
      offset: 0,
    });
    apiUrl = first.apiUrl;

    const allRows = [...first.rows];
    const offsets = [];
    for (let off = 100; off < first.totalCount; off += 100) offsets.push(off);

    for (let i = 0; i < offsets.length; i += 4) {
      const batch = offsets.slice(i, i + 4);
      const pages = await Promise.all(
        batch.map((offset) =>
          queryRecords(datasetId, {
            select: selectCols,
            where: whereClause,
            limit: 100,
            offset,
          })
        )
      );
      pages.forEach((p) => allRows.push(...p.rows));
    }

    const acc = new Map();
    for (const r of allRows) {
      const name = r[m.mission.name];
      if (!name) continue;
      if (!acc.has(name)) {
        const amounts = {};
        for (const y of validYears) amounts[y.year] = 0;
        acc.set(name, { name, amounts });
      }
      const entry = acc.get(name);
      for (const y of validYears) {
        entry.amounts[y.year] += parseAmount(r[m.yearFields[y.year].name]);
      }
    }

    missions = Array.from(acc.values()).sort(
      (a, b) => (b.amounts[lastYear.year] || 0) - (a.amounts[lastYear.year] || 0)
    );
  }

  const totals = {};
  for (const y of validYears) {
    totals[y.year] = missions.reduce((s, x) => s + (x.amounts[y.year] || 0), 0);
  }

  const result = {
    source: datasetId,
    modified: m.meta.modified,
    apiUrl,
    totals,
    missions,
  };

  storage.setCache(cacheKey, result, 1440); // 24h
  return result;
}

/**
 * Charge à chaud le détail d'une Mission (Programmes + Cotation Budget Vert)
 */
export async function fetchMissionDetail(missionName) {
  const datasetId = BUDGET_CONFIG.datasets.depenses.id;
  const cacheKey = `mission_${datasetId}_${missionName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const cached = storage.getCache(cacheKey);
  if (cached) return cached;

  const m = await getDepensesMapping();
  const safeMission = missionName.replace(/'/g, "\\'");
  const parts = [`${m.mission.name} = '${safeMission}'`];
  if (m.typeDepense) parts.push(`${m.typeDepense.name} = 'Crédits budgétaires'`);

  const validYears = BUDGET_CONFIG.years.filter((y) => m.yearFields[y.year]);
  const lastYear = validYears[validYears.length - 1];
  const allNumeric = validYears.every((y) =>
    ['double', 'int'].includes(m.yearFields[y.year]?.type)
  );

  let rows = [];
  let apiUrl = '';

  if (allNumeric && m.programme) {
    const groupFields = [m.programme.name, m.cotation?.name].filter(Boolean);
    const selectParts = [
      `${m.programme.name} as prog`,
      m.cotation ? `${m.cotation.name} as cot` : null,
      ...validYears.map((y) => `sum(${m.yearFields[y.year].name}) as ${y.key}`),
    ].filter(Boolean);

    const res = await queryRecords(datasetId, {
      select: selectParts.join(', '),
      where: parts.join(' AND '),
      group_by: groupFields.join(', '),
      limit: 100,
    });

    apiUrl = res.apiUrl;
    rows = res.rows.map((r) => {
      const amounts = {};
      for (const y of validYears) amounts[y.year] = parseAmount(r[y.key]);
      return {
        prog: r.prog || 'Autre programme',
        cot: r.cot || 'Non coté',
        amounts,
      };
    });
  } else {
    const selectParts = [
      m.programme?.name,
      m.cotation?.name,
      ...validYears.map((y) => m.yearFields[y.year]?.name),
    ].filter(Boolean);

    const res = await queryRecords(datasetId, {
      select: selectParts.join(', '),
      where: parts.join(' AND '),
      limit: 100,
    });

    apiUrl = res.apiUrl;
    rows = res.rows.map((r) => {
      const amounts = {};
      for (const y of validYears) {
        amounts[y.year] = parseAmount(r[m.yearFields[y.year]?.name]);
      }
      return {
        prog: r[m.programme?.name] || 'Autre programme',
        cot: r[m.cotation?.name] || 'Non coté',
        amounts,
      };
    });
  }

  const progMap = new Map();
  const greenMap = new Map();

  for (const r of rows) {
    if (!progMap.has(r.prog)) {
      const amounts = {};
      for (const y of validYears) amounts[y.year] = 0;
      progMap.set(r.prog, { name: r.prog, amounts });
    }
    const p = progMap.get(r.prog);
    for (const y of validYears) {
      p.amounts[y.year] += r.amounts[y.year] || 0;
    }

    if (!greenMap.has(r.cot)) {
      greenMap.set(r.cot, { cotation: r.cot, amount: 0 });
    }
    greenMap.get(r.cot).amount += r.amounts[lastYear.year] || 0;
  }

  const detail = {
    mission: missionName,
    apiUrl,
    latestYear: lastYear.year,
    programmes: Array.from(progMap.values()).sort(
      (a, b) => (b.amounts[lastYear.year] || 0) - (a.amounts[lastYear.year] || 0)
    ),
    budgetVert: Array.from(greenMap.values()).sort((a, b) => b.amount - a.amount),
  };

  storage.setCache(cacheKey, detail, 1440);
  return detail;
}

/**
 * Regroupe les lignes fiscales brutes en grandes familles citoyennes
 */
function classifyRecette(label) {
  const n = label.toLowerCase();
  if (n.includes('valeur ajoutée') || n.includes('tva')) return 'Taxe sur la valeur ajoutée (TVA)';
  if (n.includes('impôt sur le revenu') || n.includes('très hauts revenus')) return 'Impôt sur le revenu';
  if (n.includes('sociétés') || n.includes('bénéfices des grandes entreprises')) return 'Impôt sur les sociétés';
  if (n.includes('énergétiques') || n.includes('carburant') || n.includes('électricité') || n.includes('gaz')) {
    return 'Fiscalité sur les énergies';
  }
  if (
    n.includes('succession') ||
    n.includes('décès') ||
    n.includes('vifs') ||
    n.includes('fortune immobilière') ||
    n.includes('enregistrement')
  ) {
    return 'Patrimoine, successions & IFI';
  }
  if (
    n.includes('participations') ||
    n.includes('dividendes') ||
    n.includes('amendes') ||
    n.includes('redevances') ||
    n.includes('jeux') ||
    n.includes('produits')
  ) {
    return 'Recettes non fiscales & dividendes';
  }
  return 'Autres impôts & taxes';
}

/**
 * Récupère le montant des Remboursements et dégrèvements d'impôts d'État
 * pour passer des recettes brutes aux recettes nettes réelles.
 */
async function fetchRemboursementsEtat() {
  const datasetId = BUDGET_CONFIG.datasets.remboursements.id;
  try {
    const meta = await fetchDatasetMeta(datasetId);
    const f = meta.fields;

    const colMission = findField(f, ['libelle_mission', 'libelle mission', 'mission']);
    const colProg = findField(f, ['libelle_programme', 'libelle programme', 'programme']);
    const colCp = findField(f, ['credit_de_paiement', 'credit de paiement', 'cp']);

    if (!colMission || !colCp) return 0;

    const res = await queryRecords(datasetId, {
      select: [colProg ? `${colProg.name} as prog` : null, `sum(${colCp.name}) as total`]
        .filter(Boolean)
        .join(', '),
      where: `${colMission.name} = 'Remboursements et dégrèvements'`,
      group_by: colProg ? colProg.name : undefined,
      limit: 20,
    });

    const rowEtat = res.rows.find((r) =>
      String(r.prog || '').toLowerCase().includes("impôts d'état")
    );
    if (rowEtat) return Math.abs(parseAmount(rowEtat.total));

    return res.rows.reduce((s, r) => s + Math.abs(parseAmount(r.total)), 0);
  } catch (e) {
    console.warn('Impossible de récupérer les remboursements :', e);
    return 0;
  }
}

/**
 * Récupère et agrège les Recettes du Budget général
 * en calculant le passage des recettes brutes aux recettes nettes.
 */
export async function fetchRecettesSummary() {
  const datasetId = BUDGET_CONFIG.datasets.recettes.id;
  const cacheKey = `recettes_${datasetId}`;
  const cached = storage.getCache(cacheKey);
  if (cached) return cached;

  const meta = await fetchDatasetMeta(datasetId);
  const f = meta.fields;

  const colLabel = findField(f, ['libelle', 'libellé', 'recette', 'nature', 'categorie', 'ligne']);
  const colAmount = findField(f, BUDGET_CONFIG.datasets.recettes.amountPatterns);

  // 1. Charger toutes les pages des recettes
  const first = await queryRecords(datasetId, { limit: 100, offset: 0 });
  const allRows = [...first.rows];

  if (first.totalCount > 100) {
    const offsets = [];
    for (let off = 100; off < first.totalCount; off += 100) {
      offsets.push(off);
    }
    const pages = await Promise.all(
      offsets.map((offset) => queryRecords(datasetId, { limit: 100, offset }))
    );
    pages.forEach((p) => allRows.push(...p.rows));
  }

  // 2. Filtrer les lignes (exclure prélèvements sur recettes et totaux)
  let inlineRemboursements = 0;

  const rawItems = allRows
    .map((r) => ({
      name: colLabel ? String(r[colLabel.name] || '').trim() : '',
      amount: colAmount ? parseAmount(r[colAmount.name]) : 0,
    }))
    .filter((x) => {
      if (!x.name || x.amount === 0) return false;
      const lower = x.name.toLowerCase();
      if (lower.startsWith('prélèvement sur les recettes')) return false;
      if (lower.startsWith('total ')) return false;
      if (lower.includes('remboursement') || lower.includes('dégrèvement')) {
        inlineRemboursements += Math.abs(x.amount);
        return false;
      }
      return x.amount > 0;
    });

  // 3. Regrouper par grandes familles citoyennes
  const groupsMap = new Map();
  for (const item of rawItems) {
    const family = classifyRecette(item.name);
    if (!groupsMap.has(family)) {
      groupsMap.set(family, { name: family, amount: 0, details: [] });
    }
    const g = groupsMap.get(family);
    g.amount += item.amount;
    g.details.push(item);
  }

  const families = Array.from(groupsMap.values())
    .map((g) => {
      g.details.sort((a, b) => b.amount - a.amount);
      return g;
    })
    .sort((a, b) => b.amount - a.amount);

  // 4. Calculer le brut, déduire les remboursements d'impôts d'État et obtenir le net
  const totalBrut = families.reduce((s, x) => s + x.amount, 0);
  const rembEtat = await fetchRemboursementsEtat();
  const totalRemb = rembEtat > 0 ? rembEtat : inlineRemboursements;
  const totalNet = Math.max(0, totalBrut - totalRemb);

  const result = {
    source: datasetId,
    modified: meta.modified,
    apiUrl: first.apiUrl,
    totalBrut,
    remboursements: totalRemb,
    total: totalRemb > 0 ? totalNet : totalBrut,
    families,
  };

  storage.setCache(cacheKey, result, 1440);
  return result;
}
