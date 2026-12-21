import type { Connexion } from '../base/base.ts'

export type Commande = {
  venteId: number
  cleEnvoi: string
  nomClient: string
  telephone: string
  remise: 'maroe' | 'fare' | 'parea'
  lieuDepose: string | null
  fraisLivraisonXpf: number
  totalXpf: number
  creeeLe: Date
  lignes: { formuleId: number; quantite: number; prixUnitaireXpf: number }[]
}

/** Les lignes, les frais et le total de la commande créée par cet envoi, ou null (R17). */
export async function trouverCommande(
  connexion: Connexion,
  cleEnvoi: string,
): Promise<Pick<Commande, 'lignes' | 'fraisLivraisonXpf' | 'totalXpf'> | null> {
  const { rows } = await connexion.query<
    Pick<Commande, 'fraisLivraisonXpf' | 'totalXpf'> & { id: number }
  >(
    `SELECT id, frais_livraison_xpf AS "fraisLivraisonXpf", total_xpf AS "totalXpf"
     FROM commande WHERE cle_envoi = $1`,
    [cleEnvoi],
  )
  const commande = rows[0]
  if (!commande) return null

  const { rows: lignes } = await connexion.query<Commande['lignes'][number]>(
    `SELECT formule_id AS "formuleId", quantite, prix_unitaire_xpf AS "prixUnitaireXpf"
     FROM ligne WHERE commande_id = $1 ORDER BY formule_id`,
    [commande.id],
  )
  return { lignes, fraisLivraisonXpf: commande.fraisLivraisonXpf, totalXpf: commande.totalXpf }
}

/**
 * À appeler dans une transaction : la commande et ses lignes vont ensemble.
 * Renvoie false si cet envoi a déjà créé une commande. Quand le même envoi
 * arrive deux fois au même instant, la base fait attendre le deuxième (R17).
 */
export async function ajouterCommande(connexion: Connexion, commande: Commande) {
  const { rows } = await connexion.query<{ id: number }>(
    `INSERT INTO commande
       (vente_id, cle_envoi, nom_client, telephone, remise, lieu_depose,
        frais_livraison_xpf, total_xpf, creee_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (cle_envoi) DO NOTHING RETURNING id`,
    [
      commande.venteId,
      commande.cleEnvoi,
      commande.nomClient,
      commande.telephone,
      commande.remise,
      commande.lieuDepose,
      commande.fraisLivraisonXpf,
      commande.totalXpf,
      commande.creeeLe,
    ],
  )
  const ajoutee = rows[0]
  if (!ajoutee) return false

  for (const ligne of commande.lignes) {
    await connexion.query(
      `INSERT INTO ligne (commande_id, formule_id, vente_id, quantite, prix_unitaire_xpf)
       VALUES ($1, $2, $3, $4, $5)`,
      [ajoutee.id, ligne.formuleId, commande.venteId, ligne.quantite, ligne.prixUnitaireXpf],
    )
  }
  return true
}
