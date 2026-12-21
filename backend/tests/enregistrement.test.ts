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

    expect(commande).toMatchObject({ fraisLivraisonXpf: 0, totalXpf: 3300 })
    expect(await lireEtat()).toEqual({ restantes: 9, commandes: 1 })
    const { rows: commandes } = await base.query(
`SELECT nom_client, telephone, remise, lieu_depose, etat, frais_livraison_xpf, total_xpf, creee_le
       FROM commande`,
    )
    expect(commandes).toEqual([
      {
        nom_client: 'Client Exemple',
        telephone: '87000000',
        remise: 'parea',
        lieu_depose: 'Devant le magasin',
        etat: 'enregistree',
        frais_livraison_xpf: 0,
        total_xpf: 3300,
        creee_le: new Date('2027-01-06T12:00:00-10:00'),
      },
    ])
    const { rows: lignes } = await base.query(
      'SELECT formule_id, quantite, prix_unitaire_xpf FROM ligne ORDER BY formule_id',
    )
    expect(lignes).toEqual([
      { formule_id: AVEC_RIZ, quantite: 2, prix_unitaire_xpf: 1000 },
      { formule_id: SANS_RIZ, quantite: 1, prix_unitaire_xpf: 1300 },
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

  it("R07 : ne change rien si la base refuse l'enregistrement", async () => {
    await creerVente(base)

    // La base refuse un lieu de dépose pour un retrait.
    await expect(commander({ lieuDepose: 'Fitii' })).rejects.toThrow(/lieu_depose/)

    expect(await lireEtat()).toEqual({ restantes: 12, commandes: 0 })
  })

  it('R11 : compte et garde les frais de 2 parts livrées', async () => {
    await creerVente(base)

    const commande = await commander({
      remise: 'fare',
      lieuDepose: 'Devant le magasin',
      lignes: [{ formuleId: AVEC_RIZ, quantite: 2 }],
    })

    expect(commande).toMatchObject({ fraisLivraisonXpf: 100, totalXpf: 2100 })
    const { rows } = await base.query('SELECT frais_livraison_xpf, total_xpf FROM commande')
    expect(rows).toEqual([{ frais_livraison_xpf: 100, total_xpf: 2100 }])
  })

  it.each([null, '', '   '])('R11 : refuse une livraison déposée à « %s »', async (lieuDepose) => {
    await creerVente(base)

    await expect(commander({ remise: 'fare', lieuDepose })).rejects.toMatchObject({
      code: 'LIEU_MANQUANT',
    })
    expect(await lireEtat()).toEqual({ restantes: 12, commandes: 0 })
  })

  it('R04 : accepte une commande à 19 h 59, la refuse à 20 h 00', async () => {
    await creerVente(base)

    await commander({}, '2027-01-06T19:59:00-10:00')
    await expect(commander({}, '2027-01-06T20:00:00-10:00')).rejects.toMatchObject({
      code: 'COMMANDES_FERMEES',
    })

    expect(await lireEtat()).toEqual({ restantes: 11, commandes: 1 })
  })

  it('refuse une commande sans vente ouverte', async () => {
    await creerVente(base, { etat: 'fermee' })

    await expect(commander()).rejects.toMatchObject({ code: 'AUCUNE_VENTE' })
  })

  it('R17 : le même envoi reçu deux fois crée une seule commande', async () => {
    await creerVente(base)
    const envoi = {
      cleEnvoi: randomUUID(),
      lignes: [
        { formuleId: SANS_RIZ, quantite: 1 },
        { formuleId: AVEC_RIZ, quantite: 2 },
      ],
    }

    const premiere = await commander(envoi)
    const deuxieme = await commander(envoi)

    expect(deuxieme).toEqual(premiere)
    expect(await lireEtat()).toEqual({ restantes: 9, commandes: 1 })
  })

  it('R17 : confirme encore la commande quand la vente est épuisée, puis fermée', async () => {
    await creerVente(base, { restantes: 1 })
    const cleEnvoi = randomUUID()
    const premiere = await commander({ cleEnvoi })

    expect(await commander({ cleEnvoi }, '2027-01-06T20:01:00-10:00')).toEqual(premiere)
    await base.query("UPDATE vente SET etat = 'fermee'")
    expect(await commander({ cleEnvoi })).toEqual(premiere)

    expect(await lireEtat()).toEqual({ restantes: 0, commandes: 1 })
  })

  it('R17 : avec la même clé mais un contenu différent, la première commande compte', async () => {
    await creerVente(base)
    const cleEnvoi = randomUUID()
    const premiere = await commander({ cleEnvoi })

    const changee = await commander({
      cleEnvoi,
      remise: 'fare',
      lieuDepose: null,
      lignes: [{ formuleId: SANS_RIZ, quantite: 3 }],
    })

    expect(changee).toEqual(premiere)
    expect(await lireEtat()).toEqual({ restantes: 11, commandes: 1 })
  })

  it('R17 : deux envois différents du même client créent deux commandes', async () => {
    await creerVente(base)

    await commander()
    await commander()

    expect(await lireEtat()).toEqual({ restantes: 10, commandes: 2 })
  })

  it('R17 : un envoi refusé peut être renvoyé avec moins de parts', async () => {
    await creerVente(base, { restantes: 1 })
    const cleEnvoi = randomUUID()

    await expect(
      commander({ cleEnvoi, lignes: [{ formuleId: AVEC_RIZ, quantite: 2 }] }),
    ).rejects.toMatchObject({ code: 'PARTS_INSUFFISANTES' })
    await commander({ cleEnvoi })

    expect(await lireEtat()).toEqual({ restantes: 0, commandes: 1 })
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

  it('R18 : changer les frais de la vente ne change pas une commande déjà passée', async () => {
    await creerVente(base)
    await commander({ remise: 'parea', lieuDepose: 'Devant le magasin' })

    await base.query('UPDATE vente SET frais_livraison_xpf = 300, livraison_offerte_des = NULL')

    const { rows } = await base.query('SELECT frais_livraison_xpf, total_xpf FROM commande')
    expect(rows).toEqual([{ frais_livraison_xpf: 100, total_xpf: 1100 }])
  })
})
