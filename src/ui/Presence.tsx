import { useState } from 'react';
import { formatPart, formatVoix } from '../domain/format';
import { LIBELLE_LIEN, nomCopro, participantsAG } from '../domain/rules';
import type { Choix, Id, LienSyndic, Mandataire, ModeParticipation, Participation, Personne, PresenceTiers } from '../domain/types';
import { actions, contexte, type Ctx } from '../app/store';
import type { Etat } from '../app/db';
import { Etapes } from './AG';
import { Alerte, Check, ChampDiffere, Seg, TopBar } from './kit';

const MODES: { v: ModeParticipation; l: string }[] = [
  { v: 'present', l: 'Présent' },
  { v: 'visio', l: 'Visio' },
  { v: 'represente', l: 'Pouvoir' },
  { v: 'correspondance', l: 'Correspondance' },
  { v: 'absent', l: 'Absent' },
];

export const LIENS: LienSyndic[] = ['aucun', 'syndic', 'conjoint_syndic', 'pacs_syndic', 'concubin_syndic', 'ascendant_descendant_syndic', 'prepose_syndic', 'proche_prepose_syndic'];

export function EcranPresence({ etat }: { etat: Etat }) {
  const c = contexte(etat.copro, etat.ag!);
  const participants = participantsAG(c.copro, c.ag, c.rep);
  const voix = participants.reduce((s, id) => s + (c.rep.parCopro.get(id)?.voix ?? 0), 0);

  return (
    <>
      <TopBar titre="Feuille de présence" retour="/ag" />
      <main className="page">
        <Etapes actuelle={1} etat={etat} />
        <section className="card key">
          <span className="label">Participation</span>
          <p>
            <span className="mono">{participants.length}</span> copropriétaire{participants.length > 1 ? 's' : ''} sur <span className="mono">{c.rep.nbMembres}</span> présent{participants.length > 1 ? 's' : ''}, représenté{participants.length > 1 ? 's' : ''} ou par correspondance
          </p>
          <p className="mono">{formatVoix(voix)} voix sur {formatVoix(c.rep.totalSeuils)} ({formatPart(voix, c.rep.totalSeuils)})</p>
        </section>

        {[...c.rep.parCopro.values()].map((v) => (
          <CarteParticipant key={v.coproprietaireId} c={c} id={v.coproprietaireId} />
        ))}

        <ControlePouvoirs c={c} />
      </main>
    </>
  );
}

function CarteParticipant({ c, id }: { c: Ctx; id: Id }) {
  const p = c.ag.participations.find((x) => x.coproprietaireId === id)!;
  const v = c.rep.parCopro.get(id)!;
  return (
    <section className="card" aria-label={`Participation de ${nomCopro(c.copro, id)}`}>
      <div className="row between">
        <div className="grow">
          <span className="label">{v.lots.map((l) => `Lot ${l.numero}`).join(' + ')}</span>
          <div style={{ fontWeight: 600 }}>{nomCopro(c.copro, id)}</div>
        </div>
        <span className="mono">{formatVoix(v.voix)}{v.reduit ? <span className="small muted"><br />réduit art. 22</span> : null}</span>
      </div>
      <Seg label="Mode de participation" valeur={p.mode} options={MODES} onChange={(m) => actions.setMode(id, m)} wrap />
      {p.mode === 'represente' ? <Mandat c={c} p={p} /> : null}
      {p.mode === 'correspondance' ? <Formulaire c={c} p={p} /> : null}
      {p.mode !== 'absent' && p.mode !== 'correspondance' ? (
        <Check checked={p.emarge} onChange={(b) => actions.setEmarge(id, b)}>
          {p.mode === 'represente' ? 'Pouvoir remis et feuille émargée par le mandataire' : 'Feuille de présence émargée'}
        </Check>
      ) : null}
    </section>
  );
}

function Mandat({ c, p }: { c: Ctx; p: Participation }) {
  const m = p.mandataire;
  const valeur = !m ? '' : m.type === 'coproprietaire' ? m.coproprietaireId : '__tiers';
  const setTiers = (patch: Partial<Extract<Mandataire, { type: 'tiers' }>>) => {
    const base: Mandataire = m?.type === 'tiers' ? m : { type: 'tiers', nom: '', lienSyndic: 'aucun', presence: 'present' };
    actions.setMandataire(p.coproprietaireId, { ...base, ...patch } as Mandataire);
  };
  return (
    <div className="stack">
      <label className="field">
        <span className="label">Mandataire (art. 22)</span>
        <select
          className="input"
          value={valeur}
          onChange={(e) => {
            const x = e.target.value;
            if (!x) actions.setMandataire(p.coproprietaireId, null);
            else if (x === '__tiers') setTiers({});
            else actions.setMandataire(p.coproprietaireId, { type: 'coproprietaire', coproprietaireId: x });
          }}
        >
          <option value="">— Choisir —</option>
          {c.copro.coproprietaires.filter((x) => x.id !== p.coproprietaireId && c.rep.parCopro.has(x.id)).map((x) => (
            <option key={x.id} value={x.id}>{x.nom} (copropriétaire)</option>
          ))}
          <option value="__tiers">Un tiers (non copropriétaire)</option>
        </select>
      </label>
      {m?.type === 'tiers' ? (
        <>
          <ChampDiffere label="Nom du mandataire" valeur={m.nom} onCommit={(nom) => setTiers({ nom })} />
          <Seg<PresenceTiers> label="Présence du mandataire" valeur={m.presence} onChange={(presence) => setTiers({ presence })}
            options={[{ v: 'present', l: 'Présent' }, { v: 'visio', l: 'Visio' }, { v: 'absent', l: 'Absent' }]} />
          <label className="field">
            <span className="label">Lien avec le syndic</span>
            <select className="input" value={m.lienSyndic} onChange={(e) => setTiers({ lienSyndic: e.target.value as LienSyndic })}>
              {LIENS.map((l) => <option key={l} value={l}>{l === 'aucun' ? 'Aucun lien' : LIBELLE_LIEN[l][0]!.toUpperCase() + LIBELLE_LIEN[l].slice(1)}</option>)}
            </select>
          </label>
        </>
      ) : null}
    </div>
  );
}

