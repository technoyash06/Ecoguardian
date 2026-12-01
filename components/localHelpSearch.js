import { hasValidCoordinates, roundCoordinatesToMeters } from './mapUrl';

const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
const PHOTON_REVERSE_ENDPOINT = 'https://photon.komoot.io/reverse';

const normalize = (value) => String(value || '').toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function getJson(url, options = {}, timeoutMs = 25000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
    if (!response.ok) throw new Error('The public map service is temporarily unavailable. Please try again shortly.');
    return await response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('The city-wide search took too long. Please try again.');
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function overpass(query) {
  const body = new URLSearchParams({ data: query }).toString();
  return getJson(OVERPASS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body,
  }, 30000);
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
  const payload = await getJson(`https://photon.komoot.io/api/?${params.toString()}`, {}, 15000);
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

  const areaPayload = await overpass(`[out:json][timeout:20];is_in(${point.latitude},${point.longitude})->.containing;area.containing[boundary=administrative][admin_level~"^(2|3|4|5|6|7|8|9|10)$"];out tags;`);
  const area = chooseCityArea(areaPayload.elements || [], locality.allNames, selectedCity);
  if (!area) {
    const label = locality.name || cityHint || 'this area';
    throw new Error(`OpenStreetMap does not have a city boundary for ${label} yet, so EcoGuardian cannot safely call it a whole-city search.`);
  }

  const listingsQuery = `[out:json][timeout:25];area(${area.id})->.city;(`
    + `nwr["amenity"~"^(veterinary|animal_shelter)$"](area.city);`
    + `nwr["healthcare"="veterinary"](area.city);`
    + `nwr["emergency"="animal_rescue"](area.city);` + `);out center tags qt;`;
  const listingsPayload = await overpass(listingsQuery);
  const cityName = area.tags.name || locality.name || selectedCity || 'your city';
  const unique = new Map();
  for (const element of listingsPayload.elements || []) {
    if (!['node', 'way', 'relation'].includes(element.type)) continue;
    const listing = mapListing(element, point);
    if (hasValidCoordinates(listing.latitude, listing.longitude)) unique.set(listing.id, listing);
  }
  const listings = [...unique.values()].sort((a, b) => a.distanceKm - b.distanceKm);
  return {
    cityName,
    boundaryLevel: area.tags.admin_level || '',
    listings,
    searchedAt: Date.now(),
  };
}
