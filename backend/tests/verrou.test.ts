import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { BaseOccupee, prendreVerrou } from '../src/base/verrou.ts'

let port: number

/** Un port libre sur cet ordinateur. */
function portLibre() {
  return new Promise<number>((trouve) => {
    const serveur = createServer()
    serveur.listen(0, '127.0.0.1', () => {
      const { port } = serveur.address() as { port: number }
      serveur.close(() => trouve(port))
    })
  })
}

beforeEach(async () => {
  port = await portLibre()
})

/** La prochaine ligne écrite par un programme. */
function ligne(programme: ChildProcessWithoutNullStreams) {
  return new Promise<string>((lue) => programme.stdout.once('data', (texte) => lue(String(texte).trim())))
}

/** Lance un programme qui essaie de prendre le verrou dès qu'il lit une heure de départ. */
function programme() {
  const module = pathToFileURL(join(import.meta.dirname, '../src/base/verrou.ts')).href
  const code = `import { prendreVerrou } from ${JSON.stringify(module)}
console.log('prêt')
process.stdin.once('data', async (depart) => {
  while (Date.now() < Number(depart)) {}
  try { await prendreVerrou(${port}); console.log('pris') } catch { console.log('refusé') }
})
setInterval(() => {}, 1000)`
  return spawn(process.execPath, ['--input-type=module', '-e', code])
}

/** Fait partir plusieurs programmes à la même milliseconde et renvoie leurs réponses. */
async function lancerEnMemeTemps(programmes: ChildProcessWithoutNullStreams[]) {
  await Promise.all(programmes.map(ligne))
  const depart = Date.now() + 300
  const reponses = programmes.map(ligne)
  for (const p of programmes) p.stdin.write(String(depart))
  return Promise.all(reponses)
}

describe('Un seul programme à la fois dans la base de développement', { timeout: 30_000 }, () => {
  it('prend le verrou quand la base est libre', async () => {
    const liberer = await prendreVerrou(port)

    await liberer()
  })

  it('refuse quand un autre tient déjà le verrou', async () => {
    const liberer = await prendreVerrou(port)

    await expect(prendreVerrou(port)).rejects.toBeInstanceOf(BaseOccupee)
    await liberer()
  })

  it('rend la base libre une fois le verrou libéré', async () => {
    const liberer = await prendreVerrou(port)
    await liberer()

    const encore = await prendreVerrou(port)
    await encore()
  })

  it('laisse le verrou à un seul programme parmi plusieurs lancés en même temps', async () => {
    const programmes = Array.from({ length: 6 }, programme)

    const reponses = await lancerEnMemeTemps(programmes)

    for (const p of programmes) p.kill()
    expect(reponses.filter((reponse) => reponse === 'pris')).toHaveLength(1)
  })

  it('rend la base libre dès que le programme qui la tient est coupé brutalement', async () => {
    const coupe = programme()
    expect(await lancerEnMemeTemps([coupe])).toEqual(['pris'])

    await expect(prendreVerrou(port)).rejects.toBeInstanceOf(BaseOccupee)
    await new Promise((arrete) => {
      coupe.once('exit', arrete)
      coupe.kill('SIGKILL')
    })

    const liberer = await prendreVerrou(port)
    await liberer()
  })
})
