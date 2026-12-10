# Carré Drapeau

Un jeu multijoueur en ligne : une image (un drapeau, la forme d'un pays…) se dévoile petit carré par petit carré, et chacun répond sur son téléphone. Plus on répond vite, plus on gagne de points.

- **Animateur (PC)** : `https://ton-adresse/admin`
- **Joueurs (téléphone)** : en scannant le QR code affiché à l'écran

## 1. Mettre le projet sur GitHub

1. Sur github.com, crée un dépôt vide, par exemple `carre-drapeau`.
2. Clique sur **uploading an existing file**.
3. Décompresse le zip, ouvre le dossier `carre-drapeau`, puis glisse **tout son contenu** (y compris le dossier `public`) dans la page.
4. Clique sur **Commit changes**.

`package.json` doit apparaître à la racine du dépôt, pas dans un sous-dossier.

## 2. Déployer sur Render

1. Sur render.com : **New**, puis **Web Service**, et choisis ton dépôt GitHub.
2. Renseigne :
   - Language : `Node`
   - Build Command : `npm install`
   - Start Command : `npm start`
   - Instance Type : `Free`
3. Conseillé : ajoute une variable d'environnement `ADMIN_PIN` avec un code secret. Sans elle, n'importe qui peut ouvrir `/admin` et créer sa propre partie.
4. Lance le déploiement, puis ouvre `/admin` sur l'adresse fournie par Render.

Le fichier `render.yaml` permet aussi de tout régler automatiquement avec **New**, puis **Blueprint**.

### Bon à savoir avec l'offre gratuite

- Le serveur s'endort après 15 minutes sans activité et met environ une minute à se réveiller. Ouvre `/admin` un peu avant de jouer.
- Les parties sont gardées en mémoire : un redémarrage ou un nouveau déploiement efface la partie en cours.

## Musiques

Le jeu reprend les musiques de « Qui veut gagner des applaudissements ? », rangées dans `public/sounds`. Dépose bien ce dossier sur GitHub avec le reste.

Ces musiques semblent venir de l'émission : garde le dépôt GitHub **privé**.

| Fichier dans `public/sounds` | Quand il joue |
|---|---|
| `generique.mp3` | Accueil, dès le premier clic sur l'écran du PC |
| `transition.mp3` | Avant chaque drapeau |
| `question.mp3` | Pendant la question (en boucle) |
| `suspense.mp3` | Réponses verrouillées, juste avant la révélation |
| `revelation.mp3` | Révélation, quand au moins un joueur a trouvé |
| `mauvaise-reponse.mp3` | Révélation quand personne n'a trouvé, et sur le téléphone de chaque joueur qui s'est trompé |
| `applaudissements.mp3` | Podium final |

S'il manque un fichier, le jeu le remplace par un son fabriqué par le navigateur. La pause interrompt la musique, qui reprend là où elle en était.

## Essayer sur son PC

Avec Node.js 20 ou plus récent :

```
npm install
npm start
```

Ouvre ensuite http://localhost:3000/admin. Les téléphones connectés au même Wi-Fi peuvent scanner le QR code.

## Les quiz

À l'accueil, l'animateur choisit le quiz (rangés par catégorie) et le niveau.

| Catégorie | Quiz | Ce qui se dévoile |
|---|---|---|
| Géographie | Drapeaux | Le drapeau du pays (193 pays) |
| Géographie | Formes de pays | La silhouette du pays, sans ses territoires lointains (166 pays, sans les micro-États) |

Dans « Formes de pays », le drapeau du pays s'affiche à côté de son nom au moment de la réponse.

Pour vérifier les silhouettes avant de jouer, ouvre `/formes` sur ton site : toutes les formes y sont affichées avec leur niveau.

## Règles

- Bonne réponse : de 500 à 1 000 points selon la rapidité, plus un bonus pour les séries (+50, +100, puis +150).
- La question s'arrête quand le temps est écoulé, quand tous les joueurs connectés ont répondu, ou quand l'animateur clique sur « Montrer la réponse ».
- Les réponses sont verrouillées quelques secondes, en musique, avant la révélation.
- Après la réponse, l'animateur clique sur « Question suivante » (ou appuie sur Entrée).
- Pause à tout moment avec le bouton ou la barre d'espace : le chrono et la musique s'arrêtent, l'image est cachée et les réponses sont bloquées.
- 60 joueurs au maximum par partie.

## Le menu Paramètres

Le bouton **Paramètres** (en haut à droite de l'écran du PC) règle :

| Réglage | Par défaut |
|---|---|
| Nombre de questions | 20 |
| Temps pour répondre | 20 s |
| Compte à rebours « 3, 2, 1, Top ! » avant chaque question | Non |
| Passer tout seul à la question suivante (après 5, 8, 12 ou 20 s) | Non |
| Suspense avant la bonne réponse | 3 s |
| Musiques et sons sur le PC, volume | Oui |
| Sons sur les téléphones | Oui |

Les réglages sont gardés sur le PC pour les parties suivantes. Pendant une partie, le nombre de questions et le temps pour répondre ne s'appliquent qu'à la partie suivante.

## Personnaliser

- **Pays et niveaux des drapeaux** : `countries.js`, une ligne par pays.
- **Niveaux des formes de pays** : `SHAPE_LEVELS` à la fin de `countries.js`.
- **Ajouter un quiz** : une entrée de plus dans `THEMES`, au début de `server.js`.
- **Couleurs** : les variables en haut de `public/style.css`.
- **Grille et vitesse de dévoilement** : `LEVELS` au début de `server.js`.

L'Afghanistan et la Syrie ne sont pas dans le quiz des drapeaux, car leurs drapeaux ont changé ou sont contestés selon les sources.

## Crédits

Drapeaux : [flag-icons](https://github.com/lipis/flag-icons) (MIT). Formes de pays : [world-atlas](https://github.com/topojson/world-atlas), d'après Natural Earth (domaine public). Polices : Barlow et Barlow Condensed (Google Fonts).
