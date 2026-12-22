import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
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

/** La prochaine ligne écrite par un programme. */
function ligne(programme: ChildProcessWithoutNullStreams) {
  return new Promise<string>((lue) => programme.stdout.once('data', (texte) => lue(String(texte).trim())))
}

/**
 * Lance plusieurs programmes qui essaient tous de prendre le verrou à la même
 * milliseconde : chacun se prépare, puis attend l'heure de départ donnée. Ils
 * restent en marche jusqu'à ce que tous aient répondu.
 */
async function lancerEnMemeTemps(nombre: number) {
  const module = pathToFileURL(join(import.meta.dirname, '../src/base/verrou.ts')).href
  const code = `import { prendreVerrou } from '${module}'
console.log('prêt')
process.stdin.once('data', (depart) => {
  while (Date.now() < Number(depart)) {}
  try { prendreVerrou(${JSON.stringify(verrou)}); console.log('pris') } catch { console.log('refusé') }
})
setInterval(() => {}, 1000)`
  const programmes = Array.from({ length: nombre }, () =>
    spawn(process.execPath, ['--input-type=module', '-e', code]),
  )
  await Promise.all(programmes.map(ligne))

  const depart = Date.now() + 300
  const reponses = programmes.map(ligne)
  for (const programme of programmes) programme.stdin.write(String(depart))
  const resultat = await Promise.all(reponses)
  for (const programme of programmes) programme.kill()
  return resultat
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

  it('laisse le verrou entier à un seul programme parmi plusieurs lancés en même temps', async () => {
    const reponses = await lancerEnMemeTemps(6)

    expect(reponses.filter((reponse) => reponse === 'pris')).toHaveLength(1)
  }, 30_000)

  it("laisse un verrou abandonné à un seul programme parmi plusieurs qui le reprennent en même temps", async () => {
    writeFileSync(verrou, String(pidArrete()))

    const reponses = await lancerEnMemeTemps(6)

    expect(reponses.filter((reponse) => reponse === 'pris')).toHaveLength(1)
  }, 30_000)

  it("refuse de reprendre un verrou abandonné qu'un autre programme est déjà en train de reprendre", () => {
    writeFileSync(verrou, String(pidArrete()))
    writeFileSync(`${verrou}.reprise`, '')

    expect(() => prendreVerrou(verrou)).toThrow(BaseOccupee)
    expect(existsSync(`${verrou}.reprise`)).toBe(true)
  })

  it('ne laisse aucun brouillon ni fichier de reprise derrière lui', () => {
    writeFileSync(verrou, String(pidArrete()))

    prendreVerrou(verrou)

    expect(readdirSync(dossier)).toEqual(['donnees.verrou'])
  })
})
