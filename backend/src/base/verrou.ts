import { linkSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/** Un autre programme tient le verrou, ou est en train de le reprendre. */
export class BaseOccupee extends Error {
  readonly pid: number | null

  constructor(pid: number | null) {
    super(
      pid === null
        ? "Un autre programme est en train d'ouvrir la base de développement. Si rien ne tourne, supprimez donnees.verrou.reprise."
        : `La base de développement est déjà ouverte par un autre programme (processus ${pid}).`,
    )
    this.pid = pid
  }
}

/**
 * Prend le verrou, un fichier qui contient le numéro du programme. S'il existe
 * déjà, on refuse, sauf si le programme noté est arrêté : il a été coupé avant
 * de le retirer, on le reprend. Renvoie de quoi retirer le verrou.
 */
export function prendreVerrou(chemin: string) {
  if (!creer(chemin)) {
    const pid = lirePid(chemin)
    if (enMarche(pid)) throw new BaseOccupee(pid)
    reprendre(chemin)
  }

  return () => {
    // On ne retire que son propre verrou.
    if (lirePid(chemin) === process.pid) rmSync(chemin, { force: true })
  }
}

/**
 * Crée le verrou déjà rempli, d'un seul coup : le numéro est écrit dans un
 * brouillon, puis le brouillon reçoit le nom du verrou, ce qui échoue si le
 * verrou existe. Personne ne peut donc lire un verrou à moitié écrit.
 */
function creer(chemin: string) {
  const brouillon = `${chemin}.${process.pid}`
  writeFileSync(brouillon, String(process.pid))
  try {
    linkSync(brouillon, chemin)
    return true
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code !== 'EEXIST') throw erreur
    return false
  } finally {
    rmSync(brouillon, { force: true })
  }
}

/**
 * Reprend le verrou d'un programme arrêté. Un second fichier empêche deux
 * reprises en même temps : sans lui, deux programmes pourraient chacun
 * retirer le vieux verrou et croire avoir le nouveau.
 */
function reprendre(chemin: string) {
  const reprise = `${chemin}.reprise`
  try {
    writeFileSync(reprise, '', { flag: 'wx' })
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code === 'EEXIST') throw new BaseOccupee(null)
    throw erreur
  }

  try {
    // Seul celui qui reprend peut retirer un verrou abandonné : on relit donc
    // le verrou, qui a pu changer avant qu'on ait la reprise.
    if (creer(chemin)) return
    const pid = lirePid(chemin)
    if (enMarche(pid)) throw new BaseOccupee(pid)
    rmSync(chemin, { force: true })
    if (!creer(chemin)) throw new BaseOccupee(lirePid(chemin))
  } finally {
    rmSync(reprise, { force: true })
  }
}

function lirePid(chemin: string) {
  try {
    return Number(readFileSync(chemin, 'utf8'))
  } catch {
    return null
  }
}

function enMarche(pid: number | null) {
  if (pid === null || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (erreur) {
    // EPERM : le programme existe, mais appartient à quelqu'un d'autre.
    return (erreur as NodeJS.ErrnoException).code === 'EPERM'
  }
}
