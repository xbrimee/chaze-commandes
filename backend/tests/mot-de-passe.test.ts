import { describe, expect, it } from 'vitest'
import {
  empreinteMotDePasse,
  motDePasseCorrect,
  tirerMotDePasse,
} from '../src/services/mot-de-passe.ts'

const EXEMPLE = 'k7mp-x4qd-9wtr-h2nb'

describe('Le mot de passe de la gestion', () => {
  it('R14 : est tiré parmi 32 signes, 16 fois, sans signes qui se confondent', () => {
    const tirages = Array.from({ length: 500 }, tirerMotDePasse)

    // 32 puissance 16, c'est 80 bits : trop pour essayer toutes les possibilités (D15).
    for (const tirage of tirages) expect(tirage).toMatch(/^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){3}$/)
    expect(new Set(tirages).size).toBe(500)
    expect(new Set(tirages.join('').replaceAll('-', '')).size).toBe(32)
  })

  it.each([
    ['tel quel', EXEMPLE],
    ['en majuscules', 'K7MP-X4QD-9WTR-H2NB'],
    ['sans ses tirets', 'k7mpx4qd9wtrh2nb'],
    ['collé avec des espaces', ' k7mp x4qd\u00a09wtr h2nb\n'],
    ['avec les tirets longs d’un téléphone', 'k7mp–x4qd—9wtr–h2nb'],
  ])('accepte le mot de passe %s', (_cas, saisie) => {
    expect(motDePasseCorrect(saisie, empreinteMotDePasse(EXEMPLE))).toBe(true)
  })

  it.each(['', '-', 'k7mp-x4qd-9wtr-h2nc', 'k7mp-x4qd-9wtr', `${EXEMPLE}2`])(
    'R14 : refuse « %s »',
    (saisie) => {
      expect(motDePasseCorrect(saisie, empreinteMotDePasse(EXEMPLE))).toBe(false)
    },
  )

  it('R14 : refuse tout si l’empreinte de la configuration est vide ou abîmée', () => {
    expect(motDePasseCorrect(EXEMPLE, '')).toBe(false)
    expect(motDePasseCorrect(EXEMPLE, empreinteMotDePasse(EXEMPLE).slice(1))).toBe(false)
  })
})
