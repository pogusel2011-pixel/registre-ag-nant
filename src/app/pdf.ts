import { jsPDF } from 'jspdf';
import type { PVDocument } from '../domain/pv';

/**
 * Export PDF du projet de PV (A4, police serif Times intégrée au lecteur PDF).
 * Les polices standard PDF n'acceptent que le jeu WinAnsi : les rares
 * caractères hors jeu sont remplacés.
 */
const HORS_WINANSI = /[^\x00-\xffŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]/g;

/** Rend un texte compatible WinAnsi : « ć » → « c », « đ » → « d », « ≥ » → « >= ». */
export const nettoyer = (t: string) =>
  t
    .replace(/[  ]/g, ' ')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/✕/g, 'x')
    .replace(/[đĐ]/g, (c) => (c === 'đ' ? 'd' : 'D'))
    .replace(/[łŁ]/g, (c) => (c === 'ł' ? 'l' : 'L'))
    .replace(HORS_WINANSI, (c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(HORS_WINANSI, '?') || '?');

export function exporterPV(pv: PVDocument, nomFichier: string): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = 20;
  const W = 170;
  const BAS = 280;
  let y = 20;

  const saut = (h: number) => {
    if (y + h > BAS) {
      doc.addPage();
      y = 20;
    }
  };
  const texte = (t: string, o: { taille?: number; style?: 'normal' | 'bold' | 'italic'; align?: 'left' | 'center'; couleur?: [number, number, number]; retrait?: number; apres?: number } = {}) => {
    const taille = o.taille ?? 10.5;
    doc.setFont('times', o.style ?? 'normal');
    doc.setFontSize(taille);
    doc.setTextColor(...(o.couleur ?? [26, 29, 36]));
    const largeur = W - (o.retrait ?? 0);
    const lignes = doc.splitTextToSize(nettoyer(t), largeur) as string[];
    const h = taille * 0.42;
    for (const l of lignes) {
      saut(h);
      doc.text(l, o.align === 'center' ? L + W / 2 : L + (o.retrait ?? 0), y, { align: o.align ?? 'left' });
      y += h;
    }
    y += o.apres ?? 1.5;
  };
  const filet = () => {
    saut(4);
    doc.setDrawColor(217, 212, 199);
    doc.line(L, y, L + W, y);
    y += 4;
  };

  texte(pv.projet, { taille: 8.5, style: 'bold', couleur: [162, 59, 42], apres: 5 });
  texte(pv.copropriete.toUpperCase(), { taille: 10, align: 'center', couleur: [90, 94, 102] });
  texte(pv.titre, { taille: 16, style: 'bold', align: 'center', apres: 4 });
  texte(`Lieu : ${pv.lieu}`);
  texte(`Président de séance : ${pv.president}    Secrétaire de séance : ${pv.secretaire}`);
  texte(`Syndic : ${pv.syndic}`, { apres: 4 });

  texte('Feuille de présence', { taille: 12.5, style: 'bold', apres: 2 });
  texte(pv.participation);
  if (pv.reduction) texte(pv.reduction, { style: 'italic' });
  for (const l of pv.presence) {
    texte(`${l.lots} — ${l.nom} — ${l.voix} voix — ${l.mode}${l.emarge ? ' (émargé)' : ''}`, { retrait: 4, apres: 0.5 });
  }
  y += 3;
  filet();

  for (const s of pv.scrutins) {
    saut(30);
    texte(`Résolution n° ${s.numero} — ${s.intitule}`, { taille: 12, style: 'bold', apres: 1 });
    if (s.secondVote) texte(s.secondVote, { style: 'italic' });
    texte(`Majorité applicable : ${s.majorite} — ${s.article}.`);
    if (s.amendee) texte('Résolution amendée en séance.', { style: 'italic' });
    for (const b of s.blocs) {
      const noms = b.votants.length ? b.votants.map((v) => `${v.nom} (${v.voix}${v.detail ? ` — ${v.detail}` : ''})`).join(' ; ') : 'néant';
      texte(`${b.libelle} : ${b.voix} voix — ${noms}`, { retrait: 4, apres: 0.8 });
    }
    texte(`Résultat : résolution ${s.resultat}.`, {
      style: 'bold',
      couleur: s.resultat === 'ADOPTÉE' ? [47, 107, 79] : s.resultat === 'REJETÉE' ? [162, 59, 42] : [90, 94, 102],
      apres: 0.5,
    });
    texte(s.motif, { style: 'italic' });
    if (s.passerelle) texte(`Passerelle : ${s.passerelle}`, { style: 'italic' });
    y += 2;
    filet();
  }

  saut(45);
  y += 4;
  doc.setDrawColor(26, 29, 36);
  doc.line(L, y, L + 75, y);
  doc.line(L + 95, y, L + W, y);
  y += 5;
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(nettoyer(`Le président de séance\n${pv.president}`), L, y);
  doc.text(nettoyer(`Le secrétaire de séance\n${pv.secretaire}`), L + 95, y);
  y += 30;
  texte(pv.mentionArt42, { taille: 9.5, style: 'italic' });
  texte(`Projet généré le ${pv.genereLe}.`, { taille: 8.5, couleur: [90, 94, 102] });

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('times', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 94, 102);
    doc.text(nettoyer(`${pv.copropriete} — ${pv.titre} — projet non signé — page ${i}/${n}`), L + W / 2, 290, { align: 'center' });
  }
  doc.save(nomFichier);
}
