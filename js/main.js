// js/main.js
import { storage } from './storage.js';
import { BUDGET_CONFIG } from './config.js';
import { fetchMissionsSummary, fetchMissionDetail, fetchRecettesSummary } from './api-budget.js';

const budgetContainer = document.getElementById('budget-container');
const themeBtn = document.getElementById('theme-btn');

const defaultYearObj =
  BUDGET_CONFIG.years.find((y) => y.isDefault) ||
  BUDGET_CONFIG.years[BUDGET_CONFIG.years.length - 1];

let missionsData = null;
let recettesData = null;
let selectedYear = defaultYearObj.year;
let selectedUnit = 'mde'; // 'mde' | 'per1000'
let selectedItem = null; // { type: 'mission' | 'recette', name: string }

// État du mode Exploration & Filtres des Dépenses
let exploreMissions = false;
let missionQuery = '';
let amountFilter = 'all'; // 'all' | 'gt20' | '5to20' | 'lt5'

const ACRONYMS_FR = {
  PSRCT: 'Dotations aux collectivités locales (PSRCT)',
  PSRUE: "Contribution à l'Union européenne (PSRUE)",
};

const ICON_RECETTE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/></svg>`;
const ICON_DEPENSE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>`;

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

function normalizeText(str) {
  return String(str ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function displayMissionName(raw) {
  return ACRONYMS_FR[raw] || raw;
}

function getMissionAmount(m, year = selectedYear) {
  return m?.amounts?.[year] || 0;
}

function formatMoney(euros, totalDepenses) {
  if (selectedUnit === 'per1000' && totalDepenses > 0) {
    const val = Math.round((euros / totalDepenses) * 1000);
    return `${val} €`;
  }
  const mde = euros / 1e9;
  if (Math.abs(mde) >= 10) return `${mde.toFixed(1)} Md€`;
  if (Math.abs(mde) >= 1) return `${mde.toFixed(2)} Md€`;
  return `${Math.round(euros / 1e6)} M€`;
}

function getMissionColor(name) {
  const n = name.toLowerCase();
  if (n.includes('pension') || n.includes('solidarité')) return '#ec4899';
  if (n.includes('enseignement') || n.includes('recherche')) return '#3b82f6';
  if (n.includes('défense') || n.includes('sécurité')) return '#1d4ed8';
  if (n.includes('écologie')) return '#16a34a';
  if (n.includes('psr') || n.includes('cohésion')) return '#0ea5e9';
  if (n.includes('engagement') || n.includes('dette')) return '#f59e0b';
  return '#6366f1';
}

function getGreenBadgeClass(cotation) {
  const c = String(cotation || '').toLowerCase();
  if (c.includes('défavorable')) return 'green-defav';
  if (c.includes('favorable')) return 'green-fav';
  if (c.includes('mixte')) return 'green-mixte';
  return 'green-neutre';
}

/* ==========================================
   THÈME & SÉLECTEUR DE MILLÉSIME
   ========================================== */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeBtn.innerHTML =
    theme === 'light'
      ? '🌙 <span class="btn-label">Sombre</span>'
      : '☀️ <span class="btn-label">Clair</span>';
}

function initTheme() {
  const saved = localStorage.getItem('bpt_theme') || 'dark';
  applyTheme(saved);
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    localStorage.setItem('bpt_theme', next);
  });
}

function initYearSelector() {
  const container = document.getElementById('year-selector');
  if (container) {
    container.innerHTML = BUDGET_CONFIG.years
      .map(
        (y) =>
          `<button class="seg-btn ${y.year === selectedYear ? 'active' : ''}" data-year="${y.year}">${escapeHtml(y.shortLabel)}</button>`
      )
      .join('');

    container.querySelectorAll('[data-year]').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('[data-year]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedYear = Number(btn.dataset.year);
        renderCockpit();
      });
    });
  }

  const recLabel = document.getElementById('kpi-recettes-label');
  if (recLabel) {
    recLabel.textContent = `Recettes (${BUDGET_CONFIG.datasets.recettes.kpiTag})`;
  }
}

/* ==========================================
   LOGIQUE DE FILTRAGE DES MISSIONS
   ========================================== */
function getSortedMissions() {
  return [...missionsData.missions].sort((a, b) => getMissionAmount(b) - getMissionAmount(a));
}

function getFilteredMissions(sortedMissions) {
  const q = normalizeText(missionQuery.trim());

  return sortedMissions.filter((m) => {
    const label = normalizeText(displayMissionName(m.name));
    if (q && !label.includes(q)) return false;

    const valMde = getMissionAmount(m) / 1e9;
    if (amountFilter === 'gt20' && valMde < 20) return false;
    if (amountFilter === '5to20' && (valMde < 5 || valMde >= 20)) return false;
    if (amountFilter === 'lt5' && valMde >= 5) return false;

    return true;
  });
}

