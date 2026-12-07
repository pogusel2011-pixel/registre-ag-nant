# Registre des votes AG — Copropriété du Nant

Application mobile installable (PWA), utilisable **hors connexion**, pour saisir en direct pendant l’assemblée générale la feuille de présence et les votes, calculer les majorités (loi du 10 juillet 1965, décret du 17 mars 1967) et produire un **projet de procès-verbal** exportable en PDF.

Une seule personne saisit, sur un seul téléphone. Toutes les données restent **sur l’appareil** (stockage local du navigateur, IndexedDB) : rien n’est envoyé sur internet.

**Adresse de l’application :** https://pogusel2011-pixel.github.io/registre-ag-nant/

> Outil d’aide à la tenue du registre. Il ne remplace pas la vérification juridique : voir la section « Points juridiques à faire valider ».

---

## 1. Installer l’application sur le téléphone

1. Ouvrir l’adresse de l’application (GitHub Pages, voir §6) **avec une connexion**, une première fois.
2. **iPhone (Safari)** : bouton Partager → « Sur l’écran d’accueil ».
   **Android (Chrome)** : menu ⋮ → « Installer l’application » / « Ajouter à l’écran d’accueil ».
3. Ouvrir l’application depuis l’icône. Elle fonctionne ensuite **sans réseau** (mode avion compris).

Conseil le jour de l’AG : faire un essai complet la veille, en mode avion.

## 2. Parcours en séance

| Étape | Écran | Ce qu’on fait |
|---|---|---|
| Avant | Accueil → *Lots, copropriétaires et syndic* | Saisir les noms réels (ils restent sur le téléphone). |
| 1 | Feuille de présence | Mode de chaque copropriétaire (présent, visio, pouvoir, correspondance, absent), mandataire, émargement, formulaire reçu et ses votes. Syndic, président, secrétaire. Contrôle des pouvoirs (art. 22). |
| 2 | Votes | Pour chaque résolution : vue **Liste**, **Registre** (tableau papier) ou **Appel nominal**. Barre de résultat en direct, puis « Clore le vote ». |
| — | Résultat | Adoptée / Rejetée, motif, noms et voix par catégorie. Passerelle → « Procéder au second vote » (n° X bis). Réouverture possible, journalisée. |
| 3 | PV | Projet de procès-verbal, export PDF, impression. Clôture de l’AG (passage dans l’historique). |

Le **journal d’audit** (bouton « Journal » de l’accueil) liste chaque saisie, modification, clôture et réouverture, horodatée, avec l’auteur. Il est en **ajout seul** : aucune entrée ne peut être modifiée ni supprimée, et son intégrité (numérotation continue, ordre chronologique) est vérifiée à chaque ouverture.

## 3. Données de départ

| Lot | Tantièmes | Voix en AG |
|---|---|---|
| 1 | 75,36 | 75,36 |
| 2 | 387,42 | 387,42 |
| 3 | 537,22 | **462,78** (réduit, art. 22 al. 2) |
| **Total** | **1 000,00** | **925,56** |

Le lot 3 détient plus de la moitié des tantièmes : ses voix sont réduites à la somme des voix des autres copropriétaires (75,36 + 387,42 = 462,78). Après réduction il détient exactement 50 % des voix : il ne peut **rien adopter seul** à l’art. 25 (il faut strictement plus de 462,78) mais peut **tout bloquer**.

Seuils sur la base de 925,56 : moitié **462,78** (strict) · tiers **308,52** · deux tiers **617,04**.

Les noms des copropriétaires ne figurent **pas** dans le code source (dépôt public) : ils sont saisis dans l’application.

## 4. Règles implémentées (`src/domain/rules.ts`)

Chaque règle cite son article dans le code et dans l’interface.

- **Art. 22 al. 2** — réduction des voix au-delà de la moitié (« supérieure à la moitié » : strict ; 50 % pile = pas de réduction).
- **Art. 22** — contrôle des pouvoirs : 3 délégations maximum, sauf si voix du mandataire + mandants ≤ 10 % des voix du syndicat ; syndic, conjoint, partenaire de PACS, concubin, ascendants/descendants, préposés et leurs proches ne peuvent ni recevoir de pouvoir ni présider (**erreur bloquante**) ; mandataire absent → avertissement, mandant défaillant.
- **Art. 24** — pour > contre ; abstentions et défaillants non comptés ; égalité = rejet.
- **Art. 25** — pour > moitié des voix de tous les copropriétaires (strict).
- **Art. 25-1** — échec à l’art. 25 avec au moins 1/3 des voix → second vote immédiat à l’art. 24.
- **Art. 26** — majorité des membres (2 sur 3) **et** au moins 2/3 des voix.
- **Art. 26-1** — échec à l’art. 26, mais moitié des membres présents/représentés/correspondance pour, avec au moins 1/3 des voix → second vote immédiat à l’art. 25. Ce second vote n’ouvre pas la passerelle 25-1 (paramétrable).
- **Unanimité** — tous les membres du syndicat, absents compris.
- **Art. 17-1 A** — vote par correspondance : formulaire non reçu ou résolution absente → défaillant ; résolution amendée en séance → « contre » (paramétrable) ; report sur le second vote (paramétrable) ; vote verrouillé en séance. Visioconférence = présent.
- **Clôture** — impossible tant qu’un votant non défaillant n’a pas voté ou qu’une erreur bloquante subsiste ; la feuille de présence et les paramètres sont **figés à la clôture** (un départ ultérieur ne modifie pas un vote clos) ; réouverture journalisée ; le vote initial ne peut être rouvert tant qu’un second vote existe.
- **PV** (art. 17 décret 1967, art. 42 loi 1965) — participation, réduction art. 22, présence par lot, majorité, noms et voix pour / contre / abstention / défaillants, résultat motivé, « n° X bis », signatures président et secrétaire, mention du délai de contestation.

