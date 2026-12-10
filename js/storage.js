// js/storage.js
const PREFIX = 'bpt_';

export const storage = {
  /**
   * Sauvegarde une donnée avec une durée de vie (TTL en minutes)
   */
  setCache(key, data, ttlMinutes = 1440) {
    const record = {
      data,
      expiry: Date.now() + ttlMinutes * 60 * 1000,
    };
    try {
      localStorage.setItem(`${PREFIX}cache_${key}`, JSON.stringify(record));
    } catch (e) {
      console.warn('localStorage plein ou indisponible :', e);
    }
  },

  /**
   * Récupère une donnée en cache si elle n'est pas expirée
   */
  getCache(key) {
    const raw = localStorage.getItem(`${PREFIX}cache_${key}`);
    if (!raw) return null;

    try {
      const record = JSON.parse(raw);
      if (Date.now() > record.expiry) {
        localStorage.removeItem(`${PREFIX}cache_${key}`);
        return null;
      }
      return record.data;
    } catch {
      return null;
    }
  },

  /**
   * Vide uniquement les clés de cache
   */
  clearCache() {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`${PREFIX}cache_`))
      .forEach((k) => localStorage.removeItem(k));
  },
};
