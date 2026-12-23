import { describe, expect, it } from 'vitest'
import { jetonDeLAdresse } from '../src/adresse.ts'

const JETON = '9b2e6f1c-7d4a-4e8b-a3c5-1f0d2e3b4c5a'

describe('L’adresse de la page', () => {
  it.each([`/commande/${JETON}`, `/commande/${JETON}/`])('lit le jeton de « %s »', (chemin) => {
    expect(jetonDeLAdresse(chemin)).toBe(JETON)
  })

  it.each(['/', '/commande', '/commande/', `/commande/${JETON}/autre`, `/autre/${JETON}`])(
    'ne trouve pas de jeton dans « %s » : c’est la page de la vente',
    (chemin) => {
      expect(jetonDeLAdresse(chemin)).toBeNull()
    },
  )
})
