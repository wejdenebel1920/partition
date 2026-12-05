# Partitura Studio — Éditeur de Partitions & Conversion d'Image (OMR)

Application web autonome en français permettant de **saisir, éditer et écouter une partition musicale** directement dans le navigateur, ainsi que de **convertir une image de partition en partition modifiable** grâce à un moteur d'analyse optique (OMR) côté client.

Dépôt GitHub : [`wejdenebel1920/partition`](https://github.com/wejdenebel1920/partition)

---

## Sommaire

- [Fonctionnalités principales](#fonctionnalités-principales)
- [Architecture du projet](#architecture-du-projet)
- [Détails techniques des modules](#détails-techniques-des-modules)
- [Utilisation & Raccourcis clavier](#utilisation--raccourcis-clavier)
- [Démarrage rapide](#démarrage-rapide)
- [Formats supportés](#formats-supportés)

---

## Fonctionnalités principales

### 1. Éditeur de partition interactif (SVG)
- **Saisie directe sur la portée** : survol avec prévisualisation fantôme de la note et affichage de la hauteur en solfège (`Do4`, `Ré4`, `Sol4`, etc.), puis clic pour insérer la note ou le silence.
- **Clavier piano rapide** : saisie en un clic (`Do` à `Si`) avec sélecteur d'octave (`2` à `6`).
- **Gravure musicale vectorielle (`<svg>`)** :
  - Clés supportées : **Clé de Sol**, **Clé de Fa**, **Clé d'Ut 3**.
  - Armures : de `0` à `4♯` et `4♭`.
  - Chiffrages de mesure : `4/4`, `3/4`, `2/4`, `6/8`, `3/8`, `2/2`.
  - Durées : **Ronde**, **Blanche**, **Noire**, **Croche**, **Double-croche**, notes **pointées** et **silences** correspondants.
  - Altérations explicites : **Dièse (`♯`)**, **Bémol (`♭`)**, **Bécarre (`♮`)**.
  - Ligatures automatiques (beams) pour les groupes de croches et doubles-croches, lignes supplémentaires et indicateur visuel de dépassement de mesure.
- **Édition complète** : sélection d'une note existante, transposition diatonique (`↑` / `↓`), modification de durée/altération, ajout/suppression de mesures, historique **Annuler / Rétablir** (`Ctrl+Z` / `Ctrl+Y`) et sauvegarde automatique dans `localStorage`.
- **Modèles intégrés** : *Au Clair de la Lune*, *Hymne à la Joie*, et *Partition vierge*.

### 2. Conversion d'image de partition en partition modifiable (OMR)
- Accessible via le bouton **« Image → Partition (OMR) »**.
- Chargement par sélection de fichier ou glisser-déposer (`PNG`, `JPG`, `WebP`, etc.), plus un bouton **« Tester avec une image démo »** qui génère une partition de test et exécute l'analyse en direct.
- **Superposition visuelle interactive** sur `<canvas>` :
  - Portées détectées tracées en vert, barres de mesure en bleu, têtes de notes et hauteurs en violet/ambre.
  - **Correction manuelle directe** : cliquez sur un cercle détecté pour le supprimer, ou cliquez sur une ligne/interligne d'une portée pour ajouter une note manuellement avec la durée choisie.
- Réglages en temps réel : choix de la clé, chiffrage de mesure et curseur de contraste / seuil (`-60` à `+60`) avec aperçu instantané de la partition générée avant import dans l'éditeur.

### 3. Lecture audio (Web Audio API)
- Synthétiseur polyphonique sans dépendance externe (enveloppe de type piano).
- Aperçu sonore lors de la saisie ou de la sélection d'une note.
- Lecture séquentielle avec curseur de suivi visuel sur la partition, réglage du tempo (`30` à `260 BPM`) et métronome activable.

---

## Architecture du projet

L'application fonctionne sans outil de build ni dépendances externes (compatible aussi bien en ouverture directe `file://` qu'en serveur HTTP local) grâce au namespace partagé `window.Partitura` :

```text
c:\src\partitions\
├── index.html           # Structure HTML de l'éditeur, clavier rapide et modal OMR
├── styles.css           # Styles de l'interface studio, barres d'outils, modal et impression PDF
├── README.md            # Documentation du projet
└── js/
    ├── music-theory.js  # P.theory   : théorie musicale, mesures, MusicXML, MIDI (.mid), modèles
    ├── engraver.js      # P.engraver : moteur de rendu SVG et hit-testing souris
    ├── omr.js           # P.omr      : pipeline d'analyse d'image sur <canvas> et image démo
    ├── audio.js         # P.audio    : synthétiseur Web Audio API et métronome
    └── app.js           # Contrôleur principal (état, événements, Undo/Redo, raccourcis, OMR UI)
```

---

## Détails techniques des modules

- **`js/music-theory.js` (`Partitura.theory`)**
  - Gestion des hauteurs diatoniques (`stepToPitch`, `pitchToStep`, `staffOffsetToStep`, `stepToStaffOffset`), conversion MIDI (`pitchToMidi`, `midiToFrequency`) et formatage français (`formatPitchFr`).
  - Découpage rythmique (`getNoteTicks`, `getMeasureCapacityTicks`, `appendItemSmart` qui passe automatiquement à la mesure suivante ou en crée une nouvelle).
  - Sérialisation/désérialisation **MusicXML 3.1** (`exportToMusicXML`, `importFromMusicXML`) et génération binaire **Standard MIDI File Format 0** (`exportToMidiBytes`).

- **`js/engraver.js` (`Partitura.engraver`)**
  - Gravure vectorielle pure en SVG (`renderScore`) avec chemins vectoriels dédiés pour les clés (`Sol`, `Fa`, `Ut 3`), altérations, silences et ligatures à pente bornée (`computeBeamGroups`).
  - Calcul de boîtes englobantes (`measureBoxes`) permettant le mappage précis coordonnées souris ↔ mesure / échelon diatonique (`yToOffset`, `offsetToY`).

- **`js/omr.js` (`Partitura.omr`)**
  - Pipeline d'analyse optique côté client (`analyzeSheetImage`) :
    1. Conversion en niveaux de gris et seuillage adaptatif **Otsu** ajustable.
    2. Détection multi-portées par projection horizontale (`detectStaves`).
    3. Suppression des lignes de portée tout en préservant hampes et têtes de notes (`removeStaffLines`).
    4. Détection des barres de mesure (`detectBarlines`).
    5. Détection des têtes de notes pleines (noires/croches/doubles-croches) et creuses (blanches/rondes), des hampes (`detectStemNear`), des ligatures/crochets (`detectBeamOrFlag`) et des points d'augmentation (`detectNoteheadsInStaff`), suivie d'une suppression des doublons (NMS).

- **`js/audio.js` (`Partitura.audio`)**
  - Classe `ScoreAudioPlayer` gérant la lecture note par note (`playScore`), la pré-écoute (`playNotePreview`) et les clics de métronome (`playMetronomeClick`).

---

## Utilisation & Raccourcis clavier

| Raccourci | Action |
| :--- | :--- |
| `C`, `D`, `E`, `F`, `G`, `A`, `B` | Insérer la note correspondante (`Do` à `Si`) à l'octave courante |
| `1` – `5` | Choisir la durée (`1` Ronde, `2` Blanche, `3` Noire, `4` Croche, `5` Double-croche) |
| `.` | Activer / désactiver la note pointée |
| `R` | Basculer le mode Silence |
| `↑` / `↓` | Transposer la note sélectionnée d'un degré vers le haut ou le bas |
| `Suppr` / `Retour arrière` | Supprimer la note ou le silence sélectionné |
| `Espace` | Lancer / arrêter la lecture audio |
| `Ctrl+Z` / `Ctrl+Y` | Annuler / Rétablir |

---

## Démarrage rapide

### Option 1 : Ouverture directe
Ouvrez simplement le fichier `index.html` dans un navigateur web moderne (Chrome, Edge, Firefox). Aucun serveur ni installation n'est nécessaire.

### Option 2 : Via un serveur HTTP local (optionnel)
Servez le dossier `c:\src\partitions` avec n'importe quel serveur statique (par exemple l'extension *Live Server* de VS Code, `npx serve`, ou `python -m http.server 8765`), puis ouvrez l'URL locale dans votre navigateur.

---

## Formats supportés

| Format | Import | Export |
| :--- | :---: | :---: |
| **Image de partition (`PNG`, `JPG`, `WebP`)** via OMR | ✅ | — |
| **MusicXML (`.musicxml`, `.xml`)** | ✅ | ✅ |
| **MIDI Standard (`.mid`)** | — | ✅ |
| **Image vectorielle (`.svg`)** | — | ✅ |
| **Projet natif (`.json`)** | ✅ | ✅ |
| **Impression / PDF** (`window.print()`) | — | ✅ |
