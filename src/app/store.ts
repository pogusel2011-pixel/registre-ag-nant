import { useSyncExternalStore } from 'react';
import { ajouterEvenement, journalVide, verifierJournal, type Journal } from '../domain/journal';
import {
  aErreurBloquante,
  bulletins,
  calculerResultat,
  calculerVoix,
  cloreScrutin,
  controlerPouvoirs,
  ErreurRegle,
  LIBELLE_STATUT,
  libelleMajorite,
  nomCopro,
  numeroScrutin,
  ouvrirSecondVote,
  rouvrirScrutin,
  saisirVote,
  statutResolution,
  supprimerDernierSecondVote,
  type Controle,
  type Repartition,
  type Resultat,
  type StatutResolution,
} from '../domain/rules';
import { coproprieteDuNant, DATE_AG_NANT, nouvelleAG, nouvelleResolution } from '../domain/seed';
import type {
  AssembleeGenerale,
  Centiemes,
  Choix,
  Copropriete,
  EvenementJournal,
  Id,
  LienSyndic,
  Majorite,
  Mandataire,
  ModeParticipation,
  ParametresJuridiques,
  Participation,
  Personne,
  Resolution,
  Scrutin,
  Syndic,
  TypeEvenement,
} from '../domain/types';
import { formatVoix } from '../domain/format';
import {
  ajouterAuJournal,
  chargerEtat,
  chargerJournal,
  demanderStockagePersistant,
  enregistrerEtat,
  type Etat,
} from './db';

// ---------------------------------------------------------------------------
// Contexte calculé
// ---------------------------------------------------------------------------

export interface Ctx {
  copro: Copropriete;
  ag: AssembleeGenerale;
  rep: Repartition;
  controles: Controle[];
  bloque: boolean;
}

export function contexte(copro: Copropriete, ag: AssembleeGenerale): Ctx {
  const rep = calculerVoix(copro, ag.parametres);
  const controles = controlerPouvoirs(copro, ag, rep);
  return { copro, ag, rep, controles, bloque: aErreurBloquante(controles) };
}

export const resultatDe = (c: Ctx, r: Resolution, s: Scrutin): Resultat => calculerResultat(c.copro, c.ag, c.rep, r, s);
export const statutDe = (c: Ctx, r: Resolution): StatutResolution => statutResolution(r, (s) => resultatDe(c, r, s));
export const dernierScrutin = (r: Resolution): Scrutin => r.scrutins[r.scrutins.length - 1]!;

