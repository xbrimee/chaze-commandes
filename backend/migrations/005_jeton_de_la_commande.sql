-- Le jeton du lien que le client garde pour revoir sa commande (D13). La base
-- le tire au hasard : il ne se devine pas, et un envoi reçu deux fois retrouve
-- celui de sa commande (R17). Chaque commande déjà enregistrée reçoit le sien.
ALTER TABLE commande ADD COLUMN jeton uuid NOT NULL UNIQUE DEFAULT gen_random_uuid();