function getAmountPillsMeta(totalDep) {
  if (selectedUnit === 'per1000' && totalDep > 0) {
    const p20 = Math.round((20e9 / totalDep) * 1000);
    const p5 = Math.round((5e9 / totalDep) * 1000);
    return [
      { id: 'all', label: 'Toutes' },
      { id: 'gt20', label: `> ${p20} €` },
      { id: '5to20', label: `${p5}–${p20} €` },
      { id: 'lt5', label: `< ${p5} €` },
    ];
  }
  return [
    { id: 'all', label: 'Toutes' },
    { id: 'gt20', label: '> 20 Md€' },
    { id: '5to20', label: '5 – 20 Md€' },
    { id: 'lt5', label: '< 5 Md€' },
  ];
}

/* ==========================================
   RENDU HERO & MIROIR
   ========================================== */
function renderHero() {
  if (!missionsData || !recettesData) return;

  const totalDep = missionsData.totals[selectedYear] || 0;
  const totalRec = recettesData.total || 0;
  const deficit = Math.max(0, totalDep - totalRec);
  const pctCredit = totalDep > 0 ? Math.round((deficit / totalDep) * 100) : 0;

  document.getElementById('kpi-depenses').textContent = `${(totalDep / 1e9).toFixed(0)} Md€`;
  document.getElementById('kpi-recettes').textContent = `${(totalRec / 1e9).toFixed(0)} Md€`;
  document.getElementById('kpi-solde').textContent = `-${(deficit / 1e9).toFixed(0)} Md€`;

  const recPer1000 = totalDep > 0 ? 1000 - Math.round((deficit / totalDep) * 1000) : 0;
  const defPer1000 = 1000 - recPer1000;

  document.getElementById('rule-1000-bar').innerHTML =
    `Règle des 1 000 € : pour <strong>1 000 €</strong>&nbsp;dépensés, <strong>${recPer1000} €</strong>&nbsp;viennent des recettes et <strong>${defPer1000} €</strong>&nbsp;de l'emprunt (${pctCredit} %)`;

  document.getElementById('hero-mobile-text').textContent =
    `Déficit (${selectedYear}) : -${(deficit / 1e9).toFixed(0)} Md€`;
  document.getElementById('hero-mobile-badge').textContent = `${pctCredit}% à crédit`;

  const recYear = BUDGET_CONFIG.datasets.recettes.year;
  const subtitleEl = document.getElementById('hero-subtitle');
  if (subtitleEl) {
    subtitleEl.innerHTML =
      recYear && selectedYear !== recYear
        ? `<span>Périmètre PDE (hors Sécu &amp; collectivités)</span><span>•</span><span style="color:#fbbf24;">Note : dépenses ${selectedYear} croisées avec recettes ${escapeHtml(BUDGET_CONFIG.datasets.recettes.shortLabel)}</span>`
        : `<span>Périmètre des dépenses de l'État (hors Sécu &amp; collectivités)</span>`;
  }
}

function buildMissionsRowsHtml(sortedMissions) {
  const totalDep = missionsData.totals[selectedYear] || 0;
  const maxMission = Math.max(...sortedMissions.map((m) => getMissionAmount(m)), 1);
  const defaultLimit = window.innerWidth <= 768 ? 5 : 3;

  const isFiltering = exploreMissions || missionQuery.trim() !== '' || amountFilter !== 'all';
  const filtered = isFiltering
    ? getFilteredMissions(sortedMissions)
    : sortedMissions.slice(0, defaultLimit);

  if (!filtered.length) {
    return `<div class="missions-empty">Aucune mission ne correspond à votre filtre.</div>`;
  }

  return filtered
    .map((m) => {
      const rank = sortedMissions.indexOf(m) + 1;
      const val = getMissionAmount(m);
      const pct = totalDep > 0 ? ((val / totalDep) * 100).toFixed(1) : '0.0';
      const color = getMissionColor(m.name);
      const isSel = selectedItem?.type === 'mission' && selectedItem.name === m.name;

      return `
        <div role="button" tabindex="0" class="budget-row ${isSel ? 'selected-cand' : ''}" data-mission="${escapeHtml(m.name)}">
          <div class="rank-num">#${rank}</div>
          <div class="cand-info">
            <span class="budget-name">${escapeHtml(displayMissionName(m.name))}</span>
            <span class="budget-sub">${pct}% du total</span>
          </div>
          <div class="poll-track">
            <div class="poll-fill" style="width:${(val / maxMission) * 100}%; background:${color};"></div>
          </div>
          <div class="poll-pct">${escapeHtml(formatMoney(val, totalDep))}</div>
        </div>
      `;
    })
    .join('');
}

