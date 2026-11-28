-- Zones : polygones dessinés sur la carte d'un voyage (voyage entier, pas un jour).
-- `points` : sommets en JSON, [[longitude, latitude], …], sans répéter le premier.
-- `color` : rang dans la palette des trajets (0 à 7) ; `opacity` : opacité du remplissage.
CREATE TABLE zones (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color INTEGER NOT NULL DEFAULT 0 CHECK (color BETWEEN 0 AND 7),
  opacity REAL NOT NULL DEFAULT 0.35,
  points TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX zones_trip ON zones (trip_id);
