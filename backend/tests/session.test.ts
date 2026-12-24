import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { migrer } from '../src/base/migrer.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'
import { fermerSession, ouvrirSession, sessionValable } from '../src/services/session.ts'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const EMPREINTE = empreinteMotDePasse(MOT_DE_PASSE)
const DEBUT = '2027-01-06T12:00:00-10:00'
const FIN = '2027-02-05T12:00:00-10:00'

let base: PGlite

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE session_gestion')
})

afterAll(async () => {
  await base.close()
})

async function ouvrir(heure = DEBUT) {
  const session = await ouvrirSession(base, MOT_DE_PASSE, EMPREINTE, new Date(heure))
  return session!.jeton
}

const valable = (jeton: string, heure = DEBUT, empreinte = EMPREINTE) =>
  sessionValable(base, jeton, empreinte, new Date(heure))

async function lireSessions() {
  return (await base.query('SELECT * FROM session_gestion')).rows
}

describe('Une session de la gestion', () => {
  it('R14 : s’ouvre pour 30 jours avec le bon mot de passe', async () => {
    const session = await ouvrirSession(base, MOT_DE_PASSE, EMPREINTE, new Date(DEBUT))

    expect(session!.expireLe).toEqual(new Date(FIN))
    expect(await valable(session!.jeton)).toBe(true)
  })

  it('R14 : ne s’ouvre pas avec un autre mot de passe, ni sans mot de passe configuré', async () => {
    const maintenant = new Date(DEBUT)

    expect(await ouvrirSession(base, 'k7mp-x4qd-9wtr-h2nc', EMPREINTE, maintenant)).toBeNull()
    expect(await ouvrirSession(base, MOT_DE_PASSE, '', maintenant)).toBeNull()
    expect(await lireSessions()).toEqual([])
  })

  it('R14 : la base ne contient ni le jeton ni le mot de passe', async () => {
    const jeton = await ouvrir()

    const contenu = JSON.stringify(await lireSessions())

    expect(contenu).toMatch(/"empreinte":"[0-9a-f]{64}"/)
    expect(contenu).not.toContain(jeton)
    expect(contenu).not.toContain(EMPREINTE)
  })

  it('R14 : expire à la seconde près', async () => {
    const jeton = await ouvrir()

    expect(await valable(jeton, '2027-02-05T11:59:59-10:00')).toBe(true)
    expect(await valable(jeton, FIN)).toBe(false)
  })

  it('R14 : refuse un jeton vide, inventé ou abîmé', async () => {
    const jeton = await ouvrir()

    for (const faux of ['', 'inventé', jeton.slice(1), `${jeton}a`]) {
      expect(await valable(faux)).toBe(false)
    }
  })

  it('R14 : une fois fermée, ne sert plus, et les autres appareils restent connectés', async () => {
    const telephone = await ouvrir()
    const ordinateur = await ouvrir()

    await fermerSession(base, telephone, EMPREINTE)

    expect(await valable(telephone)).toBe(false)
    expect(await valable(ordinateur)).toBe(true)
  })

  it('R14 : changer le mot de passe ferme toutes les sessions', async () => {
    const jeton = await ouvrir()

    expect(await valable(jeton, DEBUT, empreinteMotDePasse('9wtr-h2nb-k7mp-x4qd'))).toBe(false)
    expect(await valable(jeton, DEBUT, '')).toBe(false)
  })

  it('une nouvelle session efface celles qui ont expiré, et elles seules', async () => {
    await ouvrir()
    const recente = await ouvrir('2027-01-20T12:00:00-10:00')

    await ouvrir(FIN)

    expect(await lireSessions()).toHaveLength(2)
    expect(await valable(recente, FIN)).toBe(true)
  })
})
