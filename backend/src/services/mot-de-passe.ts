import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

// 32 signes, sans le l ni le o, ni le 0 ni le 1, qui se confondent à la lecture.
const SIGNES = 'abcdefghijkmnpqrstuvwxyz23456789'

/** Un nouveau mot de passe pour la gestion : 16 signes au hasard, soit 80 bits (D15). */
export function tirerMotDePasse() {
  // 256 est un multiple de 32 : chaque signe a la même chance de sortir.
  const signes = Array.from(randomBytes(16), (octet) => SIGNES[octet % SIGNES.length]).join('')
  return signes.replace(/(.{4})(?=.)/g, '$1-')
}

/** Ce que le serveur garde à la place du mot de passe. */
export function empreinteMotDePasse(motDePasse: string) {
  // Les espaces, les tirets et les majuscules ne comptent pas : un téléphone en ajoute.
  const signes = motDePasse.toLowerCase().replace(/[\s\p{Pd}]/gu, '')
  return createHash('sha256').update(signes).digest('hex')
}

export function motDePasseCorrect(saisie: string, empreinte: string) {
  const recue = Buffer.from(empreinteMotDePasse(saisie))
  const attendue = Buffer.from(empreinte)
  // Une comparaison à durée constante : le temps de réponse ne renseigne pas sur l'empreinte.
  return recue.length === attendue.length && timingSafeEqual(recue, attendue)
}
