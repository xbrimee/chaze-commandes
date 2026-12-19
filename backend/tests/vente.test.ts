import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'

const LIMITE = '2027-01-07T18:00:00-10:00'

let base: PGlite

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
})

afterAll(async () => {
  await base.close()
})

async function creerVente(valeurs: { plat?: string; etat?: string; restantes?: number } = {}) {
  const { plat = 'Porc au caramel', etat = 'ouverte', restantes = 12 } = valeurs
  const { rows } = await base.query<{ id: number }>(
    `INSERT INTO vente (plat, date_vente, date_limite, parts_total, parts_restantes, etat)
     VALUES ($1, '2027-01-08', $2, 20, $3, $4) RETURNING id`,
    [plat, LIMITE, restantes, etat],
  )
  await base.query(
    `INSERT INTO formule (vente_id, nom, prix_xpf)
     VALUES ($1, 'avec riz', 1000), ($1, 'sans riz', 1200)`,
    [rows[0]!.id],
  )
}

function lireVente(heure = '2027-01-06T12:00:00-10:00') {
  return creerApp({ base, maintenant: () => new Date(heure) }).request('/api/vente')
}

describe('GET /api/vente', () => {
  it('renvoie le plat, les dates, les formules et les parts restantes', async () => {
    await creerVente({ plat: 'Poulet citron', etat: 'fermee' })
    await creerVente()

    const reponse = await lireVente()

    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual({
      plat: 'Porc au caramel',
      dateVente: '2027-01-08',
      dateLimite: '2027-01-08T04:00:00.000Z',
      partsRestantes: 12,
      commandesOuvertes: true,
      formules: [
        { id: 3, nom: 'avec riz', prixXpf: 1000 },
        { id: 4, nom: 'sans riz', prixXpf: 1200 },
      ],
    })
  })

  it('répond 404 avec un code et un message sans vente ouverte', async () => {
    await creerVente({ etat: 'preparee' })
    await creerVente({ etat: 'fermee' })

    const reponse = await lireVente()

    expect(reponse.status).toBe(404)
    expect(await reponse.json()).toEqual({
      code: 'AUCUNE_VENTE',
      message: "Aucune vente n'est ouverte pour le moment.",
    })
  })

  it.each([
    ['17 h 59', '2027-01-07T17:59:00-10:00', true],
    ['18 h 00', '2027-01-07T18:00:00-10:00', false],
  ])('R04 : limite à 18 h, état des commandes à %s', async (_nom, heure, attendu) => {
    await creerVente()

    const reponse = await lireVente(heure)

    expect(await reponse.json()).toMatchObject({ commandesOuvertes: attendu })
  })

  it.each([
    [1, true],
    [0, false],
  ])('R04 : avec %i part restante, commandes ouvertes : %s', async (restantes, attendu) => {
    await creerVente({ restantes })

    const reponse = await lireVente()

    expect(await reponse.json()).toMatchObject({
      partsRestantes: restantes,
      commandesOuvertes: attendu,
    })
  })
})
