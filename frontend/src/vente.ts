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

export type Formule = { id: number; nom: string; prixXpf: number }

/** Le prix d'une livraison, offerte à partir d'un nombre de parts, ou jamais si null (R11). */
export type Livraison = { fraisXpf: number; offerteDes: number | null }
