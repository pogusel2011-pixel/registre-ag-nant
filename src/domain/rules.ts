/**
 * rules.ts — Règles de la loi n° 65-557 du 10 juillet 1965 et du décret
 * n° 67-223 du 17 mars 1967 appliquées au registre des votes d'AG.
 *
 * Module PUR : aucune dépendance UI, aucun accès à l'horloge ni au stockage.
 * Toutes les voix sont en centièmes entiers ; les seuils fractionnaires
 * (1/2, 1/3, 2/3, 10 %) sont testés par produits en croix, sans arrondi.
 *
 * Chaque règle cite son article. Les points marqués « À CONFIRMER » sont
 * repris dans le README et doivent être vérifiés sur Légifrance.
 */
import { formatVoix } from './format';
import type {
  AssembleeGenerale,
  Centiemes,
  Choix,
  Copropriete,
  Coproprietaire,
  Id,
  IsoDate,
  LienSyndic,
  Lot,
  Majorite,
  Mandataire,
  OrigineScrutin,
  ParametresJuridiques,
  Participation,
  Personne,
  Resolution,
  Scrutin,
} from './types';

export class ErreurRegle extends Error {
  constructor(
    message: string,
    readonly article?: string,
  ) {
    super(message);
    this.name = 'ErreurRegle';
  }
}

// ===========================================================================
// 0. Aide réglementaire (affichée dans l'interface)
// ===========================================================================

export interface AideMajorite {
  libelle: string;
  article: string;
  regle: string;
}

export const AIDE_MAJORITE: Record<Majorite, AideMajorite> = {
  art24: {
    libelle: 'Majorité simple',
    article: 'Art. 24 loi 1965',
    regle:
      'Adoptée si les voix « pour » dépassent les voix « contre » des copropriétaires présents, représentés ou ayant voté par correspondance. Abstentions et défaillants ne sont pas comptés. L’égalité vaut rejet.',
  },
  art25: {
    libelle: 'Majorité absolue',
    article: 'Art. 25 loi 1965',
    regle:
      'Adoptée si les voix « pour » dépassent strictement la moitié des voix de tous les copropriétaires, absents compris. Si le projet recueille au moins le tiers des voix, second vote immédiat à la majorité de l’art. 24 (art. 25-1).',
  },
  art26: {
    libelle: 'Double majorité',
    article: 'Art. 26 loi 1965',
    regle:
      'Adoptée si la majorité des membres du syndicat vote « pour » et que ces votes représentent au moins les deux tiers des voix de tous les copropriétaires. À défaut, si la moitié des membres présents, représentés ou votant par correspondance a voté « pour » en représentant au moins le tiers des voix, second vote immédiat à la majorité de l’art. 25 (art. 26-1).',
  },
  unanimite: {
    libelle: 'Unanimité',
    article: 'Loi 1965 (unanimité)',
    regle:
      'Adoptée seulement si tous les copropriétaires du syndicat, absents compris, votent « pour ».',
  },
};

export function libelleMajorite(m: Majorite): string {
  const a = AIDE_MAJORITE[m];
  return m === 'unanimite' ? a.libelle : `${a.libelle} (${a.article.replace(' loi 1965', '')})`;
}

// ===========================================================================
// 1. Voix — art. 22 al. 2 (réduction au-delà de la moitié)
// ===========================================================================

export interface VoixCoproprietaire {
  coproprietaireId: Id;
  lots: Lot[];
  /** Somme des tantièmes de ses lots (cumul si plusieurs lots — art. 22). */
  voixBrutes: Centiemes;
  /** Voix après réduction éventuelle de l'art. 22 al. 2. */
  voix: Centiemes;
  reduit: boolean;
}

export interface Repartition {
  parCopro: Map<Id, VoixCoproprietaire>;
  /** Somme des tantièmes des lots. */
  totalLots: Centiemes;
  /** Total de référence : total déclaré, ou somme des lots. */
  totalReference: Centiemes;
  /** Total servant aux seuils (art. 25, 26, passerelles). */
  totalSeuils: Centiemes;
  /** Nombre de membres du syndicat (copropriétaires distincts — art. 26). */
  nbMembres: number;
  reduction: { coproprietaireId: Id; avant: Centiemes; apres: Centiemes } | null;
  /** Copropriétaires détenant EXACTEMENT la moitié des voix (pas de réduction). */
  exactementMoitie: Id[];
}

