# Suivi des règles

Ce tableau relie chaque règle à la tâche qui la réalise et au test qui la vérifie. Une case vide montre un travail qui reste à faire : elle n'est jamais remplie à l'avance.

| Règle | En bref | Priorité | Issue | Test |
|---|---|---|---|---|
| R01 | un seul plat par vente | haute | #6 | `base.test.ts` |
| R02 | nombre de parts fixé | haute | #6, #56 | `base.test.ts`, `gestion-ventes.test.ts`, `ventes.test.tsx`, `nouvelle-vente.test.tsx` |
| R03 | formules et prix | haute | #6, #23, #56 | `base.test.ts`, `page-vente.test.tsx`, `gestion-ventes.test.ts`, `saisie-vente.test.ts`, `nouvelle-vente.test.tsx` |
| R04 | date limite | haute | #7, #9, #23, #28, #56 | `vente.test.ts`, `enregistrement.test.ts`, `format.test.ts`, `page-vente.test.tsx`, `gestion-ventes.test.ts`, `simultane.test.ts`, `ventes.test.tsx`, `saisie-vente.test.ts`, `nouvelle-vente.test.tsx` |
| R05 | une seule vente ouverte | moyenne | #7, #56 | `base.test.ts`, `gestion-ventes.test.ts`, `simultane.test.ts`, `ventes.test.tsx` |
| R06 | au moins une part | haute | #8, #28 | `commande.test.ts`, `panier.test.ts`, `commande.test.ts` (frontend), `page-vente.test.tsx` |
| R07 | refus en entier | haute | #9, #28 | `enregistrement.test.ts`, `panier.test.ts`, `api.test.ts`, `page-vente.test.tsx` |
| R08 | jamais sous zéro | haute | #6, #10, #44, #67 | `base.test.ts`, `simultane.test.ts`, `annulation.test.ts`, `gestion-commandes.test.ts` |
| R09 | total calculé par le serveur | haute | #8, #9, #21, #28 | `commande.test.ts`, `route-commandes.test.ts`, `panier.test.ts`, `api.test.ts`, `page-vente.test.tsx` |
| R10 | montants entiers en XPF | haute | #6, #8, #21, #23, #56 | `base.test.ts`, `commande.test.ts`, `format.test.ts`, `gestion-ventes.test.ts`, `saisie-vente.test.ts` |
| R11 | retrait ou livraison, et ses frais | haute | #9, #21, #23, #28, #56, #63, #70 | `base.test.ts`, `commande.test.ts`, `enregistrement.test.ts`, `route-commandes.test.ts`, `format.test.ts`, `panier.test.ts`, `commande.test.ts` (frontend), `page-vente.test.tsx`, `page-commande.test.tsx`, `gestion-ventes.test.ts`, `saisie-vente.test.ts`, `gestion-commandes.test.ts`, `commandes.test.tsx` |
| R12 | annulation et parts rendues | moyenne | #44, #63, #67, #70 | `annulation.test.ts`, `route-commandes.test.ts`, `simultane.test.ts`, `api.test.ts`, `annulation.test.tsx`, `gestion-commandes.test.ts`, `commandes.test.tsx` |
| R13 | données demandées | haute | #9, #28 | `route-commandes.test.ts`, `commande.test.ts` (frontend), `page-vente.test.tsx` |
| R14 | données réservées à la gestion | haute | #9 pour le journal du serveur, #38 pour le lien de la commande, #49, #56, #63 et #67 pour la gestion | `route-commandes.test.ts`, `mot-de-passe.test.ts`, `session.test.ts`, `route-gestion.test.ts`, `configuration.test.ts`, `connexion.test.tsx`, `page-gestion.test.tsx`, `gestion-ventes.test.ts`, `ventes.test.tsx`, `gestion-commandes.test.ts`, `commandes.test.tsx` |
| R15 | effacement après la vente | haute | | |
| R16 | aucune donnée réelle dans le dépôt | haute | | |
| R17 | envoi reçu deux fois | haute | #11, #28, #38, #56 | `enregistrement.test.ts`, `route-commandes.test.ts`, `simultane.test.ts`, `commande.test.ts` (frontend), `api.test.ts`, `page-vente.test.tsx`, `gestion-ventes.test.ts`, `nouvelle-vente.test.tsx` |
| R18 | prix et frais gardés | moyenne | #9, #21, #38, #63 | `enregistrement.test.ts`, `route-commandes.test.ts`, `api.test.ts`, `page-commande.test.tsx`, `gestion-commandes.test.ts`, `commandes.test.tsx` |
| R19 | annulation par le client jusqu'à la date limite | moyenne | #44, #63, #67 | `annulation.test.ts`, `route-commandes.test.ts`, `simultane.test.ts`, `api.test.ts`, `annulation.test.tsx`, `gestion-commandes.test.ts` |

## Recette

Ces scénarios sont joués en entier avant chaque vente.

| Scénario | Départ | Action | Résultat attendu |
|---|---|---|---|
| S1 | 3 parts restantes | commander 2 parts avec riz, retirées à Maroe | commande enregistrée à 2 000 F, 1 part restante |
| S2 | 1 part restante | commander 2 parts | refus expliqué, toujours 1 part restante |
| S3 | 1 part restante | deux téléphones commandent en même temps | une commande enregistrée, une refusée, 0 part |
| S4 | commande de 2 parts, date limite passée | l'annuler depuis la gestion | 2 parts rendues, et le lien du client montre la commande annulée |
| S5 | date limite passée | ouvrir la page de commande | commandes fermées, aucun formulaire, le jour de la vente et le numéro de Chaze |
| S6 | commande de 1 part, avant la date limite | le client l'annule depuis son lien | 1 part rendue |
| S7 | commande de 1 part, date limite passée | le client essaie de l'annuler | refus expliqué, commande gardée |
| S8 | livraison à 100 F, offerte dès 3 parts | commander 2 parts livrées, puis 3 parts livrées | 2 100 F, puis livraison offerte |
| S9 | commande enregistrée, date limite passée | ouvrir le lien donné à la confirmation | la commande et son montant, sans nom ni téléphone |
| S10 | un téléphone connecté à la gestion | changer le mot de passe, relancer le serveur, puis ouvrir `/gestion` sur ce téléphone | le mot de passe est redemandé |
| S11 | commande de 1 part, avant la date limite | appuyer sur « Remise » dans la gestion, puis ouvrir le lien du client | la commande est remise, et le client ne peut plus l'annuler |
| S12 | 2 parts avec riz à livrer vers Fare, 1 part sans riz à retirer à Maroe | marquer remise celle de Maroe | toujours 2 avec riz et 1 sans riz à préparer, tout est remis à Maroe, reste 1 commande vers Fare |
