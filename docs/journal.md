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

## Itération 3 : le parcours du client (du 20 au 23/12/2026)

**Objectif** : commander depuis son téléphone, du plat jusqu'à la confirmation, et pouvoir annuler.

**Fait** : la page de la vente (#23) et le formulaire en trois étapes, les parts, le retrait ou la livraison, puis les coordonnées (#28). La confirmation donne un lien pour revoir sa commande (#38) et l'annuler jusqu'à la date limite (#44). Chaque vente fixe le prix de sa livraison, et peut l'offrir à partir d'un nombre de parts (#21).

**Essai** : une personne a passé une commande sur la maquette, sur son téléphone et sans aide : « parfait, intuitif et facile à comprendre ». Il en faut encore une ou deux (#20). Le vrai site n'a pas encore été essayé par d'autres que moi.

**Appris** :

- Une maquette envoyée en fichier par Messenger s'ouvre dans un aperçu sans JavaScript, où l'on ne peut pas commander. Pour un essai, il faut envoyer un lien.
- Le plus délicat n'est pas d'envoyer une commande, mais de ne pas savoir si elle est arrivée. Quand la connexion coupe, la page garde la commande telle quelle et renvoie exactement la même (#35, #37).
- Empêcher deux programmes d'ouvrir la base de développement a demandé trois essais (#31). Les deux premiers laissaient des cas passer ; réserver un port, que le système ne donne qu'à un programme, a suffi.

**À améliorer** : écrire le bilan dès la fin de l'itération. Celui-ci a été écrit le 02/01/2027, en même temps que le suivant.

## Itération 4 : l'espace de gestion (du 23/12/2026 au 02/01/2027)

**Objectif** : gérer une vente entière sans compter à la main.

**Fait** : la gestion s'ouvre avec un mot de passe (#49). On y prépare une vente, on l'ouvre et on la ferme (#56). On y voit les commandes, on les marque remises (#63) ou on les annule (#67). Un récapitulatif donne les parts à préparer et ce qui reste à remettre pour chaque trajet (#70). Le projet compte maintenant 499 tests.

**Essai** : dans Chrome, avec le vrai serveur et des clients inventés, en taille de téléphone et d'ordinateur. Pas encore sur un vrai téléphone, ni par une autre personne de la cuisine.

**Appris** :

- Un test qui échoue une fois sur plusieurs peut montrer un vrai défaut. Ici, un clic très rapide faisait perdre sa place à quelqu'un qui navigue au clavier (#51). Attendre plus longtemps dans le test aurait caché le problème.
- Quand la connexion coupe, Chrome peut renvoyer une demande tout seul, sans que la page le sache. Seul le serveur peut donc éviter une vente en double (#61).
- Les tests ne voient pas la mise en page. C'est l'essai dans le navigateur qui a montré qu'un nom de formule très long sortait de l'écran (#71).

**À améliorer** : faire essayer le site à de vraies personnes, sur leur téléphone, avant d'ajouter autre chose.
