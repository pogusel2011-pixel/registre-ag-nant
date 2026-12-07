import { describe, expect, it } from 'vitest';
import { nettoyer } from './pdf';

describe('PDF : jeu de caractères WinAnsi', () => {
  it('conserve le français', () => {
    expect(nettoyer('Résolution « adoptée » — l’œuvre, 925,56 €')).toBe('Résolution « adoptée » — l’œuvre, 925,56 €');
  });
  it('translittère les lettres hors WinAnsi (ć, đ) et garde š, ž', () => {
    expect(nettoyer('Petrović Kožić Đurić Šimić')).toBe('Petrovic Kožic Duric Šimic');
  });
  it('remplace les symboles mathématiques et espaces fines', () => {
    expect(nettoyer('462,78 ≥ 308,52')).toBe('462,78 >= 308,52');
    expect(nettoyer('a b')).toBe('a b');
  });
});
