import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Connexion } from '../src/Connexion.tsx'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const OUVERTE = { connecte: true }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const bouton = (name: string) => screen.getByRole('button', { name })
const champ = () => screen.getByLabelText<HTMLInputElement>('Mot de passe')

/** Affiche la connexion et envoie le mot de passe. Les réponses arrivent dans l'ordre. */
function connecter(motDePasse: string, ...reponses: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', appels)
  const ouverte = vi.fn()
  render(<Connexion ouverte={ouverte} />)
  fireEvent.change(champ(), { target: { value: motDePasse } })
  fireEvent.click(bouton('Se connecter'))
  return { appels, ouverte }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('La connexion à la gestion', () => {
  it('R14 : envoie le mot de passe, et n’ouvre l’espace qu’avec l’accord du serveur', async () => {
    const { appels, ouverte } = connecter(MOT_DE_PASSE, json(OUVERTE))
    expect(ouverte).not.toHaveBeenCalled()

    await waitFor(() => expect(ouverte).toHaveBeenCalledOnce())

    const [adresse, options] = appels.mock.calls[0]!
    expect([adresse, options?.method]).toEqual(['/api/gestion/connexion', 'POST'])
    expect(JSON.parse(options?.body as string)).toEqual({ motDePasse: MOT_DE_PASSE })
  })

  it('R14 : après un refus, montre le message et rend le champ à corriger', async () => {
    const message = 'Ce mot de passe n’est pas le bon.'
    const { ouverte } = connecter('faux', json({ code: 'MOT_DE_PASSE_INCORRECT', message }, 401))

    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(ouverte).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(champ())
    expect(champ().getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(champ(), { target: { value: 'autre' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('n’accuse pas la saisie quand la gestion n’est pas configurée', async () => {
    const message = 'La gestion n’a pas encore de mot de passe sur le serveur.'
    connecter(MOT_DE_PASSE, json({ code: 'GESTION_FERMEE', message }, 403))

    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(champ().getAttribute('aria-invalid')).toBeNull()
  })

  it.each([
    ['une coupure', new TypeError('Failed to fetch')],
    ['une panne', json({ code: 'ERREUR_INTERNE', message: 'Un problème est survenu.' }, 500)],
    ['une réponse inattendue', json({})],
  ])('après %s, garde la saisie et laisse réessayer', async (_cas, reponse) => {
    const { ouverte } = connecter(MOT_DE_PASSE, reponse, json(OUVERTE))

    expect((await screen.findByRole('alert')).textContent).toMatch(/puis réessayez/)
    expect(champ().value).toBe(MOT_DE_PASSE)
    expect(champ().getAttribute('aria-invalid')).toBeNull()
    fireEvent.click(bouton('Se connecter'))

    await waitFor(() => expect(ouverte).toHaveBeenCalledOnce())
  })

  it('n’envoie qu’une fois pendant l’attente', () => {
    const { appels } = connecter(MOT_DE_PASSE, new Promise<Response>(() => {}))

    fireEvent.click(bouton('Connexion…'))

    expect(appels).toHaveBeenCalledOnce()
  })

  it('aide le gestionnaire de mots de passe, et laisse relire la saisie', () => {
    render(<Connexion ouverte={() => {}} />)
    expect([champ().type, champ().autocomplete]).toEqual(['password', 'current-password'])
    expect(document.querySelector<HTMLInputElement>('[autocomplete=username]')!.value).toBe('Chaze')

    fireEvent.click(bouton('Afficher le mot de passe'))

    expect(champ().type).toBe('text')
    expect(bouton('Masquer le mot de passe')).toBeTruthy()
  })
})
