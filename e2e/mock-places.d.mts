export interface MockPlace {
  name: string;
  key: string;
  value: string;
  lat: number;
  lng: number;
  city: string;
}

export const PLACES: MockPlace[];
export function placeAt(lat: number, lng: number): MockPlace | undefined;
