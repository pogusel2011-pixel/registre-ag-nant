/**
 * pv.ts — Construction du projet de procès-verbal (module pur).
 *
 * Contenu (art. 17 décret n° 67-223 du 17 mars 1967) : pour chaque question,
 * le résultat du vote, les noms et nombre de voix des copropriétaires qui se
 * sont opposés, abstenus ou sont assimilés défaillants ; signature du
 * président et du secrétaire de séance. Mention du délai de contestation de
 * deux mois (art. 42 loi 1965).
 */
import { formatVoix } from './format';
import {
  AIDE_MAJORITE,
  calculerResultat,
  calculerVoix,
  libelleMajorite,
  nomCopro,
  nomPersonne,
  numeroScrutin,
  participantsAG,
  type Bulletin,
} from './rules';
import type { AssembleeGenerale, Copropriete, IsoDate, Participation } from './types';

export interface PVVotant {
  nom: string;
  voix: string;
  detail?: string;
}

export interface PVBloc {
  libelle: string;
  voix: string;
  votants: PVVotant[];
}

export interface PVScrutin {
  numero: string;
  intitule: string;
  majorite: string;
  article: string;
  regle: string;
  amendee: boolean;
  secondVote: string | null;
  clos: boolean;
  blocs: PVBloc[];
  resultat: 'ADOPTÉE' | 'REJETÉE' | 'NON VOTÉE';
  motif: string;
  passerelle: string | null;
}

export interface PVLignePresence {
  lots: string;
  nom: string;
  voix: string;
  mode: string;
  emarge: boolean;
}

export interface PVDocument {
  copropriete: string;
  titre: string;
  date: string;
  lieu: string;
  president: string;
  secretaire: string;
  syndic: string;
  participation: string;
  reduction: string | null;
  presence: PVLignePresence[];
  scrutins: PVScrutin[];
  mentionArt42: string;
  projet: string;
  genereLe: string;
}

const FMT_DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const FMT_DATE_HEURE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

export function dateLongue(iso: IsoDate): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : FMT_DATE.format(d);
}

export function dateHeure(iso: IsoDate): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : FMT_DATE_HEURE.format(d);
}

export function libelleMode(copro: Copropriete, p: Participation | undefined): string {
  switch (p?.mode) {
    case 'present':
      return 'Présent';
    case 'visio':
      return 'Présent en visioconférence';
    case 'represente':
      return p.mandataire ? `Représenté par ${nomPersonne(copro, p.mandataire)}` : 'Représenté (mandataire non désigné)';
    case 'correspondance':
      return p.formulaireRecu ? 'Vote par correspondance' : 'Vote par correspondance (formulaire non reçu)';
    default:
      return 'Absent';
  }
}

const votant = (b: Bulletin, detail?: string): PVVotant => ({ nom: b.nom, voix: formatVoix(b.voix), ...(detail ? { detail } : {}) });

