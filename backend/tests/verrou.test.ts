import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BaseOccupee, prendreVerrou } from '../src/base/verrou.ts'

let dossier: string
let verrou: string

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'verrou-'))
  verrou = join(dossier, 'donnees.verrou')
})

afterEach(() => {
  rmSync(dossier, { recursive: true, force: true })
})

/** Le numéro d'un programme qui vient de s'arrêter. */
function pidArrete() {
  return spawnSync(process.execPath, ['-e', '']).pid
}

describe('Un seul programme à la fois dans la base de développement', () => {
  it('prend le verrou quand la base est libre', () => {
    prendreVerrou(verrou)

    expect(readFileSync(verrou, 'utf8')).toBe(String(process.pid))
  })

  it('refuse quand un programme en marche tient déjà le verrou', () => {
    writeFileSync(verrou, String(process.pid))

    expect(() => prendreVerrou(verrou)).toThrow(BaseOccupee)
  })

  it("reprend le verrou d'un programme coupé sans l'avoir retiré", () => {
    writeFileSync(verrou, String(pidArrete()))

    prendreVerrou(verrou)

    expect(readFileSync(verrou, 'utf8')).toBe(String(process.pid))
  })

  it('reprend un verrou illisible', () => {
    writeFileSync(verrou, '')

    prendreVerrou(verrou)

    expect(readFileSync(verrou, 'utf8')).toBe(String(process.pid))
  })

  it('retire le verrou une fois le travail fini, et la base redevient libre', () => {
    const liberer = prendreVerrou(verrou)

    liberer()

    expect(existsSync(verrou)).toBe(false)
    expect(() => prendreVerrou(verrou)).not.toThrow()
  })

  it("ne retire pas le verrou qu'un autre programme a repris", () => {
    const liberer = prendreVerrou(verrou)
    writeFileSync(verrou, '999999')

    liberer()

    expect(readFileSync(verrou, 'utf8')).toBe('999999')
  })
})