export function calculerVoix(copro: Copropriete, params: ParametresJuridiques): Repartition {
  const parCopro = new Map<Id, VoixCoproprietaire>();
  for (const lot of copro.lots) {
    if (!Number.isInteger(lot.tantiemes) || lot.tantiemes < 0) {
      throw new ErreurRegle(`Tantièmes invalides pour le lot ${lot.numero} (centièmes entiers attendus).`);
    }
    const v = parCopro.get(lot.coproprietaireId) ?? {
      coproprietaireId: lot.coproprietaireId,
      lots: [],
      voixBrutes: 0,
      voix: 0,
      reduit: false,
    };
    v.lots.push(lot);
    v.voixBrutes += lot.tantiemes;
    v.voix = v.voixBrutes;
    parCopro.set(lot.coproprietaireId, v);
  }
  // Un copropriétaire sans voix n'est pas membre votant.
  for (const [id, v] of parCopro) if (v.voixBrutes === 0) parCopro.delete(id);

  const totalLots = copro.lots.reduce((s, l) => s + l.tantiemes, 0);
  const totalReference = copro.totalDeclare ?? totalLots;

  // Art. 22 al. 2 : « lorsqu'un copropriétaire possède une quote-part des
  // parties communes supérieure à la moitié, le nombre de voix dont il dispose
  // est réduit à la somme des voix des autres copropriétaires ».
  // « Supérieure à la moitié » : strictement. 50 % pile → aucune réduction.
  let reduction: Repartition['reduction'] = null;
  const exactementMoitie: Id[] = [];
  for (const v of parCopro.values()) {
    if (2 * v.voixBrutes > totalReference) {
      const autres = totalLots - v.voixBrutes;
      reduction = { coproprietaireId: v.coproprietaireId, avant: v.voixBrutes, apres: autres };
      v.voix = autres;
      v.reduit = true;
    } else if (2 * v.voixBrutes === totalReference) {
      exactementMoitie.push(v.coproprietaireId);
    }
  }

  const totalEffectif = [...parCopro.values()].reduce((s, v) => s + v.voix, 0);
  // À CONFIRMER : en cas de réduction, seuils calculés sur le total réduit.
  const totalSeuils = reduction && params.seuilsSurTotalReduit ? totalEffectif : totalReference;

  return {
    parCopro,
    totalLots,
    totalReference,
    totalSeuils,
    nbMembres: parCopro.size,
    reduction,
    exactementMoitie,
  };
}

// ===========================================================================
// 2. Seuils (produits en croix, aucun arrondi)
// ===========================================================================

/** v > total / 2 (art. 25 : « majorité des voix de tous les copropriétaires »). */
export const depasseMoitie = (v: Centiemes, total: Centiemes): boolean => 2 * v > total;
/** v ≥ total / 3 (passerelles art. 25-1 et 26-1). */
export const atteintTiers = (v: Centiemes, total: Centiemes): boolean => 3 * v >= total;
/** v ≥ 2 × total / 3 (art. 26). */
export const atteintDeuxTiers = (v: Centiemes, total: Centiemes): boolean => 3 * v >= 2 * total;
/** v ≤ 10 % du total (art. 22, délégations de vote). */
export const auPlusDixPourcent = (v: Centiemes, total: Centiemes): boolean => 10 * v <= total;

/** Valeurs théoriques des seuils, pour affichage (peuvent être non entières). */
export function seuilsTheoriques(total: Centiemes) {
  return {
    moitie: total / 2,
    tiers: total / 3,
    deuxTiers: (2 * total) / 3,
    dixPourcent: total / 10,
  };
}

// ===========================================================================
// 3. Lien avec le syndic — art. 22
// ===========================================================================

/**
 * Art. 22 : ne peuvent ni recevoir de mandat ni présider l'assemblée le
 * syndic, son conjoint, son partenaire de PACS, (son concubin, ses ascendants
 * et descendants — À CONFIRMER), ses préposés (et leurs proches — À CONFIRMER).
 */
export const LIENS_INTERDITS: ReadonlySet<LienSyndic> = new Set<LienSyndic>([
  'syndic',
  'conjoint_syndic',
  'pacs_syndic',
  'concubin_syndic',
  'ascendant_descendant_syndic',
  'prepose_syndic',
  'proche_prepose_syndic',
]);

export const LIBELLE_LIEN: Record<LienSyndic, string> = {
  aucun: 'aucun lien',
  syndic: 'le syndic',
  conjoint_syndic: 'le conjoint du syndic',
  pacs_syndic: 'le partenaire de PACS du syndic',
  concubin_syndic: 'le concubin du syndic',
  ascendant_descendant_syndic: 'un ascendant ou descendant du syndic',
  prepose_syndic: 'un préposé du syndic',
  proche_prepose_syndic: 'un proche d’un préposé du syndic',
};

function estSyndic(copro: Copropriete, coproprietaireId: Id): boolean {
  return copro.syndic.type === 'coproprietaire' && copro.syndic.coproprietaireId === coproprietaireId;
}

