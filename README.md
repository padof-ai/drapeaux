# Carré Drapeau

Un jeu multijoueur en ligne : un drapeau se dévoile petit carré par petit carré, et chacun répond sur son téléphone. Plus on répond vite, plus on gagne de points.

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

Le jeu reprend les musiques de « Qui veut gagner des applaudissements ? ». Elles ne sont pas dans ce dossier : copie le dossier `public/sounds` de ton quiz dans le dossier `public` de Carré Drapeau, puis dépose-le aussi sur GitHub.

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

## Règles

| Niveau | Drapeaux | Grille | Drapeau complet à | Mauvaises réponses |
|---|---|---|---|---|
| Facile | 47 très connus | 8 × 6 | 70 % du temps | au hasard parmi les pays connus |
| Moyen | 68 | 12 × 9 | 80 % du temps | surtout du même continent |
| Difficile | 78 rares | 12 × 9 | 92 % du temps | des drapeaux ressemblants |

- Bonne réponse : de 500 à 1 000 points selon la rapidité.
- Série de bonnes réponses : +50, +100, puis +150 points.
- La question s'arrête dès que tous les joueurs connectés ont répondu. Les réponses sont alors verrouillées, avec 3 secondes de suspense avant la révélation.
- La réponse et le classement restent affichés 8 secondes, puis le drapeau suivant arrive tout seul.
- L'animateur peut mettre en pause à tout moment, avec le bouton ou la barre d'espace. Le chrono se fige, le drapeau est caché et les réponses sont bloquées.
- 60 joueurs au maximum par partie.

## Personnaliser

- **Pays et niveaux** : `countries.js`, une ligne par pays.
- **Couleurs** : les variables en haut de `public/style.css`.
- **Vitesse et grille** : `LEVELS` au début de `server.js`.
- **Durée du suspense et de l'affichage de la réponse** : `SUSPENSE_MS` et `REVEAL_MS` au même endroit.

L'Afghanistan et la Syrie ne sont pas inclus, car leurs drapeaux ont changé ou sont contestés selon les sources. Pour les ajouter, il suffit d'une ligne dans `countries.js`.

## Crédits

Drapeaux : [flag-icons](https://github.com/lipis/flag-icons) (MIT). Polices : Barlow et Barlow Condensed (Google Fonts).
