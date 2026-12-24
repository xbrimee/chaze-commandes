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

/** La réponse à un envoi : le jeton du lien à garder (D13), les lignes, les frais, le total. */
export type Confirmation = { jeton: string } & Pick<
  Commande,
  'lignes' | 'fraisLivraisonXpf' | 'totalXpf'
>

/** La confirmation de la commande créée par cet envoi, ou null (R17). */
export async function trouverCommande(
  connexion: Connexion,
  cleEnvoi: string,
): Promise<Confirmation | null> {
  const { rows } = await connexion.query<
    Pick<Commande, 'fraisLivraisonXpf' | 'totalXpf'> & { id: number; jeton: string }
  >(
    `SELECT id, jeton, frais_livraison_xpf AS "fraisLivraisonXpf", total_xpf AS "totalXpf"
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
  const { jeton, fraisLivraisonXpf, totalXpf } = commande
  return { jeton, lignes, fraisLivraisonXpf, totalXpf }
}

/** Une commande vue par le lien du client : ni nom, ni téléphone, ni endroit de dépose (R14). */
export type CommandeVue = {
  jeton: string
  etat: 'enregistree' | 'prete' | 'remise' | 'annulee'
  remise: Commande['remise']
  lignes: (Commande['lignes'][number] & { nom: string })[]
  fraisLivraisonXpf: number
  totalXpf: number
  /** Le client peut encore l'annuler (R19) : même règle que `annulerCommande`. */
  annulable: boolean
  vente: { plat: string; dateVente: string; dateLimite: Date }
}

/** La commande de ce jeton, ou null. Les prix et les frais sont ceux de la commande (R18). */
export async function lireCommande(
  connexion: Connexion,
  jeton: string,
  maintenant: Date,
): Promise<CommandeVue | null> {
  // Les colonnes sont choisies une à une : les données du client restent en base (R14).
  const { rows } = await connexion.query<
    Omit<CommandeVue, 'lignes' | 'vente'> & CommandeVue['vente'] & { id: number }
  >(
    `SELECT c.id, c.jeton, c.etat, c.remise, c.frais_livraison_xpf AS "fraisLivraisonXpf",
            c.total_xpf AS "totalXpf", v.plat, v.date_vente::text AS "dateVente",
            v.date_limite AS "dateLimite",
            (c.etat = 'enregistree' AND v.etat = 'ouverte' AND v.date_limite > $2) AS annulable
     FROM commande c JOIN vente v ON v.id = c.vente_id
     WHERE c.jeton = $1`,
    [jeton, maintenant],
  )
  if (!rows[0]) return null
  const { id, plat, dateVente, dateLimite, ...commande } = rows[0]

  const { rows: lignes } = await connexion.query<CommandeVue['lignes'][number]>(
    `SELECT l.formule_id AS "formuleId", f.nom, l.quantite,
            l.prix_unitaire_xpf AS "prixUnitaireXpf"
     FROM ligne l JOIN formule f ON f.id = l.formule_id
     WHERE l.commande_id = $1 ORDER BY l.formule_id`,
    [id],
  )
  return { ...commande, lignes, vente: { plat, dateVente, dateLimite } }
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

/** Ce qu'il faut savoir d'une commande et de sa vente pour l'annuler (R12, R19). */
export type CommandeAAnnuler = {
  id: number
  etat: CommandeVue['etat']
  venteId: number
  etatVente: string
  dateLimite: Date
}

/**
 * À appeler dans une transaction : la commande et sa vente restent verrouillées
 * jusqu'à la fin. Une autre annulation, ou une fermeture de la vente, attend.
 */
export async function verrouillerCommande(
  connexion: Connexion,
  jeton: string,
): Promise<CommandeAAnnuler | null> {
  const { rows } = await connexion.query<CommandeAAnnuler>(
    `SELECT c.id, c.etat, c.vente_id AS "venteId", v.etat AS "etatVente",
            v.date_limite AS "dateLimite"
     FROM commande c JOIN vente v ON v.id = c.vente_id
     WHERE c.jeton = $1
     FOR UPDATE OF c, v`,
    [jeton],
  )
  return rows[0] ?? null
}

export async function marquerAnnulee(connexion: Connexion, commandeId: number) {
  await connexion.query(`UPDATE commande SET etat = 'annulee' WHERE id = $1`, [commandeId])
}