const CH: { v: Choix | ''; l: string }[] = [
  { v: '', l: '—' },
  { v: 'pour', l: 'Pour' },
  { v: 'contre', l: 'Contre' },
  { v: 'abstention', l: 'Abst.' },
];

function Formulaire({ c, p }: { c: Ctx; p: Participation }) {
  return (
    <div className="stack">
      <Check checked={p.formulaireRecu} onChange={(b) => actions.setFormulaireRecu(p.coproprietaireId, b)}>
        Formulaire de vote par correspondance reçu par le syndic avant la séance
      </Check>
      {p.formulaireRecu ? (
        <>
          <span className="label">Votes du formulaire (verrouillés en séance)</span>
          {c.ag.resolutions.map((r) => {
            const clos = r.scrutins.some((s) => s.cloture);
            return (
              <div key={r.id} className="stack" style={{ gap: 4 }}>
                <span className="small"><span className="mono">{r.numero}.</span> {r.intitule}</span>
                <Seg<Choix | ''> label={`Formulaire, résolution ${r.numero}`} valeur={p.votesCorrespondance[r.id] ?? ''} options={CH}
                  onChange={(v) => !clos && actions.setVoteCorrespondance(p.coproprietaireId, r.id, v || null)} />
              </div>
            );
          })}
          <p className="small muted">« — » : résolution absente du formulaire, le copropriétaire est défaillant pour cette résolution (art. 17-1 A).</p>
        </>
      ) : (
        <p className="small muted">Formulaire non reçu : défaillant pour toutes les résolutions.</p>
      )}
    </div>
  );
}

function ControlePouvoirs({ c }: { c: Ctx }) {
  const s = c.copro.syndic;
  const [externe, setExterne] = useState(s.type === 'externe' ? s.nom : '');
  const valeurSyndic = s.type === 'coproprietaire' ? s.coproprietaireId : s.type;
  const personnes = c.copro.coproprietaires.filter((x) => c.rep.parCopro.has(x.id));
  const choixPersonne = (role: 'president' | 'secretaire', cur: Personne | null) => (
    <label className="field">
      <span className="label">{role === 'president' ? 'Président de séance' : 'Secrétaire de séance'}</span>
      <select className="input" value={cur?.type === 'coproprietaire' ? cur.coproprietaireId : cur ? '__tiers' : ''}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) actions.setBureau(role, null);
          else if (v === '__tiers') {
            const nom = prompt('Nom de la personne (non copropriétaire)') ?? '';
            if (nom.trim()) actions.setBureau(role, { type: 'tiers', nom: nom.trim(), lienSyndic: 'aucun' });
          } else actions.setBureau(role, { type: 'coproprietaire', coproprietaireId: v });
        }}>
        <option value="">— Non désigné —</option>
        {personnes.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
        <option value="__tiers">{cur?.type === 'tiers' ? cur.nom : 'Autre personne…'}</option>
      </select>
    </label>
  );

  return (
    <section className="card">
      <span className="label">Contrôle des pouvoirs</span>
      <label className="field">
        <span className="label">Syndic</span>
        <select className="input" value={valeurSyndic} onChange={(e) => {
          const v = e.target.value;
          if (v === 'non_renseigne') actions.setSyndic({ type: 'non_renseigne' });
          else if (v === 'externe') actions.setSyndic({ type: 'externe', nom: externe });
          else actions.setSyndic({ type: 'coproprietaire', coproprietaireId: v });
        }}>
          <option value="non_renseigne">Non renseigné</option>
          {personnes.map((x) => <option key={x.id} value={x.id}>{nomCopro(c.copro, x.id)} ({c.rep.parCopro.get(x.id)!.lots.map((l) => `lot ${l.numero}`).join(', ')})</option>)}
          <option value="externe">Syndic externe</option>
        </select>
      </label>
      {s.type === 'externe' ? (
        <label className="field">
          <span className="label">Nom du syndic externe</span>
          <input className="input" value={externe} onChange={(e) => setExterne(e.target.value)} onBlur={() => actions.setSyndic({ type: 'externe', nom: externe })} />
        </label>
      ) : null}
      {choixPersonne('president', c.ag.president)}
      {choixPersonne('secretaire', c.ag.secretaire)}
      <div className="stack">
        {c.controles.filter((x) => x.code !== 'reduction_voix').map((x, i) => <Alerte key={i} c={x} />)}
        {c.controles.every((x) => x.niveau !== 'erreur') ? (
          <Alerte c={{ niveau: 'ok', message: 'Aucune erreur bloquante : les votes peuvent être recueillis.', article: 'Art. 22 loi 1965' }} />
        ) : null}
      </div>
      <p className="small muted">Le syndic, son conjoint, son partenaire de PACS, son concubin, ses ascendants et descendants, ses préposés et leurs proches ne peuvent ni recevoir de pouvoir ni présider la séance (art. 22). Un mandataire peut recevoir au plus 3 délégations, sauf si ses voix et celles de ses mandants n’excèdent pas 10 % des voix du syndicat.</p>
    </section>
  );
}
