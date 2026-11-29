-- Photo d'une étape, rangée dans D1 (R2 exige une carte bancaire, même pour son offre gratuite).
-- steps.photo_id : identifiant (UUID) de la photo actuelle, NULL sans photo ; un nouvel identifiant
-- à chaque envoi rend l'URL de l'image immuable (cache du navigateur).
ALTER TABLE steps ADD COLUMN photo_id TEXT;

-- Image elle-même, à part : l'instantané du voyage (SELECT sur steps) ne la charge jamais.
-- Une ligne par étape au plus ; 1 Mo au plus (réduite par le navigateur).
CREATE TABLE step_photos (
  step_id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  photo_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX step_photos_trip ON step_photos (trip_id);
