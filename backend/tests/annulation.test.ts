import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { migrer } from '../src/base/migrer.ts'
import { annulerCommande } from '../src/services/annulation.ts'
import { enregistrerCommande } from '../src/services/commande.ts'
import { creerVente } from './creer-vente.ts'

const MIDI = '2027-01-06T12:00:00-10:00'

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

/** Une commande de 2 parts avec riz et 1 sans riz, à retirer à Maroe. Renvoie son jeton. */
async function commander() {
  const { jeton } = await enregistrerCommande(
    base,
    {
      cleEnvoi: randomUUID(),
      nomClient: 'Client Exemple',
      telephone: '87000000',
      remise: 'maroe',
      lieuDepose: null,
      lignes: [
        { formuleId: 1, quantite: 2 },
        { formuleId: 2, quantite: 1 },
      ],
    },
    new Date(MIDI),
  )
  return jeton
}

const annuler = (jeton: string, heure = MIDI) => annulerCommande(base, jeton, new Date(heure))

async function lireEtat() {
  const { rows } = await base.query(
    `SELECT v.parts_restantes AS restantes, c.etat
     FROM vente v JOIN commande c ON c.vente_id = v.id
     ORDER BY c.id`,
  )
  return rows
}

describe('Annuler une commande', () => {
  it('R12 : annule la commande et rend ses parts à la vente', async () => {
    await creerVente(base)
    const jeton = await commander()

    const commande = await annuler(jeton)

    expect(commande).toMatchObject({ jeton, etat: 'annulee', totalXpf: 3300 })
    expect(await lireEtat()).toEqual([{ restantes: 12, etat: 'annulee' }])
  })

  it('R12 : annuler deux fois ne rend pas les parts deux fois', async () => {
    await creerVente(base)
    const jeton = await commander()

    const premiere = await annuler(jeton)
    const seconde = await annuler(jeton)

    expect(seconde).toEqual(premiere)
    expect(await lireEtat()).toEqual([{ restantes: 12, etat: 'annulee' }])
  })

  it('R19 : accepte une annulation à 19 h 59, la refuse à 20 h 00', async () => {
    await creerVente(base)
    const avant = await commander()
    const apres = await commander()

    await annuler(avant, '2027-01-06T19:59:59-10:00')
    await expect(annuler(apres, '2027-01-06T20:00:00-10:00')).rejects.toMatchObject({
      code: 'ANNULATION_FERMEE',
    })

    expect(await lireEtat()).toEqual([
      { restantes: 9, etat: 'annulee' },
      { restantes: 9, etat: 'enregistree' },
    ])
  })

  it('R12 : une annulation renvoyée après la limite retrouve la commande annulée', async () => {
    await creerVente(base)
    const jeton = await commander()
    await annuler(jeton, '2027-01-06T19:59:00-10:00')

    const renvoi = await annuler(jeton, '2027-01-06T20:01:00-10:00')

    expect(renvoi).toMatchObject({ etat: 'annulee' })
    expect(await lireEtat()).toEqual([{ restantes: 12, etat: 'annulee' }])
  })

  it.each([
    ['prete', 'Cette commande est déjà prête : elle ne peut plus être annulée.'],
    ['remise', 'Cette commande est déjà remise : elle ne peut plus être annulée.'],
  ])('refuse d’annuler une commande %s, sans rien changer', async (etat, message) => {
    await creerVente(base)
    const jeton = await commander()
    await base.query('UPDATE commande SET etat = $1', [etat])

    await expect(annuler(jeton)).rejects.toMatchObject({ code: 'ANNULATION_IMPOSSIBLE', message })

    expect(await lireEtat()).toEqual([{ restantes: 9, etat }])
  })

  it('R04 : refuse d’annuler quand la gestion a fermé la vente avant la limite', async () => {
    await creerVente(base)
    const jeton = await commander()
    await base.exec(`UPDATE vente SET etat = 'fermee'`)

    await expect(annuler(jeton)).rejects.toMatchObject({ code: 'ANNULATION_FERMEE' })

    expect(await lireEtat()).toEqual([{ restantes: 9, etat: 'enregistree' }])
  })

  it('R08 : les parts rendues rouvrent une vente complète', async () => {
    await creerVente(base, { restantes: 3 })
    const jeton = await commander()
    await expect(commander()).rejects.toMatchObject({ code: 'PARTS_INSUFFISANTES' })

    await annuler(jeton)
    await commander()

    expect(await lireEtat()).toEqual([
      { restantes: 0, etat: 'annulee' },
      { restantes: 0, etat: 'enregistree' },
    ])
  })

  it('R08 : la seule commande annulée, la vente retrouve son total, pas plus', async () => {
    await creerVente(base, { restantes: 20 })
    const jeton = await commander()

    await annuler(jeton)
    await annuler(jeton)

    expect(await lireEtat()).toEqual([{ restantes: 20, etat: 'annulee' }])
  })

  it('renvoie null pour un jeton inconnu', async () => {
    await creerVente(base)
    await commander()

    expect(await annuler(randomUUID())).toBeNull()
    expect(await lireEtat()).toEqual([{ restantes: 9, etat: 'enregistree' }])
  })
})
