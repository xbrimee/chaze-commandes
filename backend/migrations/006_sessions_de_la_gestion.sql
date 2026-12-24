-- Les appareils connectés à l'espace de gestion (R14). La base ne garde qu'une
-- empreinte : lire cette table ne permet pas de se connecter (D15).
CREATE TABLE session_gestion (
  empreinte text PRIMARY KEY CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  expire_le timestamptz NOT NULL
);
