import { hasValidCoordinates, roundCoordinatesToMeters } from './mapUrl';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const CACHE_TTL_MS = 10 * 60 * 1000;
const CITY_BOUNDARY_CACHE = new Map();
const CITY_LISTING_CACHE = new Map();

function readCache(cache, key) {
  const item = cache.get(key);
  if (!item || item.expiresAt <= Date.now()) { cache.delete(key); return null; }
  return item.value;
}

function writeCache(cache, key, value, ttlMs = CACHE_TTL_MS) {
  if (cache.size >= 32 && !cache.has(key)) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}
const PHOTON_REVERSE_ENDPOINT = 'https://photon.komoot.io/reverse';

const normalize = (value) => String(value || '').toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function getJson(url, options = {}, timeoutMs = 25000, timeoutMessage = 'The public map service is temporarily unavailable. Please try again shortly.') {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
    if (!response.ok) throw new Error(`Map service returned ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error(timeoutMessage);
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function overpass(query, timeoutMs) {
  const body = new URLSearchParams({ data: query }).toString();
  const failures = [];
  for (let index = 0; index < OVERPASS_ENDPOINTS.length; index += 1) {
    try {
      const payload = await getJson(OVERPASS_ENDPOINTS[index], {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body,
      }, timeoutMs + index * 3000, 'The public city-map server took too long to respond.');
      if (payload.remark) throw new Error('The city-map server could not finish this query.');
      return payload;
    } catch (error) {
      failures.push(error);
    }
  }
  throw new Error('The city-map search is busy right now. Please try again shortly.');
}

async function reverseLocality(point) {
  const params = new URLSearchParams({ lat: String(point.latitude), lon: String(point.longitude), lang: 'en' });
  try {
    const payload = await getJson(`${PHOTON_REVERSE_ENDPOINT}?${params.toString()}`, {}, 12000);
    const properties = payload.features?.[0]?.properties || {};
    return {
      name: properties.city || properties.town || properties.village || properties.municipality || '',
      allNames: [properties.city, properties.town, properties.village, properties.municipality, properties.name].filter(Boolean),
    };
  } catch {
    // The containing OSM administrative areas can still identify the city.
    return { name: '', allNames: [] };
  }
}

async function geocodeCity(cityName) {
  const params = new URLSearchParams({ q: cityName, limit: '8', lang: 'en' });
  const payload = await getJson(`https://photon.komoot.io/api/?${params.toString()}`, {}, 15000, 'City lookup took too long. Check the city and country, then try again.');
  const features = payload.features || [];
  const wanted = normalize(cityName);
  const featureName = (feature) => normalize(feature.properties?.name || '');
  const localityFeature = features.find((feature) => {
    const props = feature.properties || {};
    const type = String(props.type || props.osm_value || '').toLocaleLowerCase('en');
    return ['city', 'town', 'village', 'municipality', 'borough'].includes(type)
      && (featureName(feature) === wanted || featureName(feature).startsWith(`${wanted} `) || wanted.startsWith(`${featureName(feature)} `));
  }) || features.find((feature) => featureName(feature) === wanted)
    || features.find((feature) => featureName(feature).startsWith(`${wanted} `));
  const [longitude, latitude] = localityFeature?.geometry?.coordinates || [];
  const point = roundCoordinatesToMeters(latitude, longitude, 50);
  if (!point) throw new Error(`Could not find “${cityName}”. Enter a city, town, or village name and try again.`);
  const props = localityFeature.properties || {};
  return {
    point,
    names: [cityName, props.name, props.city, props.town, props.village, props.municipality].filter(Boolean),
    displayName: props.name || cityName,
  };
}

function chooseCityArea(areas, localityNames, cityHint) {
  const namedAreas = areas.filter((area) => area.tags?.name && area.tags?.boundary === 'administrative');
  const rank = (area) => {
    const level = Number(area.tags?.admin_level);
    return ({ 7: 0, 8: 1, 9: 2, 10: 3, 6: 4, 5: 5, 4: 6, 3: 7, 2: 8 })[level] ?? 20;
  };
  const pick = (matches) => matches.sort((a, b) => rank(a) - rank(b))[0] || null;
  const names = localityNames.map(normalize).filter(Boolean);
  const byLocality = namedAreas.filter((area) => {
    const areaName = normalize(area.tags.name);
    return names.some((name) => name === areaName || name.startsWith(`${areaName} `) || areaName.startsWith(`${name} `));
  });
  if (byLocality.length) return pick(byLocality);

  const hint = normalize(cityHint);
  if (hint) {
    const byProfileCity = namedAreas.filter((area) => {
      const areaName = normalize(area.tags.name);
      return areaName === hint || areaName.startsWith(`${hint} `) || hint.startsWith(`${areaName} `);
    });
    if (byProfileCity.length) return pick(byProfileCity);
  }

  // Without a matching locality name, prefer local government boundaries.
  // Broader regional levels are used only when their name matched above.
  return pick(namedAreas.filter((area) => [6, 7, 8, 9, 10].includes(Number(area.tags.admin_level))));
}

function distanceKm(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const lat1 = radians(a.latitude);
  const lat2 = radians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function mapListing(element, origin) {
  const tags = element.tags || {};
  const latitude = Number(element.lat ?? element.center?.lat);
  const longitude = Number(element.lon ?? element.center?.lon);
  const animalShelter = tags.amenity === 'animal_shelter';
  const wildlife = /wildlife|wild animal/i.test(`${tags.animal_shelter || ''} ${tags.name || ''}`)
    || tags.wildlife === 'yes' || tags.emergency === 'animal_rescue';
  const category = wildlife ? 'Wildlife responder' : animalShelter ? 'Rescue group' : 'Veterinary clinic';
  const phone = tags['contact:phone'] || tags.phone || '';
  const website = tags['contact:website'] || tags.website || '';
  const locality = tags['addr:city'] || tags['addr:town'] || tags['addr:suburb'] || '';
  const address = tags['addr:full'] || [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], locality, tags['addr:postcode']].filter(Boolean).join(', ');
  const typePath = element.type === 'way' ? 'way' : element.type === 'relation' || element.type === 'area' ? 'relation' : 'node';
  return {
    id: `osm-${element.type}-${element.id}`,
    name: tags.name || tags.operator || (wildlife ? 'Wildlife responder' : animalShelter ? 'Animal shelter' : 'Veterinary clinic'),
    category,
    location: address || locality || 'Address not listed on OpenStreetMap',
    latitude,
    longitude,
    phone,
    phoneLabel: phone || 'Phone not listed',
    availability: tags.opening_hours || 'Hours not listed · call first if a number is available',
    services: tags.description || 'Community map listing. Contact the team to confirm services and availability.',
    website,
    distanceKm: distanceKm(origin, { latitude, longitude }),
    source: `https://www.openstreetmap.org/${typePath}/${element.id}`,
    sourceLabel: 'OpenStreetMap listing',
  };
}

/** Find animal-help listings inside the mapped administrative city boundary.
 * For current-location lookup, GPS is rounded to a 1 km grid before network use. */
export async function findCitywideHelp(location, cityHint = '') {
  const selectedCity = String(cityHint || '').trim();
  let point = null;
  let locality = { name: '', allNames: [] };
  if (selectedCity) {
    const geocoded = await geocodeCity(selectedCity);
    point = geocoded.point;
    locality = { name: geocoded.displayName, allNames: geocoded.names };
  } else {
    point = roundCoordinatesToMeters(location?.latitude, location?.longitude, 1000);
    if (!point || !hasValidCoordinates(point.latitude, point.longitude)) {
      throw new Error('Enter a city to search, or allow location while using EcoGuardian to find your current city.');
    }
    locality = await reverseLocality(point);
  }

  const boundaryKey = normalize(selectedCity || locality.name) || `point:${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`;
  const cachedBoundary = readCache(CITY_BOUNDARY_CACHE, boundaryKey);
  let area = cachedBoundary?.area || null;
  if (!area) {
    const areaPayload = await overpass(`[out:json][timeout:8];is_in(${point.latitude},${point.longitude})->.containing;area.containing[boundary=administrative][admin_level~"^(2|3|4|5|6|7|8|9|10)$"];out tags;`, 10000);
    area = chooseCityArea(areaPayload.elements || [], locality.allNames, selectedCity);
    if (!area) {
      const label = locality.name || selectedCity || 'this area';
      throw new Error(`OpenStreetMap does not have a city boundary for ${label} yet, so EcoGuardian cannot safely call it a whole-city search.`);
    }
    writeCache(CITY_BOUNDARY_CACHE, boundaryKey, { area, cityName: area.tags.name || locality.name || selectedCity || 'your city' }, 24 * 60 * 60 * 1000);
  }
  const cityName = cachedBoundary?.cityName || area.tags.name || locality.name || selectedCity || 'your city';
  const cachedListings = readCache(CITY_LISTING_CACHE, String(area.id));
  if (cachedListings) {
    return {
      cityName,
      boundaryLevel: area.tags.admin_level || '',
      listings: cachedListings.map((listing) => ({ ...listing, distanceKm: distanceKm(point, listing) })),
      searchedAt: Date.now(),
    };
  }

  const listingsQuery = `[out:json][timeout:12];area(${area.id})->.city;(`
    + `nwr["amenity"~"^(veterinary|animal_shelter)$"](area.city);`
    + `nwr["healthcare"="veterinary"](area.city);`
    + `nwr["emergency"="animal_rescue"](area.city);` + `);out center tags qt;`;
  const listingsPayload = await overpass(listingsQuery, 14000);
  const unique = new Map();
  for (const element of listingsPayload.elements || []) {
    if (!['node', 'way', 'relation'].includes(element.type)) continue;
    const listing = mapListing(element, point);
    if (hasValidCoordinates(listing.latitude, listing.longitude)) unique.set(listing.id, listing);
  }
  const listings = [...unique.values()].sort((a, b) => a.distanceKm - b.distanceKm);
  const cacheableListings = listings.map(({ distanceKm: _distanceKm, ...listing }) => listing);
  writeCache(CITY_LISTING_CACHE, String(area.id), cacheableListings);
  return {
    cityName,
    boundaryLevel: area.tags.admin_level || '',
    listings,
    searchedAt: Date.now(),
  };
}
