/** La vente ouverte, telle que `GET /api/vente` la renvoie (voir backend/README.md). */
export type Vente = {
  plat: string
  dateVente: string
  dateLimite: string
  partsRestantes: number
  formules: Formule[]
  livraison: Livraison
  commandesOuvertes: boolean
}

/** Une vente vue par Chaze, telle que `GET /api/gestion/ventes` la renvoie. */
export type VenteDeGestion = Pick<Vente, 'plat' | 'dateVente' | 'dateLimite' | 'partsRestantes'> & {
  id: number
  etat: 'preparee' | 'ouverte' | 'fermee'
  partsTotal: number
  /** Calculé par le serveur : l'heure du téléphone peut être fausse (R04). */
  limitePassee: boolean
}

export type Formule = { id: number; nom: string; prixXpf: number }

/** Le prix d'une livraison, offerte à partir d'un nombre de parts, ou jamais si null (R11). */
export type Livraison = { fraisXpf: number; offerteDes: number | null }
