# Intelligent Photo Library — Application CBIR

Application Web de gestion de galeries d’images et de recherche d’images par le contenu (*Content-Based Image Retrieval*, CBIR), avec retour de pertinence interactif fondé sur **Re-weighting Type-1**.

Ce README décrit l’architecture réellement présente dans le dépôt, les traitements, les paramètres, les commandes de préparation, les API et les limites à connaître avant l’exécution ou l’évaluation.

---

## Sommaire

- [1. Présentation du projet](#1-présentation-du-projet)
- [2. Fonctionnalités](#2-fonctionnalités)
- [3. Architecture technique](#3-architecture-technique)
- [4. Organisation du dépôt](#4-organisation-du-dépôt)
- [5. Technologies et dépendances](#5-technologies-et-dépendances)
- [6. Modèle de données](#6-modèle-de-données)
- [7. Pipeline d’extraction des caractéristiques](#7-pipeline-dextraction-des-caractéristiques)
- [8. Indexation hors ligne de GHIM-10K](#8-indexation-hors-ligne-de-ghim-10k)
- [9. Recherche CBIR](#9-recherche-cbir)
- [10. Retour de pertinence — Re-weighting Type-1](#10-retour-de-pertinence--re-weighting-type-1)
- [11. Évaluation expérimentale](#11-évaluation-expérimentale)
- [12. API REST](#12-api-rest)
- [13. Installation et exécution locale](#13-installation-et-exécution-locale)
- [14. Parcours d’utilisation](#14-parcours-dutilisation)
- [15. Sécurité et gestion des données](#15-sécurité-et-gestion-des-données)
- [16. Dépannage](#16-dépannage)
- [17. État du dépôt et points de vigilance](#17-état-du-dépôt-et-points-de-vigilance)

---

## 1. Présentation du projet

L’objectif d’**Intelligent Photo Library** est de proposer une plateforme qui associe deux besoins :

1. **La gestion d’une collection d’images** : authentification, importation, consultation, téléchargement, suppression, catégorisation et transformations.
2. **La recherche visuelle CBIR** : retrouver les images visuellement proches d’une image requête en comparant leurs caractéristiques de couleur et de texture.

Le moteur ne s’appuie pas sur le nom des fichiers ou sur une description textuelle pour calculer la similarité. Chaque image est convertie en un vecteur numérique de caractéristiques. Le moteur compare ensuite le vecteur de la requête aux vecteurs de l’index.

La recherche peut être affinée par l’utilisateur : il indique quelles images retournées sont pertinentes, puis le système recalcule les poids des composantes descriptives avec la méthode Re-weighting Type-1 et produit un nouveau classement.

### Objectifs fonctionnels et scientifiques

- Gérer les images d’un utilisateur après authentification.
- Organiser les images au moyen de catégories hiérarchiques.
- Préserver l’image originale lors de l’application d’une transformation.
- Extraire six blocs de caractéristiques visuelles.
- Construire et charger un index vectoriel hors ligne.
- Réaliser une recherche initiale Top-K.
- Intégrer un retour de pertinence avec une mise à jour des poids.
- Mesurer les performances de recherche à l’aide de métriques de classement.

---


## Démarrage local 
```bash
# Backend (Python ≥ 3.11)
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export FLASK_APP=run.py DATASET_ROOT=../data/dataset/ 
flask db upgrade -d migrations
python scripts/inspect_dataset.py --dataset $DATASET_ROOT
python scripts/build_index.py --dataset $DATASET_ROOT           
flask import-dataset
python run.py                                                  
# Frontend
cd ../frontend && npm install && npm run dev                    
```
PostgreSQL en local : `export DATABASE_URL=postgresql://user:pass@localhost:5432/cbir`. Test rapide sans GHIM-10K : `python scripts/seed_demo_dataset.py --out ../data/dataset_demo` puis indexer ce dossier (**ses chiffres n'ont aucune valeur scientifique**).
> **Important – étiquettes GHIM-10K.** En mode `auto`, les catégories sont déduites des sous-dossiers. Pour un dossier plat, aucune étiquette n'est inventée. La stratégie `numeric` (`numéro_de_fichier // 500`) n'est disponible qu'après vérification explicite de la documentation et de l'ordre réel des fichiers : `--label-strategy numeric`. La source (`label_source`) est enregistrée dans `indexing_report.json` ; ne lancez pas l'évaluation si les étiquettes ne sont pas validées.

## 2. Fonctionnalités
### 2.1 Authentification et comptes

Le frontend propose les écrans d’inscription, de connexion, de demande de réinitialisation du mot de passe et de définition d’un nouveau mot de passe.

Le backend :
- valide le nom d’utilisateur, l’adresse e-mail et le mot de passe ;
- stocke un hash du mot de passe, et non le mot de passe en clair ;
- délivre un JWT après inscription ou connexion ;
- protège les routes privées avec le JWT ;
- applique une limitation de fréquence aux demandes de réinitialisation ;
- utilise un jeton de réinitialisation à usage unique, conservé sous forme de hash et associé à une date d’expiration.

La durée du JWT est configurable avec `JWT_EXPIRES_HOURS` (12 heures par défaut dans la configuration).

### 2.2 Galerie d’images

La galerie permet :
- l’importation d’un ou de plusieurs fichiers ;
- la consultation paginée des images ;
- la recherche par nom de fichier ;
- le filtrage par catégorie ;
- l’ouverture et la consultation d’une image ;
- le téléchargement individuel ;
- le téléchargement groupé sous forme d’archive ZIP ;
- la suppression individuelle ou groupée des images personnelles.

Formats autorisés dans la configuration backend : PNG, JPG/JPEG, BMP et WEBP. La limite par défaut est de 10 Mo par image. La limite globale de la requête HTTP est configurée séparément.

### 2.3 Catégories hiérarchiques

Les catégories sont organisées sous forme d’arbre :
- une catégorie peut être racine ou avoir une catégorie parente ;
- une catégorie peut être renommée ou déplacée ;
- une branche peut être supprimée ;
- une image peut être associée à plusieurs catégories.

Les catégories du dataset partagé sont en lecture seule. Les catégories personnelles appartiennent à l’utilisateur connecté.

### 2.4 Transformations d’images

Le module **Studio** propose un registre d’opérations et leurs paramètres. Le backend permet d’exécuter plusieurs opérations successivement.

Familles présentes dans le registre :

| Famille | Opérations disponibles |
|---|---|
| Espaces couleur | Niveaux de gris, visualisation d’un canal, conversion RGB vers HSV |
| Transformations ponctuelles | Luminosité, contraste, étirement de dynamique, égalisation d’histogramme, gamma, seuillage manuel, seuillage d’Otsu |
| Filtrage spatial | Filtre moyenneur, gaussien, médian, contours Sobel, Prewitt et Laplacien, rehaussement de contours |
| Géométrie | Redimensionnement, recadrage et rotation |

Deux modes sont prévus :
- **Prévisualisation** : renvoie l’image traitée et des informations (dimensions, paramètres, histogrammes) sans enregistrer une nouvelle image.
- **Enregistrement** : crée une nouvelle image dérivée, conserve le lien vers l’image source (`parent_id`) et mémorise les opérations et paramètres. L’original n’est pas écrasé.

### 2.5 Descripteurs visuels

L’utilisateur peut demander l’extraction des caractéristiques et consulter les valeurs descriptives d’une image : histogrammes RGB/HSV, moments de couleur, couleurs dominantes, GLCM et LBP.

### 2.6 Recherche et analyse

- Recherche simple par image existante ou par fichier requête téléversé.
- Affichage du classement Top-K et des distances.
- Évaluation des résultats par l’utilisateur : pertinent, non pertinent ou non marqué.
- Nouvelle itération de recherche après feedback pertinent.
- Consultation de l’évolution des poids et des dispersions.
- Exécution d’expériences d’évaluation et affichage des métriques.

---

## 3. Architecture technique

L’application suit une architecture **client–serveur**, organisée en couches.

```text
┌─────────────────────────────────────────────────────────────┐
│                    Navigateur Web                            │
│              React + TypeScript + Vite                       │
│  Auth | Dashboard | Gallery | Categories | Studio           │
│  Features | Search | Feedback | Weights | Evaluation         │
└─────────────────────────────┬───────────────────────────────┘
                              │ HTTP / JSON / multipart
                              │ JWT dans Authorization: Bearer
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     API REST Flask                           │
│          Flask-RESTful | JWT | SQLAlchemy                    │
├─────────────────────────────────────────────────────────────┤
│                       Services métier                        │
│  ImageService | SearchService | EvaluationService            │
├─────────────────────────────────────────────────────────────┤
│                  Modules de traitement                       │
│  Descriptors | Transformations | Indexing                     │
│  Retrieval | Relevance Feedback | Evaluation                  │
└────────────────┬────────────────────────────┬────────────────┘
                 │                            │
                 ▼                            ▼
┌──────────────────────────┐    ┌──────────────────────────────┐
│       PostgreSQL         │    │       Stockage local         │
│ Comptes, images,         │    │ Images uploadées/traitées    │
│ catégories, sessions,    │    │ Vecteurs NumPy et index      │
│ résultats, feedback,     │    │ Normaliseur et configuration │
│ poids et métadonnées     │    │ Rapports expérimentaux       │
└──────────────────────────┘    └──────────────────────────────┘
```

### Responsabilités

| Couche | Responsabilité |
|---|---|
| Frontend React/TypeScript | Pages, formulaires, interactions, affichage des images, graphiques et résultats |
| API Flask | Endpoints REST, authentification, validation des entrées et réponses HTTP |
| Services métier | Orchestration des opérations de galerie, de recherche, de feedback et d’évaluation |
| Modules scientifiques | Extraction des descripteurs, normalisation, indexation, distances, Type-1 et métriques |
| PostgreSQL | Persistance des comptes, images, catégories, sessions, résultats, jugements et poids |
| Stockage local | Fichiers images, matrices de caractéristiques, identifiants, normaliseur, configuration et résultats expérimentaux |

**Point important :** les grands vecteurs de caractéristiques ne sont pas stockés dans PostgreSQL. Ils sont conservés dans des fichiers NumPy ; la base relationnelle garde les métadonnées et les chemins nécessaires.

---

## 4. Organisation du dépôt

```text
cbir_Final/
├── database/
│   └── schema.sql
├── backend/
│   ├── app/
│   │   ├── descriptors/
│   │   │   ├── color/
│   │   │   ├── texture/
│   │   │   ├── config.py
│   │   │   ├── extractor.py
│   │   │   └── normalization.py
│   │   ├── evaluation/
│   │   │   ├── metrics.py
│   │   │   └── runner.py
│   │   ├── indexing/
│   │   │   └── builder.py
│   │   ├── models/
│   │   ├── relevance_feedback/
│   │   │   ├── iteration.py
│   │   │   └── reweighting_type1.py
│   │   ├── retrieval/
│   │   │   ├── distance.py
│   │   │   ├── engine.py
│   │   │   └── index.py
│   │   ├── routes/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── transformations/
│   │   ├── utils/
│   │   ├── cli.py
│   │   ├── extensions.py
│   │   └── __init__.py
│   ├── migrations/
│   ├── scripts/
│   │   ├── build_index.py
│   │   ├── inspect_dataset.py
│   │   └── seed_demo_dataset.py
│   ├── config.py
│   ├── requirements.txt
│   └── run.py
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── contexts/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── package.json
│   └── vite.config.ts
├── experiments/
│   └── results/
├── .env.example
└── README.md
```

### Rôle des principaux modules backend

| Module | Rôle |
|---|---|
| `routes/` | Expose les ressources HTTP et applique les contrôles d’accès |
| `models/` | Définit les entités SQLAlchemy |
| `services/image_service.py` | Gestion des fichiers, métadonnées, droits et descripteurs d’images |
| `services/search_service.py` | Création des sessions, recherche initiale, feedback et persistance des itérations |
| `services/evaluation_service.py` | Lance les expériences et lit les résultats enregistrés |
| `descriptors/` | Prétraitement et extraction des six blocs descriptifs |
| `indexing/builder.py` | Découverte, vérification, extraction et sauvegarde de l’index hors ligne |
| `retrieval/` | Chargement de l’index, calcul des distances et classement Top-K |
| `relevance_feedback/` | Calcul des poids Type-1 et exécution d’une itération |
| `transformations/` | Registre, validation des paramètres et application des opérations d’image |
| `evaluation/` | Calcul des métriques et protocole expérimental |

### Pages frontend

| Page | Fonction |
|---|---|
| Auth | Inscription, connexion et récupération du mot de passe |
| Dashboard | Statistiques, état de l’index et activité récente |
| Gallery | Consultation et gestion de la collection |
| Categories | Organisation hiérarchique |
| Studio | Transformations, prévisualisation et historique |
| Features | Visualisation des descripteurs |
| Search | Sélection d’une requête et recherche initiale |
| Feedback | Jugement des résultats et nouvelle itération |
| Weights | Analyse des poids et des dispersions |
| Evaluation | Configuration et visualisation des expériences |

---

## 5. Technologies et dépendances

### Frontend

- React 18
- TypeScript
- Vite
- React Router
- Axios
- Tailwind CSS
- Recharts
- Lucide React

### Backend

- Python
- Flask et Flask-RESTful
- Flask-SQLAlchemy / SQLAlchemy
- Flask-Migrate
- Flask-JWT-Extended
- Flask-Limiter
- PostgreSQL via `psycopg2-binary`

### Traitement d’images et calcul scientifique

- NumPy
- SciPy
- OpenCV
- Pillow
- scikit-image
- scikit-learn
- pandas
- matplotlib

Les versions minimales et contraintes de dépendances backend sont définies dans `backend/requirements.txt`. Les versions frontend sont déclarées dans `frontend/package.json` et verrouillées dans `frontend/package-lock.json`.

---

## 6. Modèle de données

Le schéma relationnel comprend neuf entités principales.

| Entité | Rôle |
|---|---|
| `User` | Compte, identifiants, hash du mot de passe et informations de réinitialisation |
| `Image` | Métadonnées, chemin du fichier, propriétaire, origine, transformation et identifiant d’index |
| `Category` | Catégorie et lien éventuel vers une catégorie parente |
| `ImageCategory` | Association plusieurs-à-plusieurs entre images et catégories |
| `ImageDescriptor` | Type de descripteur, chemin du fichier de caractéristiques et configuration |
| `SearchSession` | Utilisateur, image requête, Top-K, itération courante et chemin du vecteur requête |
| `SearchResult` | Image retournée, rang, distance et itération |
| `RelevanceFeedback` | Jugement de pertinence d’une image pour une session et une itération |
| `FeatureWeight` | Poids d’une composante, index de caractéristique et dispersions associées |

### Relations principales

- Un utilisateur possède plusieurs images personnelles et plusieurs catégories.
- Les images du dataset partagé peuvent avoir `user_id = NULL`.
- Une catégorie peut avoir une catégorie parente.
- Une image peut appartenir à plusieurs catégories et inversement.
- Une image transformée référence son image source avec `parent_id`.
- Une image peut posséder plusieurs enregistrements de descripteurs.
- Une session appartient à un utilisateur et référence une image requête.
- Une session possède plusieurs résultats, jugements et poids, différenciés par itération.

Les contraintes d’unicité et les clés étrangères sont définies dans `database/schema.sql` et dans les modèles/migrations SQLAlchemy.

---

## 7. Pipeline d’extraction des caractéristiques

### 7.1 Prétraitement

L’image est :
1. lue depuis un chemin ou un tableau ;
2. convertie en RGB uint8, y compris pour les images en niveaux de gris, palette ou avec canal alpha ;
3. redimensionnée à **256 × 256 pixels** avec interpolation `INTER_AREA`.

### 7.2 Descripteurs et dimensions

Le vecteur final par défaut est construit par concaténation des six blocs suivants :

| Bloc | Paramètres par défaut | Dimension |
|---|---|---:|
| Histogramme RGB | 8 bins par canal × 3 canaux | 24 |
| Histogramme HSV | Histogramme conjoint H × S × V : 8 × 4 × 4 | 128 |
| Moments de couleur | Moyenne, écart-type et asymétrie cubique pour 3 canaux en RGB et 3 en HSV | 18 |
| Couleurs dominantes | K-Means, 5 couleurs, 3 composantes RGB normalisées + proportion par couleur | 20 |
| GLCM | 4 propriétés × 2 distances × 4 orientations | 32 |
| LBP | 8 points, rayon 1, histogramme uniforme de 10 bins | 10 |
| **Total** | **6 blocs** | **232** |

#### Histogramme RGB — 24 composantes

Un histogramme est calculé indépendamment pour chacun des trois canaux R, G et B. Chaque histogramme de canal est normalisé pour que sa somme soit égale à 1.

#### Histogramme HSV — 128 composantes

L’image est convertie de RGB vers HSV. Un histogramme conjoint est calculé sur les trois dimensions avec les bins configurés `(8, 4, 4)`, puis normalisé.

#### Moments de couleur — 18 composantes

Pour chaque canal des espaces RGB et HSV, le système calcule :
- la moyenne ;
- l’écart-type ;
- le moment d’ordre trois sous forme de racine cubique du moment centré.

Les valeurs sont ramenées à une échelle normalisée avant le calcul ; la teinte HSV est divisée par 179 et les autres canaux par 255.

#### Couleurs dominantes — 20 composantes

L’image est réduite à 64 × 64 pour cette opération. K-Means identifie cinq centres de couleur. Chaque couleur contribue par ses trois coordonnées RGB normalisées et sa proportion dans l’image : `5 × 4 = 20` valeurs.

Le paramètre `random_state` vaut 0 par défaut. Si le nombre de couleurs distinctes est inférieur à K, les centres manquants sont complétés afin de conserver une dimension fixe.

#### GLCM — 32 composantes

L’image est convertie en niveaux de gris puis quantifiée sur 16 niveaux. Les matrices de cooccurrence sont calculées pour les distances 1 et 2 et les angles 0°, 45°, 90° et 135°. Les matrices sont symétriques et normalisées.

Quatre propriétés sont extraites :
- contraste ;
- corrélation ;
- énergie ;
- homogénéité.

La dimension est `4 × 2 × 4 = 32`.

#### LBP — 10 composantes

Le descripteur Local Binary Patterns est calculé sur l’image en niveaux de gris avec 8 points et un rayon de 1. La méthode `uniform` est utilisée, puis un histogramme normalisé de 10 bins est construit (`points + 2`).

### 7.3 Concaténation

Les blocs sont concaténés dans cet ordre :

```text
F(I) = [
  H_RGB(24),
  H_HSV(128),
  Moments(18),
  CouleursDominantes(20),
  GLCM(32),
  LBP(10)
]
```

La dimension totale par défaut est donc :

```text
24 + 128 + 18 + 20 + 32 + 10 = 232
```

### 7.4 Normalisation Z-score par blocs

Le normaliseur est ajusté une seule fois sur les caractéristiques brutes du corpus lors de la construction de l’index.

Pour chaque composante `i` :

```text
z_i = (x_i - μ_i) / σ_i
```

Si un écart-type est inférieur à `1e-8`, il est remplacé par 1 pour éviter une division instable.

Ensuite, chaque bloc `b` est divisé par `sqrt(dim_b)` :

```text
z_i_final = z_i / sqrt(dim_b)
```

Cette seconde étape équilibre la contribution globale des familles de descripteurs malgré leurs dimensions différentes.

**Règle de cohérence :** une image requête qui n’appartient pas déjà à l’index doit être transformée avec le normaliseur sauvegardé lors de l’indexation. Il ne faut pas recalculer les moyennes et écarts-types sur la seule image requête.

Fichiers concernés :
- `feature_configuration.json`
- `normalization.npz`

---

## 8. Indexation hors ligne de GHIM-10K

L’indexation est une phase préparatoire exécutée avant les recherches.

### 8.1 Étapes

1. Découvrir récursivement les fichiers image.
2. Trier les chemins de façon naturelle.
3. Inspecter les fichiers : ouverture, vérification, dimensions, format, taille et empreinte MD5.
4. Identifier les fichiers corrompus.
5. Repérer les doublons au moyen de l’empreinte MD5.
6. Extraire les vecteurs bruts des images valides.
7. Ajuster le normaliseur sur la matrice brute.
8. Normaliser tous les vecteurs.
9. Sauvegarder les vecteurs, identifiants, métadonnées, labels, configuration, normaliseur et rapport.

L’extraction peut être parallélisée avec plusieurs processus (`--workers`).

### 8.2 Détection des catégories

La stratégie `auto` privilégie les sous-dossiers comme source des labels lorsque la structure le permet. Une stratégie numérique peut également être demandée explicitement. Elle suppose alors une organisation des noms de fichiers, par défaut 500 images par classe.

**Il faut toujours vérifier `label_source` dans le rapport d’indexation.** La stratégie numérique est une hypothèse de structure et ne doit pas être considérée comme une vérité sans vérification avec la documentation du dataset.

### 8.3 Fichiers produits

Le dossier de caractéristiques (`FEATURES_DIR`, `data/features` par défaut) contient :

| Fichier | Contenu |
|---|---|
| `image_features.npy` | Matrice normalisée `(N, D)` en float32 |
| `image_features_raw.npy` | Matrice brute `(N, D)` en float32 |
| `image_ids.npy` | Identifiants stables associés aux lignes de la matrice |
| `metadata.csv` | Chemins relatifs, noms, dimensions, formats, tailles, empreintes et labels |
| `category_labels.csv` | Identifiants et labels de catégories |
| `feature_configuration.json` | Paramètres des descripteurs et dimensions |
| `normalization.npz` | Moyennes, écarts-types, facteurs de mise à l’échelle et mode |
| `indexing_report.json` | Statistiques réelles de la construction de l’index |
| `corrupted.csv` | Fichiers qui n’ont pas pu être inspectés ou extraits |

### 8.4 Enregistrement du dataset dans PostgreSQL

La construction de l’index crée les fichiers numériques. La commande `flask import-dataset` enregistre ensuite les images et leurs catégories dans la base relationnelle. Les identifiants d’index relient les lignes de `image_ids.npy` aux enregistrements de la table `images`.

Le moteur de recherche exige cette correspondance : si les vecteurs existent mais que les images ne sont pas enregistrées dans la galerie, le service signale que le dataset doit être importé.

---

## 9. Recherche CBIR

### 9.1 Image requête

La recherche accepte :
- l’identifiant d’une image déjà visible dans la galerie ;
- un fichier envoyé dans le champ multipart `query`.

Si l’image est une image du dataset et que son `index_id` est présent dans l’index, le vecteur normalisé est directement récupéré.

Sinon :
1. les caractéristiques brutes de la requête sont extraites ;
2. le normaliseur existant de l’index est appliqué ;
3. le vecteur obtenu est comparé à la matrice indexée.

Le système tente également d’exclure de la liste la même image lorsqu’elle est déjà indexée ou lorsqu’une empreinte de contenu identique est trouvée.

### 9.2 Distance euclidienne pondérée

Pour un vecteur requête `q`, un vecteur image `x` et les poids `w_i`, la distance implémentée est :

```text
D(q, x) = sqrt( Σ_i w_i (q_i - x_i)² / Σ_i w_i )
```

Lorsque tous les poids valent 1, il s’agit de la distance euclidienne normalisée utilisée pour la recherche initiale.

Le moteur :
1. calcule les distances avec les vecteurs de l’index ;
2. exclut éventuellement l’image requête ;
3. sélectionne les plus petites distances ;
4. trie les résultats par distance croissante ;
5. utilise l’identifiant de l’image comme critère secondaire en cas d’égalité, pour un classement déterministe.

Le paramètre `top_k` est compris entre 1 et 200 dans la route de recherche.

---

## 10. Retour de pertinence — Re-weighting Type-1

### 10.1 Principe

Après l’affichage du classement initial, l’utilisateur peut attribuer à chaque résultat l’un des jugements suivants :
- `relevant` : image pertinente ;
- `non_relevant` : image non pertinente ;
- `unmarked` : image non évaluée.

La méthode Type-1 exploite l’ensemble des résultats récupérés à l’itération `k`, noté `D_k`, et le sous-ensemble explicitement pertinent, noté `R_k`.

### 10.2 Équation de mise à jour

Pour chaque composante de caractéristique `i` :

```text
w_i^(k+1) = (ε + σ_Nr,i^k) / (ε + σ_rel,i^k)
```

avec :
- `σ_Nr,i^k` : écart-type de la composante `i` sur l’ensemble récupéré `D_k` ;
- `σ_rel,i^k` : écart-type de la composante `i` sur les images explicitement pertinentes `R_k` ;
- `ε = 0.0001` : constante de stabilisation.

Le système calcule un poids par composante du vecteur, et non un seul poids par famille. Avec la configuration par défaut, il existe donc 232 poids.

### 10.3 Déroulement d’une itération

1. Charger les résultats de l’itération courante.
2. Valider les jugements transmis par le frontend.
3. Enregistrer les jugements dans `relevance_feedback`.
4. Construire `D_k` à partir des vecteurs des résultats affichés.
5. Construire `R_k` à partir des images explicitement marquées pertinentes.
6. Calculer les écarts-types `σ_Nr` et `σ_rel`.
7. Calculer les nouveaux poids Type-1.
8. Mettre à jour le vecteur requête par la moyenne des vecteurs pertinents.
9. Recalculer les distances sur l’index et générer le nouveau Top-K.
10. Enregistrer les résultats et les poids de la nouvelle itération.
11. Renvoyer le classement au frontend.

### 10.4 Politiques d’implémentation effectives

Les choix suivants sont explicites dans le code :

| Paramètre | Valeur | Conséquence |
|---|---|---|
| `epsilon` | `0.0001` | Stabilise le rapport des dispersions |
| `min_relevant` | `1` | Au moins une image explicitement pertinente est nécessaire |
| `include_query_as_relevant` | `False` | L’image requête originale n’est pas ajoutée artificiellement à `R_k` |
| `accumulate_relevant` | `False` | Seuls les jugements pertinents de l’itération courante sont utilisés |
| `query_mode` | `relevant_mean` | Le nouveau vecteur requête est la moyenne des vecteurs pertinents |
| `ddof` | `0` | Écart-type de population |

### 10.5 Cas sans image pertinente

Si aucune image n’est explicitement marquée pertinente, le système :
- conserve les poids précédents ;
- ne fabrique pas d’échantillon pertinent ;
- ne crée pas un nouveau classement ;
- renvoie un avertissement et les résultats de l’itération courante.

Les jugements négatifs sont enregistrés, mais **ils ne participent pas directement à la formule Type-1** implémentée ici. La formule utilise la dispersion de l’ensemble récupéré et celle du sous-ensemble pertinent.

### 10.6 Visualisation des poids

La page **Weights** permet de consulter :
- les poids des composantes ;
- les écarts-types de l’ensemble récupéré et de l’ensemble pertinent ;
- les poids moyens par famille de descripteurs ;
- l’évolution de l’importance relative des familles entre itérations.

L’importance relative d’une famille est calculée comme la moyenne de ses poids divisée par la moyenne globale des poids. Cette vue par famille est une agrégation d’affichage ; le calcul Type-1 reste effectué composante par composante.

---

## 11. Évaluation expérimentale

### 11.1 Objectif

Le module expérimental compare la qualité du classement initial à celle des classements produits après les itérations de retour de pertinence.

### 11.2 Feedback simulé

Le protocole d’évaluation utilise les labels de catégories du dataset pour simuler les jugements :
- une image retournée est considérée pertinente si son label est identique à celui de l’image requête ;
- seuls les résultats présents dans le Top-K affiché sont utilisés pour simuler les jugements de feedback ;
- les labels ne sont pas utilisés par le moteur de recherche pour calculer les distances.

**Cette évaluation est une simulation fondée sur les catégories de référence. Elle ne doit pas être présentée comme un retour de pertinence humain réel.**

### 11.3 Sélection des requêtes

Le protocole sélectionne un nombre configurable de requêtes par catégorie, de manière aléatoire et équilibrée, avec une graine (`seed`) reproductible.

Paramètres exposés dans l’interface :
- `top_k` : taille du classement présenté pour le feedback ;
- `queries_per_category` : nombre de requêtes échantillonnées par catégorie ;
- `iterations` : nombre maximal d’itérations ;
- `seed` : graine aléatoire.

La route d’évaluation accepte actuellement `top_k` entre 1 et 200, `queries_per_category` entre 1 et 50 et `iterations` entre 1 et 10.

### 11.4 Métriques implémentées

- **Precision@K** : proportion d’images pertinentes parmi les K premiers résultats.
- **Recall@K** : proportion des images pertinentes du corpus retrouvées dans les K premiers résultats.
- **F1-score** : moyenne harmonique de la précision et du rappel.
- **Average Precision (AP)** : moyenne des précisions aux rangs où une image pertinente apparaît.
- **MAP** : moyenne des AP sur les requêtes.
- **Temps d’exécution** : temps de recherche et temps de mise à jour des poids et du vecteur requête.

Dans l’implémentation, l’AP est calculée sur le classement complet du corpus (en excluant l’image requête), tandis que Precision@K et Recall@K utilisent les K premiers résultats.

### 11.5 Fichiers de résultats

Chaque exécution crée un répertoire `run_YYYYMMDD_HHMMSS` dans `experiments/results/`, avec notamment :
- `per_query.csv` ;
- `summary_by_iteration.csv` ;
- `by_category.csv` ;
- `weight_families.csv` ;
- `weights.npz` ;
- `feedback_log.json` ;
- `params.json` ;
- `summary.json`.

Les résultats expérimentaux doivent être produits par une exécution réelle. Aucune performance chiffrée n’est présumée par ce README.

---

## 12. API REST

Toutes les routes applicatives sont préfixées par `/api`. Les routes protégées nécessitent un JWT dans l’en-tête :

```http
Authorization: Bearer <access_token>
```

### 12.1 Authentification

| Méthode | Endpoint | Rôle |
|---|---|---|
| POST | `/api/auth/register` | Créer un compte |
| POST | `/api/auth/login` | Se connecter et obtenir un JWT |
| GET | `/api/auth/me` | Lire le compte connecté |
| POST | `/api/auth/forgot-password` | Demander un lien de réinitialisation |
| POST | `/api/auth/reset-password` | Définir un nouveau mot de passe |

### 12.2 Images et transformations

| Méthode | Endpoint | Rôle |
|---|---|---|
| GET | `/api/images` | Lister, paginer et filtrer les images |
| POST | `/api/images/upload` | Importer plusieurs images |
| GET | `/api/images/{id}` | Lire les métadonnées d’une image |
| DELETE | `/api/images/{id}` | Supprimer une image personnelle |
| GET | `/api/images/{id}/file` | Afficher le fichier ou sa miniature (`?thumb=...`) |
| GET | `/api/images/{id}/download` | Télécharger une image |
| DELETE | `/api/images/bulk` | Supprimer plusieurs images personnelles |
| POST | `/api/images/bulk/download` | Télécharger plusieurs images dans un ZIP |
| PUT | `/api/images/{id}/categories` | Remplacer les catégories d’une image personnelle |
| POST | `/api/images/{id}/transform` | Prévisualiser ou enregistrer une transformation |
| GET | `/api/images/{id}/processing-history` | Consulter la lignée et les images dérivées |
| GET | `/api/transformations` | Lire le registre des opérations disponibles |

### 12.3 Catégories et descripteurs

| Méthode | Endpoint | Rôle |
|---|---|---|
| GET | `/api/categories` | Lister les catégories accessibles |
| POST | `/api/categories` | Créer une catégorie personnelle |
| PATCH | `/api/categories/{id}` | Renommer ou déplacer une catégorie personnelle |
| DELETE | `/api/categories/{id}` | Supprimer une branche de catégories |
| POST | `/api/descriptors/extract` | Extraire les caractéristiques d’un lot d’images (maximum 100) |
| GET | `/api/images/{id}/descriptors` | Consulter les descripteurs d’une image |

### 12.4 Recherche et évaluation

| Méthode | Endpoint | Rôle |
|---|---|---|
| POST | `/api/search/simple` | Créer une session de recherche initiale |
| POST | `/api/search/feedback` | Envoyer les jugements et déclencher Type-1 |
| GET | `/api/search/{session_id}/results` | Consulter les résultats d’une session |
| GET | `/api/search/{session_id}/weights` | Consulter les poids et dispersions |
| GET | `/api/search/{session_id}/iterations` | Consulter l’historique des jugements et itérations |
| POST | `/api/evaluation/run` | Lancer une expérience |
| GET | `/api/evaluation/results` | Lister ou lire les expériences enregistrées |
| GET | `/api/dashboard` | Charger les indicateurs du tableau de bord |
| GET | `/api/health` | Vérifier que l’API répond |

Les paramètres et formats détaillés sont définis dans les classes de ressources sous `backend/app/routes/`.

---

## 13. Installation et exécution locale

Les étapes ci-dessous décrivent un lancement local séparant le backend Flask, le frontend Vite, PostgreSQL et les fichiers de données. Le dataset GHIM-10K n’est pas inclus dans le dépôt.

### 13.1 Prérequis

- Python compatible avec les dépendances de `backend/requirements.txt`.
- Node.js et npm.
- PostgreSQL démarré localement.
- Dataset GHIM-10K téléchargé et extrait dans un dossier accessible.
- Git (facultatif, pour cloner le dépôt).

### 13.2 Préparer la configuration

À la racine du projet :

```bash
cp .env.example .env
```

Sous Windows PowerShell :

```powershell
Copy-Item .env.example .env
```

Modifier `.env` avec les paramètres de l’environnement local. Exemple de configuration PostgreSQL :

```dotenv
SECRET_KEY=replace-with-a-long-random-secret
JWT_SECRET_KEY=replace-with-another-long-random-secret
DATABASE_URL=postgresql+psycopg2://postgres:YOUR_PASSWORD@localhost:5432/cbir
DATA_DIR=./data
DATASET_ROOT=./data/dataset
FEATURES_DIR=./data/features
EVALUATION_DIR=./experiments/results
MAX_UPLOAD_MB=10
FRONTEND_URL=http://localhost:5173
```

Créer au préalable la base `cbir` dans PostgreSQL, ou adapter le nom et l’utilisateur de la chaîne `DATABASE_URL`.

> Ne partagez jamais un fichier `.env` contenant des mots de passe, clés secrètes ou identifiants SMTP. Le dépôt reçu contient des fichiers `.env` réels : vérifiez leur contenu localement, ne les publiez pas et remplacez toute clé ou tout mot de passe qui aurait été exposé.

### 13.3 Installer le backend

Depuis la racine :

```bash
cd backend
python -m venv .venv
```

Activation sous Windows PowerShell :

```powershell
.\.venv\Scripts\Activate.ps1
```

Activation sous Linux/macOS :

```bash
source .venv/bin/activate
```

Installer les dépendances :

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 13.4 Initialiser PostgreSQL

Depuis le dossier `backend`, avec l’environnement virtuel activé :

```bash
flask --app run.py db upgrade
```

Cette commande applique les migrations Alembic/Flask-Migrate présentes dans `backend/migrations/`.

Pour un environnement local de développement sans historique de migration existant, la commande Flask `init-db` est également enregistrée :

```bash
flask --app run.py init-db
```

Utiliser une seule stratégie d’initialisation adaptée à l’état de la base ; ne pas exécuter aveuglément les deux sur une base déjà initialisée.

### 13.5 Inspecter le dataset

Placer le dataset, par exemple, dans `data/dataset/`, puis exécuter depuis `backend/` :

```bash
python scripts/inspect_dataset.py --dataset ../data/dataset
```

Vérifier :
- le nombre de fichiers détectés ;
- les fichiers corrompus ;
- les formats et dimensions ;
- les doublons ;
- le nombre de catégories ;
- la source des labels (`label_source`).

Si la structure du dataset ne permet pas de déduire correctement les catégories, vérifier sa documentation avant d’utiliser une autre stratégie.

### 13.6 Construire l’index

Depuis `backend/` :

```bash
python scripts/build_index.py --dataset ../data/dataset
```

Pour contrôler la charge CPU ou limiter une première exécution :

```bash
python scripts/build_index.py --dataset ../data/dataset --workers 2 --limit 100
```

**Attention :** `--limit` construit un index partiel. Il est utile pour un test technique, mais ne doit pas être utilisé pour annoncer des résultats expérimentaux sur le dataset complet.

Les fichiers sont générés dans `FEATURES_DIR` (par défaut `data/features/`).

### 13.7 Importer les images indexées dans PostgreSQL

Toujours depuis `backend/` :

```bash
flask --app run.py import-dataset --features-dir ../data/features --dataset-root ../data/dataset
```

Cette étape :
- lit `metadata.csv` ;
- crée les catégories détectées ;
- enregistre les images du dataset ;
- relie chaque enregistrement à son `index_id` ;
- crée les associations image-catégorie.

Sans cette étape, les vecteurs peuvent être présents dans l’index, mais le backend ne pourra pas résoudre les identifiants de résultats vers les images de la galerie.

### 13.8 Démarrer l’API Flask

Depuis `backend/` :

```bash
python run.py
```

L’API écoute par défaut sur :

```text
http://localhost:5000
```

Vérifier :

```text
http://localhost:5000/api/health
```

Réponse attendue :

```json
{"status": "ok"}
```

Pour activer le mode debug dans un environnement de développement uniquement :

PowerShell :
```powershell
$env:FLASK_DEBUG="1"
python run.py
```

### 13.9 Installer et démarrer le frontend

Dans un second terminal, depuis la racine :

```bash
cd frontend
npm install
```

Créer `frontend/.env` à partir de `frontend/.env.example` si nécessaire :

```dotenv
VITE_API_URL=http://localhost:5000
```

Démarrer Vite :

```bash
npm run dev
```

Ouvrir :

```text
http://localhost:5173
```

Le serveur Vite transmet les requêtes `/api` vers le backend configuré par `VITE_API_URL`.

### 13.10 Construire le frontend

```bash
cd frontend
npm run build
```

Le script exécute d’abord la vérification TypeScript (`tsc --noEmit`), puis la construction Vite.

---

## 14. Parcours d’utilisation

1. Démarrer PostgreSQL.
2. Démarrer l’API Flask.
3. Démarrer le frontend Vite.
4. Créer un compte ou se connecter.
5. Consulter le tableau de bord.
6. Importer des images personnelles ou consulter le dataset déjà indexé.
7. Organiser les images dans des catégories.
8. Ouvrir le Studio pour prévisualiser et enregistrer des transformations.
9. Consulter les descripteurs visuels d’une image.
10. Ouvrir la page Search et sélectionner ou téléverser une image requête.
11. Examiner les images du classement Top-K.
12. Marquer les résultats pertinents ou non pertinents.
13. Envoyer le feedback et consulter le nouveau classement.
14. Ouvrir Weights pour examiner les poids et dispersions.
15. Lancer une expérience dans Evaluation si l’index possède des labels valides.

---

## 15. Sécurité et gestion des données

- Les mots de passe sont stockés sous forme de hash.
- Les routes privées utilisent JWT.
- Les routes de gestion vérifient la propriété des images et catégories.
- Les images du dataset partagé sont en lecture seule.
- Les erreurs de lecture d’une image qui ne peut pas être consultée sont volontairement présentées comme une ressource introuvable afin de ne pas révéler les identifiants d’autres utilisateurs.
- Les opérations de transformation sauvegardées créent une image dérivée plutôt que d’écraser l’original.
- Les fichiers images et les matrices NumPy sont conservés dans le stockage local ; leur sauvegarde doit donc être gérée séparément de la base PostgreSQL.
- Les paramètres SMTP sont nécessaires pour l’envoi réel des liens de réinitialisation du mot de passe.
- Les secrets de `.env` ne doivent pas être ajoutés à un dépôt public.

Le frontend ajoute le JWT aux requêtes Axios dans l’en-tête `Authorization`. Pour afficher les fichiers dans une balise image, l’API accepte aussi le token en paramètre de requête `?token=` ; ce mécanisme doit être pris en compte lors du déploiement et de la journalisation des URLs.

---

## 16. Dépannage

### L’API indique que l’index n’est pas disponible

Vérifier :
- que `FEATURES_DIR` pointe vers le dossier contenant les fichiers d’index ;
- que `image_features.npy`, `image_ids.npy`, `metadata.csv`, `feature_configuration.json` et `normalization.npz` existent ;
- que la construction de l’index s’est terminée sans erreur.

### Les résultats de recherche ne peuvent pas être reliés aux images

Exécuter la commande `flask import-dataset` après la construction de l’index. Les lignes de `image_ids.npy` doivent être enregistrées dans PostgreSQL avec leurs `index_id`.

### L’évaluation refuse de démarrer

L’index doit contenir des labels de catégories. Vérifier `category_labels.csv`, `label_source` dans `indexing_report.json` et la structure réelle du dataset. L’évaluation ne peut pas être menée si aucun label n’est disponible.

### Le feedback ne produit pas de nouveau classement

Vérifier qu’au moins une image des résultats de l’itération courante est explicitement marquée `relevant`. Les images pertinentes doivent appartenir au Top-K de cette itération. En l’absence de résultat pertinent, les poids et le classement courant sont conservés.

### Le frontend ne joint pas l’API

Vérifier :
- que Flask écoute sur le port 5000 ;
- que Vite utilise `VITE_API_URL=http://localhost:5000` ;
- que le proxy `/api` est actif ;
- que le terminal backend ne signale pas d’erreur de connexion à PostgreSQL.

### La réinitialisation du mot de passe n’envoie aucun e-mail

Configurer les variables SMTP dans le fichier `.env` : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` et `SMTP_FROM`. Utiliser un mot de passe d’application si le fournisseur de messagerie l’exige.

---

## 17. État du dépôt et points de vigilance

Cette section distingue ce qui est directement présent dans les fichiers du dépôt des éléments qui doivent encore être vérifiés ou produits dans l’environnement d’exécution.

### 17.1 Éléments présents dans le code

- Application React/TypeScript et API Flask.
- Modèles SQLAlchemy et migrations.
- Gestion des comptes et des images.
- Catégories hiérarchiques et association multiple des images.
- Transformations d’images avec prévisualisation et création d’images dérivées.
- Six blocs de descripteurs et vecteur de 232 dimensions par défaut.
- Construction et chargement d’un index NumPy.
- Recherche Top-K par distance euclidienne pondérée.
- Retour de pertinence Re-weighting Type-1.
- Pages de visualisation des poids et d’évaluation.
- Protocole d’évaluation utilisant des jugements simulés à partir des catégories.

### 17.2 Éléments qui ne sont pas fournis dans l’archive

- Le dataset GHIM-10K lui-même.
- Un index complet prêt à l’emploi dans `data/features/`.
- Des résultats expérimentaux réels dans `experiments/results/`.
- Une suite de tests automatisés visible dans l’archive inspectée.
- Un fichier README préexistant.

Les statistiques du dataset, les temps d’indexation et les métriques de recherche doivent donc être produits sur la machine d’exécution. Il ne faut pas inventer ces valeurs.

### 17.3 Observations techniques à traiter avant une livraison finale

1. **Fichiers `.env` dans l’archive :** l’archive contient un `.env` à la racine ainsi qu’un `frontend/.env`. Contrôler leur contenu, retirer les secrets du dépôt et régénérer les clés ou mots de passe éventuellement exposés.
2. **Détection des doublons :** le constructeur calcule une empreinte MD5 et renseigne `duplicate_of` dans les métadonnées. Le code inspecté conserve néanmoins les lignes dupliquées dans le jeu de vecteurs ; il s’agit d’une détection/traçabilité, pas d’une déduplication automatique.
3. **Évaluation simulée :** les résultats de cette évaluation mesurent un protocole de feedback simulé à partir des labels de catégories. Ils ne représentent pas des jugements humains.
4. **Dépendance au dataset et à l’index :** la recherche et l’évaluation nécessitent un index construit et cohérent avec les images enregistrées dans PostgreSQL.
5. **Script de dataset de démonstration :** `backend/scripts/seed_demo_dataset.py` importe `tests.synthetic`, mais le dossier `tests/` n’apparaît pas dans l’archive inspectée. Ce script de démonstration ne peut donc pas être considéré comme exécutable depuis cette archive sans ajouter le module manquant.
6. **Configuration de base :** le code de configuration prévoit SQLite comme solution de repli si `DATABASE_URL` n’est pas définie. Pour l’environnement cible PostgreSQL, renseigner explicitement `DATABASE_URL` et vérifier la connexion avant les migrations.
7. **Versions Python :** `requirements.txt` déclare les dépendances mais ne fixe pas une version Python unique. Utiliser une version compatible avec les bibliothèques installées et valider l’installation sur l’environnement de livraison.

---
