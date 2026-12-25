import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'
import { annulerCommande, revoirCommande } from '../src/services/annulation.ts'
import { enregistrerCommande } from '../src/services/commande.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'
import { ouvrirSession } from '../src/services/session.ts'
import { creerVente } from './creer-vente.ts'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const EMPREINTE = empreinteMotDePasse(MOT_DE_PASSE)
const MIDI = new Date('2027-01-06T12:00:00-10:00')

let base: PGlite
let Cookie: string

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
  const session = await ouvrirSession(base, MOT_DE_PASSE, EMPREINTE, MIDI)
  Cookie = `session_gestion=${session!.jeton}`
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
})

afterAll(async () => {
  await base.close()
})

/** Une commande de 2 parts avec riz, livrée à Fare. Renvoie son jeton. */
async function commander(valeurs: Partial<Parameters<typeof enregistrerCommande>[1]> = {}) {
  const { jeton } = await enregistrerCommande(
    base,
    {
      cleEnvoi: randomUUID(),
      nomClient: 'Client Exemple',
      telephone: '87000000',
      remise: 'fare',
      lieuDepose: 'Devant le magasin',
      lignes: [{ formuleId: 1, quantite: 2 }],
      ...valeurs,
    },
    MIDI,
  )
  return jeton
}

/** `GET /ventes/1/commandes`, ou un geste : `POST /commandes/1/remise`. */
function demander(action: string, headers: Record<string, string> = { Cookie }) {
  const [method, chemin] = action.split(' ')
  const app = creerApp({ base, maintenant: () => MIDI, empreinteMotDePasse: EMPREINTE })
  return app.request(`/api/gestion${chemin}`, { method, headers })
}

const etats = async () => {
  const { rows } = await base.query<{ etat: string }>('SELECT etat FROM commande ORDER BY id')
  return rows.map(({ etat }) => etat)
}

describe('GET /api/gestion/ventes/:id/commandes', () => {
  it('R11, R14, R18 : donne à Chaze tout ce qu’il faut pour servir, sans le lien du client', async () => {
    await creerVente(base)
    await commander()
    // La vente change ensuite de prix et de frais : la commande garde les siens.
    await base.exec('UPDATE formule SET prix_xpf = 5000; UPDATE vente SET frais_livraison_xpf = 900')

    const reponse = await demander('GET /ventes/1/commandes')

    expect(reponse.status).toBe(200)
    expect(reponse.headers.get('Cache-Control')).toBe('no-store')
    expect(await reponse.json()).toEqual([
      {
        id: 1,
        etat: 'enregistree',
        nomClient: 'Client Exemple',
        telephone: '87000000',
        remise: 'fare',
        lieuDepose: 'Devant le magasin',
        lignes: [{ formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 }],
        fraisLivraisonXpf: 100,
        totalXpf: 2100,
      },
    ])
  })

  it('donne les commandes de cette vente seulement, dans l’ordre d’arrivée, annulées comprises', async () => {
    await creerVente(base)
    const jeton = await commander({ nomClient: 'Client A' })
    await commander({ nomClient: 'Client B', remise: 'maroe', lieuDepose: null })
    await annulerCommande(base, jeton, MIDI)
    await base.exec(`UPDATE vente SET etat = 'fermee'`)
    await creerVente(base)
    await commander({ nomClient: 'Client C', lignes: [{ formuleId: 3, quantite: 1 }] })

    expect(await (await demander('GET /ventes/1/commandes')).json()).toMatchObject([
      { nomClient: 'Client A', etat: 'annulee' },
      { nomClient: 'Client B', etat: 'enregistree', remise: 'maroe', lieuDepose: null },
    ])
    expect(await (await demander('GET /ventes/2/commandes')).json()).toMatchObject([
      { nomClient: 'Client C' },
    ])
  })

  it('suit l’heure d’arrivée, même si la base a enregistré les commandes dans un autre ordre', async () => {
    await creerVente(base)
    for (const nomClient of ['Client A', 'Client B', 'Client C']) await commander({ nomClient })
    await base.exec(`UPDATE commande SET creee_le = creee_le - interval '1 second' WHERE id = 3`)

    const commandes = (await (await demander('GET /ventes/1/commandes')).json()) as { id: number }[]

    expect(commandes.map(({ id }) => id)).toEqual([3, 1, 2])
  })

  it('R15 : une commande reste lisible sans les données du client', async () => {
    await creerVente(base)
    await commander()
    await base.exec('UPDATE commande SET nom_client = NULL, telephone = NULL, lieu_depose = NULL')

    expect(await (await demander('GET /ventes/1/commandes')).json()).toMatchObject([
      { nomClient: null, telephone: null, lieuDepose: null, totalXpf: 2100 },
    ])
  })

  it('donne une liste vide pour une vente sans commande', async () => {
    await creerVente(base)

    expect(await (await demander('GET /ventes/1/commandes')).json()).toEqual([])
  })
})

