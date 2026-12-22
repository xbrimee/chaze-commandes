import { createServer } from 'node:net'

/** Un autre programme tient déjà le verrou. */
export class BaseOccupee extends Error {
  readonly port: number

  constructor(port: number) {
    super(`La base de développement est déjà ouverte par un autre programme (port ${port} pris).`)
    this.port = port
  }
}

/**
 * Prend le verrou en réservant un port sur cet ordinateur. Le système ne
 * donne un port qu'à un programme à la fois, et le libère dès que ce programme
 * s'arrête, même coupé brutalement : il n'y a jamais de verrou abandonné à
 * reprendre. Renvoie de quoi le libérer plus tôt.
 */
export function prendreVerrou(port: number) {
  return new Promise<() => Promise<void>>((pris, refuse) => {
    const serveur = createServer()
    serveur.once('error', (erreur: NodeJS.ErrnoException) => {
      refuse(erreur.code === 'EADDRINUSE' ? new BaseOccupee(port) : erreur)
    })
    serveur.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      // Le verrou seul ne doit pas garder le programme en marche.
      serveur.unref()
      pris(() => new Promise<void>((libere) => serveur.close(() => libere())))
    })
  })
}
