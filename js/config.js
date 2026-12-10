// js/config.js
export const BUDGET_CONFIG = {
  odsBaseUrl: 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets',
  odsPortalBase: 'https://data.economie.gouv.fr/explore/dataset',

  datasets: {
    depenses: {
      id: 'plf-2026-budget-vert',
      label: 'PLF 2026 — Budget Vert',
      scope: 'Périmètre PDE',
    },
    recettes: {
      id: 'plf25-recettes-du-budget-general',
      year: 2025,
      label: 'PLF 2025 — Recettes du budget général',
      shortLabel: 'PLF 2025',
      kpiTag: 'PLF 25',
      amountPatterns: ['plf', 'montant', 'evaluation', 'prévision', 'cp', '2025'],
    },
    remboursements: {
      id: 'plf25-depenses-2025-selon-destination',
      label: 'PLF 2025 — Dépenses selon destination',
    },
  },

  // Millésimes disponibles dans le dataset des dépenses (du plus ancien au plus récent)
  years: [
    {
      year: 2024,
      key: 'cp2024',
      shortLabel: 'Exéc. 2024',
      fieldPatterns: ['execution_2024', 'exécution 2024', '2024'],
    },
    {
      year: 2025,
      key: 'cp2025',
      shortLabel: 'LFI 2025',
      fieldPatterns: ['lfi_2025', 'lfi 2025', '2025'],
      isDefault: true,
    },
    {
      year: 2026,
      key: 'cp2026',
      shortLabel: 'PLF 2026',
      fieldPatterns: ['plf_2026', 'plf 2026', '2026'],
    },
  ],
};
