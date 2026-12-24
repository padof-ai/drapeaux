# Carré Drapeau

Un jeu de quiz multijoueur en ligne, façon plateau télé : l'animateur projette les questions depuis son PC, chacun répond sur son téléphone, avec jokers 50:50 et vote du public. En mode « Course de chevaux », chaque bonne réponse fait sauter une haie à son cheval. Plus on répond vite, plus on gagne de points.

- **Animateur (PC)** : `https://ton-adresse/admin`
- **Joueurs (téléphone)** : en scannant le QR code affiché à l'écran

Deux modes opératoires complets sont dans le dossier `docs` :
- `Mode operatoire utilisateur.docx`, pour l'animateur et les joueurs ;
- `Mode operatoire concepteur.docx`, pour comprendre le code et le faire évoluer.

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

- Le serveur s'endort après 15 minutes sans visite et met environ une minute à se réveiller. **Ouvre `/admin` une heure avant la soirée** : tant que la page reste ouverte, elle tient le serveur éveillé (un petit signal toutes les 4 minutes).
- Pour le réveiller sans y penser, un service gratuit de surveillance (UptimeRobot, par exemple) peut visiter `https://ton-site.onrender.com/health` toutes les 5 minutes pendant la soirée. Garder le serveur éveillé en permanence consomme le quota gratuit d'heures de Render : ne l'active que pour les soirées.
- L'offre payante la moins chère de Render supprime la mise en veille et les redémarrages surprises. Pour quelques soirées par an, l'offre gratuite suffit.
- **Si le serveur redémarre en pleine partie** (mise en veille, nouveau déploiement), rien n'est perdu : le PC de l'animateur garde une sauvegarde de la partie après chaque question. Recharge la page `/admin` si besoin : l'écran « La partie est récupérée » apparaît, les téléphones se reconnectent tout seuls (ils attendent jusqu'à 3 minutes), et « Reprendre la partie » repart à la question suivante. Les quiz des invités et les visages sont renvoyés automatiquement par le PC.

### La répétition générale (à faire une fois, avant la soirée)

Dix minutes avec deux ou trois vrais téléphones, dont **au moins un iPhone** et un Android, sur le réseau où tu joueras (4G ou Wi-Fi de la salle) :

1. Ouvre `/admin` sur le PC branché au vidéoprojecteur, avec le son. Vérifie le volume.
2. Scanne le QR code avec chaque téléphone. Choisis un visage, une équipe si besoin.
3. Joue trois questions dans chaque jeu : une question à image, une question « juste nombre », un vote de thème. En course, utilise un bonus et une attaque.
4. Sur un téléphone, verrouille l'écran 30 secondes en pleine question, puis rouvre-le : il doit se reconnecter tout seul.
5. Coupe le Wi-Fi d'un téléphone (passe en 4G) : même chose.
6. Termine la partie, télécharge l'image souvenir, regarde les trophées et les chiffres de la soirée.
7. Vérifie dans les Paramètres que la liste des questions signalées est vide (ou corrige les questions concernées).

Ce qui peut gêner le jour J : le mode économie d'énergie de l'iPhone (il coupe la connexion plus vite), un Wi-Fi d'hôtel qui bloque les connexions en continu (passer en 4G), et le son du PC coupé par Windows.

## Musiques

**Sons du Grand Prix** (sur le PC seulement ; les téléphones restent silencieux en course) :
- 🎺 **la trompette de départ** quand on clique sur « Ouvrir les stalles de départ » ;
- 🔫 **le coup de pistolet du starter** au « C'est parti ! » de l'écran des règles (sans écran des règles, il part juste après la trompette) ;
- 🐎 **le galop**, en boucle sans couture, pendant le vote des thèmes et la question ; à la correction, il continue tant que des chevaux courent (bonnes réponses), puis s'éteint ;
- **le saut de haie** (version steeple : la haie de branches traversée, réception lourde) pour chaque cheval qui franchit une haie à la correction ;
- **la chute**, au choc contre l'obstacle : la barre qui claque, le cheval qui s'écrase et glisse, le jockey qui roule, un hennissement d'alarme, puis le cheval sonné qui s'ébroue ; dans la rivière, un gros plouf ; contre le mur, des briques qui dégringolent ;
- **l'arrêt et le broutage**, quand le premier cheval ralentit : les foulées qui s'éteignent, l'herbe arrachée et mâchée, le mors, la queue, un petit hennissement content (6,5 s, puis il broute en silence).

