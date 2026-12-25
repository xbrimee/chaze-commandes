# Décisions

Chaque décision dit ce qui a été choisi, pourquoi, et ce qui a été écarté.

## D01 : PostgreSQL

Une commande appartient à une vente et contient des lignes liées à des formules. La base garantit ces liens avec des clés étrangères, et refuse un stock négatif avec une contrainte `CHECK` (R08).

Écarté : MongoDB, déjà utilisé sur un autre projet. Il conviendrait, mais laisserait plus de contrôles à écrire dans le code.

## D02 : Hono

Le code se lit presque comme de l'Express. Hono tourne dans Node, pour le développement, et sur Cloudflare Workers, où l'hébergement est prévu.

Écarté : Express, plus connu, mais moins adapté à cet hébergeur.

## D03 : les tests utilisent un vrai PostgreSQL

PGlite est une version légère de PostgreSQL qui tourne dans Node. Les tests vérifient donc les vraies requêtes et les vraies contraintes, sans Docker.

Écarté : des dépôts de données écrits une deuxième fois en mémoire, pour les tests. Il faut les tenir à jour, et ils ne se comportent pas exactement comme la base.

Limite : PGlite n'a qu'une connexion. Les commandes au même instant (R08) sont donc testées sur un PostgreSQL complet, dans GitHub Actions. Sur un ordinateur sans cette base, ces tests sont ignorés.

## D04 : Node exécute directement le TypeScript

Depuis la version 22.18, Node lit les fichiers `.ts` sans compilation. Le serveur de développement n'a besoin d'aucun outil en plus. TypeScript sert à vérifier les types.

## D05 : pas de paiement en ligne

Le client paie au retrait ou à la livraison. Le site ne manipule aucune donnée bancaire.

## D06 : l'heure est donnée au service

Un service ne lit jamais l'heure lui-même : il la reçoit. Les tests peuvent ainsi se placer une minute avant la date limite, ou pile dessus (R04).

## D07 : le site et l'API ont la même adresse

Le site appelle l'API par `/api`, sans adresse complète. En développement, Vite renvoie ces appels vers l'API. En ligne, le même hébergement sert les deux. Le navigateur n'a donc pas de règle CORS à appliquer, et le site ne contient aucune adresse de serveur à changer selon l'endroit.

Écarté : deux adresses séparées, qui obligent à ouvrir l'API à une autre origine avec CORS.

## D08 : les tables sont écrites en SQL

Chaque changement de la base est un fichier SQL numéroté. Un petit script applique les fichiers que la base n'a pas encore reçus, chacun dans une transaction. Un fichier déjà fusionné n'est plus modifié : on en ajoute un autre. Le script garde l'empreinte de chaque fichier, et s'arrête si un fichier appliqué a changé.

Écarté : un ORM comme Prisma ou Drizzle. Il éviterait d'écrire du SQL, mais cacherait les contraintes et les verrous, qui sont le cœur de ce projet (R07, R08).

## D09 : Zod vérifie les demandes

Tout ce qui vient du navigateur peut être faux ou incomplet. Zod décrit la forme attendue à un seul endroit, retire les champs en trop et donne un message pour chaque champ. Il n'a aucune dépendance.

Écarté : des contrôles écrits à la main, plus longs et faciles à oublier.

## D10 : une clé pour reconnaître un envoi

Le navigateur crée une clé par commande et la renvoie telle quelle s'il réessaie. La base n'accepte chaque clé qu'une fois. Un envoi déjà reçu obtient donc la confirmation de la première commande, même si la vente est fermée ou épuisée depuis (R17). Un envoi refusé ne laisse aucune trace : le client peut corriger sa commande et la renvoyer avec la même clé.

Une vente préparée a sa clé aussi. Quand la connexion se coupe avant la réponse, un navigateur comme Chrome peut renvoyer la demande tout seul : la page n'en sait rien, et seul le serveur peut éviter le double.

Accepté : la clé est effacée avec sa vente. Un vieil envoi reçu après la suppression recréerait la vente, mais seulement « préparée » : les clients ne la voient pas, et elle se supprime de nouveau.

Écarté : comparer le nom, le téléphone et les parts. Un client peut vouloir passer deux commandes identiques.

## D11 : les frais de livraison sont enregistrés avec la vente

Chaque vente a son prix de livraison, et le nombre de parts à partir duquel elle est offerte. On peut ainsi changer le tarif d'une vente à l'autre sans toucher au code. Les frais comptés sont copiés dans la commande, comme les prix des plats : changer le tarif ne change pas un reçu déjà donné (R18). La base refuse des frais sur un retrait à Maroe.

Écarté : des constantes dans le code, qu'il faudrait modifier et redéployer à chaque changement de tarif. Écarté aussi : recalculer les frais à la lecture d'une commande, qui changerait ses montants si le tarif change.

## D12 : un verrou pour la base de développement

