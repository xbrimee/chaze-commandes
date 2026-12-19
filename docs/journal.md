# Journal

Un bilan court à la fin de chaque itération : l'objectif, ce qui est fait, ce que les essais ont appris, et une seule chose à améliorer pour la suite.

## Itération 1 : le socle (du 17 au 18/12/2026)

**Objectif** : une API et un site vides, mais testés et vérifiés à chaque pull request.

**Fait** : l'API répond sur `/api/sante`, le site affiche sa page d'accueil, et une seule commande lance les deux. Le lint, les types, les 5 tests et la construction du site sont vérifiés sur chaque pull request (#3, #4).

**Appris** :

- La relecture de la #4 a trouvé deux défauts que les tests ne voyaient pas : un outil de test trop récent pour la version de Node annoncée, et un port écrit en dur. Une vérification verte ne suffit donc pas.
- La fusion de la #3 est restée bloquée par une faute de frappe dans le nom de la vérification obligatoire. Ce nom se choisit dans la liste de GitHub, il ne se tape pas.

**À améliorer** : avant d'ajouter une dépendance, vérifier qu'elle accepte la version minimale de Node annoncée.
