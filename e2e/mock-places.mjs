// Lieux des services factices (Photon), partagés entre `mock-services.mjs` et les e2e.

export const PLACES = [
  {
    name: 'Musée du Louvre',
    key: 'tourism',
    value: 'museum',
    lng: 2.3376,
    lat: 48.8606,
    city: 'Paris',
  },
  {
    name: 'Musée d’Orsay',
    key: 'tourism',
    value: 'museum',
    lng: 2.3266,
    lat: 48.86,
    city: 'Paris',
  },
  {
    name: 'Tour Eiffel',
    key: 'tourism',
    value: 'attraction',
    lng: 2.2945,
    lat: 48.8584,
    city: 'Paris',
  },
  {
    name: 'Notre-Dame de Paris',
    key: 'historic',
    value: 'cathedral',
    lng: 2.3499,
    lat: 48.853,
    city: 'Paris',
  },
  {
    name: 'Le Comptoir',
    key: 'amenity',
    value: 'restaurant',
    lng: 2.339,
    lat: 48.852,
    city: 'Paris',
  },
  {
    name: 'Hôtel des Arts',
    key: 'tourism',
    value: 'hotel',
    lng: 2.343,
    lat: 48.865,
    city: 'Paris',
  },
  {
    name: 'Aéroport de Marseille',
    key: 'aeroway',
    value: 'aerodrome',
    lng: 5.2214,
    lat: 43.4393,
    city: 'Marignane',
  },
];

/** Lieu connu exactement à ces coordonnées (à 1e-6 près), sinon undefined. */
export function placeAt(lat, lng) {
  return PLACES.find((p) => Math.abs(p.lat - lat) < 1e-6 && Math.abs(p.lng - lng) < 1e-6);
}
