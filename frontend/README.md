# Frontend

Le site de Chaze commandes, avec React et Vite. Il faut Node 22.18 ou plus récent.

Depuis la racine du projet :

```bash
npm install        # la première fois
npm run dev        # lance l'API et le site : http://localhost:5173
npm run verifier   # lint, types, tests et construction, comme sur GitHub
```

En développement, Vite renvoie les appels à `/api` vers l'API, sur le port 3000. Le site et l'API ont donc la même adresse, comme en ligne.

| Fichier | Rôle |
|---|---|
| `index.html` | la page qui charge le site |
| `src/main.tsx` | démarre React |
| `src/Accueil.tsx` | la page d'accueil |
| `tests/` | les tests, avec Vitest et Testing Library |