function renderCockpit() {
  if (!missionsData || !recettesData) return;

  renderHero();

  const totalDep = missionsData.totals[selectedYear] || 0;
  const totalRec = recettesData.total || 0;
  const deficit = Math.max(0, totalDep - totalRec);

  const sortedMissions = getSortedMissions();
  if (!selectedItem && sortedMissions.length) {
    selectedItem = { type: 'mission', name: sortedMissions[0].name };
  }

  const maxRecette = Math.max(
    ...recettesData.families.map((f) => f.amount),
    recettesData.remboursements || 0,
    deficit,
    1
  );
  const defaultLimit = window.innerWidth <= 768 ? 5 : 3;
  const isScrollMode = exploreMissions || missionQuery.trim() !== '' || amountFilter !== 'all';
  const filteredCount = isScrollMode
    ? getFilteredMissions(sortedMissions).length
    : Math.min(defaultLimit, sortedMissions.length);
  const pillsMeta = getAmountPillsMeta(totalDep);

  budgetContainer.innerHTML = `
    <div class="polls-stack">
      <!-- COLONNE GAUCHE : RECETTES -->
      <div class="glass-card poll-hero-card" id="card-recettes">
        <div class="poll-carousel-head">
          <div>
            <span class="poll-tour-badge badge-recette">${ICON_RECETTE} Recettes • ${escapeHtml(BUDGET_CONFIG.datasets.recettes.shortLabel)}</span>
            <h3 class="poll-tour-title">D'où vient l'argent ?</h3>
            <div class="poll-subtitle">
              ${
                recettesData.remboursements > 0
                  ? `<span>Brutes : <strong>${(recettesData.totalBrut / 1e9).toFixed(1)} Md€</strong></span><span>•</span><span>Nettes (après remb.) : <strong>${(totalRec / 1e9).toFixed(1)} Md€</strong></span>`
                  : `<span>Recettes nettes : <strong>${(totalRec / 1e9).toFixed(1)} Md€</strong></span>`
              }
            </div>
          </div>
        </div>

        <div class="top5-list">
          ${recettesData.families
            .map((fam, idx) => {
              const isSel = selectedItem?.type === 'recette' && selectedItem.name === fam.name;
              const pct = totalDep > 0 ? ((fam.amount / totalDep) * 100).toFixed(1) : '0.0';
              return `
                <div role="button" tabindex="0" class="budget-row ${isSel ? 'selected-cand' : ''}" data-recette="${escapeHtml(fam.name)}">
                  <div class="rank-num">#${idx + 1}</div>
                  <div class="cand-info">
                    <span class="budget-name">${escapeHtml(fam.name)}</span>
                    <span class="budget-sub">${pct}% des dépenses</span>
                  </div>
                  <div class="poll-track">
                    <div class="poll-fill" style="width:${(fam.amount / maxRecette) * 100}%; background:#10b981;"></div>
                  </div>
                  <div class="poll-pct">${escapeHtml(formatMoney(fam.amount, totalDep))}</div>
                </div>
              `;
            })
            .join('')}

          ${
            recettesData.remboursements > 0
              ? `
                <div class="budget-row" style="cursor:default; opacity:0.85;">
                  <div class="rank-num" style="background:rgba(148,163,184,0.18);color:var(--text-muted);">−</div>
                  <div class="cand-info">
                    <span class="budget-name">Remboursements &amp; crédits d'impôt</span>
                    <span class="budget-sub">Déduits des recettes brutes (TVA, IS, IR)</span>
                  </div>
                  <div class="poll-track">
                    <div class="poll-fill" style="width:${(recettesData.remboursements / maxRecette) * 100}%; background:#64748b;"></div>
                  </div>
                  <div class="poll-pct" style="color:var(--text-muted);">−${escapeHtml(formatMoney(recettesData.remboursements, totalDep))}</div>
                </div>
              `
              : ''
          }

          <div class="budget-row deficit-row">
            <div class="rank-num" style="background:rgba(239,68,68,0.2);color:#f87171;">!</div>
            <div class="cand-info">
              <span class="budget-name" style="color:#f87171;">Emprunt (Déficit à combler)</span>
              <span class="budget-sub">Écart Dépenses − Recettes</span>
            </div>
            <div class="poll-track">
              <div class="poll-fill" style="width:${(deficit / maxRecette) * 100}%; background:#ef4444;"></div>
            </div>
            <div class="poll-pct" style="color:#f87171;">${escapeHtml(formatMoney(deficit, totalDep))}</div>
          </div>
        </div>
      </div>

      <!-- COLONNE DROITE : DÉPENSES + DÉTAIL -->
      <div class="polls-right-col">
        <div class="glass-card poll-hero-card" id="card-depenses">
          <div class="poll-carousel-head" style="flex-direction:row; justify-content:space-between; align-items:flex-end; flex-wrap:wrap;">
            <div>
              <span class="poll-tour-badge badge-depense">${ICON_DEPENSE} Dépenses • ${selectedYear}</span>
              <h3 class="poll-tour-title">Où va l'argent ?</h3>
              <div class="poll-subtitle">
                <span>Total PDE : <strong>${(totalDep / 1e9).toFixed(1)} Md€</strong></span>
                <span>•</span>
                <span id="missions-count-label">${
                  isScrollMode
                    ? `${filteredCount} sur ${sortedMissions.length} missions`
                    : `Top ${defaultLimit} sur ${sortedMissions.length} missions`
                }</span>
              </div>
            </div>

            <button class="action-btn" id="toggle-explore-missions" title="Rechercher et filtrer les missions">
              ${exploreMissions ? `✕ Réduire au Top ${defaultLimit}` : `🔍 Explorer (${sortedMissions.length})`}
            </button>
          </div>

          ${
            exploreMissions
              ? `
                <div class="missions-filter-bar">
                  <div class="missions-search-wrap">
                    <span class="missions-search-ico">🔍</span>
                    <input type="text" id="mission-search-input" placeholder="Filtrer une mission (ex: Défense, Justice, Écologie...)" value="${escapeHtml(missionQuery)}" autocomplete="off" />
                    ${missionQuery ? `<button type="button" class="missions-search-clear" id="mission-search-clear" title="Effacer">✕</button>` : ''}
                  </div>
                  <div class="amount-pills">
                    ${pillsMeta
                      .map(
                        (p) => `
                          <button type="button" class="amount-pill ${amountFilter === p.id ? 'active' : ''}" data-amount-filter="${p.id}">
                            ${escapeHtml(p.label)}
                          </button>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          <div class="top5-list ${isScrollMode ? 'missions-list-scroll' : ''}" id="missions-list">
            ${buildMissionsRowsHtml(sortedMissions)}
          </div>
        </div>

        <!-- FOCUS DYNAMIQUE JUSTE EN DESSOUS -->
        <div class="glass-card candidate-focus-card" id="budget-focus-card">
          <div style="color:var(--text-muted);font-size:0.9rem;">Chargement du détail à chaud...</div>
        </div>
      </div>
    </div>
  `;

  bindCockpitEvents();
  loadFocusPanel();
}

function updateMissionsListOnly() {
  const listEl = document.getElementById('missions-list');
  const countEl = document.getElementById('missions-count-label');
  if (!listEl) return;

  const sortedMissions = getSortedMissions();
  const filtered = getFilteredMissions(sortedMissions);
  listEl.innerHTML = buildMissionsRowsHtml(sortedMissions);

  if (countEl) {
    countEl.textContent = `${filtered.length} sur ${sortedMissions.length} missions`;
  }

  bindRowClicks(listEl);
}

function bindRowClicks(rootEl) {
  const activateRow = (row) => {
    if (row.dataset.mission) {
      selectedItem = { type: 'mission', name: row.dataset.mission };
      if (window.innerWidth <= 768) {
        openDrawer('mission', row.dataset.mission);
      } else {
        updateSelectionHighlight();
        loadFocusPanel();
      }
    } else if (row.dataset.recette) {
      selectedItem = { type: 'recette', name: row.dataset.recette };
      if (window.innerWidth <= 768) {
        openDrawer('recette', row.dataset.recette);
      } else {
        updateSelectionHighlight();
        loadFocusPanel();
      }
    }
  };

  rootEl.querySelectorAll('[data-mission], [data-recette]').forEach((row) => {
    row.addEventListener('click', () => activateRow(row));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activateRow(row);
      }
    });
  });
}

