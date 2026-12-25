# Backend

L'API de Chaze commandes, avec Hono. Il faut Node 22.18 ou plus récent.

Depuis la racine du projet :

```bash
npm install        # la première fois
npm run dev        # lance l'API sur http://localhost:3000, et le site
npm run migrer     # met à jour la base de développement sans lancer l'API
npm run exemple    # ouvre une vente d'exemple dans la base de développement
npm run mot-de-passe  # tire un mot de passe pour l'espace de gestion
npm run verifier   # lint, types, tests et construction, comme sur GitHub
```

| Fichier | Rôle |
|---|---|
| `src/app.ts` | assemble les routes et la gestion des erreurs |
| `src/serveur.ts` | lance l'application dans Node, pour le développement |
| `src/configuration.ts` | lit et vérifie `GESTION_EMPREINTE` |
| `src/lancer-mot-de-passe.ts` | tire un mot de passe pour la gestion et affiche son empreinte |
| `src/erreurs.ts` | le format commun des erreurs |
| `src/routes/` | un fichier par groupe de routes |
| `src/services/` | les règles de gestion |
| `src/depots/` | les requêtes SQL |
| `src/base/` | la base de développement et les migrations |
| `migrations/` | les fichiers SQL, numérotés |
| `tests/` | les tests, avec Vitest |

L'API met la base de développement à jour à son démarrage. Cette base, dans `donnees/`, n'accepte qu'un programme à la fois. Un verrou le garantit : `npm run migrer` et `npm run exemple` refusent de s'exécuter tant que l'API tourne. Arrêter l'API avant de les lancer.

`npm run exemple` ouvre une vente fictive (« Porc au caramel », 20 parts, avec ou sans riz, livraison à 100 F offerte dès 3 parts). Ses commandes ferment dans 7 jours à 20 h, heure de Tahiti. La relancer ferme la vente ouverte et en ouvre une nouvelle.

`npm run mot-de-passe` affiche une seule fois un nouveau mot de passe, et la ligne `GESTION_EMPREINTE` à mettre dans `backend/.env`. Ce fichier reste sur l'ordinateur : git l'ignore. L'API le lit à son démarrage. Sans cette ligne, la gestion refuse toute connexion, et le site des clients marche normalement. Changer cette ligne déconnecte tous les appareils. Ne jamais remettre une ancienne ligne : en tirer une nouvelle (D15).

Pour repartir d'une base de développement vide, arrêter l'API, supprimer le dossier `donnees/`, puis relancer `npm run dev`.

Les tests de `simultane.test.ts` demandent un PostgreSQL complet, dont l'adresse est dans `TEST_DATABASE_URL`. Ils vident cette base. Sans adresse, ils sont ignorés, sauf sur GitHub, qui lance sa propre base.

## Routes

| Route | Réponse |
|---|---|
| `GET /api/sante` | `{ "statut": "ok" }` si l'API fonctionne |
| `GET /api/vente` | la vente ouverte, ou un 404 `AUCUNE_VENTE` |
| `POST /api/commandes` | 201 avec le jeton du lien, les lignes, les frais de livraison et le total, ou un refus |
| `GET /api/commandes/:jeton` | la commande de ce lien, sans les données du client, ou un 404 `COMMANDE_INCONNUE` |
| `POST /api/commandes/:jeton/annulation` | la commande annulée, comme la route précédente, ses parts rendues ; la même réponse si elle l'était déjà ; sinon un 404 ou un refus |
| `POST /api/gestion/connexion` | `{ "connecte": true }` et le cookie de la session, avec `{ "motDePasse": "..." }` ; sinon un refus |
| `GET /api/gestion/session` | `{ "connecte": true }` si la session est valable |
| `POST /api/gestion/deconnexion` | `{ "connecte": false }`, session fermée et cookie effacé |
| `GET /api/gestion/ventes` | toutes les ventes, la plus récente en premier |
| `POST /api/gestion/ventes` | 201 avec `{ "id": 1 }`, une vente préparée que les clients ne voient pas encore, la même pour une `cleEnvoi` déjà reçue ; sinon un refus |
| `POST /api/gestion/ventes/:id/ouverture` | la liste à jour, cette vente ouverte aux clients ; sinon un refus |
| `POST /api/gestion/ventes/:id/fermeture` | la liste à jour, cette vente retirée du site, ses commandes gardées ; sinon un refus |
| `GET /api/gestion/ventes/:id/commandes` | les commandes de cette vente, dans l'ordre d'arrivée, avec les données des clients ; sinon un 404 |
| `POST /api/gestion/commandes/:id/remise` | les commandes de la vente à jour, celle-ci remise au client ; sinon un refus |
| `POST /api/gestion/commandes/:id/attente` | les commandes de la vente à jour, celle-ci de nouveau à remettre ; sinon un refus |
| `POST /api/gestion/commandes/:id/annulation` | les commandes de la vente à jour, celle-ci annulée et ses parts rendues ; sinon un refus |
| `DELETE /api/gestion/ventes/:id` | la liste à jour, sans cette vente préparée ; sinon un refus |

Toute adresse sous `/api/gestion/`, sauf la connexion, demande une session, même si elle n'existe pas (R14). Le cookie est `Secure` : il marche en HTTPS, et en HTTP seulement sur `localhost`.

Exemple de réponse de `GET /api/vente` :

```json
{
  "plat": "Porc au caramel",
  "dateVente": "2027-01-08",
  "dateLimite": "2027-01-07T06:00:00.000Z",
  "partsRestantes": 12,
  "formules": [{ "id": 1, "nom": "avec riz", "prixXpf": 1000 }],
  "livraison": { "fraisXpf": 100, "offerteDes": 3 },
  "commandesOuvertes": true
}
```