Toutes les voix sont stockées en **centièmes entiers** ; les seuils (1/2, 1/3, 2/3, 10 %) sont testés par produits en croix, sans arrondi.

## 5. Points juridiques à faire valider (Légifrance, avocat, ANIL)

Les textes n’ont pas pu être consultés sur Légifrance pendant le développement. Les points incertains sont **paramétrables** (écran *Paramètres juridiques*), avec la valeur par défaut indiquée.

| # | Point | Défaut | Autre lecture |
|---|---|---|---|
| 1 | **Art. 17-1 A** — résolution amendée en séance : sort des votes par correspondance | Tous assimilés « contre » (cahier des charges) | Seuls les « pour » deviennent **défaillants** (lecture rencontrée chez plusieurs commentateurs) |
| 2 | **Art. 17-1 A** — formulaire exprimant une abstention | Abstention | Vote défavorable |
| 3 | Report du vote par correspondance sur le **second vote** de passerelle | Reporté | Défaillant au second vote |
| 4 | **Art. 26-1 puis 25-1** — le second vote art. 25 peut-il ouvrir un troisième vote art. 24 ? | Non | Oui (une source le suggère) |
| 5 | **Art. 22 al. 2** — base des seuils après réduction | Total réduit 925,56 | Total déclaré 1 000 — **sans effet pour le Nant** (256 combinaisons testées, résultats identiques) |
| 6 | **Art. 22** — liste exacte des personnes ne pouvant recevoir mandat ni présider | Liste large (concubin, ascendants/descendants, préposés et proches inclus) | — |
| 7 | **Art. 22** — seuil de 10 % pour dépasser 3 délégations (« n’excède pas » = ≤) | ≤ 10 % | — |
| 8 | **Art. 26-1** — « moitié des membres présents, représentés ou ayant voté par correspondance » : dénominateur | Membres non défaillants pour la résolution | Tous les membres ayant émargé |
| 9 | **Art. 42** — notification du PV par le syndic dans le mois, contestation dans les 2 mois | Mention au PV | — |
| 10 | **Indivision (lot 1)** — représentation par un mandataire commun (art. 23) | Non modélisé : un seul membre, un seul vote | À vérifier selon le règlement de copropriété |
| 11 | **Sociétés (SCI)** — qualité du gérant ou pouvoir du représentant | Non contrôlé par l’application | Vérifier à l’émargement |

Corrections signalées sur la présentation « Règles de vote en copropriété » :
- **Scénario B (lots 1 + 3) à l’art. 26** : le rejet ouvre la passerelle 26-1 ; au second vote art. 25, 538,14 > 462,78 → **adoptée**.
- **Passerelle 25-1, moins d’1/3** : « une nouvelle AG doit être convoquée dans les 3 mois » est à vérifier (au mieux une faculté, et probablement supprimée).
- **Art. 25** : le seuil est « plus de la moitié » (462,79 au centième), pas « la moitié + 1 voix ».

## 6. Développement

```bash
npm install
npm test          # 93 tests (règles, PV, journal, format, PDF)
npm run dev       # serveur local
npm run build     # application dans dist/
```

Structure :

```
src/domain/   types.ts, rules.ts (+ tests), pv.ts, journal.ts, format.ts, seed.ts — logique pure, sans interface
src/app/      store.ts (actions + journal), db.ts (IndexedDB), pdf.ts (export PDF)
src/ui/       écrans React
```

**Publication** : le fichier `.github/workflows/pages.yml` lance les tests puis publie sur GitHub Pages à chaque envoi sur `main`. Activer une fois : *Settings → Pages → Source : GitHub Actions*.

**Sauvegarde des données** : elles ne vivent que dans le navigateur du téléphone. Ne pas vider les données du navigateur / désinstaller l’application avant d’avoir exporté le PV en PDF.

Hypothèses techniques : un seul appareil (pas de synchronisation) ; polices embarquées (Newsreader, IBM Plex) ; PDF en police Times standard (les lettres hors alphabet occidental, ex. « ć », sont simplifiées en « c » dans le PDF uniquement).
