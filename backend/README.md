# Backend

L'API de Chaze commandes, avec Hono. Il faut Node 22.18 ou plus récent.

Depuis la racine du projet :

```bash
npm install        # la première fois
npm run dev        # lance l'API sur http://localhost:3000, et le site
npm run migrer     # crée ou met à jour la base de développement, dans donnees/
npm run verifier   # lint, types, tests et construction, comme sur GitHub
```

| Fichier | Rôle |
|---|---|
| `src/app.ts` | assemble les routes et la gestion des erreurs |
| `src/serveur.ts` | lance l'application dans Node, pour le développement |
| `src/erreurs.ts` | le format commun des erreurs |
| `src/routes/` | un fichier par groupe de routes |
| `src/base/` | les migrations de la base |
| `migrations/` | les fichiers SQL, numérotés |
| `tests/` | les tests, avec Vitest |

Pour repartir d'une base de développement vide, supprimer le dossier `donnees/` puis relancer `npm run migrer`.

## Routes

| Route | Réponse |
|---|---|
| `GET /api/sante` | `{ "statut": "ok" }` si l'API fonctionne |

Une erreur a toujours la forme `{ "code": "...", "message": "..." }`.
