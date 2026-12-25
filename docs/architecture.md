# Architecture

Ces schémas sont faits avant le code. Quand une tâche les contredit, ils sont corrigés dans la même pull request.

## Vue d'ensemble

```mermaid
flowchart LR
  F["frontend<br/>React"] -->|"/api, en JSON"| R["routes<br/>lire la requête, répondre"]
  subgraph backend
    R --> S["services<br/>règles de gestion"]
    S --> D["depots<br/>requêtes SQL"]
  end
  D --> P[("PostgreSQL")]
```

Une règle de gestion vit dans un service, jamais dans un composant React ni dans une route. Elle peut donc être testée sans navigateur.

| Dossier | Contenu |
|---|---|
| `backend/` | l'API, les règles et la base de données |
| `frontend/` | le site, côté client et côté gestion |
| `e2e/` | les parcours complets dans un navigateur (à venir) |
| `docs/` | les règles, les décisions et le suivi |

## Les données

```mermaid
erDiagram
  VENTE ||--|{ FORMULE : propose
  VENTE ||--o{ COMMANDE : recoit
  COMMANDE ||--|{ LIGNE : contient
  FORMULE ||--o{ LIGNE : "est choisie dans"
  VENTE {
    string plat
    date date_vente
    datetime date_limite
    int parts_total
    int parts_restantes
    string etat
    int frais_livraison_xpf
    int livraison_offerte_des
    string cle_envoi
  }
  FORMULE {
    string nom
    int prix_xpf
  }
  COMMANDE {
    string cle_envoi
    string jeton
    string nom_client
    string telephone
    string remise
    string lieu_depose
    string etat
    int frais_livraison_xpf
    int total_xpf
    datetime creee_le
  }
  LIGNE {
    int vente_id
    int quantite
    int prix_unitaire_xpf
  }
  SESSION_GESTION {
    string empreinte
    datetime expire_le
  }
```

Une ligne porte aussi `vente_id` : la base vérifie ainsi que la commande et la formule sont de la même vente. `prix_unitaire_xpf` est copié dans la ligne, et les frais de livraison dans la commande, au moment de la commande (R18). `cle_envoi` est unique dans chaque table : elle permet de reconnaître un envoi reçu deux fois (R17). `jeton` est unique aussi : tiré au hasard par la base, il forme le lien que le client garde pour revoir sa commande (D13).

Une `SESSION_GESTION` est un appareil connecté à l'espace de gestion. Elle n'est liée à aucune autre table, et ne contient qu'une empreinte et une date de fin (D15).

## La vie d'une vente

```mermaid
stateDiagram-v2
  [*] --> preparee : créée avec ses formules
  preparee --> [*] : supprimée
  preparee --> ouverte : visible des clients
  ouverte --> fermee : retirée du site, commandes gardées
  fermee --> ouverte : rouverte avant la date limite
```

Une seule vente est ouverte à la fois (R05). Ouvrir, fermer ou supprimer verrouille d'abord toutes les ventes : de deux ouvertures au même instant, la deuxième voit la première et est refusée. Une commande en cours finit avant la fermeture, ou la trouve faite et est refusée.

## La vie d'une commande

```mermaid
stateDiagram-v2
  [*] --> enregistree : parts réservées
  enregistree --> remise : client servi et payé
  remise --> enregistree : remise en attente, après une erreur
  enregistree --> annulee : annulée par le client avant la limite, ou par Chaze, parts rendues
  remise --> [*]
  annulee --> [*]
```

L'état `prete` existe dans la base, mais rien ne le donne encore (D16). Annuler et marquer remise verrouillent d'abord la commande : au même instant, un seul des deux passe (R12, R19). Si le client et Chaze annulent ensemble, les parts ne sont rendues qu'une fois.

## Deux clients pour la dernière part

```mermaid
sequenceDiagram
  actor A as Client A
  actor B as Client B
  participant S as Service commande
  participant P as PostgreSQL
  A->>S: 1 part
  B->>S: 1 part
  S->>P: A et B : enregistrer la commande
  S->>P: A : retirer 1 part s'il en reste au moins 1
  Note over P: la ligne de la vente est verrouillée
  S->>P: B : retirer 1 part s'il en reste au moins 1
  Note over P: B attend la fin de A
  P-->>S: A : 1 ligne modifiée
  S->>P: A : valider
  S-->>A: commande enregistrée
  P-->>S: B : 0 ligne modifiée
  S->>P: B : tout annuler
  S-->>B: il ne reste plus assez de parts
```

L'enregistrement et la réservation se font dans la même transaction : soit les deux réussissent, soit rien ne change (R07, R08). L'enregistrement passe en premier, car c'est lui qui reconnaît un envoi reçu deux fois : aucune part n'est alors retirée (R17).
