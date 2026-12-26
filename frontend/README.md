# Frontend

Le site de Chaze commandes, avec React et Vite. Il faut Node 22.18 ou plus récent.

Depuis la racine du projet :

```bash
npm install        # la première fois
npm run dev        # lance l'API et le site : http://localhost:5173
npm run verifier   # lint, types, tests et construction, comme sur GitHub
```

En développement, Vite renvoie les appels à `/api` vers l'API, sur le port 3000. Le site et l'API ont donc la même adresse, comme en ligne.

Le site a trois pages : la commande d'un client, à `/commande/<jeton>` (D13), l'espace de gestion, à `/gestion` (D15), et la vente, à toute autre adresse. Vite sert `index.html` pour toutes ces adresses. En ligne, le serveur devra faire de même.

| Fichier | Rôle |
|---|---|
| `index.html` | la page qui charge le site |
| `src/main.tsx` | démarre React, avec la page qui correspond à l'adresse |
| `src/adresse.ts` | lit le jeton d'une adresse `/commande/<jeton>`, et reconnaît `/gestion` |
| `src/PageVente.tsx` | la page de la vente et ses états : chargement, vente, aucune vente, erreur |
| `src/PageCommande.tsx` | la page du lien d'une commande : chargement, commande, lien inconnu, erreur |
| `src/Cadre.tsx`, `src/Recu.tsx` | le cadre commun aux pages, et le reçu d'une commande |
| `src/LienCommande.tsx` | le lien à garder, donné à la confirmation, et le bouton pour le copier |
| `src/Annulation.tsx` | sur la page du lien, le bouton pour annuler, sa confirmation et les refus |
| `src/PageGestion.tsx` | la page de Chaze : chargement, connexion, espace, erreur |
| `src/Connexion.tsx` | le formulaire du mot de passe de la gestion |
| `src/Ventes.tsx` | dans l'espace de gestion, la liste des ventes, et les boutons pour ouvrir, fermer et supprimer |
| `src/Commandes.tsx` | dans l'espace de gestion, les parts à préparer et les commandes d'une vente par trajet, relues au retour sur la page, pour les marquer remises ou les annuler |
| `src/Confirmation.tsx` | dans l'espace de gestion, la question avant un geste qui ne se défait pas d'un appui |
| `src/NouvelleVente.tsx` | dans l'espace de gestion, le formulaire pour préparer une vente |
| `src/saisie-vente.ts` | la saisie d'une nouvelle vente, reprise de la dernière, et la demande envoyée au serveur |
| `src/api.ts` | les appels à l'API |
| `src/chaze.ts` | le numéro public de Chaze, donné quand les commandes sont fermées |
| `src/format.ts` | les prix, les dates en heure de Tahiti, les parts et la livraison, en toutes lettres |
| `src/vente.ts` | la forme d'une vente renvoyée par l'API, pour un client et pour la gestion |
| `src/styles.css` | le style de la maquette : une police, fond sombre, téléphone d'abord |
| `src/assets/` | la police et les photos, servies par le site |
| `tests/` | les tests, avec Vitest et Testing Library |

## Police et photos

- Police : [Newsreader](https://github.com/productiontype/Newsreader), de Production Type, sous licence SIL Open Font License 1.1 (texte dans `src/assets/OFL-Newsreader.txt`). Elle est servie par le site, sans appel à Google.
- Marmite qui fume : photo [Unsplash](https://unsplash.com/photos/1601260483544-72824cd8634d), licence Unsplash, assombrie et réchauffée.
- Sauce versée sur le porc : photo d'Amanda Lim sur [Unsplash](https://unsplash.com/photos/1623130083409-d868ca7fa2f5), licence Unsplash, recadrée.

Ce sont des photos d'illustration : elles seront remplacées par de vraies photos des plats de Chaze.
