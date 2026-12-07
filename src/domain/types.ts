/**
 * Modèle de données — Registre des votes AG, Copropriété du Nant.
 *
 * Convention : toutes les voix / tantièmes sont stockés en CENTIÈMES ENTIERS
 * (75,36 voix → 7536). Aucun calcul de seuil n'utilise de flottant : les
 * comparaisons de fractions se font par produits en croix (voir rules.ts).
 */

/** Nombre entier de centièmes de voix (ex. 7536 = 75,36 voix). */
export type Centiemes = number;

export type Id = string;

/** Horodatage ISO 8601. */
export type IsoDate = string;

// ---------------------------------------------------------------------------
// Copropriété
// ---------------------------------------------------------------------------

export interface Lot {
  id: Id;
  numero: number;
  /** Voix attachées au lot (quote-part des parties communes), en centièmes. */
  tantiemes: Centiemes;
  /** Copropriétaire titulaire du lot. Plusieurs lots peuvent avoir le même. */
  coproprietaireId: Id;
}

/**
 * Lien éventuel avec le syndic. Sert au contrôle des pouvoirs et de la
 * présidence (art. 22 loi 1965 — liste à vérifier sur Légifrance).
 */
export type LienSyndic =
  | 'aucun'
  | 'syndic'
  | 'conjoint_syndic'
  | 'pacs_syndic'
  | 'concubin_syndic'
  | 'ascendant_descendant_syndic'
  | 'prepose_syndic'
  | 'proche_prepose_syndic';

export interface Coproprietaire {
  id: Id;
  nom: string;
  /** Lien avec le syndic autre que « est le syndic » (déduit de `syndic`). */
  lienSyndic: LienSyndic;
}

export type Syndic =
  | { type: 'non_renseigne' }
  | { type: 'coproprietaire'; coproprietaireId: Id }
  | { type: 'externe'; nom: string };

export interface Copropriete {
  nom: string;
  lots: Lot[];
  coproprietaires: Coproprietaire[];
  /**
   * Total des voix du syndicat déclaré (règlement / EDD), en centièmes.
   * `null` = somme des lots. Un écart avec la somme des lots est signalé.
   */
  totalDeclare: Centiemes | null;
  syndic: Syndic;
}

// ---------------------------------------------------------------------------
// Participation (feuille de présence)
// ---------------------------------------------------------------------------

export type ModeParticipation =
  | 'present'
  | 'visio'
  | 'represente'
  | 'correspondance'
  | 'absent';

export type PresenceTiers = 'present' | 'visio' | 'absent';

export type Mandataire =
  | { type: 'coproprietaire'; coproprietaireId: Id }
  | { type: 'tiers'; nom: string; lienSyndic: LienSyndic; presence: PresenceTiers };

export type Choix = 'pour' | 'contre' | 'abstention';

export interface Participation {
  coproprietaireId: Id;
  mode: ModeParticipation;
  /** Renseigné si mode = « represente ». */
  mandataire: Mandataire | null;
  emarge: boolean;
  /** Renseigné si mode = « correspondance ». */
  formulaireRecu: boolean;
  /**
   * Votes du formulaire de vote par correspondance, par résolution.
   * Résolution absente du formulaire → défaillant pour cette résolution.
   */
  votesCorrespondance: Record<Id, Choix>;
}

export type Personne =
  | { type: 'coproprietaire'; coproprietaireId: Id }
  | { type: 'tiers'; nom: string; lienSyndic: LienSyndic };

// ---------------------------------------------------------------------------
// Ordre du jour, scrutins
// ---------------------------------------------------------------------------

export type Majorite = 'art24' | 'art25' | 'art26' | 'unanimite';

/**
 * Origine d'un scrutin :
 * - initial : premier vote de la résolution ;
 * - passerelle_25_1 : second vote à l'art. 24 après échec à l'art. 25 ;
 * - passerelle_26_1 : second vote à l'art. 25 après échec à l'art. 26.
 */
export type OrigineScrutin = 'initial' | 'passerelle_25_1' | 'passerelle_26_1';

export interface Cloture {
  at: IsoDate;
  par: string;
  /**
   * Feuille de présence et paramètres FIGÉS au moment de la clôture : un
   * départ ou une arrivée ultérieurs ne modifient pas un vote déjà clos.
   */
  participations?: Participation[];
  parametres?: ParametresJuridiques;
}