`dateLimite` est en heure universelle : ici, le mercredi 6 à 20 h 00 à Tahiti. `commandesOuvertes` passe à `false` à cette heure, ou quand il ne reste plus de part (R04).

Une livraison coûte `fraisXpf`, et elle est offerte dès `offerteDes` parts. Si `offerteDes` vaut `null`, elle n'est jamais offerte. Un retrait est toujours gratuit (R11).

Exemple de demande pour `POST /api/commandes` :

```json
{
  "cleEnvoi": "3f0c2a9e-5b1d-4c7a-9e42-8d6f1b2a7c30",
  "nomClient": "Client Exemple",
  "telephone": "87000000",
  "remise": "fare",
  "lieuDepose": "Devant le magasin",
  "lignes": [{ "formuleId": 1, "quantite": 2 }]
}
```

Réponse : 2 parts livrées, la livraison n'est pas encore offerte. Le jeton sert au lien que le client garde pour revoir sa commande (D13).

```json
{
  "jeton": "9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a",
  "lignes": [{ "formuleId": 1, "quantite": 2, "prixUnitaireXpf": 1000 }],
  "fraisLivraisonXpf": 100,
  "totalXpf": 2100
}
```

| Refus | Statut | Codes |
|---|---|---|
| demande à corriger | 400 | `DEMANDE_INVALIDE`, `LIEU_MANQUANT`, `COMMANDE_VIDE`, `QUANTITE_INVALIDE`, `FORMULE_INCONNUE`, `FORMULE_EN_DOUBLE` |
| aucune vente ouverte | 404 | `AUCUNE_VENTE` |
| limite passée ou vente remplacée par une autre, ou pas assez de parts | 409 | `COMMANDES_FERMEES`, `PARTS_INSUFFISANTES` |
| annulation après la limite ou la fermeture, ou commande déjà prête ou remise | 409 | `ANNULATION_FERMEE`, `ANNULATION_IMPOSSIBLE` |
| vente ou commande inconnue de la gestion | 404 | `VENTE_INCONNUE`, `COMMANDE_INCONNUE` |
| commande annulée, à remettre ou à remettre en attente | 409 | `COMMANDE_ANNULEE` |
| vente à ouvrir, fermer ou supprimer au mauvais moment | 409 | `DATE_LIMITE_PASSEE`, `VENTE_DEJA_OUVERTE`, `VENTE_PAS_OUVERTE`, `SUPPRESSION_IMPOSSIBLE` |
| gestion sans mot de passe configuré | 403 | `GESTION_FERMEE` |
| mauvais mot de passe, ou session absente, expirée ou fermée | 401 | `MOT_DE_PASSE_INCORRECT`, `CONNEXION_REQUISE` |

Exemple de réponse de `GET /api/commandes/9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a`. Elle ne contient ni le nom, ni le téléphone, ni l'endroit de dépose (R14), et garde les prix et les frais de la commande (R18). `etat` vaut `enregistree`, `prete`, `remise` ou `annulee`. `annulable` dit si le client peut encore annuler, à l'heure du serveur (R19).

```json
{
  "jeton": "9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a",
  "etat": "enregistree",
  "remise": "fare",
  "lignes": [{ "formuleId": 1, "nom": "avec riz", "quantite": 2, "prixUnitaireXpf": 1000 }],
  "fraisLivraisonXpf": 100,
  "totalXpf": 2100,
  "annulable": true,
  "vente": { "plat": "Porc au caramel", "dateVente": "2027-01-08", "dateLimite": "2027-01-07T06:00:00.000Z" }
}
```

Exemple de demande pour `POST /api/gestion/ventes` :

```json
{
  "cleEnvoi": "3f0c2a9e-5b1d-4c7a-9e42-8d6f1b2a7c30",
  "plat": "Porc au caramel",
  "dateVente": "2027-01-08",
  "dateLimite": "2027-01-06T20:00:00-10:00",
  "parts": 20,
  "livraison": { "fraisXpf": 100, "offerteDes": 3 },
  "formules": [{ "nom": "avec riz", "prixXpf": 1000 }]
}
```

`dateLimite` porte son décalage avec l'heure universelle : `-10:00` pour Tahiti.

Dans la liste, une vente a aussi `id`, `etat` (`preparee`, `ouverte` ou `fermee`), `partsTotal`, `partsRestantes` et `limitePassee`, à l'heure du serveur (R04). Ouvrir ou fermer deux fois donne la même réponse.

Exemple de commande dans `GET /api/gestion/ventes/1/commandes`. Elle garde ses prix et ses frais d'origine (R18). `nomClient`, `telephone` et `lieuDepose` valent `null` une fois effacés (R15). Le lien du client n'y est pas.

```json
{
  "id": 1,
  "etat": "enregistree",
  "nomClient": "Client Exemple",
  "telephone": "87000000",
  "remise": "fare",
  "lieuDepose": "Devant le magasin",
  "lignes": [{ "formuleId": 1, "nom": "avec riz", "quantite": 2, "prixUnitaireXpf": 1000 }],
  "fraisLivraisonXpf": 100,
  "totalXpf": 2100
}
```

Marquer une commande deux fois donne la même réponse.

Une erreur a toujours la forme `{ "code": "...", "message": "..." }`. Pour une vente à corriger, elle a aussi `champs`, avec le message de chaque champ : `{ "plat": "Indiquez le plat.", "formules.0.prixXpf": "..." }`.