const CHOIX: Record<Choix, string> = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention' };
const MODE: Record<ModeParticipation, string> = {
  present: 'Présent',
  visio: 'Visioconférence',
  represente: 'Représenté',
  correspondance: 'Vote par correspondance',
  absent: 'Absent',
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface Toast {
  id: number;
  texte: string;
  niveau: 'info' | 'erreur';
}

interface Snapshot {
  pret: boolean;
  etat: Etat | null;
  journal: Journal;
  toasts: Toast[];
  anomalies: string[];
  erreurStockage: string | null;
}

type Evt = { type: TypeEvenement; libelle: string; details?: Record<string, unknown> };

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function etatInitial(): Etat {
  return { version: 1, copro: coproprieteDuNant(), ag: null, historique: [], auteur: 'Secrétaire de séance' };
}

class Store {
  private snap: Snapshot = { pret: false, etat: null, journal: journalVide(), toasts: [], anomalies: [], erreurStockage: null };
  private listeners = new Set<() => void>();
  private file: Promise<void> = Promise.resolve();
  private toastSeq = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snap;

  private set(p: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((l) => l());
  }

  async init() {
    try {
      const [etat, journal] = await Promise.all([chargerEtat(), chargerJournal()]);
      const j = Object.freeze(journal.sort((a, b) => a.seq - b.seq).map((e) => Object.freeze(e))) as Journal;
      this.set({ pret: true, etat: etat ?? etatInitial(), journal: j, anomalies: verifierJournal(j).anomalies });
      if (!etat) await enregistrerEtat(this.snap.etat!);
      void demanderStockagePersistant();
    } catch (e) {
      this.set({ pret: true, etat: etatInitial(), erreurStockage: `Stockage local indisponible : ${(e as Error).message}. Les saisies ne seront pas conservées.` });
    }
  }

  toast(texte: string, niveau: Toast['niveau'] = 'info') {
    const t = { id: ++this.toastSeq, texte, niveau };
    this.set({ toasts: [...this.snap.toasts, t] });
    setTimeout(() => this.set({ toasts: this.snap.toasts.filter((x) => x.id !== t.id) }), niveau === 'erreur' ? 6000 : 3000);
  }

  /** Applique une modification ; toute ErreurRegle est affichée et rien n'est enregistré. */
  run(fn: (e: Etat) => [Etat, Evt[]] | null): boolean {
    const e = this.snap.etat;
    if (!e) return false;
    try {
      const r = fn(e);
      if (!r) return false;
      this.commit(r[0], r[1]);
      return true;
    } catch (err) {
      this.toast(err instanceof Error ? err.message : String(err), 'erreur');
      return false;
    }
  }

  private commit(next: Etat, evts: Evt[]) {
    let j = this.snap.journal;
    const ajouts: EvenementJournal[] = [];
    for (const ev of evts) {
      const dernier = j[j.length - 1];
      let at = new Date().toISOString();
      if (dernier && at < dernier.at) at = dernier.at; // horloge reculée : on garde l'ordre
      j = ajouterEvenement(j, { ...ev, at, auteur: next.auteur, ...(next.ag ? { agId: next.ag.id } : {}) });
      ajouts.push(j[j.length - 1]!);
    }
    this.set({ etat: next, journal: j });
    this.file = this.file
      .then(async () => {
        await enregistrerEtat(next);
        for (const a of ajouts) await ajouterAuJournal(a);
      })
      .catch((err: Error) => this.set({ erreurStockage: `Échec d'enregistrement : ${err.message}` }));
  }
}

export const store = new Store();

export function useApp() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

// ---------------------------------------------------------------------------
// Aides internes
// ---------------------------------------------------------------------------

function exigerAG(e: Etat): AssembleeGenerale {
  if (!e.ag) throw new ErreurRegle('Aucune assemblée générale en cours.');
  return e.ag;
}

function avecAG(e: Etat, ag: AssembleeGenerale): Etat {
  return { ...e, ag };
}

function majResolution(ag: AssembleeGenerale, resId: Id, f: (r: Resolution) => Resolution): AssembleeGenerale {
  const i = ag.resolutions.findIndex((r) => r.id === resId);
  if (i < 0) throw new ErreurRegle('Résolution introuvable.');
  const resolutions = ag.resolutions.slice();
  resolutions[i] = f(ag.resolutions[i]!);
  return { ...ag, resolutions };
}

function resolution(ag: AssembleeGenerale, resId: Id): Resolution {
  const r = ag.resolutions.find((x) => x.id === resId);
  if (!r) throw new ErreurRegle('Résolution introuvable.');
  return r;
}

function majParticipation(ag: AssembleeGenerale, id: Id, f: (p: Participation) => Participation): AssembleeGenerale {
  return { ...ag, participations: ag.participations.map((p) => (p.coproprietaireId === id ? f(p) : p)) };
}

const aDesVotesClos = (ag: AssembleeGenerale | null) => !!ag?.resolutions.some((r) => r.scrutins.some((s) => s.cloture));

function verrouStructure(e: Etat) {
  if (aDesVotesClos(e.ag)) {
    throw new ErreurRegle('Des votes sont déjà clos : les lots et tantièmes ne peuvent plus être modifiés pendant cette AG.');
  }
}

function nomLot(copro: Copropriete, id: Id) {
  const lots = copro.lots.filter((l) => l.coproprietaireId === id).map((l) => l.numero);
  return `${lots.length > 1 ? 'Lots' : 'Lot'} ${lots.join(', ')} — ${nomCopro(copro, id)}`;
}

function participationsSynchro(copro: Copropriete, ag: AssembleeGenerale): AssembleeGenerale {
  const manquants = copro.coproprietaires.filter((c) => !ag.participations.some((p) => p.coproprietaireId === c.id));
  if (!manquants.length) return ag;
  return {
    ...ag,
    participations: [
      ...ag.participations,
      ...manquants.map((c) => ({ coproprietaireId: c.id, mode: 'absent' as const, mandataire: null, emarge: false, formulaireRecu: false, votesCorrespondance: {} })),
    ],
  };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const actions = {
  setAuteur(nom: string) {
    store.run((e) => (nom.trim() ? [{ ...e, auteur: nom.trim() }, []] : null));
  },

  // --- Copropriété -------------------------------------------------------
  renommerCopropriete(nom: string) {
    store.run((e) => [{ ...e, copro: { ...e.copro, nom } }, [{ type: 'copropriete_modifiee', libelle: `Nom de la copropriété : ${nom}` }]]);
  },

  renommerCoproprietaire(id: Id, nom: string) {
    store.run((e) => {
      const avant = nomCopro(e.copro, id);
      if (avant === nom) return null;
      const copro = { ...e.copro, coproprietaires: e.copro.coproprietaires.map((c) => (c.id === id ? { ...c, nom } : c)) };
      return [{ ...e, copro }, [{ type: 'copropriete_modifiee', libelle: `Copropriétaire renommé : « ${avant} » → « ${nom} »` }]];
    });
  },

  setLienSyndic(id: Id, lien: LienSyndic) {
    store.run((e) => {
      const copro = { ...e.copro, coproprietaires: e.copro.coproprietaires.map((c) => (c.id === id ? { ...c, lienSyndic: lien } : c)) };
      return [{ ...e, copro }, [{ type: 'copropriete_modifiee', libelle: `${nomCopro(e.copro, id)} : lien avec le syndic modifié (${lien})` }]];
    });
  },

  setTantiemes(lotId: Id, c: Centiemes) {
    store.run((e) => {
      verrouStructure(e);
      const lot = e.copro.lots.find((l) => l.id === lotId)!;
      const copro = { ...e.copro, lots: e.copro.lots.map((l) => (l.id === lotId ? { ...l, tantiemes: c } : l)) };
      return [{ ...e, copro }, [{ type: 'copropriete_modifiee', libelle: `Lot ${lot.numero} : tantièmes ${formatVoix(lot.tantiemes)} → ${formatVoix(c)}` }]];
    });
  },

  setTitulaire(lotId: Id, coproId: Id) {
    store.run((e) => {
      verrouStructure(e);
      const lot = e.copro.lots.find((l) => l.id === lotId)!;
      const copro = { ...e.copro, lots: e.copro.lots.map((l) => (l.id === lotId ? { ...l, coproprietaireId: coproId } : l)) };
      return [{ ...e, copro }, [{ type: 'copropriete_modifiee', libelle: `Lot ${lot.numero} attribué à ${nomCopro(e.copro, coproId)}` }]];
    });
  },

  ajouterCoproprietaire(nom: string): Id | null {
    const id = uid();
    const ok = store.run((e) => {
      verrouStructure(e);
      const copro = { ...e.copro, coproprietaires: [...e.copro.coproprietaires, { id, nom, lienSyndic: 'aucun' as const }] };
      return [{ ...e, copro, ag: e.ag ? participationsSynchro(copro, e.ag) : null }, [{ type: 'copropriete_modifiee', libelle: `Copropriétaire ajouté : ${nom}` }]];
    });
    return ok ? id : null;
  },

  ajouterLot(tantiemes: Centiemes, coproId: Id) {
    store.run((e) => {
      verrouStructure(e);
      const numero = Math.max(0, ...e.copro.lots.map((l) => l.numero)) + 1;
      const copro = { ...e.copro, lots: [...e.copro.lots, { id: uid(), numero, tantiemes, coproprietaireId: coproId }] };
      return [{ ...e, copro }, [{ type: 'copropriete_modifiee', libelle: `Lot ${numero} ajouté (${formatVoix(tantiemes)})` }]];
    });
  },

  setTotalDeclare(c: Centiemes | null) {
    store.run((e) => {
      verrouStructure(e);
      return [{ ...e, copro: { ...e.copro, totalDeclare: c } }, [{ type: 'copropriete_modifiee', libelle: `Total déclaré : ${c === null ? 'somme des lots' : formatVoix(c)}` }]];
    });
  },

  setSyndic(s: Syndic) {
    store.run((e) => {
      const lib = s.type === 'coproprietaire' ? nomCopro(e.copro, s.coproprietaireId) : s.type === 'externe' ? `externe (${s.nom || 'sans nom'})` : 'non renseigné';
      return [{ ...e, copro: { ...e.copro, syndic: s } }, [{ type: 'syndic_modifie', libelle: `Syndic : ${lib}` }]];
    });
  },

  // --- AG ----------------------------------------------------------------
  creerAG(date: string = DATE_AG_NANT) {
    store.run((e) => {
      if (e.ag) throw new ErreurRegle('Une AG est déjà en cours.');
      const ag = nouvelleAG(uid(), date, e.copro);
      return [{ ...e, ag }, [{ type: 'ag_creee', libelle: `AG du ${date} créée avec ${ag.resolutions.length} résolutions modèles` }]];
    });
  },

  majInfosAG(p: { date?: string; lieu?: string }) {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, { ...ag, ...p }), [{ type: 'ag_modifiee', libelle: `AG : ${Object.entries(p).map(([k, v]) => `${k} = ${v}`).join(', ')}` }]];
    });
  },

  setBureau(role: 'president' | 'secretaire', p: Personne | null) {
    store.run((e) => {
      const ag = exigerAG(e);
      const nom = p ? (p.type === 'coproprietaire' ? nomCopro(e.copro, p.coproprietaireId) : p.nom) : 'non désigné';
      return [avecAG(e, { ...ag, [role]: p }), [{ type: 'ag_modifiee', libelle: `${role === 'president' ? 'Président' : 'Secrétaire'} de séance : ${nom}` }]];
    });
  },

  setParametres(p: Partial<ParametresJuridiques>) {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, { ...ag, parametres: { ...ag.parametres, ...p } }), [{ type: 'parametres_modifies', libelle: `Paramètres juridiques : ${JSON.stringify(p)}` }]];
    });
  },

  setMode(id: Id, mode: ModeParticipation) {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, majParticipation(ag, id, (p) => ({ ...p, mode }))), [{ type: 'participation_modifiee', libelle: `${nomLot(e.copro, id)} : ${MODE[mode]}` }]];
    });
  },

  setMandataire(id: Id, m: Mandataire | null) {
    store.run((e) => {
      const ag = exigerAG(e);
      const nom = m ? (m.type === 'coproprietaire' ? nomCopro(e.copro, m.coproprietaireId) : `${m.nom} (tiers, ${m.presence})`) : 'aucun';
      return [avecAG(e, majParticipation(ag, id, (p) => ({ ...p, mandataire: m }))), [{ type: 'participation_modifiee', libelle: `${nomLot(e.copro, id)} : mandataire ${nom}` }]];
    });
  },

  setEmarge(id: Id, v: boolean) {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, majParticipation(ag, id, (p) => ({ ...p, emarge: v }))), [{ type: 'participation_modifiee', libelle: `${nomLot(e.copro, id)} : ${v ? 'émargement' : 'émargement retiré'}` }]];
    });
  },

  setFormulaireRecu(id: Id, v: boolean) {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, majParticipation(ag, id, (p) => ({ ...p, formulaireRecu: v }))), [{ type: 'participation_modifiee', libelle: `${nomLot(e.copro, id)} : formulaire de correspondance ${v ? 'reçu' : 'non reçu'}` }]];
    });
  },

  setVoteCorrespondance(id: Id, resId: Id, choix: Choix | null) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      if (r.scrutins.some((s) => s.cloture)) throw new ErreurRegle(`Résolution ${r.numero} déjà votée : le formulaire ne peut plus être modifié pour elle.`);
      const next = majParticipation(ag, id, (p) => {
        const v = { ...p.votesCorrespondance };
        if (choix) v[resId] = choix;
        else delete v[resId];
        return { ...p, votesCorrespondance: v };
      });
      return [avecAG(e, next), [{ type: 'participation_modifiee', libelle: `${nomLot(e.copro, id)} : formulaire, résolution ${r.numero} = ${choix ? CHOIX[choix] : 'non renseignée'}` }]];
    });
  },

  // --- Résolutions -------------------------------------------------------
  ajouterResolution(intitule: string, majorite: Majorite) {
    store.run((e) => {
      const ag = exigerAG(e);
      if (!intitule.trim()) throw new ErreurRegle('Intitulé obligatoire.');
      const numero = Math.max(0, ...ag.resolutions.map((r) => r.numero)) + 1;
      const r = nouvelleResolution(uid(), numero, intitule.trim(), majorite);
      return [avecAG(e, { ...ag, resolutions: [...ag.resolutions, r] }), [{ type: 'resolution_ajoutee', libelle: `Résolution ${numero} ajoutée : ${r.intitule} (${libelleMajorite(majorite)})` }]];
    });
  },

  modifierResolution(resId: Id, p: { intitule?: string; majorite?: Majorite }) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      const s0 = r.scrutins[0]!;
      if (p.majorite && p.majorite !== r.majorite && (s0.cloture || Object.keys(s0.votes).length || r.scrutins.length > 1)) {
        throw new ErreurRegle('La majorité ne peut plus être modifiée : des votes ont été saisis.');
      }
      const next = majResolution(ag, resId, (x) => ({
        ...x,
        intitule: p.intitule?.trim() || x.intitule,
        majorite: p.majorite ?? x.majorite,
        scrutins: p.majorite ? [{ ...x.scrutins[0]!, majorite: p.majorite }, ...x.scrutins.slice(1)] : x.scrutins,
      }));
      return [avecAG(e, next), [{ type: 'resolution_modifiee', libelle: `Résolution ${r.numero} modifiée${p.intitule ? ` : ${p.intitule}` : ''}${p.majorite ? ` (${libelleMajorite(p.majorite)})` : ''}` }]];
    });
  },

  supprimerResolution(resId: Id) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      if (r.scrutins.some((s) => s.cloture || Object.keys(s.votes).length)) throw new ErreurRegle('Résolution déjà votée : suppression impossible.');
      const resolutions = ag.resolutions.filter((x) => x.id !== resId).map((x, i) => ({ ...x, numero: i + 1 }));
      return [avecAG(e, { ...ag, resolutions }), [{ type: 'resolution_supprimee', libelle: `Résolution ${r.numero} supprimée : ${r.intitule}` }]];
    });
  },

  setAmendee(resId: Id, v: boolean) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      if (r.scrutins.some((s) => s.cloture)) throw new ErreurRegle('Vote clos : rouvrir le vote avant de modifier l’amendement.');
      return [avecAG(e, majResolution(ag, resId, (x) => ({ ...x, amendeeEnSeance: v }))), [{ type: 'amendement_modifie', libelle: `Résolution ${r.numero} : ${v ? 'amendée en séance' : 'amendement retiré'}` }]];
    });
  },

  // --- Votes -------------------------------------------------------------
  voter(resId: Id, coproId: Id, choix: Choix | null) {
    store.run((e) => {
      const ag = exigerAG(e);
      const c = contexte(e.copro, ag);
      if (c.bloque) throw new ErreurRegle('Contrôle des pouvoirs : erreur bloquante à corriger avant de voter (art. 22).');
      const r = resolution(ag, resId);
      const s = dernierScrutin(r);
      const b = bulletins(e.copro, ag, c.rep, r, s).find((x) => x.coproprietaireId === coproId);
      if (!b) throw new ErreurRegle('Votant introuvable.');
      const avant = s.votes[coproId];
      if (avant === (choix ?? undefined)) return null;
      const s2 = saisirVote(s, b, choix);
      const next = majResolution(ag, resId, (x) => ({ ...x, scrutins: [...x.scrutins.slice(0, -1), s2] }));
      const type: TypeEvenement = choix === null ? 'vote_efface' : avant ? 'vote_modifie' : 'vote_saisi';
      const lib = `Vote n° ${numeroScrutin(r, s)} — ${b.nom}${b.mandataire ? ` (par ${b.mandataire})` : ''} : ${avant ? `${CHOIX[avant]} → ` : ''}${choix ? CHOIX[choix] : 'effacé'}`;
      return [avecAG(e, { ...next, statut: 'en_cours' }), [{ type, libelle: lib }]];
    });
  },

  clore(resId: Id): boolean {
    return store.run((e) => {
      const ag = exigerAG(e);
      const c = contexte(e.copro, ag);
      const r = resolution(ag, resId);
      const s = dernierScrutin(r);
      const res = resultatDe(c, r, s);
      const s2 = cloreScrutin(s, res, c.controles, e.auteur, new Date().toISOString(), ag);
      const next = majResolution(ag, resId, (x) => ({ ...x, scrutins: [...x.scrutins.slice(0, -1), s2] }));
      return [avecAG(e, next), [{ type: 'scrutin_clos', libelle: `Vote n° ${numeroScrutin(r, s)} clos : ${res.adoptee ? 'ADOPTÉE' : 'REJETÉE'} — ${res.motif}`, details: { pour: res.pour.voix, contre: res.contre.voix, abstention: res.abstention.voix } }]];
    });
  },

  rouvrir(resId: Id, scrutinId: Id) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      const s = r.scrutins.find((x) => x.id === scrutinId);
      const next = majResolution(ag, resId, (x) => rouvrirScrutin(x, scrutinId));
      return [avecAG(e, next), [{ type: 'scrutin_rouvert', libelle: `Vote n° ${s ? numeroScrutin(r, s) : r.numero} rouvert (clôture du ${s?.cloture?.at ?? '?'} par ${s?.cloture?.par ?? '?'} annulée)` }]];
    });
  },

  secondVote(resId: Id) {
    store.run((e) => {
      const ag = exigerAG(e);
      const c = contexte(e.copro, ag);
      const r = resolution(ag, resId);
      const res = resultatDe(c, r, dernierScrutin(r));
      const r2 = ouvrirSecondVote(r, res, uid());
      const s = dernierScrutin(r2);
      return [avecAG(e, majResolution(ag, resId, () => r2)), [{ type: 'second_vote_ouvert', libelle: `Vote n° ${numeroScrutin(r2, s)} ouvert (${res.passerelle?.article}) à la majorité ${libelleMajorite(s.majorite)}` }]];
    });
  },

  supprimerSecondVote(resId: Id) {
    store.run((e) => {
      const ag = exigerAG(e);
      const r = resolution(ag, resId);
      const s = dernierScrutin(r);
      return [avecAG(e, majResolution(ag, resId, supprimerDernierSecondVote)), [{ type: 'second_vote_supprime', libelle: `Vote n° ${numeroScrutin(r, s)} supprimé` }]];
    });
  },

  marquerPV() {
    store.run((e) => {
      const ag = exigerAG(e);
      return [avecAG(e, { ...ag, pvGenereLe: new Date().toISOString() }), [{ type: 'pv_genere', libelle: 'Projet de procès-verbal exporté en PDF' }]];
    });
  },

  cloturerAG(): boolean {
    return store.run((e) => {
      const ag = exigerAG(e);
      const ouverts = ag.resolutions.filter((r) => !dernierScrutin(r).cloture);
      if (ouverts.length) throw new ErreurRegle(`Votes non clos : résolution${ouverts.length > 1 ? 's' : ''} ${ouverts.map((r) => r.numero).join(', ')}.`);
      const at = new Date().toISOString();
      const archivee = { ag: { ...ag, statut: 'cloturee' as const, clotureeLe: at }, copro: structuredClone(e.copro), clotureeLe: at };
      return [{ ...e, ag: null, historique: [archivee, ...e.historique] }, [{ type: 'ag_cloturee', libelle: `AG du ${ag.date} clôturée` }]];
    });
  },
};

export { LIBELLE_STATUT };
