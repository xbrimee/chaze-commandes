import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { migrer } from '../src/base/migrer.ts'
import { enregistrerCommande, type DemandeCommande } from '../src/services/commande.ts'
import { creerVente } from './creer-vente.ts'

const AVEC_RIZ = 1
const SANS_RIZ = 2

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

function commander(valeurs: Partial<DemandeCommande> = {}, heure = '2027-01-06T12:00:00-10:00') {
  const demande: DemandeCommande = {
    cleEnvoi: randomUUID(),
    nomClient: 'Client Exemple',
    telephone: '87000000',
    remise: 'maroe',
    lieuDepose: null,
    lignes: [{ formuleId: AVEC_RIZ, quantite: 1 }],
    ...valeurs,
  }
  return enregistrerCommande(base, demande, new Date(heure))
}

async function lireEtat() {
  const { rows } = await base.query(
    `SELECT parts_restantes AS restantes, (SELECT count(*)::int FROM commande) AS commandes
     FROM vente`,
  )
  return rows[0]
}

describe('Enregistrer une commande', () => {
  it('garde la commande et ses lignes, et retire ses parts du stock', async () => {
    await creerVente(base)

    const commande = await commander({
      remise: 'parea',
      lieuDepose: 'Devant le magasin',
      lignes: [
        { formuleId: AVEC_RIZ, quantite: 2 },
        { formuleId: SANS_RIZ, quantite: 1 },
      ],
    })

    expect(commande.totalXpf).toBe(3200)
    expect(await lireEtat()).toEqual({ restantes: 9, commandes: 1 })
    const { rows: commandes } = await base.query(
      'SELECT nom_client, telephone, remise, lieu_depose, etat, total_xpf, creee_le FROM commande',
    )
    expect(commandes).toEqual([
      {
        nom_client: 'Client Exemple',
        telephone: '87000000',
        remise: 'parea',
        lieu_depose: 'Devant le magasin',
        etat: 'enregistree',
        total_xpf: 3200,
        creee_le: new Date('2027-01-06T12:00:00-10:00'),
      },
    ])
    const { rows: lignes } = await base.query(
      'SELECT formule_id, quantite, prix_unitaire_xpf FROM ligne ORDER BY formule_id',
    )
    expect(lignes).toEqual([
      { formule_id: AVEC_RIZ, quantite: 2, prix_unitaire_xpf: 1000 },
      { formule_id: SANS_RIZ, quantite: 1, prix_unitaire_xpf: 1200 },
    ])
  })

  it('R07 : il reste 2 parts et 3 sont demandées, rien ne change', async () => {
    await creerVente(base, { restantes: 2 })
    const lignes = [
      { formuleId: AVEC_RIZ, quantite: 2 },
      { formuleId: SANS_RIZ, quantite: 1 },
    ]

    await expect(commander({ lignes })).rejects.toMatchObject({
      code: 'PARTS_INSUFFISANTES',
      message: 'Il ne reste que 2 parts.',
    })
    expect(await lireEtat()).toEqual({ restantes: 2, commandes: 0 })
  })

  it('R07 : accepte de prendre toutes les dernières parts', async () => {
    await creerVente(base, { restantes: 2 })

    await commander({ lignes: [{ formuleId: AVEC_RIZ, quantite: 2 }] })

    expect(await lireEtat()).toEqual({ restantes: 0, commandes: 1 })
    await expect(commander()).rejects.toMatchObject({ message: 'Il ne reste plus de part.' })
  })

  it("R07 : rend les parts si l'enregistrement échoue ensuite", async () => {
    await creerVente(base)

    // La base refuse un lieu de dépose pour un retrait, après la réservation.
    await expect(commander({ lieuDepose: 'Fitii' })).rejects.toThrow(/lieu_depose/)

    expect(await lireEtat()).toEqual({ restantes: 12, commandes: 0 })
  })

  it.each([null, '', '   '])('R11 : refuse une livraison déposée à « %s »', async (lieuDepose) => {
    await creerVente(base)

    await expect(commander({ remise: 'fare', lieuDepose })).rejects.toMatchObject({
      code: 'LIEU_MANQUANT',
    })
    expect(await lireEtat()).toEqual({ restantes: 12, commandes: 0 })
  })

  it('R04 : accepte une commande à 17 h 59, la refuse à 18 h 00', async () => {
    await creerVente(base)

    await commander({}, '2027-01-07T17:59:00-10:00')
    await expect(commander({}, '2027-01-07T18:00:00-10:00')).rejects.toMatchObject({
      code: 'COMMANDES_FERMEES',
    })

    expect(await lireEtat()).toEqual({ restantes: 11, commandes: 1 })
  })

  it('refuse une commande sans vente ouverte', async () => {
    await creerVente(base, { etat: 'fermee' })

    await expect(commander()).rejects.toMatchObject({ code: 'AUCUNE_VENTE' })
  })

  it("R18 : changer le prix d'une formule ne change pas une commande déjà passée", async () => {
    await creerVente(base)
    await commander()

    await base.query('UPDATE formule SET prix_xpf = 1500 WHERE id = $1', [AVEC_RIZ])

    const { rows } = await base.query(
      'SELECT total_xpf, prix_unitaire_xpf FROM commande JOIN ligne ON commande_id = commande.id',
    )
    expect(rows).toEqual([{ total_xpf: 1000, prix_unitaire_xpf: 1000 }])
  })
})