/** Lien effectif d'une personne avec le syndic (déduit de la désignation du syndic). */
export function lienAvecSyndic(copro: Copropriete, p: Personne | Mandataire): LienSyndic {
  if (p.type === 'coproprietaire') {
    if (estSyndic(copro, p.coproprietaireId)) return 'syndic';
    return trouverCopro(copro, p.coproprietaireId)?.lienSyndic ?? 'aucun';
  }
  return p.lienSyndic;
}

// ===========================================================================
// 4. Contrôle des pouvoirs et de la présidence — art. 22
// ===========================================================================

export type NiveauControle = 'ok' | 'erreur' | 'avertissement' | 'info';

export interface Controle {
  niveau: NiveauControle;
  code: string;
  message: string;
  article: string;
  /** Erreur empêchant l'ouverture / la clôture des votes. */
  bloquant: boolean;
}

function trouverCopro(copro: Copropriete, id: Id): Coproprietaire | undefined {
  return copro.coproprietaires.find((c) => c.id === id);
}

export function nomCopro(copro: Copropriete, id: Id): string {
  return trouverCopro(copro, id)?.nom ?? `Copropriétaire ${id}`;
}

export function nomPersonne(copro: Copropriete, p: Personne | Mandataire): string {
  return p.type === 'coproprietaire' ? nomCopro(copro, p.coproprietaireId) : p.nom.trim() || 'Tiers sans nom';
}

function participationDe(ag: AssembleeGenerale, id: Id): Participation | undefined {
  return ag.participations.find((p) => p.coproprietaireId === id);
}

/** Le mandataire est-il réputé présent (présent ou visioconférence) ? */
export function mandatairePresent(ag: AssembleeGenerale, m: Mandataire): boolean {
  if (m.type === 'tiers') return m.presence === 'present' || m.presence === 'visio';
  const p = participationDe(ag, m.coproprietaireId);
  return p?.mode === 'present' || p?.mode === 'visio';
}

function cleMandataire(m: Mandataire): string {
  return m.type === 'coproprietaire'
    ? `copro:${m.coproprietaireId}`
    : `tiers:${m.nom.trim().toLocaleLowerCase('fr-FR')}`;
}

const ctl = (
  niveau: NiveauControle,
  code: string,
  message: string,
  article: string,
  bloquant = false,
): Controle => ({ niveau, code, message, article, bloquant });

