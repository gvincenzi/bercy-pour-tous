<p align="center">
  <img src="./icon.svg" width="110" height="110" alt="Logo Bercy Pour Tous" />
</p>

<h1 align="center">💶 Bercy Pour Tous — Observatoire des finances publiques</h1>

<p align="center">
  Tableau de bord (« cockpit ») 100 % statique, sans base de données et PWA pour comprendre en direct où va l'argent public en France (Total consolidé, État, Sécurité sociale et Collectivités locales).
</p>

<p align="center">
  <a href="https://gvincenzi.github.io/bercy-pour-tous/" target="_blank">
    <strong>🌐 Accéder au site en direct : gvincenzi.github.io/bercy-pour-tous</strong>
  </a>
  <br />
  <a href="https://www.data.gouv.fr/reuses/bercy-pour-tous" target="_blank">
    🏛️ Réutilisation officielle sur data.gouv.fr
  </a>
</p>

---

Conçu sans serveur backend ni base de données, le projet interroge directement les **API Open Data de Bercy** (`data.economie.gouv.fr`) et d'**Eurostat / INSEE** (`ec.europa.eu/eurostat`) avec agrégation à chaud dans le navigateur et mise en cache dans le `localStorage`.

## ✨ Fonctionnalités principales

- **4 périmètres en un clic** :
  - **🌍 Total France (Consolidé)** *(vue par défaut)* : l'ensemble de la dépense publique française (Administrations publiques `S13`, consolidé sans doubles comptes).
  - **🏛️ État (Bercy)** : le budget voté/exécuté de l'État détaillé par missions sur les derniers millésimes disponibles (Exécution, LFI et PLF en périmètre PDE).
  - **🏥 Sécurité sociale** (`S1314`) : retraites, santé, famille, chômage et recettes sociales (cotisations, CSG, impôts affectés).
  - **🏘️ Collectivités locales** (`S1313`) : communes, départements et régions (éducation, action sociale, transports, impôts locaux et dotations).
- **Bandeau d'équilibre & « Règle des 1 000 € »** : visualise immédiatement les dépenses, les recettes, le solde et la part financée à crédit (*pour 1 000 € dépensés, X € viennent des recettes et Y € de l'emprunt*).
- **Miroir Recettes vs Dépenses** : bascule instantanée entre **Md€** et **pour 1 000 €**, avec passage transparent du brut au net via les *Remboursements & crédits d'impôt* sur le budget de l'État.
- **Mode Exploration & Filtres** : recherche dynamique insensible aux accents, filtres par tranches de montants et liste à défilement interne.
- **Focus à chaud** : cliquez sur n'importe quelle ligne pour afficher les programmes et la cotation **Budget Vert** (État), les sous-fonctions **COFOG** (Total France, Sécu, Collectivités) ou le détail fiscal (Recettes).
- **Transparence Open Data & Lexique** : tiroir latéral avec les URLs d'API exactes appelées par le navigateur et un lexique budgétaire grand public.
- **Thème Sombre / Clair & Mobile PWA** : interface responsive installable sur smartphone (`manifest.json`).

---

## 🛠️ Stack technique

- **HTML5** sémantique & **PWA** (`manifest.json`)
- **CSS3 modulaire** (Variables CSS, Grid/Flexbox, Glassmorphism, `clamp()`)
- **JavaScript Vanilla (ES6 Modules)** — zéro dépendance, zéro framework
- **Stockage client** : `localStorage` avec expiration (TTL 24h)

---

## 📊 Sources des données (Open Data)

- **Budget de l'État** — Portail [**data.economie.gouv.fr**](https://data.economie.gouv.fr/) (API Explore v2.1, configuration centralisée dans [`js/config.js`](./js/config.js)) :
  - *Budget Vert* (Dépenses en périmètre PDE & cotation écologique).
  - *Recettes du Budget général* (recettes fiscales et non fiscales).
  - *Dépenses selon destination* (remboursements et dégrèvements d'impôts d'État).
- **Total France, Sécurité sociale & Collectivités locales** — API [**Eurostat**](https://ec.europa.eu/eurostat/) (Comptes nationaux transmis par l'INSEE) :
  - `gov_10a_main` (Grands équilibres et recettes par sous-secteur `S13`, `S1313`, `S1314`).
  - `gov_10a_exp` (Dépenses consolidées par fonction internationale `COFOG`).

---

## 🔗 Écosystème citoyen

- 🇫🇷 [**Élysée 2027**](https://gvincenzi.github.io/elysee-2027/) — Observatoire de la campagne présidentielle (sondages, duels, calendrier).

---

## 🚀 Lancer le projet en local

```bash
git clone https://github.com/gvincenzi/bercy-pour-tous.git
cd bercy-pour-tous
python3 -m http.server 8000
Ouvrez ensuite http://localhost:8000 dans votre navigateur.
```

---

## 👤 Auteur & 📄 Licence

[**Giuseppe Vincenzi**](https://gvincenzi.github.io/fr/) — Distribué sous licence **MIT**.