La base de développement (PGlite, dans `donnees/`) n'accepte qu'un programme à la fois : deux à la fois peuvent l'abîmer. Chaque programme qui l'ouvre (l'API, `npm run migrer`, `npm run exemple`) réserve d'abord le port 39217 sur l'ordinateur. Le système ne donne un port qu'à un programme à la fois et le libère dès que ce programme s'arrête, même coupé brutalement. Si le port est pris, le programme refuse de s'exécuter.

Accepté : le port est le même pour toutes les copies du projet sur un ordinateur, et un autre logiciel pourrait le prendre. Deux copies ne peuvent donc pas tourner en même temps, et l'API ne peut pas écouter sur 39217. Pour un seul développeur avec une seule copie, la simplicité l'emporte ; le message de refus donne le port en cause.

Écarté : demander à l'API si elle répond. Elle peut tourner sur un autre port, être en train de démarrer ou ne pas répondre à temps. Écarté aussi : un fichier verrou avec le numéro du programme. Un programme coupé le laisse derrière lui, et le reprendre sans que deux programmes y arrivent en même temps demande un enchaînement fragile.

## D13 : un jeton pour le lien de la commande

Après l'envoi, le client reçoit un lien à garder pour revoir sa commande, et l'annuler (R19, D14). Ce lien contient un jeton que la base tire au hasard pour chaque commande (`gen_random_uuid()`, 122 bits aléatoires) : il ne se devine pas, et il ne change pas si le même envoi arrive deux fois (R17). Avoir le lien suffit pour voir la commande. La page ne montre donc ni le nom, ni le téléphone, ni l'endroit de dépose (R14).

Écarté : reprendre la clé d'envoi (D10). C'est le navigateur qui la choisit, et elle sert seulement à reconnaître un envoi reçu deux fois. Écarté aussi : le numéro de la commande, qui se devine et révèle combien de commandes ont été passées.

## D14 : le lien suffit pour annuler, et annuler deux fois ne change rien

Le client annule sa commande depuis son lien, jusqu'à la date limite (R19). Le jeton suffit : il ne se devine pas (D13). Les parts rendues reviennent à la vente, qui rouvre si elle était complète. L'annulation verrouille la commande : une deuxième annulation, au même instant ou après une coupure, la trouve déjà annulée et reçoit la même réponse, sans rendre les parts une deuxième fois (R12). Un renvoi après la limite retrouve donc aussi l'annulation.

L'heure qui compte est celle où la demande arrive au serveur, comme pour une commande (R04) : un client qui annule juste avant la limite n'est pas refusé parce que sa demande a attendu son tour. Le serveur dit aussi à la page si la commande est encore annulable. La page ne peut pas le calculer : l'heure du téléphone peut être fausse, et la gestion peut fermer la vente avant la limite.

Accepté : quelqu'un à qui le client a transmis son lien peut annuler à sa place. Écarté : redemander le téléphone avant d'annuler. Une étape de plus pour chaque client, contre un risque faible, que le client choisit en partageant son lien.

## D15 : un seul mot de passe pour la gestion, tiré au hasard

L'équipe est petite : elle partage un mot de passe, que `npm run mot-de-passe` tire au hasard. Il a 16 signes parmi 32, soit 80 bits : personne ne peut essayer toutes les possibilités. Le serveur n'en garde que l'empreinte SHA-256, dans sa configuration.

SHA-256 est rapide, ce qui serait une faute avec un mot de passe choisi : un voleur de l'empreinte essaierait les mots de passe courants. Ici, il n'y a rien à essayer en premier.

Une fois connecté, l'appareil reçoit un jeton de 256 bits, valable 30 jours. La base n'en garde qu'une empreinte, calculée avec celle du mot de passe. Changer le mot de passe ferme donc toutes les sessions, par exemple si un téléphone est perdu. Un ancien mot de passe ne se remet jamais en service : le téléphone perdu l'a peut-être retenu, et ses sessions de moins de 30 jours marcheraient de nouveau. On en tire toujours un nouveau.

Le jeton voyage dans un cookie `HttpOnly`, que le code de la page ne peut pas lire, et `SameSite=Strict`, qu'un autre site ne peut pas faire envoyer. La vérification est placée avant toutes les routes de la gestion, sauf la connexion : une route ajoutée plus tard est protégée sans y penser.

Accepté : on ne choisit pas le mot de passe, et on ne sait pas qui, dans l'équipe, a fait une action.

Écarté : un mot de passe choisi, protégé par un calcul lent comme scrypt. Ce calcul prend environ 50 ms, et l'offre gratuite de l'hébergeur prévu (D02) arrête une requête après 10 ms de calcul. Écarté aussi : un jeton signé, sans table. Le serveur ne pourrait pas fermer une session avant sa date de fin.

## D16 : un seul geste pour suivre une commande, « Remise »

Chaze marque une commande quand le client a son plat. Un appui par erreur se corrige : la commande redevient à remettre.

Écarté : marquer d'abord la commande « prête ». Une vente a une vingtaine de parts, qui partent toutes le même jour : ce serait un appui de plus par commande, sans rien apprendre. L'état reste dans la base, et la page du client sait déjà le montrer.

Accepté : une correction renvoyée bien plus tard peut effacer une remise faite entre-temps. Il faut que la première réponse se perde, puis qu'une autre personne marque la commande. La liste renvoyée montre le nouvel état, et un appui le corrige. Le client ne pourrait annuler cette commande déjà servie qu'avant la date limite (R19), alors que les plats sont remis après. Dans la gestion, il faudrait encore confirmer l'annulation d'un client déjà servi (D17).

## D17 : Chaze peut annuler une commande après la date limite

La date limite arrête le client (R19), pas Chaze. C'est justement après elle qu'un client doit appeler pour annuler. Ses parts reviennent à la vente, et se commandent de nouveau si elle est encore ouverte.

Une commande remise ne s'annule pas directement : il faut d'abord la remettre en attente. Un appui au mauvais endroit n'annule donc pas un plat déjà servi.

Accepté : une annulation est définitive. La page demande donc de confirmer, avec le nom du client. Écarté : la rétablir. Ses parts ont pu être reprises entre-temps, et il faudrait les réserver de nouveau. Si la vente est encore ouverte, le client peut recommander.
