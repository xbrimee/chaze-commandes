import type { Connexion } from '../base/base.ts'

export type Commande = {
  venteId: number
  cleEnvoi: string
  nomClient: string
  telephone: string
  remise: 'maroe' | 'fare' | 'parea'
  lieuDepose: string | null
  totalXpf: number
  creeeLe: Date
  lignes: { formuleId: number; quantite: number; prixUnitaireXpf: number }[]
}

/** À appeler dans une transaction : la commande et ses lignes vont ensemble. */
export async function ajouterCommande(connexion: Connexion, commande: Commande) {
  const { rows } = await connexion.query<{ id: number }>(
    `INSERT INTO commande
       (vente_id, cle_envoi, nom_client, telephone, remise, lieu_depose, total_xpf, creee_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      commande.venteId,
      commande.cleEnvoi,
      commande.nomClient,
      commande.telephone,
      commande.remise,
      commande.lieuDepose,
      commande.totalXpf,
      commande.creeeLe,
    ],
  )
  for (const ligne of commande.lignes) {
    await connexion.query(
      `INSERT INTO ligne (commande_id, formule_id, vente_id, quantite, prix_unitaire_xpf)
       VALUES ($1, $2, $3, $4, $5)`,
      [rows[0]!.id, ligne.formuleId, commande.venteId, ligne.quantite, ligne.prixUnitaireXpf],
    )
  }
}
