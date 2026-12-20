import type { Connexion } from '../src/base/base.ts'

type Valeurs = { plat?: string; etat?: string; restantes?: number }

/** Une vente du vendredi 8, limite la veille à 18 h, avec ses deux formules. */
export async function creerVente(base: Connexion, valeurs: Valeurs = {}) {
  const { plat = 'Porc au caramel', etat = 'ouverte', restantes = 12 } = valeurs
  const { rows } = await base.query<{ id: number }>(
    `INSERT INTO vente (plat, date_vente, date_limite, parts_total, parts_restantes, etat)
     VALUES ($1, '2027-01-08', '2027-01-07 18:00-10', 20, $2, $3) RETURNING id`,
    [plat, restantes, etat],
  )
  await base.query(
    `INSERT INTO formule (vente_id, nom, prix_xpf)
     VALUES ($1, 'avec riz', 1000), ($1, 'sans riz', 1200)`,
    [rows[0]!.id],
  )
}
