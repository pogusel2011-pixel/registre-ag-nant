import type { Centiemes } from './types';

const FMT_VOIX = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const FMT_PCT = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Affiche des centièmes au format fr-FR à 2 décimales : 7536 → « 75,36 ».
 * Accepte une valeur non entière (seuil théorique, ex. tiers d'un total non
 * divisible) : elle est alors arrondie à l'affichage seulement.
 */
export function formatVoix(c: number): string {
  return FMT_VOIX.format(c / 100).replace(/ | /g, ' ');
}

/** Part en pourcentage : (7536, 92556) → « 8,14 % ». */
export function formatPart(c: Centiemes, total: Centiemes): string {
  if (total <= 0) return '—';
  return `${FMT_PCT.format((c * 100) / total)} %`;
}

/**
 * Convertit une saisie « 75,36 » / « 75.36 » / « 75 » en centièmes entiers.
 * Renvoie null si la saisie est invalide ou comporte plus de 2 décimales.
 */
export function parseVoix(saisie: string): Centiemes | null {
  const s = saisie.trim().replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [ent, dec = ''] = s.split('.');
  return Number(ent) * 100 + Number(dec.padEnd(2, '0'));
}
