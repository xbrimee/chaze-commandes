/** Une règle de gestion refuse la demande. Le message peut être montré tel quel. */
export class Refus extends Error {
  readonly code: string
  /** Le message de chaque champ à corriger, par son chemin : `formules.0.nom`. */
  readonly champs?: Record<string, string>

  constructor(code: string, message: string, champs?: Record<string, string>) {
    super(message)
    this.code = code
    this.champs = champs
  }
}
