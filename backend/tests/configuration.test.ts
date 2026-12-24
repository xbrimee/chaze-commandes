import { describe, expect, it } from 'vitest'
import { lireEmpreinte } from '../src/configuration.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'

const EMPREINTE = empreinteMotDePasse('k7mp-x4qd-9wtr-h2nb')

describe('GESTION_EMPREINTE', () => {
  it('garde l’empreinte, ou rien si la gestion n’est pas configurée', () => {
    expect(lireEmpreinte(` ${EMPREINTE}\n`)).toBe(EMPREINTE)
    expect(lireEmpreinte(undefined)).toBe('')
    expect(lireEmpreinte(' ')).toBe('')
  })

  it('R14 : arrête le démarrage si c’est le mot de passe lui-même, sans l’écrire', () => {
    const lire = () => lireEmpreinte('k7mp-x4qd-9wtr-h2nb')

    expect(lire).toThrow(/npm run mot-de-passe/)
    expect(lire).not.toThrow(/k7mp/)
  })
})
