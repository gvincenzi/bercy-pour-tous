// js/api-eurostat.js
import { storage } from './storage.js';

const ESTAT_BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

const COFOG_LABELS_FR = {
  GF01: 'Services publics généraux & dette',
  GF02: 'Défense',
  GF03: 'Ordre public, police & justice',
  GF04: 'Affaires économiques & transports',
  GF05: 'Protection de l’environnement',
  GF06: 'Logement & aménagements collectifs',
  GF07: 'Santé',
  GF08: 'Culture, loisirs & cultes',
  GF09: 'Enseignement & éducation',
  GF10: 'Protection sociale (retraites, famille, chômage)',
};

const COFOG_SUB_FR = {
  GF0101: 'Organes exécutifs, législatifs & affaires financières',
  GF0102: 'Aide économique extérieure',
  GF0103: 'Services généraux',
  GF0104: 'Recherche fondamentale',
  GF0107: 'Charge de la dette publique',
  GF0108: 'Transferts généraux entre administrations',
  GF0201: 'Défense militaire',
  GF0202: 'Défense civile',
  GF0301: 'Services de police',
  GF0302: 'Services de protection contre l’incendie (SDIS)',
  GF0303: 'Tribunaux & justice',
  GF0304: 'Administration pénitentiaire',
  GF0401: 'Affaires économiques, commerciales & emploi',
  GF0402: 'Agriculture, sylviculture & pêche',
  GF0403: 'Combustibles & énergie',
  GF0405: 'Transports',
  GF0501: 'Gestion des déchets',
  GF0502: 'Gestion des eaux usées',
  GF0503: 'Lutte contre la pollution',
  GF0504: 'Protection de la biodiversité & des paysages',
  GF0601: 'Développement du logement',
  GF0602: 'Développement collectif',
  GF0603: 'Distribution d’eau',
  GF0604: 'Éclairage public',
  GF0701: 'Médicaments & appareillages médicaux',
  GF0702: 'Services ambulatoires (médecine de ville)',
  GF0703: 'Services hospitaliers',
  GF0704: 'Services de santé publique',
  GF0801: 'Services récréatifs & sportifs',
  GF0802: 'Services culturels',
  GF0803: 'Audiovisuel & édition publics',
  GF0901: 'Enseignement préélémentaire & primaire',
  GF0902: 'Enseignement secondaire (collèges, lycées)',
  GF0904: 'Enseignement supérieur',
  GF0906: 'Services annexes à l’enseignement (cantines, transports)',
  GF1001: 'Maladie & invalidité',
  GF1002: 'Vieillesse (retraites)',
  GF1003: 'Survie (pensions de réversion)',
  GF1004: 'Famille & enfants',
  GF1005: 'Chômage',
  GF1006: 'Aides au logement',
  GF1007: 'Exclusion sociale',
};

const RECETTES_ITEMS = [
  { code: 'D61REC', name: 'Cotisations sociales nettes' },
  { code: 'D2REC', name: 'Impôts sur la production & TVA' },
  { code: 'D5REC', name: 'Impôts sur le revenu & le patrimoine' },
  { code: 'D73REC', name: 'Dotations & transferts reçus d’autres administrations' },
  { code: 'P11_P12_P131', name: 'Ventes & redevances de services publics' },
  { code: 'D4REC', name: 'Revenus de la propriété (dividendes, intérêts)' },
  { code: 'D9REC', name: 'Transferts en capital & droits de succession' },
];

/**
 * Décodeur JSON-stat 2.0 : lit la valeur pour un objet de coordonnées { dim: 'code' }
 */
function getJsonStatValue(dataset, coords) {
  const ids = dataset.id || [];
  const sizes = dataset.size || [];
  let index = 0;
  let stride = 1;

  for (let i = ids.length - 1; i >= 0; i--) {
    const dimName = ids[i];
    const dimCat = dataset.dimension?.[dimName]?.category?.index || {};
    const code = coords[dimName];
    const pos = code !== undefined ? dimCat[code] : 0;
    if (pos === undefined) return null;
    index += pos * stride;
    stride *= sizes[i];
  }

  const val = dataset.value?.[String(index)];
  return typeof val === 'number' && Number.isFinite(val) ? val * 1e6 : 0; // MIO_EUR -> €
}

/**
 * Charge les données consolidées d'un secteur Eurostat (S13, S1313, S1314)
 */
