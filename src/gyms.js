// Gym search and opening hours from Google Maps. Google's rules let us keep a place's ID, but not its hours,
// so hours are read fresh each time and never stored.
import { HevyError } from './hevy.js';
const API = process.env.GOOGLE_PLACES_URL || 'https://places.googleapis.com';
const DAILY_LIMIT = Number(process.env.GOOGLE_DAILY_LIMIT) || 30;
export const gymsReady = () => Boolean(process.env.GOOGLE_MAPS_KEY);

let day = '', used = 0;
async function google(path, fields, options = {}) {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  if (++used > DAILY_LIMIT) throw new HevyError('We’ve reached today’s limit for checking gym hours. Try again tomorrow.', { status: 429 });
  const res = await fetch(API + path, { ...options, signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_MAPS_KEY, 'X-Goog-FieldMask': fields } });
  if (!res.ok) { console.error('Google Places answered', res.status); throw new HevyError('We couldn’t reach Google Maps. Try again in a minute.'); }
  return res.json();
}
// Towns, streets and regions are not gyms, even when their name matches the search.
const AREAS = /^(locality|sublocality|political|route|street_address|premise|postal_code|neighborhood|country|colloquial_area|administrative_area)/;
const isVenue = p => p.types?.length > 0 && !p.types.some(t => AREAS.test(t));
async function find(textQuery) {
  const data = await google('/v1/places:searchText', 'places.id,places.displayName,places.formattedAddress,places.types', { method: 'POST', body: JSON.stringify({ textQuery, pageSize: 8 }) });
  return (data.places || []).filter(isVenue).slice(0, 5).map(p => ({ id: p.id, name: p.displayName?.text || 'Unnamed place', address: p.formattedAddress || '' }));
}
// Someone who types only a town gets the gyms in that town.
export async function searchGyms(query) {
  const places = await find(query);
  return places.length ? places : find(`gyms in ${query}`);
}
export const validPlaceId = id => typeof id === 'string' && /^[\w-]{10,300}$/.test(id);
export const gymDetails = id => google(`/v1/places/${id}`, 'id,location,displayName,formattedAddress,businessStatus,timeZone,currentOpeningHours,websiteUri,googleMapsUri');
