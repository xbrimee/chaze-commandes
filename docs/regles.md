# Règles de gestion

Chaque règle a un numéro stable, repris dans les issues, les tests et le [suivi](suivi.md). Une règle peut changer, son numéro jamais.

## Vocabulaire

| Mot | Sens |
|---|---|
| Vente | un plat proposé à une date, avec un nombre de parts fixé |
| Formule | une façon de servir le plat, avec son prix (« avec riz », « sans riz ») |
| Part | une portion du plat, quelle que soit la formule |
| Commande | les parts réservées par un client pour une vente |

## La vente

| Règle | Énoncé | Exemple |
|---|---|---|
| **R01** | Une vente propose un seul plat, à une date donnée. | |
| **R02** | Le nombre de parts est fixé à la création de la vente, et vaut au moins 1. | 0 part est refusé |
| **R03** | Une vente propose une ou plusieurs formules, chacune avec son prix. | avec riz 1 000 F, sans riz 1 200 F |
| **R04** | Les commandes ferment à une date limite, ou dès que toutes les parts sont prises. | limite à 18 h 00 : 17 h 59 accepté, 18 h 00 refusé |
| **R05** | Une seule vente est ouverte à la fois. | |

## La commande

| Règle | Énoncé | Exemple |
|---|---|---|
| **R06** | Une commande contient au moins une part, répartie librement entre les formules. | 2 avec riz et 1 sans riz |
| **R07** | S'il ne reste pas assez de parts, la commande est refusée en entier et rien n'est enregistré. | il reste 2 parts, 3 demandées : refus, il reste 2 parts |
| **R08** | Le nombre de parts restantes ne descend jamais sous zéro. | 1 part, 2 commandes au même instant : une acceptée, une refusée |
| **R09** | Le serveur calcule le total à partir des prix enregistrés. Un prix envoyé par le navigateur est ignoré. | 2 × 1 000 + 1 × 1 200 = 3 200 F |
| **R10** | Les prix et les totaux sont des entiers positifs, en francs pacifiques (XPF). | |
| **R11** | Le client choisit le retrait à Maroe, ou la livraison sur la route de Fare ou sur celle de Parea. Pour une livraison, il précise où déposer. La livraison est gratuite. | 2 parts avec riz déposées sur la route de Parea : 2 000 F |
| **R12** | Une commande annulée rend ses parts à la vente, une seule fois. | annuler deux fois ne rend pas les parts deux fois |
| **R17** | Un même envoi reçu deux fois ne crée qu'une commande. | double appui sur « Commander » avec un réseau lent |
| **R18** | Une commande garde son prix d'origine, même si le prix de la formule change ensuite. | |
| **R19** | Le client peut annuler sa commande lui-même jusqu'à la fin de la veille de la vente. | vente le vendredi 8 : jeudi 7 à 23 h 59 accepté, vendredi 8 à 0 h 00 refusé |

## Les données des clients

| Règle | Énoncé |
|---|---|
| **R13** | Seuls le nom, le téléphone et, pour une livraison, l'endroit où déposer sont demandés. Le téléphone a 8 chiffres et commence par 87, 88 ou 89. |
| **R14** | Ces données ne sont visibles que dans l'espace de gestion. |
| **R15** | Elles sont effacées deux jours après la vente. Les quantités et les montants sont gardés. |
| **R16** | Aucune donnée réelle de client n'apparaît dans le dépôt, les tests ou les captures. |

## Heures

Toutes les heures sont celles de Tahiti (UTC−10), y compris sur le serveur. Exemple pour R15 : vente le vendredi 8, données effacées le dimanche 10.

## Questions ouvertes

Aucune pour l'instant. Une question ouverte ne bloque que les tâches qui en dépendent.
