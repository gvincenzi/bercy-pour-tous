<p align="center">
  <img src="./icon.svg" width="110" height="110" alt="Logo Bercy Pour Tous" />
</p>

<h1 align="center">💶 Bercy Pour Tous — Observatoire du budget de l'État</h1>

<p align="center">
  Tableau de bord (« cockpit ») 100 % statique, sans base de données et PWA pour comprendre en direct où va l'argent public et d'où viennent les recettes de l'État français.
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

Conçu sans serveur backend ni base de données, le projet interroge directement les **API Open Data de Bercy** (`data.economie.gouv.fr`) sans serveur backend ni base de données, le projet interroge directement les API Open Data de Bercy (data.economie.gouv.fr) avec agrégation à chaud et mise en cache dans le localStorage du navigateur.

## ✨ Fonctionnalités principales

- **Bandeau d'équilibre & « Règle des 1 000 € »** : visualise immédiatement les dépenses, les recettes nettes, le déficit à emprunter et la proportion financée à crédit (*pour 1 000 € dépensés, X € viennent des recettes et Y € de l'emprunt*).
- **Miroir Recettes vs Dépenses** :
  - **À gauche (Recettes)** : grandes familles fiscales (TVA, Impôt sur le revenu, Impôt sur les sociétés, énergies, patrimoine) et passage transparent du brut au net via les *Remboursements & crédits d'impôt*.
  - **À droite (Dépenses)** : missions de l'État sur les derniers millésimes disponibles (Exécution, LFI et PLF en périmètre PDE), avec bascule instantanée entre **Md€** et **pour 1 000 €**.
- **Mode Exploration (toutes les missions)** : recherche dynamique insensible aux accents, filtres par tranches de montants et liste à défilement interne.
- **Focus à chaud** : cliquez sur n'importe quelle mission ou recette pour afficher ses programmes, son évolution pluriannuelle et sa cotation **Budget Vert** (impact écologique).
- **Transparence Open Data & Lexique** : tiroir latéral avec les requêtes API exactes appelées par le navigateur et un lexique budgétaire grand public.
- **Thème Sombre / Clair & Mobile PWA** : interface responsive installable sur smartphone (`manifest.json`).

---

## 🛠️ Stack technique

- **HTML5** sémantique & **PWA** (`manifest.json`)
- **CSS3 modulaire** (Variables CSS, Grid/Flexbox, Glassmorphism, `clamp()`)
- **JavaScript Vanilla (ES6 Modules)** — zéro dépendance, zéro framework
- **Stockage client** : `localStorage` avec expiration (TTL 24h)

---

## 📊 Sources des données (Open Data)

Les données proviennent exclusivement du portail officiel [**data.economie.gouv.fr**](https://data.economie.gouv.fr/) (API Explore v2.1) et sont centralisées dans [`js/config.js`](./js/config.js) :

- **Dépenses & Budget Vert** : jeu de données *Budget Vert* (Périmètre des dépenses de l'État — PDE).
- **Recettes du Budget général** : jeu de données des recettes fiscales et non fiscales.
- **Remboursements et dégrèvements d'impôts d'État** : jeu de données des dépenses selon destination (passage du brut au net).

---

## 🔗 Écosystème citoyen

- 🇫🇷 [**Élysée 2027**](https://gvincenzi.github.io/elysee-2027/) — Observatoire de la campagne présidentielle (sondages, duels, calendrier).

---

## 🚀 Lancer le projet en local

```bash
git clone https://github.com/gvincenzi/bercy-pour-tous.git
cd bercy-pour-tous
python3 -m http.server 8000
```

Ouvrez ensuite `http://localhost:8000` dans votre navigateur.

---

## 👤 Auteur & 📄 Licence

**Giuseppe Vincenzi** — Distribué sous licence **MIT**.