export function controlerPouvoirs(copro: Copropriete, ag: AssembleeGenerale, rep: Repartition): Controle[] {
  const out: Controle[] = [];
  const total = rep.totalSeuils;

  // --- Syndic
  if (copro.syndic.type === 'non_renseigne') {
    out.push(ctl('info', 'syndic_non_renseigne', 'Syndic non renseigné : les incompatibilités de l’art. 22 ne peuvent pas être entièrement contrôlées.', 'Art. 22 loi 1965'));
  }

  // --- Total déclaré
  if (copro.totalDeclare !== null && copro.totalDeclare !== rep.totalLots) {
    out.push(ctl('avertissement', 'total_incoherent', `Total déclaré (${formatVoix(copro.totalDeclare)}) différent de la somme des lots (${formatVoix(rep.totalLots)}). Vérifier l’état descriptif de division.`, 'Art. 22 loi 1965'));
  }

  // --- Réduction art. 22 al. 2
  if (rep.reduction) {
    const r = rep.reduction;
    out.push(ctl('info', 'reduction_voix', `${nomCopro(copro, r.coproprietaireId)} détient ${formatVoix(r.avant)} sur ${formatVoix(rep.totalReference)}, plus de la moitié : ses voix sont réduites à ${formatVoix(r.apres)} (somme des voix des autres copropriétaires). Base de calcul de l’AG : ${formatVoix(rep.totalSeuils)} voix. Après réduction, il détient exactement 50 % : il ne peut rien adopter seul à l’art. 25, mais peut tout bloquer.`, 'Art. 22 al. 2 loi 1965'));
  }
  for (const id of rep.exactementMoitie) {
    out.push(ctl('info', 'moitie_exacte', `${nomCopro(copro, id)} détient exactement 50 % des voix : pas de réduction (la loi vise « plus de la moitié »), mais ces voix seules ne suffisent pas à la majorité de l’art. 25 et suffisent à bloquer toute décision.`, 'Art. 22 al. 2 et art. 25 loi 1965'));
  }

  // --- Pouvoirs
  const parMandataire = new Map<string, { m: Mandataire; mandants: Id[] }>();
  for (const p of ag.participations) {
    if (p.mode !== 'represente') continue;
    const mandant = nomCopro(copro, p.coproprietaireId);
    if (!p.mandataire) {
      out.push(ctl('avertissement', 'mandataire_manquant', `${mandant} est noté représenté sans mandataire désigné : il sera compté défaillant.`, 'Art. 22 loi 1965'));
      continue;
    }
    const m = p.mandataire;
    if (m.type === 'coproprietaire' && m.coproprietaireId === p.coproprietaireId) {
      out.push(ctl('erreur', 'mandat_soi_meme', `${mandant} ne peut pas être son propre mandataire.`, 'Art. 22 loi 1965', true));
      continue;
    }
    if (m.type === 'tiers' && !m.nom.trim()) {
      out.push(ctl('erreur', 'mandataire_sans_nom', `Le mandataire de ${mandant} n’a pas de nom.`, 'Art. 22 loi 1965', true));
      continue;
    }
    const lien = lienAvecSyndic(copro, m);
    if (LIENS_INTERDITS.has(lien)) {
      // Art. 22 : interdiction de recevoir mandat. Erreur bloquante.
      out.push(ctl('erreur', 'mandataire_interdit', `${nomPersonne(copro, m)} est ${LIBELLE_LIEN[lien]} : il ne peut pas recevoir le pouvoir de ${mandant}.`, 'Art. 22 loi 1965', true));
    }
    if (!mandatairePresent(ag, m)) {
      out.push(ctl('avertissement', 'mandataire_absent', `${nomPersonne(copro, m)}, mandataire de ${mandant}, n’est ni présent ni en visioconférence : ${mandant} sera compté défaillant.`, 'Art. 22 loi 1965'));
    }
    const k = cleMandataire(m);
    const e = parMandataire.get(k) ?? { m, mandants: [] };
    e.mandants.push(p.coproprietaireId);
    parMandataire.set(k, e);
  }

  // Art. 22 : « chaque mandataire ne peut, à quelque titre que ce soit,
  // recevoir plus de trois délégations de vote », sauf si le total de ses voix
  // et de celles de ses mandants n'excède pas 10 % des voix du syndicat.
  for (const { m, mandants } of parMandataire.values()) {
    const voixPropres = m.type === 'coproprietaire' ? (rep.parCopro.get(m.coproprietaireId)?.voix ?? 0) : 0;
    const voixMandants = mandants.reduce((s, id) => s + (rep.parCopro.get(id)?.voix ?? 0), 0);
    const cumul = voixPropres + voixMandants;
    const n = mandants.length;
    const nom = nomPersonne(copro, m);
    if (n <= 3) {
      out.push(ctl('ok', 'delegations_ok', `${nom} : ${n} délégation${n > 1 ? 's' : ''} (maximum 3).`, 'Art. 22 loi 1965'));
    } else if (auPlusDixPourcent(cumul, total)) {
      out.push(ctl('ok', 'delegations_derogation', `${nom} : ${n} délégations, admises car ses voix et celles de ses mandants (${formatVoix(cumul)}) n’excèdent pas 10 % des voix du syndicat.`, 'Art. 22 loi 1965'));
    } else {
      out.push(ctl('erreur', 'delegations_excedent', `${nom} : ${n} délégations pour ${formatVoix(cumul)} voix, au-delà de 3 délégations et de 10 % des voix du syndicat (${formatVoix(total / 10)}).`, 'Art. 22 loi 1965', true));
    }
  }

  // --- Présidence : art. 22, mêmes incompatibilités.
  if (ag.president) {
    const lien = lienAvecSyndic(copro, ag.president);
    if (LIENS_INTERDITS.has(lien)) {
      out.push(ctl('erreur', 'president_interdit', `${nomPersonne(copro, ag.president)} est ${LIBELLE_LIEN[lien]} : il ne peut pas présider la séance.`, 'Art. 22 loi 1965', true));
    } else {
      out.push(ctl('ok', 'president_ok', `Président de séance : ${nomPersonne(copro, ag.president)}.`, 'Art. 22 loi 1965 ; art. 15 décret 1967'));
    }
  }

  // --- Correspondance sans formulaire
  for (const p of ag.participations) {
    if (p.mode === 'correspondance' && !p.formulaireRecu) {
      out.push(ctl('info', 'formulaire_non_recu', `${nomCopro(copro, p.coproprietaireId)} : formulaire de vote par correspondance non reçu, compté défaillant.`, 'Art. 17-1 A loi 1965 ; art. 9 bis décret 1967'));
    }
  }

  return out;
}

export const aErreurBloquante = (c: Controle[]): boolean => c.some((x) => x.bloquant);

// ===========================================================================
// 5. Bulletins : qui vote, par quel canal, avec quel choix
// ===========================================================================

export type Canal = 'seance' | 'mandataire' | 'correspondance';

/**
 * Pour un vote clos, la feuille de présence et les paramètres pris en compte
 * sont ceux figés à la clôture (une arrivée ou un départ ultérieur ne modifie
 * pas un résultat déjà acquis).
 */
