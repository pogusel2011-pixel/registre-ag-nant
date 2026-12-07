import { describe, expect, it } from 'vitest';
import { genererPV } from './pv';
import { calculerResultat, calculerVoix, cloreScrutin, ouvrirSecondVote } from './rules';
import { coproprieteDuNant, nouvelleAG } from './seed';
import type { AssembleeGenerale, Choix, Resolution } from './types';

const NOW = '2026-12-19T18:00:00.000Z';

function agPrete(): AssembleeGenerale {
  const copro = coproprieteDuNant();
  const ag = nouvelleAG('ag', '2026-12-19', copro);
  ag.lieu = 'Annecy';
  ag.participations = ag.participations.map((p) =>
    p.coproprietaireId === 'c1'
      ? { ...p, mode: 'represente', mandataire: { type: 'coproprietaire', coproprietaireId: 'c2' } }
      : p.coproprietaireId === 'c2'
        ? { ...p, mode: 'present', emarge: true }
        : { ...p, mode: 'correspondance', formulaireRecu: true, votesCorrespondance: { r4: 'pour', r6: 'pour' } },
  );
  return ag;
}

function voterEtClore(ag: AssembleeGenerale, resId: string, votes: Record<string, Choix>): Resolution {
  const copro = coproprieteDuNant();
  const rep = calculerVoix(copro, ag.parametres);
  const i = ag.resolutions.findIndex((r) => r.id === resId);
  const res = ag.resolutions[i]!;
  const k = res.scrutins.length - 1;
  const s = { ...res.scrutins[k]!, votes };
  const r1 = { ...res, scrutins: [...res.scrutins.slice(0, k), s] };
  const resultat = calculerResultat(copro, ag, rep, r1, s);
  const clos = { ...r1, scrutins: [...res.scrutins.slice(0, k), cloreScrutin(s, resultat, [], 'Secrétaire', NOW, ag)] };
  ag.resolutions[i] = clos;
  return clos;
}

describe('Projet de procès-verbal', () => {
  it('en-tête, participation, réduction art. 22 et mention art. 42', () => {
    const pv = genererPV(coproprieteDuNant(), agPrete(), NOW);
    expect(pv.titre).toBe('Procès-verbal de l’assemblée générale du 19 décembre 2026');
    expect(pv.participation).toBe('3 copropriétaires sur 3 présents, représentés ou ayant voté par correspondance, totalisant 925,56 voix sur 925,56.');
    expect(pv.reduction).toContain('537,22');
    expect(pv.presence.map((l) => l.mode)).toEqual(['Représenté par Copropriétaire du lot 2', 'Présent', 'Vote par correspondance']);
    expect(pv.mentionArt42).toContain('deux mois');
    expect(pv.projet).toMatch(/^PROJET/);
  });

  it('résolution non votée, puis adoptée avec noms et voix par catégorie', () => {
    const ag = agPrete();
    let pv = genererPV(coproprieteDuNant(), ag, NOW);
    expect(pv.scrutins[0]!.resultat).toBe('NON VOTÉE');
    voterEtClore(ag, 'r1', { c1: 'pour', c2: 'contre', c3: 'abstention' });
    pv = genererPV(coproprieteDuNant(), ag, NOW);
    // c3 vote par correspondance mais la résolution 1 n'est pas au formulaire → défaillant
    const s = pv.scrutins[0]!;
    expect(s.resultat).toBe('REJETÉE');
    expect(s.blocs[3]!.votants[0]).toEqual({ nom: 'Copropriétaire du lot 3', voix: '462,78', detail: 'Résolution absente du formulaire' });
  });

  it('second vote numéroté « bis » avec mention de l’art. 25-1', () => {
    const ag = agPrete();
    const clos = voterEtClore(ag, 'r5', { c1: 'contre', c2: 'pour' }); // c3 absent du formulaire pour r5
    const copro = coproprieteDuNant();
    const rep = calculerVoix(copro, ag.parametres);
    const r = calculerResultat(copro, ag, rep, clos, clos.scrutins[0]!);
    expect(r.passerelle?.type).toBe('25-1');
    ag.resolutions[4] = ouvrirSecondVote(clos, r, 'r5-s2');
    voterEtClore(ag, 'r5', { c1: 'contre', c2: 'pour' });
    const pv = genererPV(copro, ag, NOW);
    const bis = pv.scrutins.find((x) => x.numero === '5 bis')!;
    expect(bis.secondVote).toContain('art. 25-1');
    expect(bis.resultat).toBe('ADOPTÉE');
    expect(pv.scrutins.find((x) => x.numero === '5')!.passerelle).toContain('second vote');
  });

  it('un départ après clôture ne modifie pas un vote déjà clos (présence figée)', () => {
    const ag = agPrete();
    voterEtClore(ag, 'r1', { c1: 'pour', c2: 'pour' });
    const avant = genererPV(coproprieteDuNant(), ag, NOW).scrutins[0]!;
    ag.participations = ag.participations.map((p) => ({ ...p, mode: 'absent' as const }));
    const apres = genererPV(coproprieteDuNant(), ag, NOW).scrutins[0]!;
    expect(apres.resultat).toBe(avant.resultat);
    expect(apres.blocs[0]!.voix).toBe('462,78');
  });
});
