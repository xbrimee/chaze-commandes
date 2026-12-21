import type { Base } from './base.ts'

const HEURE = 3_600_000
const JOUR = 24 * HEURE
// Tahiti est à UTC−10 toute l'année : il n'y a pas d'heure d'été.
const DECALAGE_TAHITI = -10 * HEURE

/**
 * Pour la base de développement seulement : ouvre une vente d'exemple, sans
 * aucune donnée réelle (R16). Les commandes ferment dans 7 jours à 20 h à
 * Tahiti, et la vente a lieu 2 jours après. Une vente déjà ouverte est fermée
 * avant, car il n'y en a qu'une à la fois (R05).
 */
export async function creerVenteExemple(base: Base, maintenant: Date) {
  // Le numéro du jour à Tahiti, compté depuis le 1er janvier 1970.
  const aujourdhui = Math.floor((maintenant.getTime() + DECALAGE_TAHITI) / JOUR)
  const dateLimite = new Date((aujourdhui + 7) * JOUR + 20 * HEURE - DECALAGE_TAHITI)
  const dateVente = new Date((aujourdhui + 9) * JOUR).toISOString().slice(0, 10)

  return base.transaction(async (connexion) => {
    await connexion.query("UPDATE vente SET etat = 'fermee' WHERE etat = 'ouverte'")
    const { rows } = await connexion.query<{ id: number }>(
      `INSERT INTO vente (plat, date_vente, date_limite, parts_total, parts_restantes, etat,
                          frais_livraison_xpf, livraison_offerte_des)
       VALUES ('Porc au caramel', $1, $2, 20, 20, 'ouverte', 100, 3) RETURNING id`,
      [dateVente, dateLimite],
    )
    await connexion.query(
      `INSERT INTO formule (vente_id, nom, prix_xpf)
       VALUES ($1, 'avec riz', 1000), ($1, 'sans riz', 1300)`,
      [rows[0]!.id],
    )
    return { dateVente, dateLimite }
  })
}
