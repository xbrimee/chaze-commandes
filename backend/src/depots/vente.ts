import type { Connexion } from '../base/base.ts'

export type Formule = { id: number; nom: string; prixXpf: number }

/** Le prix d'une livraison, offerte à partir d'un nombre de parts, ou jamais si null (R11). */
export type Livraison = { fraisXpf: number; offerteDes: number | null }

export type VenteOuverte = {
  id: number
  plat: string
  dateVente: string
  dateLimite: Date
  partsRestantes: number
  livraison: Livraison
  formules: Formule[]
}

/** La base garantit qu'il y a au plus une vente ouverte (R05). */
export async function trouverVenteOuverte(connexion: Connexion): Promise<VenteOuverte | null> {
  // La date est lue en texte : un objet Date ajouterait une heure et un fuseau.
  const { rows } = await connexion.query<
    Omit<VenteOuverte, 'formules' | 'livraison'> & Livraison
  >(
    `SELECT id, plat, date_vente::text AS "dateVente", date_limite AS "dateLimite",
            parts_restantes AS "partsRestantes", frais_livraison_xpf AS "fraisXpf",
            livraison_offerte_des AS "offerteDes"
     FROM vente WHERE etat = 'ouverte'`,
  )
  if (!rows[0]) return null
  const { fraisXpf, offerteDes, ...vente } = rows[0]

  const { rows: formules } = await connexion.query<Formule>(
    'SELECT id, nom, prix_xpf AS "prixXpf" FROM formule WHERE vente_id = $1 ORDER BY id',
    [vente.id],
  )
  return { ...vente, livraison: { fraisXpf, offerteDes }, formules }
}

export type NouvelleVente = Pick<VenteOuverte, 'plat' | 'dateVente' | 'dateLimite' | 'livraison'> & {
  cleEnvoi: string
  parts: number
  formules: Omit<Formule, 'id'>[]
}

/** Le numéro de la vente créée par cet envoi, ou null (R17). */
export async function trouverVenteEnvoyee(connexion: Connexion, cleEnvoi: string) {
  const { rows } = await connexion.query<{ id: number }>('SELECT id FROM vente WHERE cle_envoi = $1', [
    cleEnvoi,
  ])
  return rows[0]?.id ?? null
}

/**
 * Enregistre une vente préparée, avec toutes ses parts et ses formules. Renvoie son
 * numéro, ou null si cet envoi est déjà enregistré (R17).
 */
export async function ajouterVente(connexion: Connexion, vente: NouvelleVente) {
  const { cleEnvoi, plat, dateVente, dateLimite, parts, livraison, formules } = vente
  const { rows } = await connexion.query<{ id: number }>(
    `INSERT INTO vente (plat, date_vente, date_limite, parts_total, parts_restantes,
                        frais_livraison_xpf, livraison_offerte_des, cle_envoi)
     VALUES ($1, $2, $3, $4, $4, $5, $6, $7)
     ON CONFLICT (cle_envoi) DO NOTHING RETURNING id`,
    [plat, dateVente, dateLimite, parts, livraison.fraisXpf, livraison.offerteDes, cleEnvoi],
  )
  if (!rows[0]) return null
  const { id } = rows[0]
  for (const { nom, prixXpf } of formules) {
    await connexion.query('INSERT INTO formule (vente_id, nom, prix_xpf) VALUES ($1, $2, $3)', [
      id,
      nom,
      prixXpf,
    ])
  }
  return id
}

export type EtatVente = 'preparee' | 'ouverte' | 'fermee'

export type VenteDeGestion = VenteOuverte & {
  etat: EtatVente
  partsTotal: number
}

/** Toutes les ventes, la plus récente en premier. */
export async function listerVentes(connexion: Connexion): Promise<VenteDeGestion[]> {
  const { rows } = await connexion.query<VenteDeGestion>(
    `SELECT id, plat, date_vente::text AS "dateVente", date_limite AS "dateLimite", etat,
            parts_total AS "partsTotal", parts_restantes AS "partsRestantes",
            json_build_object('fraisXpf', frais_livraison_xpf,
                              'offerteDes', livraison_offerte_des) AS livraison,
            (SELECT coalesce(json_agg(json_build_object('id', id, 'nom', nom, 'prixXpf', prix_xpf)
                                      ORDER BY id), '[]')
             FROM formule WHERE vente_id = vente.id) AS formules
     FROM vente ORDER BY date_vente DESC, id DESC`,
  )
  return rows
}

export async function venteExiste(connexion: Connexion, id: number) {
  const { rows } = await connexion.query('SELECT id FROM vente WHERE id = $1', [id])
  return rows.length === 1
}

export type VenteVerrouillee = { id: number; etat: EtatVente; dateLimite: Date }

/**
 * À appeler dans une transaction : toutes les ventes restent verrouillées
 * jusqu'à la fin. Une commande en cours finit avant, ou attend.
 */
export async function verrouillerVentes(connexion: Connexion): Promise<VenteVerrouillee[]> {
  // NO KEY : une commande en cours d'enregistrement garde son lien avec la vente.
  const { rows } = await connexion.query<VenteVerrouillee>(
    `SELECT id, etat, date_limite AS "dateLimite" FROM vente
     ORDER BY id FOR NO KEY UPDATE`,
  )
  return rows
}

export async function changerEtat(connexion: Connexion, id: number, etat: EtatVente) {
  await connexion.query('UPDATE vente SET etat = $2 WHERE id = $1', [id, etat])
}

/** La base refuse de supprimer une vente qui a des commandes. */
export async function supprimerVente(connexion: Connexion, id: number) {
  await connexion.query('DELETE FROM formule WHERE vente_id = $1', [id])
  await connexion.query('DELETE FROM vente WHERE id = $1', [id])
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

/**
 * Rend à la vente les parts d'une commande annulée (R12). La base refuse de
 * dépasser le nombre de parts de la vente (R08).
 */
export async function rendreParts(connexion: Connexion, venteId: number, commandeId: number) {
  await connexion.query(
    `UPDATE vente
     SET parts_restantes = parts_restantes
       + (SELECT coalesce(sum(quantite), 0) FROM ligne WHERE commande_id = $2)
     WHERE id = $1`,
    [venteId, commandeId],
  )
}
