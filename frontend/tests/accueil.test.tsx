import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Accueil } from '../src/Accueil.tsx'

afterEach(() => {
  cleanup()
})

describe("La page d'accueil", () => {
  it('affiche le nom de Chaze en titre', () => {
    render(<Accueil />)

    expect(screen.getByRole('heading', { level: 1, name: 'Chaze' })).toBeDefined()
  })
})
