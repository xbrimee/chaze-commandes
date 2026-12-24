import { empreinteMotDePasse, tirerMotDePasse } from './services/mot-de-passe.ts'

const motDePasse = tirerMotDePasse()

console.log(`Mot de passe de la gestion : ${motDePasse}

Gardez-le dans un gestionnaire de mots de passe : il ne sera plus affiché.
Le serveur ne connaît que son empreinte. À mettre dans backend/.env :

GESTION_EMPREINTE=${empreinteMotDePasse(motDePasse)}`)
