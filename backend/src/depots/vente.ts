import type { Base } from '../base/base.ts'

export type Formule = { id: number; nom: string; prixXpf: number }

export type VenteOuverte = {
  plat: string
  dateVente: string
  dateLimite: Date
  partsRestantes: number
  formules: Formule[]
}

/** La base garantit qu'il y a au plus une vente ouverte (R05). */
export async function trouverVenteOuverte(base: Base): Promise<VenteOuverte | null> {
  // La date est lue en texte : un objet Date ajouterait une heure et un fuseau.
  const { rows } = await base.query<Omit<VenteOuverte, 'formules'> & { id: number }>(
    `SELECT id, plat, date_vente::text AS "dateVente", date_limite AS "dateLimite",
            parts_restantes AS "partsRestantes"
     FROM vente WHERE etat = 'ouverte'`,
  )
  const ligne = rows[0]
  if (!ligne) return null

  const { id, ...vente } = ligne
  const { rows: formules } = await base.query<Formule>(
    'SELECT id, nom, prix_xpf AS "prixXpf" FROM formule WHERE vente_id = $1 ORDER BY id',
    [id],
  )
  return { ...vente, formules }
}