export function genererPV(copro: Copropriete, ag: AssembleeGenerale, genereLe: IsoDate): PVDocument {
  const rep = calculerVoix(copro, ag.parametres);
  const participants = participantsAG(copro, ag, rep);
  const voixParticipants = participants.reduce((s, id) => s + (rep.parCopro.get(id)?.voix ?? 0), 0);

  const presence: PVLignePresence[] = [...rep.parCopro.values()].map((v) => {
    const p = ag.participations.find((x) => x.coproprietaireId === v.coproprietaireId);
    return {
      lots: v.lots.map((l) => `Lot ${l.numero}`).join(', '),
      nom: nomCopro(copro, v.coproprietaireId),
      voix: formatVoix(v.voix),
      mode: libelleMode(copro, p),
      emarge: p?.emarge ?? false,
    };
  });

  const scrutins: PVScrutin[] = [];
  for (const res of ag.resolutions) {
    for (const s of res.scrutins) {
      const r = calculerResultat(copro, ag, rep, res, s);
      const aide = AIDE_MAJORITE[s.majorite];
      const blocs: PVBloc[] = [
        { libelle: 'Ont voté pour', voix: formatVoix(r.pour.voix), votants: r.pour.bulletins.map((b) => votant(b)) },
        {
          libelle: 'Ont voté contre',
          voix: formatVoix(r.contre.voix),
          votants: r.contre.bulletins.map((b) =>
            votant(b, b.canal === 'correspondance' && res.amendeeEnSeance ? 'vote par correspondance assimilé défavorable, résolution amendée en séance' : undefined),
          ),
        },
        { libelle: 'Se sont abstenus', voix: formatVoix(r.abstention.voix), votants: r.abstention.bulletins.map((b) => votant(b)) },
        {
          libelle: 'Défaillants',
          voix: formatVoix(r.defaillants.voix),
          votants: r.defaillants.bulletins.map((b) => votant(b, b.raisonDefaillance ?? undefined)),
        },
      ];
      const precedent = res.scrutins[s.rang - 2];
      scrutins.push({
        numero: numeroScrutin(res, s),
        intitule: res.intitule,
        majorite: libelleMajorite(s.majorite),
        article: aide.article,
        regle: aide.regle,
        amendee: res.amendeeEnSeance,
        secondVote:
          s.origine === 'passerelle_25_1'
            ? `Second vote immédiat à la majorité de l’art. 24, en application de l’art. 25-1, à la suite du vote n° ${precedent ? numeroScrutin(res, precedent) : res.numero}.`
            : s.origine === 'passerelle_26_1'
              ? `Second vote immédiat à la majorité de l’art. 25, en application de l’art. 26-1, à la suite du vote n° ${precedent ? numeroScrutin(res, precedent) : res.numero}.`
              : null,
        clos: !!s.cloture,
        blocs,
        resultat: !s.cloture ? 'NON VOTÉE' : r.adoptee ? 'ADOPTÉE' : 'REJETÉE',
        motif: s.cloture ? r.motif : 'Vote non clos à la date du présent projet.',
        passerelle: s.cloture && r.passerelle ? r.passerelle.motif : null,
      });
    }
  }

  const syndic =
    copro.syndic.type === 'coproprietaire'
      ? nomCopro(copro, copro.syndic.coproprietaireId)
      : copro.syndic.type === 'externe'
        ? copro.syndic.nom || 'Syndic externe'
        : 'Non renseigné';

  return {
    copropriete: copro.nom,
    titre: `Procès-verbal de l’assemblée générale du ${dateLongue(ag.date)}`,
    date: dateLongue(ag.date),
    lieu: ag.lieu.trim() || '…………………………',
    president: ag.president ? nomPersonne(copro, ag.president) : '…………………………',
    secretaire: ag.secretaire ? nomPersonne(copro, ag.secretaire) : '…………………………',
    syndic,
    participation: `${participants.length} copropriétaire${participants.length > 1 ? 's' : ''} sur ${rep.nbMembres} présent${participants.length > 1 ? 's' : ''}, représenté${participants.length > 1 ? 's' : ''} ou ayant voté par correspondance, totalisant ${formatVoix(voixParticipants)} voix sur ${formatVoix(rep.totalSeuils)}.`,
    reduction: rep.reduction
      ? `En application de l’art. 22 al. 2 de la loi du 10 juillet 1965, les voix de ${nomCopro(copro, rep.reduction.coproprietaireId)}, qui détient ${formatVoix(rep.reduction.avant)} tantièmes sur ${formatVoix(rep.totalReference)}, sont réduites à ${formatVoix(rep.reduction.apres)}, somme des voix des autres copropriétaires. Le total des voix pris en compte est de ${formatVoix(rep.totalSeuils)}.`
      : null,
    presence,
    scrutins,
    mentionArt42:
      'Les copropriétaires opposants ou défaillants peuvent contester les décisions de l’assemblée générale dans un délai de deux mois à compter de la notification du procès-verbal, qui leur est faite par le syndic dans le délai d’un mois à compter de la tenue de l’assemblée (art. 42 de la loi n° 65-557 du 10 juillet 1965).',
    projet: 'PROJET — document non signé, sans valeur avant signature du président et du secrétaire de séance.',
    genereLe: dateHeure(genereLe),
  };
}
