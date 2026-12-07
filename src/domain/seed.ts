import { PARAMETRES_PAR_DEFAUT } from './types';
import type { AssembleeGenerale, Copropriete, IsoDate, Majorite, Resolution } from './types';

/** Date de l'AG indiquée dans la présentation « Règles de vote en copropriété ». */
export const DATE_AG_NANT = '2026-12-19';

/**
 * Données de départ — Copropriété du Nant.
 * Tantièmes réels (présentation) : 75,36 + 387,42 + 537,22 = 1 000,00.
 * Le lot 3 dépasse la moitié : ses voix sont réduites à 462,78 (art. 22 al. 2),
 * d'où une base de calcul de 925,56 voix en AG.
 */
export function coproprieteDuNant(): Copropriete {
  return {
    nom: 'Copropriété du Nant',
    lots: [
      { id: 'lot1', numero: 1, tantiemes: 7536, coproprietaireId: 'c1' },
      { id: 'lot2', numero: 2, tantiemes: 38742, coproprietaireId: 'c2' },
      { id: 'lot3', numero: 3, tantiemes: 53722, coproprietaireId: 'c3' },
    ],
    coproprietaires: [
      // Noms à saisir dans l'application (restent sur l'appareil, hors dépôt).
      { id: 'c1', nom: 'Copropriétaire du lot 1', lienSyndic: 'aucun' },
      { id: 'c2', nom: 'Copropriétaire du lot 2', lienSyndic: 'aucun' },
      { id: 'c3', nom: 'Copropriétaire du lot 3', lienSyndic: 'aucun' },
    ],
    totalDeclare: 100000,
    syndic: { type: 'non_renseigne' },
  };
}

/** Résolutions modèles, modifiables (l'ordre du jour réel n'est pas connu). */
export const RESOLUTIONS_MODELES: ReadonlyArray<{ intitule: string; majorite: Majorite }> = [
  { intitule: 'Élection du président de séance', majorite: 'art24' },
  { intitule: 'Approbation des comptes de l’exercice', majorite: 'art24' },
  { intitule: 'Vote du budget prévisionnel', majorite: 'art24' },
  { intitule: 'Désignation du syndic', majorite: 'art25' },
  { intitule: 'Travaux d’économie d’énergie', majorite: 'art25' },
  { intitule: 'Modification du règlement de copropriété : jouissance des parties communes', majorite: 'art26' },
];

export function nouvelleResolution(id: string, numero: number, intitule: string, majorite: Majorite): Resolution {
  return {
    id,
    numero,
    intitule,
    majorite,
    amendeeEnSeance: false,
    scrutins: [{ id: `${id}-s1`, rang: 1, majorite, origine: 'initial', votes: {}, cloture: null }],
  };
}

export function nouvelleAG(id: string, date: IsoDate, copro: Copropriete): AssembleeGenerale {
  return {
    id,
    date,
    lieu: '',
    statut: 'preparation',
    president: null,
    secretaire: null,
    participations: copro.coproprietaires.map((c) => ({
      coproprietaireId: c.id,
      mode: 'absent',
      mandataire: null,
      emarge: false,
      formulaireRecu: false,
      votesCorrespondance: {},
    })),
    resolutions: RESOLUTIONS_MODELES.map((r, i) => nouvelleResolution(`r${i + 1}`, i + 1, r.intitule, r.majorite)),
    parametres: { ...PARAMETRES_PAR_DEFAUT },
    pvGenereLe: null,
    clotureeLe: null,
  };
}
