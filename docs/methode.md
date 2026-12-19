# Méthode de travail

## Le chemin d'une tâche

1. **Issue** : le besoin, les règles concernées et des critères d'acceptation vérifiables.
2. **Branche** courte : `feature/…`, `fix/…`, `refactor/…` ou `docs/…`.
3. **Test d'abord** pour chaque règle de gestion : un commit `test` avec le test qui échoue, puis un commit `feat` avec le code qui le fait passer.
4. **Refactor** à part : un commit `refactor` ne change aucun comportement.
5. **Pull request** liée à l'issue, relue avant d'être fusionnée.

## Les commits

Forme : `type(partie): ce qui change (#issue)`. Un commit fait une seule chose.

Types : `feat`, `fix`, `test`, `refactor`, `docs`, `ci`, `chore`.

## La relecture

Je travaille seul, donc deux relectures remplacent celle d'un équipier :

- **CodeRabbit** relit chaque pull request, à ma demande, une fois qu'elle est prête. Chaque remarque reçoit une réponse : corrigée, ou refusée avec la raison.
- **Je relis moi-même** le diff complet sur GitHub. Si je ne sais pas expliquer une ligne, elle n'est pas fusionnée.

Une pull request vise moins de 300 lignes, sans compter `package-lock.json`. Au-delà, la tâche est découpée.

## Une tâche est terminée quand

- les critères d'acceptation de l'issue sont remplis ;
- chaque règle touchée a un test qui porte son numéro, cas limites compris ;
- la vérification automatique est verte ;
- les remarques de la relecture ont une réponse ;
- le [suivi](suivi.md) et les schémas sont à jour.

## Les itérations

Chaque itération est un jalon GitHub avec un objectif que l'on peut montrer. À la fin : un tag (`v0.1.0`), un essai avec de vraies personnes si un écran a changé, et un bilan court dans le [journal](journal.md).
