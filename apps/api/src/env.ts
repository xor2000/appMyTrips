/** Bindings et variables du Worker (voir wrangler.jsonc). */
export interface Bindings {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Photos des lieux : trips/<voyage>/steps/<étape>/<identifiant>. */
  PHOTOS: R2Bucket;
  /** Secret (wrangler secret put) : signature HMAC des captchas. */
  AUTH_SECRET?: string;
  /** Administrateurs : e-mails séparés par des virgules. */
  ADMIN_EMAILS?: string;
  /** URL du service Photon (géocodage) ; défaut https://photon.komoot.io. */
  PHOTON_URL?: string;
  /**
   * URL de base d'OSRM (voiture, vélo, marche), avec un serveur par profil (`routed-car`,
   * `routed-bike`, `routed-foot`) ; défaut https://routing.openstreetmap.de (FOSSGIS, sans clé).
   */
  OSRM_URL?: string;
  /** URL de base de Transitous ; défaut https://api.transitous.org. */
  TRANSITOUS_URL?: string;
  /** URL de contact du projet, ajoutée au User-Agent du routage (politique de Transitous). */
  CONTACT_URL?: string;
  /** Instances Overpass, séparées par des virgules, essayées dans l'ordre (défaut : deux publiques). */
  OVERPASS_URLS?: string;
  /** Clé Geoapify (secret) : secours de la découverte de lieux si Overpass échoue. */
  GEOAPIFY_API_KEY?: string;
  /** URL de l'API Places de Geoapify ; défaut https://api.geoapify.com. */
  GEOAPIFY_URL?: string;
}