Ces sons ont été fabriqués pour le jeu (pas de droits d'auteur) : ils sont dans `public/sons-course/` et sont joués par `public/sons-course.js` (WebAudio, seul moyen d'enchaîner les tours du galop sans blanc ; c'est pourquoi le galop est en WAV). Les scripts Python de `outils-sons/` les refont (`./fabriquer.sh`, avec numpy, scipy et ffmpeg). Le bouton « Son activé », le volume et la pause s'appliquent aussi à ces sons.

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
| `joker-5050.mp3`, `joker-public.mp3` | Sur le téléphone du joueur qui utilise le joker |

Quand les sons du Grand Prix seront réactivés, tu pourras remplacer un son fabriqué par un vrai enregistrement, en déposant dans `public/sounds` un fichier portant son nom (vérifie que sa licence te permet de l'utiliser) :

| Fichier | Quand il joue |
|---|---|
| `depart.mp3` | Cloche du départ, à la première question |
| `course-vote.mp3` | Galop pendant le choix du thème (en boucle) |
| `course-question.mp3` | Galop pendant la question (en boucle) |
| `galop.mp3` | Le peloton qui galope, à chaque correction |
| `saut.mp3` | Un cheval qui saute une haie |
| `chute.mp3` | Une chute, avec le hennissement et le jockey qui tombe |
| `plouf.mp3` | Une chute dans la rivière |
| `broute.mp3` | Un cheval qui s'arrête pour brouter |

S'il manque un fichier, le jeu le remplace par un son fabriqué par le navigateur. La pause interrompt la musique, qui reprend là où elle en était.

## Essayer sur son PC

Avec Node.js 20 ou plus récent :

```
npm install
npm start
```

Ouvre ensuite http://localhost:3000/admin. Les téléphones connectés au même Wi-Fi peuvent scanner le QR code.

## Les quiz fournis

| Catégorie | Quiz | Fichier |
|---|---|---|
| Géographie | Drapeaux | `quiz/drapeaux.json` |
| Géographie | Formes de pays | `quiz/formes-de-pays.json` |
| Géographie | Capitales (le pays pour trouver sa capitale, ou l'inverse) | `quiz/capitales.json` |
| Géographie | Monuments du monde | `quiz/monuments-du-monde.json` |
| Géographie | Régions et départements français | `quiz/regions-et-departements.json` |
| Géographie | Records de la planète | `quiz/records-de-la-planete.json` |
| Fêtes | Noël (142 questions et anecdotes) | `quiz/noel.json` |
| Géographie | La Géorgie (133 questions : langue, histoire, légendes, cuisine, traditions) | `quiz/georgie.json` |
| Histoire | Hommes et femmes célèbres de l'histoire (55 personnages, avec un indice) | `quiz/personnages-celebres.json` |
| Histoire | Dates clés | `quiz/dates-cles.json` |
| Histoire | Inventions | `quiz/inventions.json` |
| Histoire | Rois et reines de France | `quiz/rois-et-reines.json` |
| Culture | Peintures célèbres | `quiz/peintures-celebres.json` |
| Culture | Proverbes et expressions | `quiz/proverbes-et-expressions.json` |
| Culture | Littérature jeunesse et contes | `quiz/litterature-jeunesse-et-contes.json` |
| Divertissement | Dessins animés et films de famille | `quiz/dessins-animes-et-films.json` |
| Divertissement | Années 80, 90 et 2000 | `quiz/annees-80-90-2000.json` |
| Divertissement | Chansons françaises | `quiz/chansons-francaises.json` |
| Nature et sciences | Animaux | `quiz/animaux.json` |
| Nature et sciences | Le corps humain | `quiz/corps-humain.json` |
| Nature et sciences | L'espace | `quiz/espace.json` |
| Vie quotidienne | Cuisine et spécialités régionales | `quiz/cuisine-et-specialites.json` |
| Vie quotidienne | Sports | `quiz/sports.json` |
| Vie quotidienne | Logos et marques | `quiz/logos-et-marques.json` |
| Écrans et numérique | Jeux vidéo | `quiz/jeux-video.json` |
| Écrans et numérique | Réseaux sociaux et applis | `quiz/reseaux-sociaux.json` |
| Écrans et numérique | Culture internet et mèmes | `quiz/culture-internet.json` |
| Écrans et numérique | Smartphones et technologie | `quiz/smartphones-et-technologie.json` |
| Séries, films et musique | Séries des années 2010-2020 | `quiz/series.json` |
| Séries, films et musique | Mangas et animés | `quiz/mangas-et-animes.json` |
| Séries, films et musique | Super-héros | `quiz/super-heros.json` |
| Séries, films et musique | Rap et pop des années 2010-2020 | `quiz/rap-et-pop.json` |
| Séries, films et musique | Films d’animation récents | `quiz/films-animation.json` |
| Séries, films et musique | Soaps et séries cultes (Dallas, Les Feux de l’amour, Friends, Plus belle la vie…) | `quiz/soaps-et-series-cultes.json` |
| Sport et mode | Football d’aujourd’hui | `quiz/football.json` |
| Sport et mode | E-sport et streaming | `quiz/esport-et-streaming.json` |
| Sport et mode | Sneakers et marques de mode | `quiz/sneakers-et-mode.json` |
| Société d’aujourd’hui | Écologie et planète | `quiz/ecologie-et-planete.json` |
| Société d’aujourd’hui | Les années 2010 | `quiz/annees-2010.json` |
| Société d’aujourd’hui | Le parler des jeunes | `quiz/parler-des-jeunes.json` |
| Estimations | Le juste nombre : on écrit un nombre, le plus proche gagne (39 questions) | `quiz/le-juste-nombre.json` |

Chaque nouveau quiz compte 50 questions réparties sur les 3 niveaux. Pour relire toutes les questions et réponses d'un quiz, ouvre `/apercu` sur ton site.

### D'une partie à l'autre

Le PC de l'animateur retient les questions déjà posées. À chaque nouvelle partie, le jeu tire au hasard parmi les questions du niveau choisi qui n'ont encore jamais été posées. Quand elles ont toutes été vues, il reprend les plus anciennes. Il faut donc plusieurs parties avant de revoir une question. Cette mémoire reste dans le navigateur du PC : l'effacer, ou changer de PC, repart de zéro.

### Le vote du thème

Coche plusieurs quiz à l'accueil (ou « Tout cocher ») : avant chaque question, les joueurs votent sur leur téléphone entre 4 thèmes (de 2 à 6, réglable dans les Paramètres, rubrique « Vote du thème »). Le thème qui a le plus de voix donne la question suivante.

- En cas d'égalité, le thème le moins joué jusque-là gagne ; s'il reste une égalité, il est tiré au sort.
- Les 2 derniers thèmes joués ne sont pas proposés, donc un même thème ne revient jamais deux fois de suite.
- Le vote se ferme dès que tout le monde a voté, ou au bout de 15 s (réglable). L'animateur peut le fermer plus tôt.
- Avec un seul quiz coché, il n'y a pas de vote.

Les quiz de géographie sont fabriqués à partir de la liste des pays de `countries.js`. Dans les quiz des capitales, les pays dont la capitale porte le même nom (Luxembourg, Koweït…) ou dont la capitale est discutée (Bolivie, Afrique du Sud, Sri Lanka, Israël, Palestine, Nauru) ne sont pas posés.

## Ajouter un quiz

**Un quiz = un fichier `.json` dans le dossier `quiz`.** Pour en ajouter un :

1. Copie `quiz/_modele.json`, renomme la copie (par exemple `quiz/cinema.json`) et remplis-la.
2. Si tes questions ont des photos, dépose-les dans `quiz/images`.
3. Sur GitHub, dépose seulement ce fichier (et ses photos) au même endroit : **Add file**, puis **Upload files**. Render redémarre tout seul en une à deux minutes, et le quiz apparaît à l'accueil, dans sa catégorie.

Tu n'as besoin de redéposer tout le projet que lorsque je modifie les fonctionnalités du jeu. Attention : un redémarrage interrompt une partie en cours.

### Le format d'un fichier de quiz

```json
{
  "categorie": "Cinéma",
  "titre": "Films cultes",
  "description": "Une courte phrase sous le titre",
  "ordre_affichage": 20,
  "questions": [
    {
      "niveau": 1,
      "question": "Qui a réalisé Le Fabuleux Destin d'Amélie Poulain ?",
      "reponses": ["Luc Besson", "Jean-Pierre Jeunet", "Jacques Audiard", "François Ozon"],
      "bonne": "B",
      "explication": "Sorti en 2001, avec Audrey Tautou."
    }
  ]
}
```

| Champ | Rôle |
|---|---|
| `categorie` | Rubrique de l'accueil (les quiz d'une même catégorie sont regroupés) |
| `titre`, `description` | Nom du quiz et petite phrase affichés à l'accueil |
| `ordre_affichage` | Facultatif : un nombre pour placer le quiz avant ou après les autres |
| `ordre` | Facultatif : `"fixe"` pour poser les questions dans l'ordre du fichier (sinon, ordre au hasard) |
| `niveau` | 1 (facile), 2 (moyen) ou 3 (difficile). L'animateur choisit le niveau à l'accueil. |
| `question` | Le texte de la question |
| `reponses` | Exactement 4 réponses |
| `bonne` | La bonne réponse : `"A"`, `"B"`, `"C"` ou `"D"` (ou 1 à 4) |
| `image` | Facultatif : nom d'une photo de `quiz/images`, ou adresse web d'une image |
| `indice` | Facultatif : texte affiché en grand quand la question n'a pas d'image |
| `explication` | Facultatif : affichée avec la bonne réponse |

Les fichiers de ton quiz « Qui veut gagner… » (`quiz-configuration-….json`) fonctionnent aussi tels quels : dépose-les dans `quiz`, ils apparaissent dans la catégorie « Autres quiz » (ajoute `"categorie"` pour en choisir une autre), avec leurs questions dans l'ordre et leurs images.

Les fichiers dont le nom commence par `_` (comme `_modele.json`) sont ignorés.

### Les questions « juste nombre » (estimation)

Au lieu de 4 réponses, une question peut demander un **nombre** : chacun l'écrit sur son téléphone, et **le tiers des joueurs le plus proche a juste** (au moins un joueur, ex aequo compris). En course, le plus proche saute une haie de plus ; en duel final, le plus proche des deux gagne la manche. Le quiz « Le juste nombre » (39 questions) en est fait entièrement, mais on peut en glisser dans n'importe quel quiz :

```json
{ "niveau": 1, "question": "En quelle année la tour Eiffel a-t-elle été inaugurée ?", "valeur": 1889, "unite": "", "explication": "Pour l'Exposition universelle." }
```

`valeur` remplace `reponses` et `bonne` ; `unite` est facultative (« km », « ans »…).

### Les quiz « Spécial invités », créés depuis le PC

À l'étape des thèmes, **+ Quiz des invités** ouvre un éditeur : titre, puis des questions à 4 réponses (on coche la bonne) ou « juste nombre », avec une **photo** facultative prise sur le PC. Deux modèles sont prêts : **« Qui est ce bébé ? »** (des photos d'enfance des invités, dévoilées petit à petit) et **« Qui a dit ça ? »**. Une question incomplète est encadrée en orange et n'est pas posée.

Ces quiz restent enregistrés **dans le navigateur du PC** (pas sur GitHub : les photos de famille restent privées). Ils apparaissent dans la catégorie « Spécial invités » et se cochent comme les autres. **Exporter (.json)** en fait un fichier, à garder en sauvegarde, à réimporter sur un autre PC, ou à déposer dans le dossier `quiz` pour qu'il soit toujours là.

**Pour vérifier un quiz**, ouvre `/apercu` sur ton site (lien aussi dans le menu Paramètres) : chaque quiz chargé y est listé avec ses questions, ses images et ses bonnes réponses, et les erreurs éventuelles sont expliquées (réponse manquante, image introuvable…). Un fichier en erreur est simplement ignoré, il ne bloque pas le jeu.

### Ajouter les photos des personnages célèbres

Le quiz des personnages fonctionne avec des indices. Pour afficher une photo à la place, dépose-la dans `quiz/images` (par exemple `napoleon.jpg`) et écris son nom dans la question correspondante de `quiz/personnages-celebres.json` : `"image": "napoleon.jpg"`. L'indice disparaît alors au profit de la photo, qui se dévoile petit à petit ou d'un coup selon le réglage. Wikimedia Commons propose beaucoup de portraits historiques libres de droits ; vérifie la licence de chaque image.

## Préparer une partie (écran du PC)

L'accueil se fait en trois étapes :

1. **Le jeu** : « Qui veut gagner des millions » (le meilleur score gagne) ou « Le Grand Prix » (course de chevaux).
2. **Les réglages** :
   - les thèmes à cocher ;
   - la difficulté ;
   - le nombre de questions (ou de haies) ;
   - en course, le niveau des bonus : **Classique**, **Explosif** ou **Sans bonus** ;
   - en mode Millions, les jokers.
3. **Le paddock** (ou le plateau) : le QR code, les joueurs inscrits et le panneau **Les visages**.

### Les visages des joueurs

- Dans le panneau « Les visages », clique sur « Ajouter des visages » ou glisse les images dedans.
- Utilise une caricature de la tête seule.
- Le fond blanc est retiré tout seul et l'image est recadrée.
- Le casque de jockey est ajusté à la taille et à la position de chaque tête.
- Pour chaque personne, tu peux donner un visage qui sourit et un visage triste. Le triste s'affiche quand son cheval tombe. Deux façons de faire :
  - **un seul fichier** `Coline.png` avec les deux visages côte à côte, le sourire à gauche et le triste à droite (le jeu les sépare tout seul) ;
  - **deux fichiers** : `Coline.png` pour le sourire et `Coline triste.png` pour le visage triste.
- Le nom de la personne est celui du fichier.
- Les visages restent enregistrés dans le navigateur de ce PC et sont renvoyés tout seuls au serveur à chaque nouvelle partie. Tu n'as donc pas besoin de les remettre, même si Render a redémarré. Ils ne sont pas stockés sur GitHub.
- Chaque joueur choisit son visage sur son téléphone : une de ces caricatures, ou un des 12 visages dessinés proposés par le jeu (aussi en mode Millions). Un visage déjà pris par un joueur n'est plus proposé aux autres.
- Les listes de noms de chevaux et de visages dessinés sont dans `public/horses.js` (`HORSE_NAMES` et `DRAWN_FACES`) : tu peux en ajouter.
- Le visage apparaît dans le classement, sur les réponses en direct, sur la piste et au podium.

### L'image souvenir et le récap de la soirée

À la fin de la partie, le panneau de droite alterne toutes les 12 secondes entre le **classement final**, **les chiffres de la soirée** et, au Grand Prix, **la photo finish** (onglets cliquables) :
- le nombre de questions posées et le taux de bonnes réponses ;
- la réponse la plus rapide ;
- la question la plus difficile et la plus facile ;
- le thème préféré ;
- en course avec bonus, le nombre d'attaques lancées.

Sur chaque téléphone, **« Ta soirée »** résume les chiffres du joueur : bonnes réponses, meilleure série, réponse la plus rapide, attaques lancées et reçues, arrêts pour brouter.

**La photo finish** (Grand Prix) : à chaque fin de course, le jeu prend la photo de l'arrivée, comme la caméra des hippodromes. C'est une image en sépia, avec la ligne d'arrivée, les chevaux de tête au moment où le vainqueur la touche, leur numéro d'arrivée et l'écart avec le vainqueur (« nez à nez », « à une courte tête », « à une encolure », « à 2 longueurs »…). Si la course est arrêtée avant l'arrivée, la ligne est placée au nez du cheval de tête. Les chevaux qui ont bien répondu à la dernière question sont pris en pleine foulée, en l'air, jambes tendues devant et derrière (flou de bougé, traits de vitesse, poussière, mottes de terre) ; ceux qui ont répondu faux ont la tête dans l'herbe, le jockey boudeur (`gait` dans la photo du serveur, pose figée `still` de `horseSvg`).
- Elle s'affiche en grand sur la TV pendant 8 secondes dès l'arrivée (un clic la ferme).
- Elle reste ensuite dans la synthèse finale : une phrase sous le titre (« Coline gagne d'une encolure devant Léa »), et un troisième onglet **📸 Photo finish** dans le panneau de droite, avec l'écart de chaque cheval. Un clic sur la photo l'agrandit.
- Elle apparaît aussi sur chaque téléphone, avec l'écart du joueur, et en vignette dans l'image souvenir.

Le bouton **📸 Image souvenir** (sur le PC et sur chaque téléphone) crée une image PNG avec le podium, les trophées, les chiffres de la soirée et la date. Celle d'un joueur porte en plus sa place. Sur un téléphone, la feuille de partage s'ouvre pour l'enregistrer dans les photos ou l'envoyer.

## Le mode « Course de chevaux »

À l'accueil, l'animateur choisit « Le Grand Prix ». La course fonctionne avec tous les quiz.

- Chaque joueur est un jockey. En attendant le départ, il personnalise sur son téléphone :
  - le **nom de son cheval** : il l'écrit, ou le choisit parmi 36 noms proposés (Éclair, Pégase, Cacahuète…) ;
  - son **visage** : une caricature ajoutée par l'animateur, ou un des 12 visages dessinés proposés (le rouquin, l'intello, Mamie, le punk…) ;
  - sa **casaque** : unie, à rayures, à pois ou multicolore, en deux couleurs ;
  - la **robe** (la couleur) de son cheval.
- Au paddock, tous les jockeys sont affichés **debout sur leur cheval**. Pendant la course, on les voit à cheval, le visage tourné vers nous.
- **La course se joue aux points.** Une haie tous les **1 000 points** : le cheval avance avec son score (à 2 500 points, il est entre la 2ᵉ et la 3ᵉ haie). L'arrivée est après la dernière haie (10 haies = 10 000 points).
- **Chaque question rapporte jusqu'à 1 000 points** : 1 000 pour une bonne réponse immédiate, de moins en moins avec le temps, et au moins 300 pour une bonne réponse lente. Une mauvaise réponse ne rapporte rien.
- **Mauvaise réponse** (ou pas de réponse) : le cheval ralentit, s'arrête et **broute**, de l'herbe dans la gueule, et son jockey fait triste mine.
- **Les chutes** : le cheval chute devant la haie et perd les points de la question au-delà (il ne recule pas). On voit la chute en plusieurs temps : le cheval prend son appel, ses antérieurs accrochent la barre (qui tombe), il pique du nez, tombe sur le poitrail, glisse, puis reste couché, jambes repliées, et secoue la tête, sonné. Le jockey passe par-dessus l'encolure, fait une culbute, roule et finit assis, des étoiles autour de la tête (`fallAnimation` et la table `FALL` dans `common.js`, la pose finale dans la rubrique « La chute » de `style.css`). Un cheval chute dans quatre cas :
  - 💨 **la faute de précipitation** : il franchit une haie avec une bonne réponse, mais trop lente (plus de 15 secondes, ou la plus lente des bonnes réponses quand au moins 3 joueurs ont juste). Pour ne pas bloquer un joueur lent, il ne peut pas chuter ainsi deux fois de suite : il repart tranquille jusqu'à la haie suivante ;
  - 🌊🧱 **les grandes haies** : toutes les 5 haies, une grande haie, la **rivière** (haies 5, 15, 25…) puis le **mur** (haies 10, 20…). Pour la franchir, il faut une bonne réponse **en moins de 8 secondes** (pour une question « juste nombre », une bonne réponse suffit). Sinon : plouf dans la rivière, ou le cheval bute contre le mur. Quand un cheval est à moins de 1 000 points d'une grande haie, un bandeau prévient sur le grand écran et sur son téléphone ;
  - 🪵 la **Haie piégée** et 🐚 la **Carapace bleue** d'un adversaire.
- Le **nombre de haies** se règle à l'accueil (**10 par défaut**, de 5 à 50). Le jeu pose des questions tant qu'aucun cheval n'a passé la ligne.
- **Le parcours, toujours la même vue** : pendant la question comme à la correction, le grand écran montre les pistes cadrées sur le **cheval de tête**, avec la haie d'avant et celle d'après. Pendant la question, les chevaux galopent sur place ; à la correction, ils courent, sautent, broutent ou chutent, et **le décor défile** avec le cheval de tête : ceux qui ont mal répondu restent en arrière. Un cheval hors de la vue garde son nom au bord gauche, avec une flèche ◀.
- **L'hippodrome** : sur le PC (en haut du classement) et sur chaque téléphone, une piste ovale vue de haut montre en permanence, pendant la question comme à la correction, où se trouve chaque joueur, avec son visage comme repère. Les haies sont numérotées le long de la piste, le premier porte une couronne 👑, et quand des visages se chevauchent, le plus avancé passe devant. Sur son téléphone, chacun voit son visage entouré d'or. À la correction, les visages glissent jusqu'à leur nouvelle place.
- **Reculer** : à la correction, l'**ascenseur** sous les pistes (ou la piste glissée à la souris) permet de reculer pour voir où sont les autres ; **Suivre la tête** revient sur le premier.
- **Sur chaque téléphone**, la même vue montre la piste du joueur, cadrée sur son propre cheval.
- Le classement se fait aux points. Si plusieurs chevaux passent la ligne sur la même question, celui qui a le plus de points gagne.
- Il n'y a pas de jokers 50:50 ni de vote du public en course : ils sont remplacés par les bonus.

### Un joueur déconnecté

Pendant la partie, le bouton **📱 QR code** (en haut de l'écran) réaffiche le QR code de la partie et la liste des joueurs, connectés 🟢 ou déconnectés 🔴. Un joueur déconnecté (téléphone éteint, page fermée, autre téléphone) a deux façons de revenir, **avec sa place et ses points** :
- il rescanne le QR code de la partie et retape **le même prénom** ;
- ou l'animateur touche **« QR perso »** à côté de son nom : ce QR code personnel le ramène directement dans la partie (à ne montrer qu'à lui).

De nouveaux joueurs peuvent aussi arriver en cours de partie, avec 0 point.

**Moins de déconnexions** :
- les téléphones des joueurs **ne se mettent plus en veille** pendant la partie (sur les navigateurs récents ; sur un très vieux téléphone, il faut toujours toucher l'écran de temps en temps) ;
- quand un joueur revient sur la page (après un SMS, l'écran rallumé, le Wi-Fi retrouvé), il est **reconnecté tout de suite**.

**L'animateur est prévenu** : si un joueur reste déconnecté plus de 5 secondes, un bandeau 🔴 s'affiche en haut à droite, avec un bouton **QR perso**. Quand il revient, le bandeau passe au vert 🟢 puis disparaît.

### Où en est la partie pendant le vote

Pendant le choix du thème (à partir de la 2ᵉ question), le grand écran montre à côté des thèmes l'hippodrome et les cinq premiers en course, ou les huit premiers du classement dans « Qui veut gagner des millions ». Sur les téléphones, l'hippodrome reste affiché sous les boutons de vote.

### Écran TV et télécommande

Dans les **Paramètres** du PC, rubrique « Écran TV et télécommande » :
- **⛶ Plein écran** : le bouton de la barre du haut (ou la touche **F**) affiche le jeu sur tout l'écran ; Échap, F ou le même bouton en sortent. Il se combine bien avec le mode écran TV.
- **Mode écran TV** : pendant la partie, le PC n'affiche que le jeu, sans aucun bouton (le code de la partie reste visible). Bouger la souris fait réapparaître les boutons pendant 4 secondes. L'accueil, avant la partie, reste complet.
- **Télécommande** : l'animateur scanne le QR code affiché avec **son** téléphone. La télécommande ne doit pas être montrée aux joueurs, car elle donne la main sur la partie.

Sur le téléphone de l'animateur, une barre fixe en bas de l'écran donne :
- **⏸ Pause** ;
- **le bouton du moment** : « C'est parti », « Clore le vote », « Montrer la réponse », « Question suivante »… ;
- **📱**, pour le QR code des joueurs.

La télécommande affiche aussi **la bonne réponse en avant-première** 🤫, avant tout le monde. Elle reste silencieuse : le son est sur la TV. Dans son menu QR code, « 📺 Afficher sur la TV » montre le QR code de la partie sur le grand écran, et « Fermer sur la TV » le referme. On peut aussi lancer la partie et la terminer depuis la télécommande.

### Animer depuis un téléphone

La page `/admin` s'adapte aussi à un téléphone : une seule colonne, de grandes cases pour cocher les thèmes (deux par ligne), le bouton pour continuer toujours visible en bas, les Paramètres et l'éditeur de quiz des invités en plein écran. Pendant la partie, l'écran de jeu vient d'abord, puis le classement et les boutons de l'animateur en dessous. Pour une soirée, le mieux reste le PC branché à la télévision : le téléphone de l'animateur ne montre pas le jeu à toute la salle.

### Le relief

Tout le jeu est dessiné en volume (fichier `public/relief.css`) : capsules de réponse et boutons bombés avec un reflet vernis, ombres portées, lignes de classement biseautées, podium en blocs d'or, d'argent et de bronze, haies et pelouse en relief, visages dessinés modelés. Pour revenir au dessin plat, il suffit de retirer la ligne `relief.css` dans `public/admin.html` et `public/index.html`.

### Les chevaux

Les chevaux sont des pur-sang dessinés en relief : le navigateur les éclaire comme une lampe venue d'en haut à gauche (pelage lustré, muscles, quatre jambes visibles, sabots vernis, filet, tapis de selle numéroté). Quand il y a beaucoup de chevaux à l'écran (plus de 14), l'éclairage est simplifié pour que tout reste fluide.

**Le galop** : les jambes sont articulées (épaule et genou devant, hanche et jarret derrière) et suivent le rythme à quatre temps d'un vrai galop, avec un temps de suspension où le cheval vole. Le corps plonge et remonte, l'encolure pompe, la queue flotte, le jockey compense, et les sabots projettent des mottes de terre. Chaque cheval a sa propre cadence. Le décor est fait de plusieurs plans qui défilent chacun à leur vitesse avec la caméra : au loin le ciel et ses nuages, puis les collines, les tribunes (foule, drapeaux, massifs), la lice au bord des pistes, et une lice au premier plan qui passe plus vite que tout ; la pelouse porte des mottes qui avancent avec les haies. Pendant la question, quand les chevaux galopent sur place, tout défile en boucle. Les plans sont des `<i>` dans `.scenery` (ajoutés par `renderRace`), dessinés en SVG intégré au CSS (rubrique « Le décor du parcours ») : `--k` règle la vitesse de chaque plan, `--w` la largeur de son motif. Tout est en CSS (`public/style.css`, rubrique « Le galop ») ; avec l'option « réduire les animations » du système, les chevaux restent immobiles.

**Le saut** se fait en plusieurs temps à chaque haie franchie : approche (la tête se relève), appel (les postérieurs sous le ventre, le cheval se tasse et pousse), suspension au-dessus de la barre (antérieurs repliés, postérieurs tendus, encolure allongée, jockey couché sur l'encolure, ombre qui rétrécit), réception sur les antérieurs avec un nuage de terre, puis reprise du galop (`jumpAnimation` dans `public/common.js`).

**L'arrêt et le broutage** : après une mauvaise réponse, le cheval ne s'arrête plus d'un coup. Ses foulées s'espacent et raccourcissent jusqu'à l'arrêt, il se redresse un instant (« ho ! »), le jockey part un peu en avant, puis le cheval baisse l'encolure jusqu'à l'herbe. Il broute ensuite jusqu'à la question suivante : il tire sur l'herbe et mâche, des brins pendent de sa gueule, quelques miettes tombent, la queue chasse les mouches, et le jockey, en larmes, laisse pendre les rênes en haussant les épaules (`stopAndGraze` dans `public/common.js`, rubrique « Le broutage » de `public/style.css`).

### Les bonus de course

Au fil de la course, des chevaux reçoivent des bonus sur leur téléphone, un peu comme dans Mario Kart, mais pas tous en même temps. **Plus un cheval est loin derrière, plus il a de chances d'en recevoir, et des bonus plus forts.** Le tirage dépend de l'écart avec le premier, compté en haies :

| Écart avec le premier | Chance d'avoir un bonus (« explosif ») | Bonus possibles |
|---|---|---|
| moins d'une demi-haie (la tête) | 5 % (20 %) | coups de pouce et bouclier, jamais d'attaque |
| ½ à 1 haie ½ | 18 % (35 %) | coups de pouce, quelques attaques |
| 1 haie ½ à 3 haies | 32 % (50 %) | attaques et malus collectifs |
| plus de 3 haies | 45 % (65 %) | **bonus de rattrapage** : éclair, carapace bleue, cravache, terrain lourd… |

**Série** : en course, à partir de **3 bonnes réponses d'affilée**, chaque bonne réponse rapporte **+200 points**. Le téléphone affiche « 🔥 Série de 3 bonnes réponses : +200 points ! ».

- Les bonus jouent sur les **points**, donc sur l'avancée des chevaux.
- Un joueur ne peut garder qu'**un seul bonus** à la fois (il le voit sur son téléphone) : tant qu'il ne l'a pas utilisé, il n'en reçoit pas d'autre. Les bonus sont distribués assez rarement, surtout aux derniers.
- Il les choisit **après avoir répondu**, dans une fenêtre qui s'ouvre sur son téléphone. Pour une attaque, il touche ensuite le cheval visé. Ils agissent sur la question en cours (sauf l'encre, à la question suivante).
- Les réponses ne sont verrouillées que quand chacun a fermé sa fenêtre de bonus, ou au bout de 8 secondes au plus. Sur le PC, « 🎁 choisit ses bonus… » s'affiche à côté des joueurs concernés.
- Des bonus différents **se cumulent** sur la même question.

| Bonus | Type | Effet |
|---|---|---|
| 🥕 Carotte | pour soi | +300 points tout de suite |
| 🏇 Cravache | pour soi | Les points de la question sont doublés (jusqu'à 2 000) |
| 🍀 Trèfle | pour soi | Même avec une mauvaise réponse, 500 points |
| 🛡️ Bouclier | pour soi | Reste actif jusqu'à la prochaine attaque, ciblée ou collective, et l'annule |
| 🪵 Haie piégée | attaque | Le cheval visé rate sa prochaine haie : il chute devant |
| 🍌 Peau de banane | attaque | −300 points |
| ⛓️ Boulet | attaque | Les points de la question sont divisés par deux |
| 🔄 Demi-tour | attaque | Les points de la question comptent en moins (300 au minimum) : le cheval repart à l'envers |
| 👛 Pickpocket | attaque | On lui prend 300 points |
| ⚡ Éclair | pour tous | Tous les autres joueurs : points de la question divisés par deux |
| 🐚 Carapace bleue | pour tous | Le premier de la course perd 600 points et renverse sa prochaine haie |
| 🐙 Encre | pour tous | À la question suivante, les réponses des autres n'apparaissent qu'au bout de 3 secondes : ils gagnent moins de points |
| 🌧️ Terrain lourd | pour tous | Les chevaux devant gagnent 30 % de points en moins à cette question |

- Les attaques ne visent que des chevaux **devant ou à égalité**. Le Bouclier protège de tout, malus collectifs compris. Le joueur visé voit à la correction qui l'a attaqué.
- Les malus collectifs se voient sur la piste à la correction : éclair, pluie, carapace bleue qui file vers le premier, taches d'encre.
- **Classique** : les chevaux de tête ne reçoivent que des coups de pouce et des boucliers.
- **Explosif** : plus de bonus, beaucoup plus de malus collectifs, et même la tête de course peut en recevoir.
- **Doux** : seulement carotte, cravache, trèfle et bouclier. Idéal avec des enfants ou pour une première course.
- À chaque nouveau bonus, le téléphone explique ce qu'il fait.
- **Sans bonus** : une course pure, où seules les bonnes réponses (et leur rapidité) comptent.
- Le niveau des bonus se choisit à l'étape des réglages, ou dans les Paramètres.

## Les règles

- **« Comment on joue ? »** : avant la première question, un écran de 30 secondes présente les 3 à 6 règles utiles, selon le jeu et les réglages (sur le PC et sur les téléphones). « C'est parti ! » ou Entrée pour passer plus tôt. Se coupe dans les réglages.
- **Mode d'emploi des bonus** (Grand Prix avec bonus) : juste après, un 2ᵉ écran de 45 secondes explique chaque bonus, rangé en trois familles (pour toi, attaques, pour tous). En bonus « Doux », seuls les 4 coups de pouce sont présentés. « Suite : les bonus → » puis « C'est parti ! » pour avancer plus vite.
- **Pas de chrono** : la bonne réponse s'affiche dès que tous les joueurs connectés ont répondu, ou quand l'animateur clique sur « Montrer la réponse ».
- Bonne réponse : de 1 000 points (réponse immédiate) à 500 points (après 20 secondes ou plus), plus un bonus pour les séries (+50, +100, puis +150).
- **Jokers**, sur le téléphone de chaque joueur, avant de répondre :
  - **50:50** retire deux mauvaises réponses ;
  - **Public** montre le vote du public, comme à la télévision (plus la question est difficile, plus le public hésite).
  - Chaque joker utilisé **divise par deux** les points de la question (par quatre avec les deux).
- Les réponses sont verrouillées quelques secondes, en musique, avant la révélation.
- Après la réponse, l'animateur clique sur « Question suivante » (ou appuie sur Entrée).
- Pause à tout moment avec le bouton ou la barre d'espace : la musique s'arrête, l'image est cachée et les réponses sont bloquées.
- 60 joueurs au maximum par partie.

### Le jeu par équipes

Avec **Jeu par équipes** coché, chaque joueur écrit son équipe en arrivant (sa table, sa famille…) ou touche celle d'un joueur déjà inscrit. Les équipes sont classées **à la moyenne** de leurs joueurs (points, ou haies en course) : une équipe de deux peut battre une équipe de six. Le classement des équipes s'affiche à chaque correction et à la fin, et chaque téléphone indique la place de son équipe.

### Le duel final (« Qui veut gagner des millions »)

Avec **Duel final** coché (3 joueurs ou plus), les deux premiers s'affrontent après la dernière question. À chaque question, le plus rapide des deux à répondre juste gagne la manche ; le premier à deux manches gagne la partie, même s'il avait moins de points. Les autres joueurs voient la question sur leur téléphone mais ne répondent pas. Si personne ne trouve, on rejoue (sept manches au plus, puis les points départagent).

### Les trophées de fin de soirée

À la fin, sous le podium et sur les téléphones : ⚡ **L'éclair** (le plus souvent le plus rapide à répondre juste), 🎯 **Sans faute** (la plus longue série), 💣 **Roi des attaques** (course), 🍀 **Pas de chance** (le plus de mauvaises réponses, en millions), 🤕 **Le cascadeur** (le plus de chutes, en course), 🚀 **Plus belle remontée**, et en course 🎯 **Le plus visé** (attaques reçues) et 🌿 **Le gourmand** (arrêts pour brouter). Un trophée n'est décerné que s'il est mérité (par exemple, une série d'au moins 3).

### Signaler une question

Pendant la partie, **🚩 Signaler cette question** (sous les boutons de l'animateur) note la question sur le PC. La liste se retrouve dans le menu Paramètres, à télécharger pour corriger les fichiers ensuite.

## 🎄 Le décor de Noël

Une option des Paramètres (rubrique « La soirée », et dans les réglages de l'accueil) habille les deux jeux pour les fêtes, sur le PC comme sur les téléphones :
- **partout** : la neige tombe doucement sur l'écran, une guirlande lumineuse clignote sous la barre du haut, tous les visages portent un bonnet à pompon ; au jeu « Qui veut gagner des millions », une rangée de sapins enneigés borde le bas de l'écran ;
- **au Grand Prix** : les jockeys portent un pull de Noël tricoté dans leurs couleurs et un bonnet, les chevaux des bois de renne, un collier de grelots, un tapis de selle rouge et un nœud dans la queue ; l'hippodrome est enneigé (tribunes illuminées « Joyeux Noël », sapins décorés, lices de houx et d'ampoules, piste saupoudrée de neige), les haies portent du houx et un nœud, le mur devient une pile de paquets cadeaux, la piste vue de dessus est enneigée ;
- **le vote** : au Grand Prix, le thème **Noël** (142 questions et anecdotes, dans `quiz/noel.json`) est proposé au vote à chaque question, même s'il n'a pas été coché ;
- **les sons** (Grand Prix) : la trompette de départ joue « Jingle Bells » (mélodie de 1857, libre de droits), et des grelots de traîneau accompagnent le galop ;
- **la fin de partie** : les trophées prennent des noms de fête (🦌 Le renne fusée, ⭐ L'étoile du sapin, ⛸️ Roi de la glissade, 🥕 Le renne gourmand, 🛷 Le traîneau fou, 🪨 Du charbon !…), plus 🎄 **Le roi de Noël** pour le plus de bonnes réponses sur le thème Noël ; l'image souvenir a un cadre de fête (guirlande, flocons, « Joyeux Noël ! »).

Pour les modifier : `outils-noel/quiz.py` refait le quiz, `outils-noel/decor.py` refait le bloc « Décor de Noël » de `public/style.css` ; les dessins de Noël des chevaux et des jockeys sont dans `public/horses.js` (`NOEL`, `sweaterDef`, `NOEL_HEAD`, `NOEL_BOW`), ceux des haies et de la piste dans `public/common.js` (`NOEL_HURDLE`, `giftWall`, `HIPPO_NOEL`, `noelFrame`) ; les sons dans `outils-sons/noel.py`.

## Le menu Paramètres

**Chaque jeu a son propre menu** : « Paramètres de Qui veut gagner des millions » (jokers, duel final…) et « Paramètres du Grand Prix » (nombre de haies, bonus, sons de course…). On les ouvre depuis l'accueil (sous chaque carte de jeu) ou avec le bouton Paramètres, qui montre celui du jeu choisi. **Chaque jeu garde ses réglages à part sur le PC** : 25 questions pour les millions et 10 haies pour la course, par exemple, sans avoir à tout refaire en changeant de jeu. Les deux menus ont des boutons « Écouter » pour essayer les sons.

| Réglage | Par défaut |
|---|---|
| Mode de jeu (à l'accueil) : Classique ou Course de chevaux | Classique |
| Nombre de questions (« millions ») ou de haies (course, une haie = 1 000 points) | 20 questions · 10 haies |
| Photo ou image à deviner : petit à petit, ou d'un coup | Petit à petit |
| Jokers 50:50 et vote du public (mode classique) | Oui |
| Bonus de course (mode course) : classiques, explosifs, doux (sans attaque) ou sans bonus | Classiques |
| Écran « Comment on joue ? » au départ | Oui |
| Jeu par équipes | Non |
| Duel final des deux premiers (mode classique) | Non |
| Nombre de thèmes proposés au vote | 4 |
| Durée du vote du thème | 15 s |
| Chaque joker utilisable : une fois par partie, ou à chaque question | Une fois par partie |
| Compte à rebours « 3, 2, 1, Top ! » avant chaque question | Non |
| Passer tout seul à la question suivante (après 5, 8, 12 ou 20 s) | Non |
| Suspense avant la bonne réponse | 3 s |
| Musiques et sons sur le PC, volume | Oui |
| Sons sur les téléphones (jokers, bonne ou mauvaise réponse) | Oui |

Les réglages restent enregistrés sur le PC. Pendant une partie, le nombre de questions et les jokers ne changent qu'à la partie suivante.

## Personnaliser le reste

- **Pays, capitales et niveaux des quiz de géographie** : `countries.js`, une ligne par pays.
- **Niveaux des formes de pays** : `SHAPE_LEVELS` à la fin de `countries.js`.
- **Couleurs** : les variables en haut de `public/style.css`.
- **Vitesse du dévoilement des images** : `GRIDS` au début de `server.js`.

Pour vérifier les silhouettes du quiz « Formes de pays », ouvre `/formes` sur ton site.

## Crédits

Drapeaux : [flag-icons](https://github.com/lipis/flag-icons) (MIT). Formes de pays : [world-atlas](https://github.com/topojson/world-atlas), d'après Natural Earth (domaine public). Polices : Barlow et Barlow Condensed (Google Fonts).
