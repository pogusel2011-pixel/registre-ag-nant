import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AssembleeGenerale, Copropriete, EvenementJournal, IsoDate } from '../domain/types';

export interface AGArchivee {
  ag: AssembleeGenerale;
  /** Copropriété telle qu'elle était au moment de l'AG (pour réimprimer le PV). */
  copro: Copropriete;
  clotureeLe: IsoDate;
}

export interface Etat {
  version: 1;
  copro: Copropriete;
  ag: AssembleeGenerale | null;
  historique: AGArchivee[];
  /** Nom de la personne qui saisit (journal d'audit). */
  auteur: string;
}

interface Schema extends DBSchema {
  etat: { key: string; value: Etat };
  /** Journal append-only : insertions uniquement (`add`), jamais `put` ni `delete`. */
  journal: { key: number; value: EvenementJournal };
}

const NOM_BASE = 'registre-ag-nant';
let dbp: Promise<IDBPDatabase<Schema>> | null = null;

function db() {
  dbp ??= openDB<Schema>(NOM_BASE, 1, {
    upgrade(d) {
      d.createObjectStore('etat');
      d.createObjectStore('journal', { keyPath: 'seq' });
    },
  });
  return dbp;
}

export async function chargerEtat(): Promise<Etat | undefined> {
  return (await db()).get('etat', 'courant');
}

export async function enregistrerEtat(e: Etat): Promise<void> {
  await (await db()).put('etat', e, 'courant');
}

export async function chargerJournal(): Promise<EvenementJournal[]> {
  return (await db()).getAll('journal');
}

/** `add` échoue si le numéro existe déjà : un événement ne peut pas être écrasé. */
export async function ajouterAuJournal(e: EvenementJournal): Promise<void> {
  await (await db()).add('journal', e);
}

/** Demande au navigateur de ne pas purger les données (stockage persistant). */
export async function demanderStockagePersistant(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