export function agFigee(ag: AssembleeGenerale, scrutin: Scrutin): AssembleeGenerale {
  const c = scrutin.cloture;
  if (!c?.participations && !c?.parametres) return ag;
  return {
    ...ag,
    participations: c.participations ?? ag.participations,
    parametres: c.parametres ?? ag.parametres,
  };
}

/**
 * Copropriétaires présents, représentés (mandataire présent et régulier) ou
 * ayant voté par correspondance (formulaire reçu) — feuille de présence.
 */
export function participantsAG(copro: Copropriete, ag: AssembleeGenerale, rep: Repartition): Id[] {
  return [...rep.parCopro.keys()].filter((id) => {
    const p = participationDe(ag, id);
    switch (p?.mode) {
      case 'present':
      case 'visio':
        return true;
      case 'represente':
        return !!p.mandataire && mandatairePresent(ag, p.mandataire) && !LIENS_INTERDITS.has(lienAvecSyndic(copro, p.mandataire));
      case 'correspondance':
        return p.formulaireRecu;
      default:
        return false;
    }
  });
}

export interface Bulletin {
  coproprietaireId: Id;
  nom: string;
  voix: Centiemes;
  canal: Canal | null;
  defaillant: boolean;
  raisonDefaillance: string | null;
  /** Choix pris en compte pour le calcul (après effet de l'amendement). */
  choix: Choix | null;
  /** Choix exprimé sur le formulaire, avant effet de l'amendement. */
  choixFormulaire: Choix | null;
  /** Non modifiable en séance (vote par correspondance ou défaillant). */
  verrouille: boolean;
  /** Nom du mandataire si représenté. */
  mandataire: string | null;
}

export function bulletins(
  copro: Copropriete,
  ag: AssembleeGenerale,
  rep: Repartition,
  resolution: Resolution,
  scrutin: Scrutin,
): Bulletin[] {
  ag = agFigee(ag, scrutin);
  const params = ag.parametres;
  const out: Bulletin[] = [];
  for (const v of rep.parCopro.values()) {
    const id = v.coproprietaireId;
    const base = {
      coproprietaireId: id,
      nom: nomCopro(copro, id),
      voix: v.voix,
      choixFormulaire: null as Choix | null,
      mandataire: null as string | null,
    };
    const defaillant = (raison: string, canal: Canal | null = null): Bulletin => ({
      ...base,
      canal,
      defaillant: true,
      raisonDefaillance: raison,
      choix: null,
      verrouille: true,
    });
    const p = participationDe(ag, id);
    const mode = p?.mode ?? 'absent';

    if (mode === 'present' || mode === 'visio') {
      // Art. 17-1 A : visioconférence = réputé présent.
      out.push({ ...base, canal: 'seance', defaillant: false, raisonDefaillance: null, choix: scrutin.votes[id] ?? null, verrouille: false });
    } else if (mode === 'represente') {
      const m = p?.mandataire ?? null;
      if (!m) {
        out.push(defaillant('Représenté sans mandataire désigné'));
      } else if (LIENS_INTERDITS.has(lienAvecSyndic(copro, m))) {
        out.push(defaillant('Pouvoir irrégulier (art. 22)', 'mandataire'));
      } else if (!mandatairePresent(ag, m)) {
        out.push(defaillant('Mandataire absent', 'mandataire'));
      } else {
        out.push({ ...base, mandataire: nomPersonne(copro, m), canal: 'mandataire', defaillant: false, raisonDefaillance: null, choix: scrutin.votes[id] ?? null, verrouille: false });
      }
    } else if (mode === 'correspondance') {
      const b = bulletinCorrespondance(p!, resolution, scrutin, params);
      out.push(b.defaillant ? { ...defaillant(b.raison!, 'correspondance'), choixFormulaire: b.choixFormulaire } : {
        ...base,
        canal: 'correspondance',
        defaillant: false,
        raisonDefaillance: null,
        choix: b.choix,
        choixFormulaire: b.choixFormulaire,
        verrouille: true,
      });
    } else {
      out.push(defaillant('Absent'));
    }
  }
  return out;
}

/**
 * Vote par correspondance — art. 17-1 A loi 1965, art. 9 bis décret 1967.
 * - Formulaire non reçu, ou résolution absente du formulaire : défaillant.
 * - Résolution amendée substantiellement en séance : vote assimilé à « contre »
 *   (paramètre `effetAmendementCorrespondance`, À CONFIRMER).
 * - Second vote de passerelle : report du vote initial (paramètre, À CONFIRMER).
 */