describe('Marquer une commande remise', () => {
  it('marque la commande, la remet en attente, et un renvoi ne change rien', async () => {
    await creerVente(base)
    await commander()
    await commander()

    for (const [geste, etat] of [
      ['remise', 'remise'],
      ['attente', 'enregistree'],
    ] as const) {
      for (let i = 0; i < 2; i++) {
        const reponse = await demander(`POST /commandes/2/${geste}`)
        expect(reponse.status).toBe(200)
        expect(await reponse.json()).toMatchObject([
          { id: 1, etat: 'enregistree' },
          { id: 2, etat },
        ])
      }
    }
  })

  it('marque aussi une commande dont la vente est fermée', async () => {
    await creerVente(base)
    await commander()
    await base.exec(`UPDATE vente SET etat = 'fermee'`)

    expect((await demander('POST /commandes/1/remise')).status).toBe(200)
    expect(await etats()).toEqual(['remise'])
  })

  it('R19 : le client ne peut plus annuler une commande remise', async () => {
    await creerVente(base)
    const jeton = await commander()
    await demander('POST /commandes/1/remise')

    await expect(annulerCommande(base, jeton, MIDI)).rejects.toMatchObject({
      code: 'ANNULATION_IMPOSSIBLE',
    })
  })

  it.each(['remise', 'attente'])('R12 : refuse « %s » pour une commande annulée', async (geste) => {
    await creerVente(base)
    await annulerCommande(base, await commander(), MIDI)

    const reponse = await demander(`POST /commandes/1/${geste}`)

    expect(reponse.status).toBe(409)
    expect(await reponse.json()).toEqual({
      code: 'COMMANDE_ANNULEE',
      message: 'Cette commande a été annulée.',
    })
    expect(await etats()).toEqual(['annulee'])
  })
})

describe('Annuler une commande pour un client', () => {
  const restantes = async () =>
    (await base.query<{ parts: number }>('SELECT parts_restantes AS parts FROM vente')).rows[0]!.parts

  it('R12 : annule la commande, et un renvoi ne rend pas les parts deux fois', async () => {
    await creerVente(base)
    const jeton = await commander()
    await commander()
    expect(await restantes()).toBe(8)

    for (let i = 0; i < 2; i++) {
      const reponse = await demander('POST /commandes/1/annulation')
      expect(reponse.status).toBe(200)
      expect(await reponse.json()).toMatchObject([
        { id: 1, etat: 'annulee' },
        { id: 2, etat: 'enregistree' },
      ])
      expect(await restantes()).toBe(10)
    }
    expect(await revoirCommande(base, jeton, MIDI)).toMatchObject({ etat: 'annulee', annulable: false })
  })

  it('R19 : la date limite et la fermeture arrêtent le client, pas Chaze', async () => {
    await creerVente(base)
    const jeton = await commander()
    await base.exec(`UPDATE vente SET etat = 'fermee', date_limite = '2027-01-05T20:00:00-10:00'`)
    await expect(annulerCommande(base, jeton, MIDI)).rejects.toMatchObject({ code: 'ANNULATION_FERMEE' })

    expect((await demander('POST /commandes/1/annulation')).status).toBe(200)

    expect(await etats()).toEqual(['annulee'])
    expect(await restantes()).toBe(12)
  })

  it('R08 : les parts rendues peuvent être commandées de nouveau', async () => {
    await creerVente(base, { restantes: 2 })
    await commander()
    await expect(commander()).rejects.toMatchObject({ code: 'PARTS_INSUFFISANTES' })

    await demander('POST /commandes/1/annulation')
    await commander()

    expect(await etats()).toEqual(['annulee', 'enregistree'])
    expect(await restantes()).toBe(0)
  })

  it('refuse une commande remise, puis l’accepte une fois remise en attente', async () => {
    await creerVente(base)
    await commander()
    await demander('POST /commandes/1/remise')

    const reponse = await demander('POST /commandes/1/annulation')

    expect(reponse.status).toBe(409)
    expect(await reponse.json()).toEqual({
      code: 'COMMANDE_REMISE',
      message: "Cette commande est déjà remise. Remettez-la en attente avant de l'annuler.",
    })
    expect([await etats(), await restantes()]).toEqual([['remise'], 10])
    await demander('POST /commandes/1/attente')
    expect((await demander('POST /commandes/1/annulation')).status).toBe(200)
  })

  it('R15 : annule aussi une commande sans les données du client', async () => {
    await creerVente(base)
    await commander()
    await base.exec('UPDATE commande SET nom_client = NULL, telephone = NULL, lieu_depose = NULL')

    const reponse = await demander('POST /commandes/1/annulation')

    expect(await reponse.json()).toMatchObject([{ etat: 'annulee', nomClient: null }])
  })
})

describe('Les commandes, demandes inhabituelles', () => {
  it.each(['2', '0', '-1', '1.5', 'abc', '99999999999', '1e0'])(
    'répond 404 pour le numéro « %s »',
    async (id) => {
      await creerVente(base)
      await commander()

      const liste = await demander(`GET /ventes/${id}/commandes`)
      expect([liste.status, await liste.json()]).toMatchObject([404, { code: 'VENTE_INCONNUE' }])
      for (const geste of ['remise', 'attente', 'annulation']) {
        const reponse = await demander(`POST /commandes/${id}/${geste}`)
        expect([reponse.status, await reponse.json()]).toMatchObject([404, { code: 'COMMANDE_INCONNUE' }])
      }
      expect(await etats()).toEqual(['enregistree'])
    },
  )

  it.each([
    'GET /ventes/1/commandes',
    'POST /commandes/1/remise',
    'POST /commandes/1/attente',
    'POST /commandes/1/annulation',
  ])(
    'R14 : %s demande une session',
    async (action) => {
      await creerVente(base)
      await commander()

      const reponse = await demander(action, {})

      expect(reponse.status).toBe(401)
      expect(await reponse.json()).toMatchObject({ code: 'CONNEXION_REQUISE' })
      expect(await etats()).toEqual(['enregistree'])
    },
  )
})
