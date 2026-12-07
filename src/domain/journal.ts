import type { EvenementJournal } from './types';

/**
 * Journal d'audit en ajout seul (append-only).
 * Aucune fonction de modification ni de suppression n'est exposée ; chaque
 * ajout renvoie un NOUVEAU tableau gelé, l'ancien reste intact.
 * La persistance (IndexedDB) n'utilise que des insertions (`add`, jamais `put`).
 */
export type Journal = readonly Readonly<EvenementJournal>[];

export function journalVide(): Journal {
  return Object.freeze([]);
}

export function ajouterEvenement(journal: Journal, e: Omit<EvenementJournal, 'seq'>): Journal {
  const precedent = journal[journal.length - 1];
  if (precedent && e.at < precedent.at) {
    throw new Error('Horodatage antérieur au dernier événement du journal.');
  }
  if (!e.auteur.trim()) throw new Error('Auteur obligatoire pour toute écriture au journal.');
  const evt = Object.freeze({ ...e, seq: (precedent?.seq ?? 0) + 1 });
  return Object.freeze([...journal, evt]);
}

/** Vérifie l'intégrité : numérotation continue et horodatages croissants. */
export function verifierJournal(journal: Journal): { ok: boolean; anomalies: string[] } {
  const anomalies: string[] = [];
  journal.forEach((e, i) => {
    if (e.seq !== i + 1) anomalies.push(`Rupture de numérotation à l’événement ${i + 1} (seq ${e.seq}).`);
    const prev = journal[i - 1];
    if (prev && e.at < prev.at) anomalies.push(`Horodatage non chronologique à l’événement ${e.seq}.`);
  });
  return { ok: anomalies.length === 0, anomalies };
}