export interface Scrutin {
  id: Id;
  /** 1 = vote initial, 2 = « bis », 3 = « ter » (cascade, si autorisée). */
  rang: number;
  majorite: Majorite;
  origine: OrigineScrutin;
  /** Votes saisis en séance (personnellement ou par mandataire), par copropriétaire. */
  votes: Record<Id, Choix>;
  cloture: Cloture | null;
}

export interface Resolution {
  id: Id;
  numero: number;
  intitule: string;
  /** Majorité de la résolution telle qu'inscrite à l'ordre du jour. */
  majorite: Majorite;
  /** Résolution amendée substantiellement en séance (art. 17-1 A). */
  amendeeEnSeance: boolean;
  /** Scrutins successifs ; le premier est toujours `initial`. */
  scrutins: Scrutin[];
}

// ---------------------------------------------------------------------------
// Paramètres juridiques (points à confirmer, voir README)
// ---------------------------------------------------------------------------

export interface ParametresJuridiques {
  /**
   * Effet d'un amendement substantiel en séance sur les votes par correspondance
   * (art. 17-1 A loi 1965) :
   * - 'tous_contre' : tous les votes par correspondance sur la résolution sont
   *   assimilés à un vote « contre » (spécification fournie) ;
   * - 'pour_defaillant' : seuls les votes « pour » deviennent défaillants
   *   (lecture rencontrée dans certaines sources). À CONFIRMER.
   */
  effetAmendementCorrespondance: 'tous_contre' | 'pour_defaillant';
  /**
   * Formulaire exprimant une abstention : compté comme abstention (false) ou
   * comme vote défavorable (true). À CONFIRMER (art. 17-1 A).
   */
  abstentionCorrespondanceCommeContre: boolean;
  /** Report du vote par correspondance sur le second vote de passerelle. À CONFIRMER. */
  reporterCorrespondanceSecondVote: boolean;
  /**
   * Le second vote à l'art. 25 issu de la passerelle art. 26-1 peut-il ouvrir
   * la passerelle art. 25-1 (troisième vote) ? Spécification : non. À CONFIRMER.
   */
  cascade26Vers251: boolean;
  /**
   * En cas de réduction art. 22 al. 2, les seuils (art. 25, 26, passerelles)
   * sont calculés sur le total réduit (true) ou sur le total déclaré (false).
   * À CONFIRMER.
   */
  seuilsSurTotalReduit: boolean;
}

export const PARAMETRES_PAR_DEFAUT: ParametresJuridiques = {
  effetAmendementCorrespondance: 'tous_contre',
  abstentionCorrespondanceCommeContre: false,
  reporterCorrespondanceSecondVote: true,
  cascade26Vers251: false,
  seuilsSurTotalReduit: true,
};

// ---------------------------------------------------------------------------
// Assemblée générale
// ---------------------------------------------------------------------------

export type StatutAG = 'preparation' | 'en_cours' | 'cloturee';

export interface AssembleeGenerale {
  id: Id;
  date: IsoDate;
  lieu: string;
  statut: StatutAG;
  president: Personne | null;
  secretaire: Personne | null;
  participations: Participation[];
  resolutions: Resolution[];
  parametres: ParametresJuridiques;
  /** Date de la dernière génération du projet de PV. */
  pvGenereLe: IsoDate | null;
  clotureeLe: IsoDate | null;
}

// ---------------------------------------------------------------------------
// Journal d'audit (append-only)
// ---------------------------------------------------------------------------

export type TypeEvenement =
  | 'ag_creee'
  | 'participation_modifiee'
  | 'syndic_modifie'
  | 'copropriete_modifiee'
  | 'ag_modifiee'
  | 'parametres_modifies'
  | 'resolution_supprimee'
  | 'second_vote_supprime'
  | 'resolution_ajoutee'
  | 'resolution_modifiee'
  | 'amendement_modifie'
  | 'vote_saisi'
  | 'vote_modifie'
  | 'vote_efface'
  | 'scrutin_clos'
  | 'scrutin_rouvert'
  | 'second_vote_ouvert'
  | 'pv_genere'
  | 'ag_cloturee';

export interface EvenementJournal {
  seq: number;
  at: IsoDate;
  /** AG concernée, le cas échéant. */
  agId?: Id;
  auteur: string;
  type: TypeEvenement;
  /** Description lisible, en français. */
  libelle: string;
  /** Données techniques (avant / après). */
  details?: Record<string, unknown>;
}
