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
export async function searchGyms(query) {
  const data = await google('/v1/places:searchText', 'places.id,places.displayName,places.formattedAddress', { method: 'POST', body: JSON.stringify({ textQuery: query, pageSize: 5 }) });
  return (data.places || []).map(p => ({ id: p.id, name: p.displayName?.text || 'Unnamed place', address: p.formattedAddress || '' }));
}
export const validPlaceId = id => typeof id === 'string' && /^[\w-]{10,300}$/.test(id);
export const gymDetails = id => google(`/v1/places/${id}`, 'id,displayName,formattedAddress,businessStatus,timeZone,currentOpeningHours,websiteUri,googleMapsUri');
