import { describe, expect, it } from 'vitest';
import { formatPart, formatVoix, parseVoix } from './format';
import { ajouterEvenement, journalVide, verifierJournal } from './journal';

describe('Format fr-FR, 2 décimales', () => {
  it('centièmes → texte', () => {
    expect(formatVoix(7536)).toBe('75,36');
    expect(formatVoix(92556)).toBe('925,56');
    expect(formatVoix(46278)).toBe('462,78');
    expect(formatVoix(0)).toBe('0,00');
    expect(formatVoix(123456)).toBe('1 234,56');
  });
  it('part en %', () => {
    expect(formatPart(46278, 92556)).toBe('50 %');
    expect(formatPart(7536, 92556)).toBe('8,14 %');
  });
  it('saisie → centièmes entiers, sans erreur d’arrondi', () => {
    expect(parseVoix('75,36')).toBe(7536);
    expect(parseVoix('387.42')).toBe(38742);
    expect(parseVoix('462,7')).toBe(46270);
    expect(parseVoix(' 925 ')).toBe(92500);
    expect(parseVoix('0,29')).toBe(29); // 0.29*100 = 28.999… en flottant
    expect(parseVoix('1,234')).toBeNull();
    expect(parseVoix('abc')).toBeNull();
    expect(parseVoix('-3')).toBeNull();
  });
});

describe('Journal d’audit append-only', () => {
  const e = (at: string, libelle = 'x') => ({ at, auteur: 'Secrétaire', type: 'vote_saisi' as const, libelle });

  it('numérote, gèle et ne modifie jamais le journal précédent', () => {
    const j0 = journalVide();
    const j1 = ajouterEvenement(j0, e('2026-12-07T18:00:00Z'));
    const j2 = ajouterEvenement(j1, e('2026-12-07T18:01:00Z'));
    expect(j0).toHaveLength(0);
    expect(j1).toHaveLength(1);
    expect(j2.map((x) => x.seq)).toEqual([1, 2]);
    expect(Object.isFrozen(j2)).toBe(true);
    expect(Object.isFrozen(j2[0])).toBe(true);
    expect(() => (j2 as unknown as unknown[]).push({})).toThrow();
    expect(verifierJournal(j2).ok).toBe(true);
  });

  it('refuse un horodatage antérieur et un auteur vide', () => {
    const j1 = ajouterEvenement(journalVide(), e('2026-12-07T18:00:00Z'));
    expect(() => ajouterEvenement(j1, e('2026-12-07T17:00:00Z'))).toThrow();
    expect(() => ajouterEvenement(j1, { ...e('2026-12-07T18:05:00Z'), auteur: ' ' })).toThrow();
  });

  it('détecte une altération', () => {
    const j = [
      { seq: 1, at: '2026-12-07T18:00:00Z', auteur: 'A', type: 'vote_saisi' as const, libelle: 'a' },
      { seq: 3, at: '2026-12-07T17:00:00Z', auteur: 'A', type: 'vote_saisi' as const, libelle: 'b' },
    ];
    expect(verifierJournal(j).anomalies).toHaveLength(2);
  });
});
