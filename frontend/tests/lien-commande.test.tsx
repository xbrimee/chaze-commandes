import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LienCommande } from '../src/LienCommande.tsx'

const JETON = '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a'

/** Remplace le presse-papiers du navigateur, ou le retire avec null. */
function pressePapiers(ecrire: ((texte: string) => Promise<void>) | null) {
  const writeText = ecrire && vi.fn(ecrire)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  })
  return writeText
}

afterEach(cleanup)

describe('Le lien de la commande', () => {
  it('montre l’adresse complète du lien, à garder', () => {
    render(<LienCommande jeton={JETON} />)

    const lien = screen.getByRole('link')
    expect(lien.textContent).toBe(`${location.origin}/commande/${JETON}`)
    expect(lien.getAttribute('href')).toBe(`/commande/${JETON}`)
  })

  it('copie le lien, et le dit', async () => {
    const ecrire = pressePapiers(() => Promise.resolve())
    render(<LienCommande jeton={JETON} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }))
    })

    expect(ecrire).toHaveBeenCalledWith(`${location.origin}/commande/${JETON}`)
    expect(screen.getByRole('status').textContent).toBe('Lien copié.')
  })

  it.each([
    ['refusée', () => Promise.reject(new Error('NotAllowedError'))],
    ['impossible', null],
  ])('explique quoi faire quand la copie est %s', async (_cas, ecrire) => {
    pressePapiers(ecrire)
    render(<LienCommande jeton={JETON} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }))
    })

    expect(screen.getByRole('status').textContent).toBe('La copie n’a pas marché : copiez le lien à la main.')
  })
})
