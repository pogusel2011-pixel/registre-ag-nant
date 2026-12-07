import { describe, expect, it } from 'vitest';
import {
  atteintDeuxTiers,
  atteintTiers,
  auPlusDixPourcent,
  bulletins,
  calculerResultat,
  calculerVoix,
  cloreScrutin,
  controlerPouvoirs,
  depasseMoitie,
  ErreurRegle,
  numeroScrutin,
  ouvrirSecondVote,
  peutClore,
  rouvrirScrutin,
  saisirVote,
  statutResolution,
  supprimerDernierSecondVote,
} from './rules';
import { coproprieteDuNant, nouvelleAG, nouvelleResolution } from './seed';
import type {
  AssembleeGenerale,
  Choix,
  Copropriete,
  Id,
  Majorite,
  Mandataire,
  ModeParticipation,
  ParametresJuridiques,
  Resolution,
  Scrutin,
} from './types';

// ---------------------------------------------------------------------------
// Outils de test
// ---------------------------------------------------------------------------

const NOW = '2026-12-07T18:00:00.000Z';
const TOTAL = 92556;

type ModeSpec =
  | ModeParticipation
  | { mode: 'represente'; mandataire: Mandataire | null }
  | { mode: 'correspondance'; recu?: boolean; votes?: Record<Id, Choix> };

function agAvec(copro: Copropriete, modes: Record<Id, ModeSpec>, params: Partial<ParametresJuridiques> = {}): AssembleeGenerale {
  const ag = nouvelleAG('ag1', NOW, copro);
  ag.parametres = { ...ag.parametres, ...params };
  ag.participations = copro.coproprietaires.map((c) => {
    const spec = modes[c.id] ?? 'absent';
    const base = { coproprietaireId: c.id, mandataire: null, emarge: true, formulaireRecu: false, votesCorrespondance: {} };
    if (typeof spec === 'string') return { ...base, mode: spec };
    if (spec.mode === 'represente') return { ...base, mode: 'represente', mandataire: spec.mandataire };
    return { ...base, mode: 'correspondance', formulaireRecu: spec.recu ?? true, votesCorrespondance: spec.votes ?? {} };
  });
  return ag;
}

const res = (majorite: Majorite, amendee = false): Resolution => ({
  ...nouvelleResolution('rx', 7, 'Résolution de test', majorite),
  amendeeEnSeance: amendee,
});

/** Calcule le résultat du dernier scrutin d'une résolution avec les votes donnés. */
function voter(copro: Copropriete, ag: AssembleeGenerale, r: Resolution, votes: Record<Id, Choix>) {
  const rep = calculerVoix(copro, ag.parametres);
  const idx = r.scrutins.length - 1;
  const s: Scrutin = { ...r.scrutins[idx]!, votes };
  const r2 = { ...r, scrutins: [...r.scrutins.slice(0, idx), s] };
  return { rep, resolution: r2, scrutin: s, resultat: calculerResultat(copro, ag, rep, r2, s) };
}

const tousPresents = { c1: 'present', c2: 'present', c3: 'present' } as const;

/** Copropriété fictive de n copropriétaires de `v` centièmes chacun. */
function coproUniforme(n: number, v: number): Copropriete {
  return {
    nom: 'Test',
    lots: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, numero: i + 1, tantiemes: v, coproprietaireId: `p${i}` })),
    coproprietaires: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nom: `P${i}`, lienSyndic: 'aucun' as const })),
    totalDeclare: null,
    syndic: { type: 'non_renseigne' },
  };
}

// ---------------------------------------------------------------------------
// Données de départ et seuils
// ---------------------------------------------------------------------------

describe('Données de départ — Copropriété du Nant', () => {
  const copro = coproprieteDuNant();
  const rep = calculerVoix(copro, nouvelleAG('a', NOW, copro).parametres);

  it('1 000 tantièmes, base de calcul de l’AG = 925,56 voix après réduction, 3 membres', () => {
    expect(rep.totalLots).toBe(100000);
    expect(rep.totalReference).toBe(100000);
    expect(rep.totalSeuils).toBe(TOTAL);
    expect(rep.nbMembres).toBe(3);
  });

  it('seuils exacts en centièmes : 1/2 = 462,78 ; 1/3 = 308,52 ; 2/3 = 617,04', () => {
    expect(TOTAL / 2).toBe(46278);
    expect(TOTAL / 3).toBe(30852);
    expect((2 * TOTAL) / 3).toBe(61704);
  });

  it('art. 22 al. 2 : lot 3 (537,22 ‰ > 50 %) réduit à 462,78 = lots 1 + 2', () => {
    expect(rep.reduction).toEqual({ coproprietaireId: 'c3', avant: 53722, apres: 46278 });
    expect(rep.parCopro.get('c3')!.voix).toBe(46278);
    expect(rep.parCopro.get('c3')!.reduit).toBe(true);
    expect(rep.exactementMoitie).toEqual([]);
  });

  it('le contrôle affiche la réduction et la base de 925,56', () => {
    const ag = agAvec(copro, tousPresents);
    const c = controlerPouvoirs(copro, ag, rep).find((x) => x.code === 'reduction_voix')!;
    expect(c.niveau).toBe('info');
    expect(c.message).toContain('537,22');
    expect(c.message).toContain('925,56');
  });

  it('pour le Nant, le choix de la base (925,56 réduit ou 1 000 déclaré) ne change AUCUN résultat', () => {
    const choix = ['pour', 'contre', 'abstention', 'absent'] as const;
    const majorites: Majorite[] = ['art24', 'art25', 'art26', 'unanimite'];
    let n = 0;
    for (const a of choix) for (const b of choix) for (const c of choix) {
      const modes = Object.fromEntries(
        (['c1', 'c2', 'c3'] as const).map((id, i) => [id, [a, b, c][i] === 'absent' ? 'absent' : 'present']),
      ) as Record<Id, ModeParticipation>;
      const votes = Object.fromEntries(
        (['c1', 'c2', 'c3'] as const).flatMap((id, i) => { const v = [a, b, c][i]!; return v === 'absent' ? [] : [[id, v]]; }),
      ) as Record<Id, Choix>;
      for (const m of majorites) {
        const reduit = voter(copro, agAvec(copro, modes), res(m), votes).resultat;
        const declare = voter(copro, agAvec(copro, modes, { seuilsSurTotalReduit: false }), res(m), votes).resultat;
        expect(declare.adoptee).toBe(reduit.adoptee);
        expect(declare.passerelle?.type).toBe(reduit.passerelle?.type);
        n++;
      }
    }
    expect(n).toBe(256);
  });

  it('6 résolutions modèles avec leurs majorités', () => {
    const ag = nouvelleAG('a', NOW, copro);
    expect(ag.resolutions.map((r) => r.majorite)).toEqual(['art24', 'art24', 'art24', 'art25', 'art25', 'art26']);
  });
});

