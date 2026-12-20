import type { Connexion } from '../base/base.ts'

export type Formule = { id: number; nom: string; prixXpf: number }

export type VenteOuverte = {
  id: number
  plat: string
  dateVente: string
  dateLimite: Date
  partsRestantes: number
  formules: Formule[]
}

/** La base garantit qu'il y a au plus une vente ouverte (R05). */
export async function trouverVenteOuverte(connexion: Connexion): Promise<VenteOuverte | null> {
  // La date est lue en texte : un objet Date ajouterait une heure et un fuseau.
  const { rows } = await connexion.query<Omit<VenteOuverte, 'formules'>>(
    `SELECT id, plat, date_vente::text AS "dateVente", date_limite AS "dateLimite",
            parts_restantes AS "partsRestantes"
     FROM vente WHERE etat = 'ouverte'`,
  )
  const vente = rows[0]
  if (!vente) return null

  const { rows: formules } = await connexion.query<Formule>(
    'SELECT id, nom, prix_xpf AS "prixXpf" FROM formule WHERE vente_id = $1 ORDER BY id',
    [vente.id],
  )
  return { ...vente, formules }
}

/**
 * Vérifie et retire les parts dans la même requête : deux clients ne peuvent
 * pas prendre la même part (R08). Renvoie false si rien n'a été retiré.
 */
export async function reserverParts(
  connexion: Connexion,
  venteId: number,
  parts: number,
  maintenant: Date,
) {
  const { rows } = await connexion.query(
    `UPDATE vente SET parts_restantes = parts_restantes - $2
     WHERE id = $1 AND etat = 'ouverte' AND date_limite > $3 AND parts_restantes >= $2
     RETURNING id`,
    [venteId, parts, maintenant],
  )
  return rows.length === 1
}
