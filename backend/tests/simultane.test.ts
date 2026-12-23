import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Base } from '../src/base/base.ts'
import { migrer } from '../src/base/migrer.ts'
import { annulerCommande } from '../src/services/annulation.ts'
import { enregistrerCommande } from '../src/services/commande.ts'
import { creerVente } from './creer-vente.ts'
import { ouvrirPostgres } from './postgres-complet.ts'

// Ces tests vident la base : l'adresse a son propre nom, jamais celui d'une vraie base.
const adresse = process.env.TEST_DATABASE_URL

// Sans base, ils sont ignorés sur un ordinateur, mais jamais sur GitHub.
describe.skipIf(!adresse && !process.env.CI)('Des commandes au même instant', () => {
  let base: Base
  let fermer = async () => {}

  beforeAll(async () => {
    if (!adresse) throw new Error('TEST_DATABASE_URL est absente.')
    ;({ base, fermer } = ouvrirPostgres(adresse))
    await migrer(base)
  }, 30_000)

  beforeEach(async () => {
    await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
  })

  afterAll(() => fermer())

  async function compterEnAttente() {
    const { rows } = await base.query<{ nombre: number }>(
      `SELECT count(*)::int AS nombre FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    )
    return rows[0]!.nombre
  }

  /**
   * Bloque la vente, attend que toutes les commandes soient arrivées devant,
   * puis la libère. Elles ont donc toutes lu le même stock avant de réserver.
   */
  async function commanderEnsemble(nombre: number, creerCle: () => string = randomUUID) {
    const commander = () =>
      enregistrerCommande(
        base,
        {
          cleEnvoi: creerCle(),
          nomClient: 'Client Exemple',
          telephone: '87000000',
          remise: 'maroe',
          lieuDepose: null,
          lignes: [{ formuleId: 1, quantite: 1 }],
        },
        new Date('2027-01-06T12:00:00-10:00'),
      )

    const { commandes } = await base.transaction(async (connexion) => {
      await connexion.query('SELECT id FROM vente FOR UPDATE')
      const enCours = Promise.allSettled(Array.from({ length: nombre }, commander))
      await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(nombre)
      // Dans un objet : seule, la promesse serait attendue avant de libérer la vente.
      return { commandes: enCours }
    })
    return commandes
  }

  it.each([
    { restantes: 1, commandes: 2, acceptees: 1 },
    { restantes: 20, commandes: 30, acceptees: 20 },
  ])(
    'R08 : $restantes part(s) et $commandes commandes : $acceptees acceptée(s)',
    async ({ restantes, commandes, acceptees }) => {
      await creerVente(base, { restantes })

      const resultats = await commanderEnsemble(commandes)

      const refus = resultats.filter((resultat) => resultat.status === 'rejected')
      expect(refus).toHaveLength(commandes - acceptees)
      for (const { reason } of refus) {
        expect(reason).toMatchObject({ code: 'PARTS_INSUFFISANTES' })
      }
      const { rows } = await base.query(
        `SELECT parts_restantes AS restantes, (SELECT count(*)::int FROM commande) AS enregistrees
         FROM vente`,
      )
      expect(rows).toEqual([{ restantes: 0, enregistrees: acceptees }])
    },
    30_000,
  )

  it('R17 : la dernière part demandée 5 fois par le même envoi, une seule commande', async () => {
    await creerVente(base, { restantes: 1 })
    const cleEnvoi = randomUUID()

    const resultats = await commanderEnsemble(5, () => cleEnvoi)

    // Les 5 envois reçoivent la même confirmation, avec le même jeton.
    const jetons = resultats.map((resultat) =>
      resultat.status === 'fulfilled' ? resultat.value.jeton : null,
    )
    expect(new Set(jetons).size).toBe(1)
    const confirmation = {
      jeton: jetons[0],
      lignes: [{ formuleId: 1, quantite: 1, prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 0,
      totalXpf: 1000,
    }
    expect(resultats).toEqual(Array(5).fill({ status: 'fulfilled', value: confirmation }))
    const { rows } = await base.query(
      `SELECT parts_restantes AS restantes, (SELECT count(*)::int FROM commande) AS enregistrees
       FROM vente`,
    )
    expect(rows).toEqual([{ restantes: 0, enregistrees: 1 }])
  }, 30_000)

  it('R19 : refuse une annulation quand la vente ferme au même instant', async () => {
    await creerVente(base, { restantes: 1 })
    const [commande] = await commanderEnsemble(1)
    if (commande?.status !== 'fulfilled') throw new Error('La commande a été refusée.')
    const { jeton } = commande.value

    const { annulation } = await base.transaction(async (connexion) => {
      await connexion.query(`UPDATE vente SET etat = 'fermee'`)
      const enCours = Promise.allSettled([
        annulerCommande(base, jeton, new Date('2027-01-06T12:00:00-10:00')),
      ])
      await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(1)
      return { annulation: enCours }
    })

    const [resultat] = await annulation
    expect(resultat).toMatchObject({ status: 'rejected', reason: { code: 'ANNULATION_FERMEE' } })
    const { rows } = await base.query(
      `SELECT v.parts_restantes AS restantes, c.etat
       FROM vente v JOIN commande c ON c.vente_id = v.id`,
    )
    expect(rows).toEqual([{ restantes: 0, etat: 'enregistree' }])
  }, 30_000)
})