export function bulletinCorrespondance(
  p: Participation,
  resolution: Resolution,
  scrutin: Scrutin,
  params: ParametresJuridiques,
): { defaillant: boolean; raison: string | null; choix: Choix | null; choixFormulaire: Choix | null } {
  const KO = (raison: string, choixFormulaire: Choix | null = null) => ({ defaillant: true, raison, choix: null, choixFormulaire });
  if (!p.formulaireRecu) return KO('Formulaire de correspondance non reçu');
  const f = p.votesCorrespondance[resolution.id];
  if (!f) return KO('Résolution absente du formulaire');
  if (scrutin.origine !== 'initial' && !params.reporterCorrespondanceSecondVote) {
    return KO('Vote par correspondance non reporté sur le second vote', f);
  }
  let choix: Choix = f;
  if (choix === 'abstention' && params.abstentionCorrespondanceCommeContre) choix = 'contre';
  if (resolution.amendeeEnSeance) {
    if (params.effetAmendementCorrespondance === 'tous_contre') choix = 'contre';
    else if (f === 'pour') return KO('Résolution amendée en séance : vote « pour » assimilé défaillant', f);
  }
  return { defaillant: false, raison: null, choix, choixFormulaire: f };
}

// ===========================================================================
// 6. Calcul des majorités — art. 24, 25, 25-1, 26, 26-1, unanimité
// ===========================================================================

export interface Agregat {
  voix: Centiemes;
  membres: number;
  bulletins: Bulletin[];
}

export interface Passerelle {
  type: '25-1' | '26-1';
  article: string;
  majoriteSecondVote: Majorite;
  origine: OrigineScrutin;
  motif: string;
}

export interface Resultat {
  majorite: Majorite;
  article: string;
  totalSeuils: Centiemes;
  nbMembres: number;
  pour: Agregat;
  contre: Agregat;
  abstention: Agregat;
  defaillants: Agregat;
  /** Votants non défaillants dont le vote n'est pas encore saisi. */
  enAttente: Bulletin[];
  complet: boolean;
  adoptee: boolean;
  motif: string;
  /** Seuil à franchir par les voix « pour » (null pour l'art. 24 : dépend du « contre »). */
  seuilVoix: number | null;
  seuilStrict: boolean;
  /** Repère du tiers (passerelles), le cas échéant. */
  repereTiers: number | null;
  passerelle: Passerelle | null;
}

const agreger = (bs: Bulletin[]): Agregat => ({
  voix: bs.reduce((s, b) => s + b.voix, 0),
  membres: bs.length,
  bulletins: bs,
});

