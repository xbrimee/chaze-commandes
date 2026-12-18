# Chaze commandes

Le site de commande de Chaze, ma petite cuisine à emporter de Maroe, à Huahine.

À chaque vente, je prépare un seul plat, en une vingtaine de parts. Jusqu'ici, les commandes arrivaient par message et je comptais les parts à la main. Ce site prend les commandes, tient le compte des parts restantes et me donne la liste à préparer.

> Projet en construction. L'avancement est dans [docs/backlog.md](docs/backlog.md).

## Ce que le site doit faire

- Côté client : voir le plat, réserver ses parts, choisir le retrait ou la livraison.
- Côté cuisine : ouvrir une vente, suivre les commandes, savoir combien de plats préparer.
- Dans tous les cas : ne jamais vendre plus de parts qu'il n'y en a, même si deux clients commandent en même temps.

Le paiement se fait au retrait ou à la livraison.

## Outils

TypeScript, React, Hono et PostgreSQL. Les raisons de ces choix, et ce qui a été écarté, sont dans [docs/decisions.md](docs/decisions.md).

## Lancer le projet

Il faut Node 22.18 ou plus récent.

```bash
npm install        # la première fois
npm run dev        # le site sur http://localhost:5173, l'API sur le port 3000
npm run verifier   # lint, types, tests et construction
```

## Documentation

| Document | Contenu |
|---|---|
| [Règles de gestion](docs/regles.md) | ce que le site doit respecter, avec des exemples |
| [Architecture](docs/architecture.md) | les schémas du code, des données et des cas délicats |
| [Décisions](docs/decisions.md) | les choix et les solutions écartées |
| [Méthode](docs/methode.md) | le chemin d'une tâche, de l'issue à la fusion |
| [Backlog](docs/backlog.md) | les tâches, dans l'ordre |
| [Suivi](docs/suivi.md) | le lien entre chaque règle, sa tâche et son test |
| [Journal](docs/journal.md) | le bilan de chaque itération |
