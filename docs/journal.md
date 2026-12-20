# Journal

Un bilan court à la fin de chaque itération : l'objectif, ce qui est fait, ce que les essais ont appris, et une seule chose à améliorer pour la suite.

## Itération 1 : le socle (du 17 au 18/12/2026)

**Objectif** : une API et un site vides, mais testés et vérifiés à chaque pull request.

**Fait** : l'API répond sur `/api/sante`, le site affiche sa page d'accueil, et une seule commande lance les deux. Le lint, les types, les 5 tests et la construction du site sont vérifiés sur chaque pull request (#3, #4).

**Appris** :

- La relecture de la #4 a trouvé deux défauts que les tests ne voyaient pas : un outil de test trop récent pour la version de Node annoncée, et un port écrit en dur. Une vérification verte ne suffit donc pas.
- La fusion de la #3 est restée bloquée par une faute de frappe dans le nom de la vérification obligatoire. Ce nom se choisit dans la liste de GitHub, il ne se tape pas.

**À améliorer** : avant d'ajouter une dépendance, vérifier qu'elle accepte la version minimale de Node annoncée.

## Itération 2 : la vente et le stock (du 18 au 20/12/2026)

**Objectif** : enregistrer une commande sans jamais vendre une part de trop.

**Fait** : l'API donne la vente en cours et reçoit les commandes. Elle calcule le total, réserve les parts, et refuse une commande en entier s'il en manque (#6 à #9). Pour 20 parts et 30 commandes au même instant, 20 sont acceptées et 10 refusées (#10). Un envoi reçu deux fois ne crée qu'une commande (#11). Le projet compte maintenant 74 tests. Aucun écran n'a changé, il n'y a donc pas eu d'essai avec des clients.

**Appris** :

- PGlite n'a qu'une connexion : il ne peut pas montrer deux clients en même temps. Il a fallu un PostgreSQL complet dans GitHub Actions pour tester la dernière part (#10).
- L'ordre des étapes compte. Réserver avant d'enregistrer marchait, jusqu'au double envoi : il fallait reconnaître l'envoi avant de toucher au stock (#11).
- Sur quatre pull requests, la relecture a trouvé une demande inhabituelle que les tests oubliaient : une formule d'une autre vente (#12), une quantité démesurée (#14), une livraison sans lieu (#15), la même clé avec un autre contenu (#18).

**À améliorer** : avant d'écrire le code, noter dans l'issue les demandes inhabituelles à tester : une valeur énorme, un champ absent, un envoi répété.