export function calculerResultat(
  copro: Copropriete,
  ag: AssembleeGenerale,
  rep: Repartition,
  resolution: Resolution,
  scrutin: Scrutin,
): Resultat {
  const agE = agFigee(ag, scrutin);
  if (agE !== ag && agE.parametres.seuilsSurTotalReduit !== ag.parametres.seuilsSurTotalReduit) {
    rep = calculerVoix(copro, agE.parametres);
  }
  ag = agE;
  const bs = bulletins(copro, ag, rep, resolution, scrutin);
  const pour = agreger(bs.filter((b) => b.choix === 'pour'));
  const contre = agreger(bs.filter((b) => b.choix === 'contre'));
  const abstention = agreger(bs.filter((b) => b.choix === 'abstention'));
  const defaillants = agreger(bs.filter((b) => b.defaillant));
  const enAttente = bs.filter((b) => !b.defaillant && b.choix === null);
  const total = rep.totalSeuils;
  const N = rep.nbMembres;
  const m = scrutin.majorite;
  const V = formatVoix;

  let adoptee = false;
  let motif = '';
  let seuilVoix: number | null = null;
  let seuilStrict = false;
  let repereTiers: number | null = null;
  let passerelle: Passerelle | null = null;

  switch (m) {
    case 'art24': {
      // Art. 24 : majorité des voix exprimées des copropriétaires présents,
      // représentés ou ayant voté par correspondance. Abstentions non comptées.
      adoptee = pour.voix > contre.voix;
      motif = adoptee
        ? `${V(pour.voix)} voix pour contre ${V(contre.voix)} voix contre : majorité des voix exprimées atteinte (art. 24).`
        : pour.voix === contre.voix
          ? `Égalité (${V(pour.voix)} voix pour, ${V(contre.voix)} voix contre) : l’égalité vaut rejet (art. 24).`
          : `${V(pour.voix)} voix pour contre ${V(contre.voix)} voix contre : majorité des voix exprimées non atteinte (art. 24).`;
      break;
    }
    case 'art25': {
      // Art. 25 : majorité des voix de TOUS les copropriétaires, seuil strict.
      seuilVoix = total / 2;
      seuilStrict = true;
      repereTiers = total / 3;
      adoptee = depasseMoitie(pour.voix, total);
      motif = adoptee
        ? `${V(pour.voix)} voix pour, supérieures à la moitié des voix du syndicat (${V(total / 2)} sur ${V(total)}) (art. 25).`
        : `${V(pour.voix)} voix pour, sans dépasser la moitié des voix du syndicat (plus de ${V(total / 2)} requises sur ${V(total)}) (art. 25).`;
      // Art. 25-1 : au moins le tiers des voix → second vote immédiat à l'art. 24.
      const ouvrePasserelle =
        scrutin.origine === 'initial' ||
        (scrutin.origine === 'passerelle_26_1' && ag.parametres.cascade26Vers251);
      if (!adoptee && ouvrePasserelle && atteintTiers(pour.voix, total)) {
        passerelle = {
          type: '25-1',
          article: 'Art. 25-1 loi 1965',
          majoriteSecondVote: 'art24',
          origine: 'passerelle_25_1',
          motif: `Le projet a recueilli au moins le tiers des voix du syndicat (${V(pour.voix)} ≥ ${V(total / 3)}) : second vote immédiat à la majorité de l’art. 24.`,
        };
      }
      break;
    }
    case 'art26': {
      // Art. 26 : majorité des membres du syndicat ET au moins 2/3 des voix.
      seuilVoix = (2 * total) / 3;
      repereTiers = total / 3;
      const membresOk = 2 * pour.membres > N;
      const voixOk = atteintDeuxTiers(pour.voix, total);
      adoptee = membresOk && voixOk;
      const membres = `${pour.membres} membre${pour.membres > 1 ? 's' : ''} sur ${N}`;
      motif = adoptee
        ? `${membres} et ${V(pour.voix)} voix pour (au moins ${V((2 * total) / 3)} requises) : double majorité atteinte (art. 26).`
        : `Double majorité non atteinte (art. 26) : ${membres} pour (majorité des membres ${membresOk ? 'atteinte' : 'non atteinte'}), ${V(pour.voix)} voix pour (deux tiers, soit ${V((2 * total) / 3)}, ${voixOk ? 'atteints' : 'non atteints'}).`;
      // Art. 26-1 (ex-dernier alinéa de l'art. 26) : moitié des membres
      // présents, représentés ou ayant voté par correspondance + au moins 1/3
      // des voix → second vote immédiat à la majorité de l'art. 25.
      const participants = bs.filter((b) => !b.defaillant).length;
      if (
        !adoptee &&
        scrutin.origine === 'initial' &&
        participants > 0 &&
        2 * pour.membres >= participants &&
        atteintTiers(pour.voix, total)
      ) {
        passerelle = {
          type: '26-1',
          article: 'Art. 26-1 loi 1965',
          majoriteSecondVote: 'art25',
          origine: 'passerelle_26_1',
          motif: `La moitié au moins des membres présents, représentés ou votant par correspondance (${pour.membres} sur ${participants}) a voté pour, avec au moins le tiers des voix (${V(pour.voix)} ≥ ${V(total / 3)}) : second vote immédiat à la majorité de l’art. 25.`,
        };
      }
      break;
    }
    case 'unanimite': {
      // Unanimité : tous les membres du syndicat, absents compris.
      adoptee = pour.membres === N && N > 0;
      motif = adoptee
        ? `Les ${N} copropriétaires ont voté pour : unanimité atteinte.`
        : `${pour.membres} copropriétaire${pour.membres > 1 ? 's' : ''} sur ${N} ont voté pour : unanimité non atteinte.`;
      break;
    }
  }

  return {
    majorite: m,
    article: AIDE_MAJORITE[m].article,
    totalSeuils: total,
    nbMembres: N,
    pour,
    contre,
    abstention,
    defaillants,
    enAttente,
    complet: enAttente.length === 0,
    adoptee,
    motif,
    seuilVoix,
    seuilStrict,
    repereTiers,
    passerelle,
  };
}

// ===========================================================================
// 7. Saisie, clôture, réouverture, second vote
// ===========================================================================

/** Saisie (ou effacement si `choix` = null) d'un vote en séance. */
export function saisirVote(scrutin: Scrutin, bulletin: Bulletin, choix: Choix | null): Scrutin {
  if (scrutin.cloture) throw new ErreurRegle('Vote clos : rouvrir le vote avant toute modification.');
  if (bulletin.defaillant) throw new ErreurRegle(`${bulletin.nom} est défaillant pour ce vote (${bulletin.raisonDefaillance}).`);
  if (bulletin.canal === 'correspondance') {
    throw new ErreurRegle(`${bulletin.nom} a voté par correspondance : vote verrouillé en séance.`, 'Art. 17-1 A loi 1965');
  }
  const votes = { ...scrutin.votes };
  if (choix === null) delete votes[bulletin.coproprietaireId];
  else votes[bulletin.coproprietaireId] = choix;
  return { ...scrutin, votes };
}

