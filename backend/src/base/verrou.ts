import { readFileSync, rmSync, writeFileSync } from 'node:fs'

/** Un autre programme encore en marche tient le verrou. */
export class BaseOccupee extends Error {
  readonly pid: number

  constructor(pid: number) {
    super(`La base de développement est déjà ouverte par un autre programme (processus ${pid}).`)
    this.pid = pid
  }
}

/**
 * Crée le fichier verrou, avec le numéro du programme. S'il existe déjà, on
 * refuse, sauf si le programme qui l'a créé est arrêté : il a été coupé avant
 * de le retirer, on le reprend. Renvoie de quoi retirer le verrou.
 */
export function prendreVerrou(chemin: string) {
  try {
    writeFileSync(chemin, String(process.pid), { flag: 'wx' })
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code !== 'EEXIST') throw erreur
    const pid = Number(readFileSync(chemin, 'utf8'))
    if (enMarche(pid)) throw new BaseOccupee(pid)
    rmSync(chemin, { force: true })
    writeFileSync(chemin, String(process.pid), { flag: 'wx' })
  }

  return () => {
    // On ne retire que son propre verrou.
    if (lirePid(chemin) === process.pid) rmSync(chemin, { force: true })
  }
}

function lirePid(chemin: string) {
  try {
    return Number(readFileSync(chemin, 'utf8'))
  } catch {
    return null
  }
}

function enMarche(pid: number) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (erreur) {
    // EPERM : le programme existe, mais appartient à quelqu'un d'autre.
    return (erreur as NodeJS.ErrnoException).code === 'EPERM'
  }
}