function updateSelectionHighlight() {
  budgetContainer.querySelectorAll('[data-mission]').forEach((row) => {
    row.classList.toggle(
      'selected-cand',
      selectedItem?.type === 'mission' && row.dataset.mission === selectedItem.name
    );
  });
  budgetContainer.querySelectorAll('[data-recette]').forEach((row) => {
    row.classList.toggle(
      'selected-cand',
      selectedItem?.type === 'recette' && row.dataset.recette === selectedItem.name
    );
  });
}

function bindCockpitEvents() {
  bindRowClicks(budgetContainer);

  document.getElementById('toggle-explore-missions')?.addEventListener('click', () => {
    exploreMissions = !exploreMissions;
    if (!exploreMissions) {
      missionQuery = '';
      amountFilter = 'all';
    }
    renderCockpit();
    if (exploreMissions) {
      document.getElementById('mission-search-input')?.focus();
    }
  });

  const searchInput = document.getElementById('mission-search-input');
  searchInput?.addEventListener('input', (e) => {
    missionQuery = e.target.value;
    updateMissionsListOnly();
  });

  document.getElementById('mission-search-clear')?.addEventListener('click', () => {
    missionQuery = '';
    renderCockpit();
    document.getElementById('mission-search-input')?.focus();
  });

  budgetContainer.querySelectorAll('[data-amount-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      amountFilter = btn.dataset.amountFilter;
      budgetContainer.querySelectorAll('[data-amount-filter]').forEach((b) => {
        b.classList.toggle('active', b.dataset.amountFilter === amountFilter);
      });
      updateMissionsListOnly();
    });
  });
}