export async function fetchSectorSummary(sectorCode) {
  const cacheKey = `estat_sector_${sectorCode}_v1`;
  const cached = storage.getCache(cacheKey);
  if (cached) return cached;

  const cofogCodes = [
    ...Object.keys(COFOG_LABELS_FR),
    ...Object.keys(COFOG_SUB_FR),
  ];

    const expUrl = new URL(`${ESTAT_BASE}/gov_10a_exp`);
  expUrl.searchParams.set('geo', 'FR');
  expUrl.searchParams.set('unit', 'MIO_EUR');
  expUrl.searchParams.set('sector', sectorCode);
  expUrl.searchParams.set('na_item', 'TE');
  expUrl.searchParams.set('lastTimePeriod', '4');
  cofogCodes.forEach((c) => expUrl.searchParams.append('cofog99', c));

  const mainUrl = new URL(`${ESTAT_BASE}/gov_10a_main`);
  mainUrl.searchParams.set('geo', 'FR');
  mainUrl.searchParams.set('unit', 'MIO_EUR');
  mainUrl.searchParams.set('sector', sectorCode);
  mainUrl.searchParams.set('lastTimePeriod', '4');
  ['TE', 'TR', 'B9', ...RECETTES_ITEMS.map((r) => r.code)].forEach((item) =>
    mainUrl.searchParams.append('na_item', item)
  );

  const [expRes, mainRes] = await Promise.all([
    fetch(expUrl.toString()),
    fetch(mainUrl.toString()),
  ]);

  if (!expRes.ok) throw new Error(`Eurostat COFOG HTTP ${expRes.status}`);
  if (!mainRes.ok) throw new Error(`Eurostat Main HTTP ${mainRes.status}`);

  const [expJson, mainJson] = await Promise.all([expRes.json(), mainRes.json()]);
  

  // Détecter la dernière année disponible dans COFOG (généralement 2024)
  const allExpYears = Object.keys(expJson.dimension?.time?.category?.index || {}).sort();
  // Garder uniquement les années qui ont réellement des données COFOG (> 0)
  const expYears = allExpYears.filter((y) =>
    Object.keys(COFOG_LABELS_FR).some((code) =>
      (getJsonStatValue(expJson, {
        freq: 'A',
        unit: 'MIO_EUR',
        sector: sectorCode,
        cofog99: code,
        na_item: 'TE',
        geo: 'FR',
        time: y,
      }) || 0) > 0
    )
  );
  const latestExpYear = expYears[expYears.length - 1];

  // Construire les grandes fonctions COFOG (avec leurs sous-fonctions pour le Focus)
  const missions = Object.entries(COFOG_LABELS_FR)
    .map(([code, label]) => {
      const amounts = {};
      for (const y of expYears) {
        amounts[Number(y)] = getJsonStatValue(expJson, {
          freq: 'A',
          unit: 'MIO_EUR',
          sector: sectorCode,
          cofog99: code,
          na_item: 'TE',
          geo: 'FR',
          time: y,
        }) || 0;
      }

      const subFunctions = Object.entries(COFOG_SUB_FR)
        .filter(([subCode]) => subCode.startsWith(code))
        .map(([subCode, subLabel]) => {
          const subAmounts = {};
          for (const y of expYears) {
            subAmounts[Number(y)] = getJsonStatValue(expJson, {
              freq: 'A',
              unit: 'MIO_EUR',
              sector: sectorCode,
              cofog99: subCode,
              na_item: 'TE',
              geo: 'FR',
              time: y,
            }) || 0;
          }
          return { name: subLabel, amounts: subAmounts };
        })
        .filter((s) => (s.amounts[Number(latestExpYear)] || 0) > 0)
        .sort((a, b) => (b.amounts[Number(latestExpYear)] || 0) - (a.amounts[Number(latestExpYear)] || 0));

      return { code, name: label, amounts, subFunctions };
    })
    .filter((m) => (m.amounts[Number(latestExpYear)] || 0) > 0)
    .sort((a, b) => (b.amounts[Number(latestExpYear)] || 0) - (a.amounts[Number(latestExpYear)] || 0));

  // Construire les recettes sur la même année que les dépenses COFOG (pour un équilibre exact)
  const totalRec = getJsonStatValue(mainJson, {
    freq: 'A',
    unit: 'MIO_EUR',
    sector: sectorCode,
    na_item: 'TR',
    geo: 'FR',
    time: latestExpYear,
  }) || 0;

  const totalDepMain = getJsonStatValue(mainJson, {
    freq: 'A',
    unit: 'MIO_EUR',
    sector: sectorCode,
    na_item: 'TE',
    geo: 'FR',
    time: latestExpYear,
  }) || 0;

  const families = RECETTES_ITEMS.map((item) => {
    const amount = getJsonStatValue(mainJson, {
      freq: 'A',
      unit: 'MIO_EUR',
      sector: sectorCode,
      na_item: item.code,
      geo: 'FR',
      time: latestExpYear,
    }) || 0;
    return {
      name: item.name,
      amount,
      details: [{ name: `${item.name} (Comptes nationaux ${latestExpYear})`, amount }],
    };
  })
    .filter((f) => f.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const sumKnown = families.reduce((s, f) => s + f.amount, 0);
  const reste = totalRec - sumKnown;
  if (reste > 1e8) {
    families.push({
      name: 'Autres recettes & transferts courants',
      amount: reste,
      details: [{ name: 'Solde des autres recettes publiques', amount: reste }],
    });
  }

  const totals = {};
  for (const y of expYears) {
    totals[Number(y)] = getJsonStatValue(mainJson, {
      freq: 'A',
      unit: 'MIO_EUR',
      sector: sectorCode,
      na_item: 'TE',
      geo: 'FR',
      time: y,
    }) || missions.reduce((s, m) => s + (m.amounts[Number(y)] || 0), 0);
  }

  const result = {
    sector: sectorCode,
    year: Number(latestExpYear),
    availableYears: expYears.map(Number),
    modified: expJson.updated || '',
    apiUrls: {
      cofog: expUrl.toString(),
      main: mainUrl.toString(),
    },
    missionsData: {
      totals,
      missions,
    },
    recettesData: {
      total: totalRec,
      totalBrut: totalRec,
      remboursements: 0,
      families,
    },
    totalDepMain,
  };

  storage.setCache(cacheKey, result, 1440);
  return result;
}