export function peutClore(r: Resultat, controles: Controle[]): { ok: boolean; raison: string | null } {
  if (aErreurBloquante(controles)) return { ok: false, raison: 'Contrôle des pouvoirs : erreur bloquante à corriger.' };
  if (!r.complet) {
    const n = r.enAttente.length;
    return { ok: false, raison: `${n} vote${n > 1 ? 's' : ''} à recueillir.` };
  }
  return { ok: true, raison: null };
}

/**
 * Clôture d'un vote. `ag` (recommandé) fige la feuille de présence et les
 * paramètres en vigueur à cet instant.
 */
export function cloreScrutin(
  scrutin: Scrutin,
  r: Resultat,
  controles: Controle[],
  par: string,
  at: IsoDate,
  ag?: AssembleeGenerale,
): Scrutin {
  if (scrutin.cloture) throw new ErreurRegle('Ce vote est déjà clos.');
  const p = peutClore(r, controles);
  if (!p.ok) throw new ErreurRegle(`Clôture impossible : ${p.raison}`);
  const fige = ag ? { participations: structuredClone(ag.participations), parametres: { ...ag.parametres } } : {};
  return { ...scrutin, cloture: { at, par, ...fige } };
}

/** Seul le dernier scrutin d'une résolution peut être rouvert. */
export function rouvrirScrutin(resolution: Resolution, scrutinId: Id): Resolution {
  const idx = resolution.scrutins.findIndex((s) => s.id === scrutinId);
  const s = resolution.scrutins[idx];
  if (!s) throw new ErreurRegle('Vote introuvable.');
  if (!s.cloture) throw new ErreurRegle('Ce vote n’est pas clos.');
  if (idx !== resolution.scrutins.length - 1) {
    throw new ErreurRegle('Un second vote existe : supprimez-le avant de rouvrir le vote initial.');
  }
  const scrutins = resolution.scrutins.slice();
  scrutins[idx] = { ...s, cloture: null };
  return { ...resolution, scrutins };
}

/** Ouvre le second vote proposé par une passerelle (art. 25-1 ou 26-1). */
export function ouvrirSecondVote(resolution: Resolution, r: Resultat, nouvelId: Id): Resolution {
  const dernier = resolution.scrutins[resolution.scrutins.length - 1];
  if (!dernier?.cloture) throw new ErreurRegle('Le vote doit être clos avant le second vote.');
  if (!r.passerelle) throw new ErreurRegle('Les conditions de la passerelle ne sont pas réunies.');
  const s: Scrutin = {
    id: nouvelId,
    rang: dernier.rang + 1,
    majorite: r.passerelle.majoriteSecondVote,
    origine: r.passerelle.origine,
    votes: {},
    cloture: null,
  };
  return { ...resolution, scrutins: [...resolution.scrutins, s] };
}

/** Supprime un second vote non clos (erreur de manipulation). */
export function supprimerDernierSecondVote(resolution: Resolution): Resolution {
  const dernier = resolution.scrutins[resolution.scrutins.length - 1];
  if (!dernier || dernier.origine === 'initial') throw new ErreurRegle('Aucun second vote à supprimer.');
  if (dernier.cloture) throw new ErreurRegle('Rouvrir le second vote avant de le supprimer.');
  return { ...resolution, scrutins: resolution.scrutins.slice(0, -1) };
}

// ===========================================================================
// 8. Statut et numérotation
// ===========================================================================

export type StatutResolution = 'a_voter' | 'en_cours' | 'adoptee' | 'rejetee' | 'passerelle' | 'second_vote';

export const LIBELLE_STATUT: Record<StatutResolution, string> = {
  a_voter: 'À voter',
  en_cours: 'En cours',
  adoptee: 'Adoptée',
  rejetee: 'Rejetée',
  passerelle: 'Passerelle',
  second_vote: '2nd vote',
};

export function statutResolution(resolution: Resolution, resultatDe: (s: Scrutin) => Resultat): StatutResolution {
  const dernier = resolution.scrutins[resolution.scrutins.length - 1];
  if (!dernier) return 'a_voter';
  if (!dernier.cloture) {
    if (dernier.origine !== 'initial') return 'second_vote';
    return Object.keys(dernier.votes).length > 0 ? 'en_cours' : 'a_voter';
  }
  const r = resultatDe(dernier);
  if (r.adoptee) return 'adoptee';
  return r.passerelle ? 'passerelle' : 'rejetee';
}

const SUFFIXES = ['', ' bis', ' ter', ' quater'];

/** « 3 », « 3 bis », « 3 ter ». */
export function numeroScrutin(resolution: Resolution, scrutin: Scrutin): string {
  return `${resolution.numero}${SUFFIXES[scrutin.rang - 1] ?? ` (${scrutin.rang})`}`;
}