async function buildFocusHtml(item) {
  const totalDep = missionsData.totals[selectedYear] || 0;

  if (item.type === 'recette') {
    const fam = recettesData.families.find((f) => f.name === item.name);
    if (!fam) return '';
    return `
      <div>
        <span class="focus-kicker-pill badge-recette">${ICON_RECETTE} Focus Recette • Détail fiscal</span>
        <h3 class="focus-name">${escapeHtml(fam.name)}</h3>
        <div class="focus-hint">Total estimé : <strong>${(fam.amount / 1e9).toFixed(2)} Md€</strong> (${fam.details.length} lignes)</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:0.35rem;">
        ${fam.details
          .slice(0, 5)
          .map(
            (d) => `
              <div class="focus-stat-box" style="padding:0.45rem 0.8rem;flex-direction:row;justify-content:space-between;align-items:center;">
                <span style="font-size:0.78rem;font-weight:600;">${escapeHtml(d.name)}</span>
                <span style="font-family:var(--font-mono);font-size:0.84rem;font-weight:700;white-space:nowrap;margin-left:0.5rem;color:#34d399;">
                  ${escapeHtml(formatMoney(d.amount, totalDep))}
                </span>
              </div>
            `
          )
          .join('')}
      </div>
    `;
  }

  const missionObj = missionsData.missions.find((m) => m.name === item.name);
  const firstYear = BUDGET_CONFIG.years[0].year;
  const lastYear = BUDGET_CONFIG.years[BUDGET_CONFIG.years.length - 1].year;
  const valFirst = getMissionAmount(missionObj, firstYear);
  const valLast = getMissionAmount(missionObj, lastYear);
  const evo = valFirst > 0 ? (((valLast - valFirst) / valFirst) * 100).toFixed(1) : '0.0';
  const evoSign = Number(evo) >= 0 ? '+' : '';

  const detail = await fetchMissionDetail(item.name);

  return `
    <div>
      <span class="focus-kicker-pill badge-depense">${ICON_DEPENSE} Focus Dépense • Agrégation à chaud</span>
      <h3 class="focus-name">${escapeHtml(displayMissionName(item.name))}</h3>
      <div class="focus-hint">Évolution ${firstYear} → ${lastYear} : <strong>${evoSign}${evo}%</strong></div>
    </div>

    <div class="focus-stats-grid">
      <div class="focus-stat-box">
        <span class="focus-stat-label">Crédits (${selectedYear})</span>
        <span class="focus-stat-score">${escapeHtml(formatMoney(getMissionAmount(missionObj), totalDep))}</span>
        <span class="focus-stat-meta">${detail.programmes.length} programme(s)</span>
      </div>
      <div class="focus-stat-box">
        <span class="focus-stat-label">Impact Budget Vert (${detail.latestYear})</span>
        <div class="green-pills">
          ${detail.budgetVert
            .slice(0, 4)
            .map((g) => {
              const cls = getGreenBadgeClass(g.cotation);
              const valStr = g.amount >= 1e9
                ? `${(g.amount / 1e9).toFixed(1)} Md€`
                : `${Math.round(g.amount / 1e6)} M€`;
              return `<span class="green-pill ${cls}">${escapeHtml(g.cotation)} <strong>${valStr}</strong></span>`;
            })
            .join('')}
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:0.35rem;">
      <div class="focus-stat-label">Principaux programmes</div>
      ${detail.programmes
        .slice(0, 3)
        .map(
          (p) => `
            <div class="focus-stat-box" style="padding:0.45rem 0.8rem;flex-direction:row;justify-content:space-between;align-items:center;">
              <span style="font-size:0.78rem;font-weight:600;">${escapeHtml(p.name)}</span>
              <span style="font-family:var(--font-mono);font-size:0.84rem;font-weight:700;white-space:nowrap;margin-left:0.5rem;">
                ${escapeHtml(formatMoney(getMissionAmount(p), totalDep))}
              </span>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

async function loadFocusPanel() {
  const focusEl = document.getElementById('budget-focus-card');
  if (!focusEl || !selectedItem) return;

  focusEl.classList.toggle('focus-is-recette', selectedItem.type === 'recette');
  focusEl.classList.toggle('focus-is-depense', selectedItem.type === 'mission');

  try {
    focusEl.innerHTML = await buildFocusHtml(selectedItem);
  } catch (err) {
    focusEl.innerHTML = `<div style="color:var(--rouge);">Erreur détail : ${escapeHtml(err.message)}</div>`;
  }
}

/* ==========================================
   DRAWER LATÉRAL
   ========================================== */
const drawer = document.getElementById('drawer');
const drawerBackdrop = document.getElementById('drawer-backdrop');
const drawerKicker = document.getElementById('drawer-kicker');
const drawerTitle = document.getElementById('drawer-title');
const drawerBody = document.getElementById('drawer-body');
const drawerClose = document.getElementById('drawer-close');

async function openDrawer(tab, param = null) {
  if (tab === 'lexique') {
    drawerKicker.textContent = 'Comprendre en 2 minutes';
    drawerTitle.textContent = 'Lexique budgétaire';
    drawerBody.innerHTML = `
      <div class="glass-card" style="padding:1.3rem;">
        <h3 style="font-family:var(--font-serif);margin-bottom:0.4rem;">État vs Sécurité sociale vs Collectivités</h3>
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          Le budget affiché ici est celui de <strong>l'État seul</strong> (~480 Md€ en périmètre PDE). La dépense publique totale en France (~1 650 Md€) inclut aussi la Sécurité sociale (retraites privées, santé) et les collectivités locales.
        </p>
      </div>
      <div class="glass-card" style="padding:1.3rem;">
        <h3 style="font-family:var(--font-serif);margin-bottom:0.4rem;">Crédits de Paiement (CP)</h3>
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          C'est l'argent réellement décaissé au cours de l'année pour payer les salaires, aides et factures.
        </p>
      </div>
      <div class="glass-card" style="padding:1.3rem;">
        <h3 style="font-family:var(--font-serif);margin-bottom:0.4rem;">Remboursements &amp; crédits d'impôt</h3>
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          Les impôts bruts encaissés par l'État (~524 Md€) incluent des sommes ensuite restituées aux ménages et entreprises (crédits d'impôt, remboursements de TVA). Leur déduction donne les <strong>recettes nettes</strong> réelles.
        </p>
      </div>
      <div class="glass-card" style="padding:1.3rem;">
        <h3 style="font-family:var(--font-serif);margin-bottom:0.4rem;">PSRCT &amp; PSRUE</h3>
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          <strong>Prélèvements sur recettes :</strong> sommes prélevées directement pour financer les collectivités territoriales (PSRCT) et le budget de l'Union européenne (PSRUE).
        </p>
      </div>
    `;
  } else if (tab === 'api') {
    drawerKicker.textContent = 'Transparence Open Data';
    drawerTitle.textContent = 'Requêtes API en direct';

    const formatApiDate = (iso) => {
      if (!iso) return '—';
      const d = new Date(iso);
      return isNaN(d.getTime())
        ? iso
        : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    const { depenses, recettes, remboursements } = BUDGET_CONFIG.datasets;

    const apiBlocks = [
      {
        label: `1. Dépenses & Budget Vert (${depenses.label} — ${depenses.scope})`,
        datasetUrl: `${BUDGET_CONFIG.odsPortalBase}/${depenses.id}/`,
        apiUrl: missionsData?.apiUrl || '',
        modified: formatApiDate(missionsData?.modified),
      },
      {
        label: `2. Recettes du Budget général (${recettes.label})`,
        datasetUrl: `${BUDGET_CONFIG.odsPortalBase}/${recettes.id}/`,
        apiUrl: recettesData?.apiUrl || '',
        modified: formatApiDate(recettesData?.modified),
      },
    ];

    drawerBody.innerHTML = `
      <div class="glass-card" style="padding:1.3rem;display:flex;flex-direction:column;gap:0.6rem;">
        <h3 style="font-family:var(--font-serif);font-size:1.15rem;">Architecture 100 % statique, sans serveur</h3>
        <p style="color:var(--text-muted);font-size:0.88rem;line-height:1.55;">
          Ce site n'utilise ni serveur backend ni base de données. Votre navigateur interroge directement l'API publique <strong>Explore v2.1</strong> de Bercy (<code>data.economie.gouv.fr</code>), agrège les données à chaud puis les met en cache <strong>24h</strong> dans votre <code>localStorage</code>.
          Au clic sur une mission, une requête ciblée est déclenchée directement depuis votre navigateur pour charger ses programmes et sa cotation écologique.
        </p>
      </div>

      ${apiBlocks
        .map(
          (b, i) => `
            <div class="glass-card" style="padding:1.25rem;display:flex;flex-direction:column;gap:0.75rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
                <strong style="font-size:0.92rem;">${escapeHtml(b.label)}</strong>
                <span style="font-family:var(--font-mono);font-size:0.74rem;color:var(--text-muted);">MàJ Bercy : ${escapeHtml(b.modified)}</span>
              </div>

              <a href="${escapeHtml(b.apiUrl || '#')}" target="_blank" rel="noopener"
                 style="font-family:var(--font-mono);font-size:0.73rem;word-break:break-all;background:rgba(148,163,184,0.08);border:1px solid var(--border);padding:0.75rem;border-radius:10px;color:#60a5fa;text-decoration:none;display:block;line-height:1.45;">
                ${escapeHtml(b.apiUrl || 'URL non disponible')} ↗
              </a>

              <div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
                <button type="button" class="action-btn" data-copy-api="${i}">📋 Copier l'URL API</button>
                <a href="${escapeHtml(b.datasetUrl)}" target="_blank" rel="noopener" class="action-btn" style="text-decoration:none;">
                  🏛️ Voir sur data.economie.gouv.fr ↗
                </a>
              </div>
            </div>
          `
        )
        .join('')}

      <div class="glass-card" style="padding:1.25rem;display:flex;flex-direction:column;gap:0.55rem;">
        <strong style="font-size:0.92rem;">3. Remboursements &amp; dégrèvements (passage Brut → Net)</strong>
        <p style="color:var(--text-muted);font-size:0.84rem;line-height:1.5;">
          Soustraits des recettes brutes via le jeu de données officiel <em>${escapeHtml(remboursements.label)}</em>.
        </p>
        <div>
          <a href="${escapeHtml(`${BUDGET_CONFIG.odsPortalBase}/${remboursements.id}/`)}" target="_blank" rel="noopener" class="action-btn" style="text-decoration:none;">
            🏛️ Voir sur data.economie.gouv.fr ↗
          </a>
        </div>
      </div>
    `;

    drawerBody.querySelectorAll('[data-copy-api]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const url = apiBlocks[Number(btn.dataset.copyApi)]?.apiUrl;
        if (!url) return;
        try {
          await navigator.clipboard.writeText(url);
          const original = btn.textContent;
          btn.textContent = '✓ Copiée !';
          setTimeout(() => {
            btn.textContent = original;
          }, 1400);
        } catch {
          window.prompt('Copiez l’URL :', url);
        }
      });
    });
  } else if (tab === 'about') {
    const { depenses, recettes, remboursements } = BUDGET_CONFIG.datasets;
    const latestYear = BUDGET_CONFIG.years[BUDGET_CONFIG.years.length - 1].year;

    drawerKicker.textContent = 'Transparence & Open Source';
    drawerTitle.textContent = 'À propos & Mentions légales';
    drawerBody.innerHTML = `
      <div class="glass-card" style="padding:1.4rem; display:flex; flex-direction:column; gap:0.75rem;">
        <h3 style="font-family:var(--font-serif); font-size:1.25rem;">Projet citoyen & Open Source</h3>
        <p style="color:var(--text-muted); font-size:0.9rem; line-height:1.55;">
          <strong>Bercy Pour Tous</strong> est un observatoire indépendant, gratuit et sans publicité, développé sans affiliation politique ni institutionnelle.
          Son code source est librement accessible et réutilisable sous <strong>licence MIT</strong>.
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:0.6rem; margin-top:0.25rem;">
          <a href="https://github.com/gvincenzi/bercy-pour-tous" target="_blank" rel="noopener" class="action-btn" style="text-decoration:none; flex:0 1 auto;">
            💻 Code source sur GitHub ↗
          </a>
          <a href="https://www.data.gouv.fr/reuses/bercy-pour-tous" target="_blank" rel="noopener" class="action-btn" style="text-decoration:none; flex:0 1 auto;">
            🏛️ Fiche officielle data.gouv.fr ↗
          </a>
        </div>
      </div>

      <div class="glass-card" style="padding:1.4rem; display:flex; flex-direction:column; gap:0.65rem;">
        <h3 style="font-family:var(--font-serif); font-size:1.25rem;">Sources des données (Open Data)</h3>
        <p style="color:var(--text-muted); font-size:0.9rem; line-height:1.55;">
          <strong>Note méthodologique</strong> : le détail granulaire des recettes étant publié jusqu'au ${escapeHtml(recettes.shortLabel)} sur data.economie.gouv.fr, le solde affiché pour ${latestYear} croise les dépenses PLF ${latestYear} avec la structure de recettes ${escapeHtml(recettes.shortLabel)}.
        </p>
        <ul style="color:var(--text-muted); font-size:0.88rem; line-height:1.65; padding-left:1.15rem;">
          <li><strong>Dépenses &amp; Budget Vert :</strong> Jeu de données <em>${escapeHtml(depenses.label)}</em> sur <a href="${escapeHtml(`${BUDGET_CONFIG.odsPortalBase}/${depenses.id}/`)}" target="_blank" rel="noopener" style="color:#60a5fa;">data.economie.gouv.fr</a> (API Explore v2.1).</li>
          <li><strong>Recettes du Budget général :</strong> Jeu de données <em>${escapeHtml(recettes.label)}</em> sur <a href="${escapeHtml(`${BUDGET_CONFIG.odsPortalBase}/${recettes.id}/`)}" target="_blank" rel="noopener" style="color:#60a5fa;">data.economie.gouv.fr</a>.</li>
          <li><strong>Remboursements &amp; dégrèvements :</strong> Jeu de données <em>${escapeHtml(remboursements.label)}</em> sur <a href="${escapeHtml(`${BUDGET_CONFIG.odsPortalBase}/${remboursements.id}/`)}" target="_blank" rel="noopener" style="color:#60a5fa;">data.economie.gouv.fr</a>.</li>
        </ul>
      </div>

      <div class="glass-card" style="padding:1.4rem; display:flex; flex-direction:column; gap:0.6rem;">
        <h3 style="font-family:var(--font-serif); font-size:1.25rem;">Auteur, Licence & Confidentialité</h3>
        <p style="color:var(--text-muted); font-size:0.88rem; line-height:1.55;">
          Conçu et développé par <strong>Giuseppe Vincenzi</strong> • Licence <strong>MIT</strong>.<br>
          <strong>Vie privée :</strong> Ce site ne possède ni base de données, ni outil de suivi, ni cookie publicitaire. Vos préférences (thème, cache) restent strictement stockées dans le <code>localStorage</code> de votre navigateur.
        </p>
      </div>
    `;
  } else if ((tab === 'mission' || tab === 'recette') && param) {
    drawerKicker.textContent = tab === 'mission' ? 'Focus Mission' : 'Focus Recette';
    drawerTitle.textContent = tab === 'mission' ? displayMissionName(param) : param;
    drawerBody.innerHTML = `<div class="skeleton" style="height:200px"></div>`;
    drawerBody.innerHTML = await buildFocusHtml({ type: tab, name: param });
  }

  drawer.classList.add('open');
  drawerBackdrop.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeDrawer() {
  drawer.classList.remove('open');
  drawerBackdrop.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

/* ==========================================
   PARTAGE INTELLIGENT (MOBILE NATIF / DESKTOP MENU)
   ========================================== */
const SHARE_URL = 'https://gvincenzi.github.io/bercy-pour-tous/';
const shareTriggerBtn = document.getElementById('share-trigger-btn');
const sharePopover = document.getElementById('share-popover');
const shareCopyBtn = document.getElementById('share-copy-btn');
const shareCopyLabel = document.getElementById('share-copy-label');

function getSharePayload() {
  const totalDep = missionsData?.totals?.[selectedYear]
    ? `${Math.round(missionsData.totals[selectedYear] / 1e9)} Md€`
    : '480 Md€';

  return {
    title: 'Bercy Pour Tous — Observatoire du budget de l’État',
    text: `Où va l'argent public ? Explorez en direct les ${totalDep} de dépenses de l'État et les recettes fiscales sur Bercy Pour Tous`,
    url: SHARE_URL,
  };
}

function closeSharePopover() {
  if (!sharePopover) return;
  sharePopover.classList.remove('open');
  sharePopover.setAttribute('aria-hidden', 'true');
}

if (shareTriggerBtn && sharePopover) {
  shareTriggerBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const payload = getSharePayload();

    if (window.innerWidth <= 768 && navigator.share) {
      try {
        await navigator.share(payload);
      } catch {
        // Annulé par l'utilisateur
      }
      return;
    }

    document.getElementById('share-x').href =
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(payload.text)}&url=${encodeURIComponent(payload.url)}`;
    document.getElementById('share-linkedin').href =
      `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(`${payload.text} ${payload.url}`)}`;
    document.getElementById('share-whatsapp').href =
      `https://wa.me/?text=${encodeURIComponent(`${payload.text} ${payload.url}`)}`;

    const isOpen = sharePopover.classList.toggle('open');
    sharePopover.setAttribute('aria-hidden', String(!isOpen));
  });

  shareCopyBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      shareCopyLabel.textContent = '✓ Lien copié !';
      setTimeout(() => {
        shareCopyLabel.textContent = 'Copier le lien';
        closeSharePopover();
      }, 1400);
    } catch {
      window.prompt('Copiez le lien :', SHARE_URL);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.share-wrap')) closeSharePopover();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSharePopover();
  });
}

/* ==========================================
   INITIALISATION
   ========================================== */
document.querySelectorAll('[data-unit]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-unit]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedUnit = btn.dataset.unit;
    renderCockpit();
  });
});

document.querySelectorAll('[data-drawer]').forEach((btn) => {
  btn.addEventListener('click', () => openDrawer(btn.dataset.drawer));
});

drawerClose.addEventListener('click', closeDrawer);
drawerBackdrop.addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDrawer();
});

document.getElementById('refresh-btn').addEventListener('click', () => {
  storage.clearCache();
  loadAllData();
});

async function loadAllData() {
  try {
    [missionsData, recettesData] = await Promise.all([
      fetchMissionsSummary(),
      fetchRecettesSummary(),
    ]);
    renderCockpit();
  } catch (err) {
    budgetContainer.innerHTML = `<div class="glass-card" style="padding:2rem;color:var(--rouge)">Erreur Open Data : ${escapeHtml(err.message)}</div>`;
  }
}

initTheme();
initYearSelector();
loadAllData();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker non enregistré :', err);
    });
  });
}
