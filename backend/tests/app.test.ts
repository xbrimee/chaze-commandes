import { HTTPException } from 'hono/http-exception'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { creerApp } from '../src/app.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /api/sante', () => {
  it("répond que l'API fonctionne", async () => {
    const reponse = await creerApp().request('/api/sante')

    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual({ statut: 'ok' })
  })
})

describe('Les erreurs', () => {
  it('répond 404 au format commun sur une adresse inconnue', async () => {
    const reponse = await creerApp().request('/api/inconnue')

    expect(reponse.status).toBe(404)
    expect(await reponse.json()).toEqual({
      code: 'ROUTE_INCONNUE',
      message: "Cette adresse n'existe pas.",
    })
  })

  it("garde le message d'une erreur prévue", async () => {
    const app = creerApp()
    app.get('/refus', () => {
      throw new HTTPException(403, { message: 'Accès réservé.' })
    })

    const reponse = await app.request('/refus')

    expect(reponse.status).toBe(403)
    expect(await reponse.json()).toEqual({ code: 'REQUETE_REFUSEE', message: 'Accès réservé.' })
  })

  it("ne montre jamais le détail d'une erreur imprévue", async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = creerApp()
    app.get('/panne', () => {
      throw new Error('mot de passe de la base : secret')
    })

    const reponse = await app.request('/panne')

    expect(reponse.status).toBe(500)
    expect(await reponse.text()).not.toContain('secret')
    expect(journal).toHaveBeenCalledOnce()
  })
})