describe('Comparaisons de seuils sans arrondi', () => {
  it('depasseMoitie est strict', () => {
    expect(depasseMoitie(46278, TOTAL)).toBe(false);
    expect(depasseMoitie(46279, TOTAL)).toBe(true);
  });
  it('atteintTiers est large (≥)', () => {
    expect(atteintTiers(30852, TOTAL)).toBe(true);
    expect(atteintTiers(30851, TOTAL)).toBe(false);
  });
  it('atteintDeuxTiers est large (≥)', () => {
    expect(atteintDeuxTiers(61704, TOTAL)).toBe(true);
    expect(atteintDeuxTiers(61703, TOTAL)).toBe(false);
  });
  it('tiers d’un total non divisible par 3 : pas d’erreur d’arrondi', () => {
    // 1000 / 3 = 333,33… : 333 n'atteint pas le tiers, 334 oui.
    expect(atteintTiers(333, 1000)).toBe(false);
    expect(atteintTiers(334, 1000)).toBe(true);
  });
  it('10 % : « n’excède pas » inclut l’égalité', () => {
    expect(auPlusDixPourcent(1000, 10000)).toBe(true);
    expect(auPlusDixPourcent(1001, 10000)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Art. 22 al. 2 — réduction
// ---------------------------------------------------------------------------

describe('Art. 22 al. 2 — réduction des voix au-delà de la moitié', () => {
  const copro: Copropriete = {
    nom: 'Test réduction',
    lots: [
      { id: 'a', numero: 1, tantiemes: 6000, coproprietaireId: 'A' },
      { id: 'b', numero: 2, tantiemes: 3000, coproprietaireId: 'B' },
      { id: 'c', numero: 3, tantiemes: 1000, coproprietaireId: 'C' },
    ],
    coproprietaires: [
      { id: 'A', nom: 'A', lienSyndic: 'aucun' },
      { id: 'B', nom: 'B', lienSyndic: 'aucun' },
      { id: 'C', nom: 'C', lienSyndic: 'aucun' },
    ],
    totalDeclare: null,
    syndic: { type: 'non_renseigne' },
  };
  const presents = { A: 'present', B: 'present', C: 'present' } as const;

  it('60 % réduit à la somme des autres (40 %), total des seuils réduit à 80 %', () => {
    const rep = calculerVoix(copro, agAvec(copro, presents).parametres);
    expect(rep.reduction).toEqual({ coproprietaireId: 'A', avant: 6000, apres: 4000 });
    expect(rep.parCopro.get('A')!.voix).toBe(4000);
    expect(rep.totalSeuils).toBe(8000);
  });

  it('paramètre : seuils sur le total déclaré', () => {
    const rep = calculerVoix(copro, agAvec(copro, presents, { seuilsSurTotalReduit: false }).parametres);
    expect(rep.totalSeuils).toBe(10000);
  });

  it('art. 25 : le majoritaire réduit ne peut plus décider seul', () => {
    const ag = agAvec(copro, presents);
    expect(voter(copro, ag, res('art25'), { A: 'pour', B: 'contre', C: 'contre' }).resultat.adoptee).toBe(false);
    expect(voter(copro, ag, res('art25'), { A: 'pour', B: 'contre', C: 'pour' }).resultat.adoptee).toBe(true);
  });

  it('le contrôle signale la réduction', () => {
    const ag = agAvec(copro, presents);
    const c = controlerPouvoirs(copro, ag, calculerVoix(copro, ag.parametres));
    expect(c.find((x) => x.code === 'reduction_voix')?.niveau).toBe('info');
  });
});

describe('Art. 22 / art. 26 — copropriétaire détenant plusieurs lots', () => {
  const copro = coproprieteDuNant();
  copro.lots[1]!.coproprietaireId = 'c1'; // c1 détient les lots 1 et 2
  copro.coproprietaires = copro.coproprietaires.filter((c) => c.id !== 'c2');

  it('voix cumulées, un seul membre', () => {
    const rep = calculerVoix(copro, agAvec(copro, {}).parametres);
    expect(rep.parCopro.get('c1')!.voixBrutes).toBe(7536 + 38742);
    expect(rep.nbMembres).toBe(2);
    expect(rep.reduction?.apres).toBe(46278); // c3 réduit à la somme des lots 1 et 2
  });

  it('exactement 50 % sans réduction : signalé en info', () => {
    const c = coproUniforme(2, 5000);
    const rep = calculerVoix(c, agAvec(c, {}).parametres);
    expect(rep.reduction).toBeNull();
    expect(rep.exactementMoitie).toEqual(['p0', 'p1']);
    expect(controlerPouvoirs(c, agAvec(c, {}), rep).filter((x) => x.code === 'moitie_exacte')).toHaveLength(2);
  });

  it('art. 26 : 1 membre sur 2 n’est pas la majorité des membres', () => {
    const ag = agAvec(copro, { c1: 'present', c3: 'present' });
    const r = voter(copro, ag, res('art26'), { c1: 'pour', c3: 'contre' }).resultat;
    expect(r.pour.membres).toBe(1);
    expect(r.adoptee).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Art. 24
// ---------------------------------------------------------------------------

describe('Art. 24 — majorité des voix exprimées', () => {
  const copro = coproprieteDuNant();
  const ag = agAvec(copro, tousPresents);

  it('égalité parfaite (462,78 contre 462,78) → rejet', () => {
    const r = voter(copro, ag, res('art24'), { c1: 'pour', c2: 'pour', c3: 'contre' }).resultat;
    expect(r.pour.voix).toBe(r.contre.voix);
    expect(r.adoptee).toBe(false);
    expect(r.motif).toContain('Égalité');
  });

  it('les abstentions ne sont pas comptées', () => {
    const r = voter(copro, ag, res('art24'), { c1: 'contre', c2: 'pour', c3: 'abstention' }).resultat;
    expect(r.adoptee).toBe(true);
    expect(r.abstention.voix).toBe(46278);
  });

  it('les défaillants ne sont pas comptés', () => {
    const ag2 = agAvec(copro, { c1: 'present', c2: 'absent', c3: 'absent' });
    const r = voter(copro, ag2, res('art24'), { c1: 'pour' }).resultat;
    expect(r.adoptee).toBe(true);
    expect(r.defaillants.voix).toBe(38742 + 46278);
  });

  it('aucune voix exprimée (tous abstentionnistes) → rejet', () => {
    const r = voter(copro, ag, res('art24'), { c1: 'abstention', c2: 'abstention', c3: 'abstention' }).resultat;
    expect(r.adoptee).toBe(false);
  });

  it('pas de passerelle depuis l’art. 24', () => {
    const r = voter(copro, ag, res('art24'), { c1: 'pour', c2: 'contre', c3: 'contre' }).resultat;
    expect(r.passerelle).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Art. 25 et passerelle 25-1
// ---------------------------------------------------------------------------

describe('Art. 25 — majorité des voix de tous les copropriétaires (seuil strict 462,78)', () => {
  const copro = coproprieteDuNant();
  const ag = agAvec(copro, tousPresents);

  it('lot 3 seul (462,78 = exactement la moitié) → rejet', () => {
    const r = voter(copro, ag, res('art25'), { c1: 'contre', c2: 'contre', c3: 'pour' }).resultat;
    expect(r.pour.voix).toBe(46278);
    expect(r.adoptee).toBe(false);
    expect(r.seuilStrict).toBe(true);
    expect(r.seuilVoix).toBe(46278);
  });

  it('lots 1 + 2 (462,78) → rejet', () => {
    expect(voter(copro, ag, res('art25'), { c1: 'pour', c2: 'pour', c3: 'contre' }).resultat.adoptee).toBe(false);
  });

  it('lots 1 + 3 (538,14) → adoptée', () => {
    expect(voter(copro, ag, res('art25'), { c1: 'pour', c2: 'contre', c3: 'pour' }).resultat.adoptee).toBe(true);
  });

  it('les absents comptent dans la base : lot 3 seul présent votant pour → rejet', () => {
    const ag2 = agAvec(copro, { c3: 'present' });
    expect(voter(copro, ag2, res('art25'), { c3: 'pour' }).resultat.adoptee).toBe(false);
  });

  it('passerelle 25-1 proposée si « pour » ≥ 1/3 (lot 2 : 387,42 ≥ 308,52)', () => {
    const r = voter(copro, ag, res('art25'), { c1: 'contre', c2: 'pour', c3: 'contre' }).resultat;
    expect(r.adoptee).toBe(false);
    expect(r.passerelle).toMatchObject({ type: '25-1', majoriteSecondVote: 'art24', origine: 'passerelle_25_1' });
  });

  it('passerelle 25-1 au seuil exact du tiers (308,52)', () => {
    const c = coproUniforme(3, 30852);
    const a = agAvec(c, { p0: 'present', p1: 'present', p2: 'present' });
    const r = voter(c, a, res('art25'), { p0: 'pour', p1: 'contre', p2: 'contre' }).resultat;
    expect(r.passerelle?.type).toBe('25-1');
  });

  it('pas de passerelle sous le tiers (lot 1 : 75,36)', () => {
    const r = voter(copro, ag, res('art25'), { c1: 'pour', c2: 'contre', c3: 'contre' }).resultat;
    expect(r.passerelle).toBeNull();
  });

  it('pas de passerelle si adoptée', () => {
    expect(voter(copro, ag, res('art25'), { c1: 'pour', c2: 'pour', c3: 'pour' }).resultat.passerelle).toBeNull();
  });

  it('second vote art. 24 (« bis ») ne rouvre pas de passerelle', () => {
    const r1 = voter(copro, ag, res('art25'), { c1: 'contre', c2: 'pour', c3: 'abstention' });
    const rep = r1.rep;
    const clos = { ...r1.resolution, scrutins: [cloreScrutin(r1.scrutin, r1.resultat, [], 'Secrétaire', NOW)] };
    const bis = ouvrirSecondVote(clos, r1.resultat, 'rx-s2');
    expect(bis.scrutins[1]).toMatchObject({ rang: 2, majorite: 'art24', origine: 'passerelle_25_1' });
    expect(numeroScrutin(bis, bis.scrutins[1]!)).toBe('7 bis');
    const r2 = voter(copro, ag, bis, { c1: 'contre', c2: 'pour', c3: 'abstention' });
    expect(r2.resultat.adoptee).toBe(true); // 387,42 pour > 75,36 contre
    expect(r2.resultat.passerelle).toBeNull();
    expect(rep.totalSeuils).toBe(TOTAL);
  });
});

// ---------------------------------------------------------------------------
// Art. 26 et passerelle 26-1
// ---------------------------------------------------------------------------

describe('Art. 26 — double majorité (2 membres sur 3 et ≥ 617,04)', () => {
  const copro = coproprieteDuNant();
  const ag = agAvec(copro, tousPresents);

  it('lots 2 + 3 (850,20, 2 membres) → adoptée', () => {
    expect(voter(copro, ag, res('art26'), { c1: 'contre', c2: 'pour', c3: 'pour' }).resultat.adoptee).toBe(true);
  });

  it('seuil 2/3 exact : adoptée à 617,04', () => {
    const c = coproUniforme(3, 30852); // 2 × 308,52 = 617,04 = 2/3 de 925,56
    const a = agAvec(c, { p0: 'present', p1: 'present', p2: 'present' });
    expect(voter(c, a, res('art26'), { p0: 'pour', p1: 'pour', p2: 'contre' }).resultat.adoptee).toBe(true);
  });

  it('lots 1 + 3 (538,14 < 617,04) → rejet, passerelle 26-1 vers l’art. 25', () => {
    const r = voter(copro, ag, res('art26'), { c1: 'pour', c2: 'contre', c3: 'pour' }).resultat;
    expect(r.adoptee).toBe(false);
    expect(r.passerelle).toMatchObject({ type: '26-1', majoriteSecondVote: 'art25', origine: 'passerelle_26_1' });
  });

  it('majorité des voix mais pas des membres (lot 3 seul) → rejet, pas de passerelle (1 sur 3 < moitié)', () => {
    const r = voter(copro, ag, res('art26'), { c1: 'contre', c2: 'contre', c3: 'pour' }).resultat;
    expect(r.adoptee).toBe(false);
    expect(r.passerelle).toBeNull();
  });

  it('passerelle 26-1 : la moitié se calcule sur les membres présents, représentés ou par correspondance', () => {
    // Lot 1 absent : 2 participants, lot 3 pour = 1 sur 2 = la moitié, 462,78 ≥ 308,52.
    const ag2 = agAvec(copro, { c2: 'present', c3: 'present' });
    const r = voter(copro, ag2, res('art26'), { c2: 'contre', c3: 'pour' }).resultat;
    expect(r.passerelle?.type).toBe('26-1');
  });

  it('passerelle 26-1 refusée si « pour » < 1/3 des voix', () => {
    const ag2 = agAvec(copro, { c1: 'present', c2: 'present' });
    const r = voter(copro, ag2, res('art26'), { c1: 'pour', c2: 'contre' }).resultat;
    expect(r.passerelle).toBeNull(); // 1 membre sur 2 mais 75,36 < 308,52
  });

  it('second vote art. 25 après 26-1 : ne déclenche PAS la passerelle 25-1 (par défaut)', () => {
    const r1 = voter(copro, ag, res('art26'), { c1: 'pour', c2: 'pour', c3: 'contre' });
    expect(r1.resultat.passerelle?.type).toBe('26-1');
    const clos = { ...r1.resolution, scrutins: [cloreScrutin(r1.scrutin, r1.resultat, [], 'S', NOW)] };
    const bis = ouvrirSecondVote(clos, r1.resultat, 'rx-s2');
    const r2 = voter(copro, ag, bis, { c1: 'pour', c2: 'pour', c3: 'contre' }).resultat;
    expect(r2.majorite).toBe('art25');
    expect(r2.adoptee).toBe(false); // 462,78 pile : pas > moitié
    expect(r2.passerelle).toBeNull();
  });

  it('paramètre cascade26Vers251 = true : troisième vote art. 24 (« ter »)', () => {
    const agC = agAvec(copro, tousPresents, { cascade26Vers251: true });
    const r1 = voter(copro, agC, res('art26'), { c1: 'pour', c2: 'pour', c3: 'contre' });
    const bis = ouvrirSecondVote({ ...r1.resolution, scrutins: [cloreScrutin(r1.scrutin, r1.resultat, [], 'S', NOW)] }, r1.resultat, 's2');
    const r2 = voter(copro, agC, bis, { c1: 'pour', c2: 'pour', c3: 'contre' });
    expect(r2.resultat.passerelle?.type).toBe('25-1');
    const ter = ouvrirSecondVote({ ...r2.resolution, scrutins: [r2.resolution.scrutins[0]!, cloreScrutin(r2.scrutin, r2.resultat, [], 'S', NOW)] }, r2.resultat, 's3');
    expect(numeroScrutin(ter, ter.scrutins[2]!)).toBe('7 ter');
    expect(ter.scrutins[2]!.majorite).toBe('art24');
  });
});

// ---------------------------------------------------------------------------
// Unanimité
// ---------------------------------------------------------------------------

describe('Unanimité — tous les copropriétaires, absents compris', () => {
  const copro = coproprieteDuNant();
  it('tous pour → adoptée', () => {
    expect(voter(copro, agAvec(copro, tousPresents), res('unanimite'), { c1: 'pour', c2: 'pour', c3: 'pour' }).resultat.adoptee).toBe(true);
  });
  it('un absent → rejet', () => {
    const ag = agAvec(copro, { c2: 'present', c3: 'present' });
    expect(voter(copro, ag, res('unanimite'), { c2: 'pour', c3: 'pour' }).resultat.adoptee).toBe(false);
  });
  it('une abstention → rejet', () => {
    expect(voter(copro, agAvec(copro, tousPresents), res('unanimite'), { c1: 'abstention', c2: 'pour', c3: 'pour' }).resultat.adoptee).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Contrôle des pouvoirs — art. 22
// ---------------------------------------------------------------------------

describe('Art. 22 — contrôle des pouvoirs et de la présidence', () => {
  const codes = (copro: Copropriete, ag: AssembleeGenerale) =>
    controlerPouvoirs(copro, ag, calculerVoix(copro, ag.parametres));

  it('pouvoir régulier à un copropriétaire présent → ok', () => {
    const copro = coproprieteDuNant();
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c2' } }, c2: 'present', c3: 'present' });
    const c = codes(copro, ag);
    expect(c.find((x) => x.code === 'delegations_ok')?.niveau).toBe('ok');
    expect(c.some((x) => x.bloquant)).toBe(false);
  });

  it('le syndic (copropriétaire) ne peut pas recevoir de pouvoir → erreur bloquante + mandant défaillant', () => {
    const copro = { ...coproprieteDuNant(), syndic: { type: 'coproprietaire' as const, coproprietaireId: 'c2' } };
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c2' } }, c2: 'present', c3: 'present' });
    const c = codes(copro, ag);
    const e = c.find((x) => x.code === 'mandataire_interdit');
    expect(e).toMatchObject({ niveau: 'erreur', bloquant: true, article: 'Art. 22 loi 1965' });
    const rep = calculerVoix(copro, ag.parametres);
    const b = bulletins(copro, ag, rep, res('art24'), res('art24').scrutins[0]!).find((x) => x.coproprietaireId === 'c1')!;
    expect(b.defaillant).toBe(true);
  });

  it.each([
    ['conjoint_syndic'],
    ['pacs_syndic'],
    ['prepose_syndic'],
  ] as const)('tiers %s ne peut pas recevoir de pouvoir', (lien) => {
    const copro = { ...coproprieteDuNant(), syndic: { type: 'externe' as const, nom: 'Cabinet X' } };
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'tiers', nom: 'M. Y', lienSyndic: lien, presence: 'present' } }, c2: 'present', c3: 'present' });
    expect(codes(copro, ag).find((x) => x.code === 'mandataire_interdit')?.bloquant).toBe(true);
  });

  it('copropriétaire conjoint du syndic ne peut pas recevoir de pouvoir', () => {
    const copro = coproprieteDuNant();
    copro.syndic = { type: 'coproprietaire', coproprietaireId: 'c3' };
    copro.coproprietaires[1]!.lienSyndic = 'conjoint_syndic';
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c2' } }, c2: 'present', c3: 'present' });
    expect(codes(copro, ag).some((x) => x.code === 'mandataire_interdit')).toBe(true);
  });

  it('le syndic ne peut pas présider → erreur bloquante ; un autre copropriétaire → ok', () => {
    const copro = { ...coproprieteDuNant(), syndic: { type: 'coproprietaire' as const, coproprietaireId: 'c1' } };
    const ag = agAvec(copro, tousPresents);
    ag.president = { type: 'coproprietaire', coproprietaireId: 'c1' };
    expect(codes(copro, ag).find((x) => x.code === 'president_interdit')?.bloquant).toBe(true);
    ag.president = { type: 'coproprietaire', coproprietaireId: 'c2' };
    expect(codes(copro, ag).find((x) => x.code === 'president_ok')).toBeTruthy();
  });

  it('mandataire absent → avertissement et mandant défaillant', () => {
    const copro = coproprieteDuNant();
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'tiers', nom: 'Mme Z', lienSyndic: 'aucun', presence: 'absent' } }, c2: 'present', c3: 'present' });
    const c = codes(copro, ag).find((x) => x.code === 'mandataire_absent');
    expect(c).toMatchObject({ niveau: 'avertissement', bloquant: false });
    const rep = calculerVoix(copro, ag.parametres);
    const b = bulletins(copro, ag, rep, res('art24'), res('art24').scrutins[0]!).find((x) => x.coproprietaireId === 'c1')!;
    expect(b.raisonDefaillance).toBe('Mandataire absent');
  });

  it('mandataire en visioconférence → réputé présent', () => {
    const copro = coproprieteDuNant();
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c2' } }, c2: 'visio' });
    expect(codes(copro, ag).some((x) => x.code === 'mandataire_absent')).toBe(false);
  });

  it('mandat à soi-même → erreur bloquante', () => {
    const copro = coproprieteDuNant();
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c1' } } });
    expect(codes(copro, ag).find((x) => x.code === 'mandat_soi_meme')?.bloquant).toBe(true);
  });

  it('représenté sans mandataire → avertissement, défaillant', () => {
    const copro = coproprieteDuNant();
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: null } });
    expect(codes(copro, ag).find((x) => x.code === 'mandataire_manquant')?.niveau).toBe('avertissement');
  });

  describe('plus de 3 délégations', () => {
    const copro = coproUniforme(50, 200); // total 100,00 ; 10 % = 10,00
    const tiers: Mandataire = { type: 'tiers', nom: 'Mandataire T', lienSyndic: 'aucun', presence: 'present' };
    const mandats = (n: number, m: Mandataire) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i + 10}`, { mode: 'represente' as const, mandataire: m }]));

    it('4 délégations pour 8 % des voix → admises (≤ 10 %)', () => {
      const c = codes(copro, agAvec(copro, mandats(4, tiers)));
      expect(c.find((x) => x.code === 'delegations_derogation')?.niveau).toBe('ok');
    });
    it('5 délégations pour exactement 10 % → admises (« n’excède pas »)', () => {
      const c = codes(copro, agAvec(copro, mandats(5, tiers)));
      expect(c.some((x) => x.code === 'delegations_derogation')).toBe(true);
    });
    it('5 délégations + voix propres du mandataire copropriétaire (12 %) → erreur', () => {
      const m: Mandataire = { type: 'coproprietaire', coproprietaireId: 'p0' };
      const c = codes(copro, agAvec(copro, { p0: 'present', ...mandats(5, m) }));
      expect(c.find((x) => x.code === 'delegations_excedent')).toMatchObject({ niveau: 'erreur', bloquant: true });
    });
    it('4 délégations au-delà de 10 % → erreur (copropriété du Nant impossible : 3 lots)', () => {
      const c2 = coproUniforme(6, 1000);
      const c = codes(c2, agAvec(c2, mandats(0, tiers)));
      expect(c.some((x) => x.code.startsWith('delegations'))).toBe(false);
      const ag = agAvec(c2, { p1: { mode: 'represente', mandataire: tiers }, p2: { mode: 'represente', mandataire: tiers }, p3: { mode: 'represente', mandataire: tiers }, p4: { mode: 'represente', mandataire: tiers } });
      expect(codes(c2, ag).find((x) => x.code === 'delegations_excedent')?.bloquant).toBe(true);
    });
    it('le nom du tiers est normalisé (casse, espaces) pour compter les délégations', () => {
      const c2 = coproUniforme(6, 1000);
      const t = (nom: string): Mandataire => ({ ...tiers, nom });
      const ag = agAvec(c2, { p1: { mode: 'represente', mandataire: t('Jean') }, p2: { mode: 'represente', mandataire: t('jean ') }, p3: { mode: 'represente', mandataire: t('JEAN') }, p4: { mode: 'represente', mandataire: t('Jean') } });
      expect(codes(c2, ag).some((x) => x.code === 'delegations_excedent')).toBe(true);
    });
  });

  it('signale un total déclaré différent de la somme des lots', () => {
    const copro = { ...coproprieteDuNant(), totalDeclare: 99999 };
    expect(codes(copro, agAvec(copro, tousPresents)).find((x) => x.code === 'total_incoherent')?.niveau).toBe('avertissement');
    const ok = coproprieteDuNant();
    expect(codes(ok, agAvec(ok, tousPresents)).some((x) => x.code === 'total_incoherent')).toBe(false);
  });

  it('syndic = copropriétaire du lot 3 : ne peut ni recevoir le pouvoir du lot 1 ni présider', () => {
    const copro = { ...coproprieteDuNant(), syndic: { type: 'coproprietaire' as const, coproprietaireId: 'c3' } };
    const ag = agAvec(copro, { c1: { mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c3' } }, c2: 'present', c3: 'present' });
    ag.president = { type: 'coproprietaire', coproprietaireId: 'c3' };
    const c = codes(copro, ag);
    expect(c.find((x) => x.code === 'mandataire_interdit')?.message).toContain('Copropriétaire du lot 3');
    expect(c.find((x) => x.code === 'president_interdit')?.bloquant).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Vote par correspondance — art. 17-1 A
// ---------------------------------------------------------------------------

describe('Art. 17-1 A — vote par correspondance', () => {
  const copro = coproprieteDuNant();

  it('formulaire non reçu → défaillant', () => {
    const ag = agAvec(copro, { c3: { mode: 'correspondance', recu: false, votes: { rx: 'pour' } } });
    const r = voter(copro, ag, res('art24'), {}).resultat;
    expect(r.defaillants.bulletins.find((b) => b.coproprietaireId === 'c3')?.raisonDefaillance).toBe('Formulaire de correspondance non reçu');
  });

  it('résolution absente du formulaire → défaillant pour cette résolution', () => {
    const ag = agAvec(copro, { c3: { mode: 'correspondance', votes: { autre: 'pour' } } });
    const r = voter(copro, ag, res('art24'), {}).resultat;
    expect(r.defaillants.bulletins.some((b) => b.coproprietaireId === 'c3')).toBe(true);
  });

  it('vote reçu → compté, verrouillé ; la saisie en séance est refusée', () => {
    const ag = agAvec(copro, { c1: 'present', c2: 'present', c3: { mode: 'correspondance', votes: { rx: 'pour' } } });
    const { rep, resolution, scrutin, resultat } = voter(copro, ag, res('art25'), { c1: 'pour', c2: 'contre' });
    expect(resultat.pour.voix).toBe(7536 + 46278);
    expect(resultat.adoptee).toBe(true);
    const b = bulletins(copro, ag, rep, resolution, scrutin).find((x) => x.coproprietaireId === 'c3')!;
    expect(b.verrouille).toBe(true);
    expect(() => saisirVote(scrutin, b, 'contre')).toThrow(/correspondance/);
  });

  it('résolution amendée en séance → vote par correspondance assimilé à « contre »', () => {
    const ag = agAvec(copro, { c1: 'present', c2: 'present', c3: { mode: 'correspondance', votes: { rx: 'pour' } } });
    const r = voter(copro, ag, res('art25', true), { c1: 'pour', c2: 'contre' }).resultat;
    expect(r.contre.bulletins.find((b) => b.coproprietaireId === 'c3')?.choixFormulaire).toBe('pour');
    expect(r.adoptee).toBe(false);
  });

  it('amendée : une abstention par correspondance devient aussi « contre »', () => {
    const ag = agAvec(copro, { c1: 'present', c2: 'present', c3: { mode: 'correspondance', votes: { rx: 'abstention' } } });
    const r = voter(copro, ag, res('art24', true), { c1: 'pour', c2: 'pour' }).resultat;
    expect(r.contre.voix).toBe(46278);
    expect(r.adoptee).toBe(false); // égalité 462,78 / 462,78
  });

  it('paramètre « pour_defaillant » : le « pour » amendé devient défaillant, le « contre » reste « contre »', () => {
    const ag = agAvec(copro, { c1: 'present', c2: { mode: 'correspondance', votes: { rx: 'contre' } }, c3: { mode: 'correspondance', votes: { rx: 'pour' } } }, { effetAmendementCorrespondance: 'pour_defaillant' });
    const r = voter(copro, ag, res('art24', true), { c1: 'pour' }).resultat;
    expect(r.defaillants.bulletins.map((b) => b.coproprietaireId)).toEqual(['c3']);
    expect(r.contre.voix).toBe(38742);
  });

  it('paramètre : abstention par correspondance comptée « contre »', () => {
    const ag = agAvec(copro, { c1: 'present', c3: { mode: 'correspondance', votes: { rx: 'abstention' } } }, { abstentionCorrespondanceCommeContre: true });
    const r = voter(copro, ag, res('art24'), { c1: 'pour' }).resultat;
    expect(r.contre.voix).toBe(46278);
  });

  it('second vote de passerelle : report du vote par correspondance (par défaut)', () => {
    const ag = agAvec(copro, { c1: 'present', c2: { mode: 'correspondance', votes: { rx: 'pour' } }, c3: 'present' });
    const r1 = voter(copro, ag, res('art25'), { c1: 'contre', c3: 'abstention' });
    expect(r1.resultat.passerelle?.type).toBe('25-1');
    const bis = ouvrirSecondVote({ ...r1.resolution, scrutins: [cloreScrutin(r1.scrutin, r1.resultat, [], 'S', NOW)] }, r1.resultat, 's2');
    const r2 = voter(copro, ag, bis, { c1: 'contre', c3: 'abstention' }).resultat;
    expect(r2.pour.voix).toBe(38742);
    expect(r2.adoptee).toBe(true);
  });

  it('second vote, report désactivé : le votant par correspondance est défaillant', () => {
    const ag = agAvec(copro, { c1: 'present', c2: { mode: 'correspondance', votes: { rx: 'pour' } }, c3: 'present' }, { reporterCorrespondanceSecondVote: false });
    const r1 = voter(copro, ag, res('art25'), { c1: 'contre', c3: 'abstention' });
    const bis = ouvrirSecondVote({ ...r1.resolution, scrutins: [cloreScrutin(r1.scrutin, r1.resultat, [], 'S', NOW)] }, r1.resultat, 's2');
    const r2 = voter(copro, ag, bis, { c1: 'contre', c3: 'abstention' }).resultat;
    expect(r2.defaillants.bulletins.map((b) => b.coproprietaireId)).toEqual(['c2']);
    expect(r2.adoptee).toBe(false);
  });

  it('passerelle 26-1 : les votants par correspondance comptent parmi les membres participants', () => {
    const ag = agAvec(copro, { c1: { mode: 'correspondance', votes: { rx: 'contre' } }, c2: 'present', c3: 'present' });
    const r = voter(copro, ag, res('art26'), { c2: 'contre', c3: 'pour' }).resultat;
    expect(r.passerelle).toBeNull(); // 1 sur 3 participants
  });
});

// ---------------------------------------------------------------------------
// Saisie, clôture, réouverture
// ---------------------------------------------------------------------------

describe('Clôture et réouverture', () => {
  const copro = coproprieteDuNant();
  const ag = agAvec(copro, tousPresents);

  it('clôture refusée tant que des votes manquent', () => {
    const { scrutin, resultat } = voter(copro, ag, res('art24'), { c1: 'pour' });
    expect(peutClore(resultat, [])).toEqual({ ok: false, raison: '2 votes à recueillir.' });
    expect(() => cloreScrutin(scrutin, resultat, [], 'S', NOW)).toThrow(ErreurRegle);
  });

  it('les défaillants n’empêchent pas la clôture', () => {
    const ag2 = agAvec(copro, { c1: 'present' });
    const { resultat } = voter(copro, ag2, res('art24'), { c1: 'pour' });
    expect(peutClore(resultat, []).ok).toBe(true);
  });

  it('clôture refusée si erreur bloquante au contrôle des pouvoirs', () => {
    const { resultat } = voter(copro, ag, res('art24'), { c1: 'pour', c2: 'pour', c3: 'pour' });
    const bloq = [{ niveau: 'erreur' as const, code: 'x', message: 'x', article: 'Art. 22', bloquant: true }];
    expect(peutClore(resultat, bloq).ok).toBe(false);
  });

  it('vote clos verrouillé, horodaté, puis rouvert', () => {
    const v = voter(copro, ag, res('art24'), { c1: 'pour', c2: 'pour', c3: 'pour' });
    const s = cloreScrutin(v.scrutin, v.resultat, [], 'Secrétaire de séance', NOW);
    expect(s.cloture).toEqual({ at: NOW, par: 'Secrétaire de séance' });
    const b = bulletins(copro, ag, v.rep, v.resolution, s)[0]!;
    expect(() => saisirVote(s, b, 'contre')).toThrow(/clos/);
    expect(() => cloreScrutin(s, v.resultat, [], 'S', NOW)).toThrow(/déjà clos/);
    const r = rouvrirScrutin({ ...v.resolution, scrutins: [s] }, s.id);
    expect(r.scrutins[0]!.cloture).toBeNull();
  });

  it('saisie et effacement d’un vote', () => {
    const v = voter(copro, ag, res('art24'), {});
    const b = bulletins(copro, ag, v.rep, v.resolution, v.scrutin).find((x) => x.coproprietaireId === 'c2')!;
    const s1 = saisirVote(v.scrutin, b, 'pour');
    expect(s1.votes).toEqual({ c2: 'pour' });
    expect(saisirVote(s1, b, null).votes).toEqual({});
    expect(v.scrutin.votes).toEqual({}); // immutabilité
  });

  it('saisie refusée pour un défaillant', () => {
    const ag2 = agAvec(copro, { c1: 'present' });
    const v = voter(copro, ag2, res('art24'), {});
    const b = bulletins(copro, ag2, v.rep, v.resolution, v.scrutin).find((x) => x.coproprietaireId === 'c3')!;
    expect(() => saisirVote(v.scrutin, b, 'pour')).toThrow(/défaillant/);
  });

  it('second vote : interdit sans clôture ni passerelle ; vote initial non rouvrable tant que le « bis » existe', () => {
    const v = voter(copro, ag, res('art25'), { c1: 'contre', c2: 'pour', c3: 'contre' });
    expect(() => ouvrirSecondVote(v.resolution, v.resultat, 's2')).toThrow(/clos/);
    const clos = { ...v.resolution, scrutins: [cloreScrutin(v.scrutin, v.resultat, [], 'S', NOW)] };
    const bis = ouvrirSecondVote(clos, v.resultat, 's2');
    expect(() => rouvrirScrutin(bis, clos.scrutins[0]!.id)).toThrow(/second vote/);
    const sans = supprimerDernierSecondVote(bis);
    expect(rouvrirScrutin(sans, clos.scrutins[0]!.id).scrutins[0]!.cloture).toBeNull();

    const v2 = voter(copro, ag, res('art25'), { c1: 'pour', c2: 'contre', c3: 'contre' });
    const clos2 = { ...v2.resolution, scrutins: [cloreScrutin(v2.scrutin, v2.resultat, [], 'S', NOW)] };
    expect(() => ouvrirSecondVote(clos2, v2.resultat, 's2')).toThrow(/passerelle/);
  });
});

// ---------------------------------------------------------------------------
// Statuts d'ordre du jour
// ---------------------------------------------------------------------------

describe('Statut des résolutions', () => {
  const copro = coproprieteDuNant();
  const ag = agAvec(copro, tousPresents);
  const statut = (r: Resolution) =>
    statutResolution(r, (s) => calculerResultat(copro, ag, calculerVoix(copro, ag.parametres), r, s));

  it('À voter → En cours → Passerelle → 2nd vote → Adoptée', () => {
    const r0 = res('art25');
    expect(statut(r0)).toBe('a_voter');
    const v = voter(copro, ag, r0, { c2: 'pour' });
    expect(statut(v.resolution)).toBe('en_cours');
    const v2 = voter(copro, ag, r0, { c1: 'contre', c2: 'pour', c3: 'abstention' });
    const clos = { ...v2.resolution, scrutins: [cloreScrutin(v2.scrutin, v2.resultat, [], 'S', NOW)] };
    expect(statut(clos)).toBe('passerelle');
    const bis = ouvrirSecondVote(clos, v2.resultat, 's2');
    expect(statut(bis)).toBe('second_vote');
    const v3 = voter(copro, ag, bis, { c1: 'contre', c2: 'pour', c3: 'abstention' });
    const bisClos = { ...v3.resolution, scrutins: [clos.scrutins[0]!, cloreScrutin(v3.scrutin, v3.resultat, [], 'S', NOW)] };
    expect(statut(bisClos)).toBe('adoptee');
  });

  it('Rejetée sans passerelle', () => {
    const v = voter(copro, ag, res('art24'), { c1: 'pour', c2: 'contre', c3: 'contre' });
    expect(statut({ ...v.resolution, scrutins: [cloreScrutin(v.scrutin, v.resultat, [], 'S', NOW)] })).toBe('rejetee');
  });
});
