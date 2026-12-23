import type { ReactNode } from 'react'
import { jourDeVente, majuscule, prix } from './format.ts'

type ProprietesRecu = {
  dateVente: string
  parts: string
  remise: string
  libelleTotal: string
  totalXpf: number
  children?: ReactNode
}

/** Le reçu d'une commande : le jour de la vente, les parts, la remise et le total (R09). */
export function Recu({ dateVente, parts, remise, libelleTotal, totalXpf, children }: ProprietesRecu) {
  return (
    <section className="carte" aria-labelledby="recu">
      <h2 id="recu">{majuscule(jourDeVente(dateVente))}</h2>
      <ul className="recu" role="list">
        <li>{parts}</li>
        <li>{remise}</li>
      </ul>
      <p className="total">
        <span>{libelleTotal}</span>
        <span>{prix(totalXpf)}</span>
      </p>
      {children}
    </section>
  )
}
