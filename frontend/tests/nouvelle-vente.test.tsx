import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NouvelleVente, type Brouillon } from '../src/NouvelleVente.tsx'

const SAISIE: Brouillon = {
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  limiteJour: '2027-01-06',
  limiteHeure: '20:00',
  parts: '20',
  frais: '100',
  offerteDes: '3',
  formules: [
    { nom: 'avec riz', prix: '1000' },
    { nom: 'sans riz', prix: '1300' },
  ],
}

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const COUPURE = new TypeError('Failed to fetch')
const REFUS = (champs: Record<string, string>) =>
  json({ code: 'DEMANDE_INVALIDE', message: 'Certains champs sont à corriger.', champs }, 400)

const bouton = (name: string) => screen.getByRole('button', { name })
const champ = (nom: string) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string, value: string) => fireEvent.change(champ(nom), { target: { value } })
const envoyer = () => fireEvent.click(bouton('Préparer la vente'))

function ouvrir(...reponses: (Response | Error | Promise<Response>)[]) {
  const appels = vi.fn<typeof fetch>()
  for (const reponse of reponses) {
    if (reponse instanceof Error) appels.mockRejectedValueOnce(reponse)
    else appels.mockReturnValueOnce(Promise.resolve(reponse))
  }
  vi.stubGlobal('fetch', appels)
  const suites = { annuler: vi.fn(), preparee: vi.fn(), fermee: vi.fn() }
  function Page() {
    const [saisie, modifier] = useState(SAISIE)
    return <NouvelleVente saisie={saisie} modifier={modifier} {...suites} />
  }
  render(<Page />)
  const envois = () =>
    appels.mock.calls.filter(([, options]) => options?.method === 'POST').map(([, options]) => JSON.parse(options!.body as string))
  return { ...suites, appels, envois }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Préparer une vente', () => {
  it('R02, R03, R04 : envoie ce qui est écrit, une seule fois', async () => {
    const { envois, preparee } = ouvrir(json({ id: 1 }, 201))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Préparer une vente' }))

    ecrire('Plat', 'Poulet citron')
    ecrire('Heure de Tahiti', '18:30')
    fireEvent.click(bouton('Ajouter une formule'))
    ecrire('Formule 3', 'végétarien')
    ecrire('Prix en francs, formule 3', '900')
    fireEvent.click(bouton('Retirer la formule 1'))
    envoyer()
    fireEvent.click(bouton('Envoi…'))

    await waitFor(() => expect(preparee).toHaveBeenCalledOnce())
    expect(envois()).toEqual([
      {
        cleEnvoi: expect.any(String),
        plat: 'Poulet citron',
        dateVente: '2027-01-08',
        dateLimite: '2027-01-06T18:30:00-10:00',
        parts: 20,
        livraison: { fraisXpf: 100, offerteDes: 3 },
        formules: [
          { nom: 'sans riz', prixXpf: 1300 },
          { nom: 'végétarien', prixXpf: 900 },
        ],
      },
    ])
  })

  it('R02 : montre chaque message sous son champ, et rend le premier à corriger', async () => {
    ouvrir(REFUS({ 'formules.1.nom': 'Une autre formule porte déjà ce nom.', dateLimite: 'Cette date limite est déjà passée.' }))

    envoyer()

    expect((await screen.findByRole('alert')).textContent).toBe('Certains champs sont à corriger.')
    const limite = [champ('Commandes jusqu’au'), champ('Heure de Tahiti')]
    expect(document.activeElement).toBe(limite[0])
    for (const [i, message] of [
      [limite[0]!, 'Cette date limite est déjà passée.'],
      [limite[1]!, 'Cette date limite est déjà passée.'],
      [champ('Formule 2'), 'Une autre formule porte déjà ce nom.'],
    ] as const) {
      expect(i.getAttribute('aria-invalid')).toBe('true')
      expect(document.getElementById(i.getAttribute('aria-describedby')!)!.textContent).toBe(message)
    }

    // Pendant la correction, le focus ne saute pas au champ suivant à la première lettre.
    limite[1]!.focus()
    ecrire('Heure de Tahiti', '21:00')
    expect(limite[0]!.getAttribute('aria-invalid')).toBeNull()
    expect(document.activeElement).toBe(limite[1])
    // Les rangs changent : le message de la formule 2 ne doit pas passer sous une autre.
    fireEvent.click(bouton('Retirer la formule 1'))
    expect(champ('Formule 1').getAttribute('aria-invalid')).toBeNull()
  })

  it('R02 : corriger un champ retire aussi le message d’un autre qui en dépendait', async () => {
    ouvrir(
      REFUS({
        dateLimite: 'La date limite est au plus tard le jour de la vente.',
        'formules.1.nom': 'Une autre formule porte déjà ce nom.',
        'formules.2.nom': 'Indiquez le nom de la formule.',
      }),
    )
    fireEvent.click(bouton('Ajouter une formule'))
    envoyer()
    await screen.findByRole('alert')
    const refuse = (nom: string) => champ(nom).getAttribute('aria-invalid') === 'true'

    ecrire('Formule 1', 'végétarien')
    expect([refuse('Formule 2'), refuse('Formule 3'), refuse('Heure de Tahiti')]).toEqual([false, true, true])
    ecrire('Jour de la vente', '2027-01-09')
    expect([refuse('Heure de Tahiti'), refuse('Formule 3')]).toEqual([false, true])
  })

  it('R11 : la consigne de la livraison offerte est lue avec son champ, et avec son message', async () => {
    ouvrir(REFUS({ 'livraison.offerteDes': 'Indiquez un nombre entier, entre 1 et 1000.' }))
    const lu = () =>
      champ('Offerte dès (parts)')
        .getAttribute('aria-describedby')
        ?.split(' ')
        .map((id) => document.getElementById(id)?.textContent)
    const consigne = 'Laissez « Offerte dès » vide si elle ne l’est jamais.'
    expect(lu()).toEqual([consigne])

    envoyer()
    await screen.findByRole('alert')

    expect(lu()).toEqual(['Indiquez un nombre entier, entre 1 et 1000.', consigne])
  })

  it('R03 : garde toujours une formule, et en propose 10 au plus', () => {
    ouvrir()

    fireEvent.click(bouton('Retirer la formule 2'))
    expect(document.activeElement).toBe(bouton('Ajouter une formule'))
    expect(screen.queryByRole('button', { name: /Retirer/ })).toBeNull()
    for (let i = 1; i < 10; i++) fireEvent.click(bouton('Ajouter une formule'))

    expect(document.activeElement).toBe(champ('Formule 10'))
    expect(screen.queryByRole('button', { name: 'Ajouter une formule' })).toBeNull()
    fireEvent.click(bouton('Retirer la formule 4'))
    expect(document.activeElement).toBe(bouton('Ajouter une formule'))
  })

  it('R17 : après une réponse perdue, renvoie la même clé, sauf si la vente a changé', async () => {
    const { envois, preparee } = ouvrir(COUPURE, COUPURE, json({ id: 1 }, 201))
    for (let i = 0; i < 2; i++) {
      envoyer()
      expect((await screen.findByRole('alert')).textContent).toMatch(/^La réponse n’est pas arrivée/)
    }
    expect(champ('Plat').value).toBe('Porc au caramel')
    ecrire('Plat', 'Poulet citron')
    envoyer()

    await waitFor(() => expect(preparee).toHaveBeenCalledOnce())
    const cles = envois().map(({ cleEnvoi }) => cleEnvoi)
    expect(cles[1]).toBe(cles[0])
    expect(cles[2]).not.toBe(cles[0])
  })

  it('R14 : signale une session expirée', async () => {
    const { fermee } = ouvrir(json({ code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour continuer.' }, 401))

    envoyer()

    await waitFor(() => expect(fermee).toHaveBeenCalledOnce())
  })
})
