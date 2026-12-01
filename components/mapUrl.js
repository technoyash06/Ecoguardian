export const NOIDA_CENTER = { latitude: 28.5355, longitude: 77.3910 };
export const JIBHI_CENTER = { latitude: 31.59228, longitude: 77.35262 };

const CITY_CENTERS = [
  { aliases: ['jibhi'], center: JIBHI_CENTER },
  { aliases: ['banjar'], center: { latitude: 31.6390, longitude: 77.3440 } },
  { aliases: ['kullu'], center: { latitude: 31.9579, longitude: 77.1095 } },
  { aliases: ['greater noida'], center: { latitude: 28.4744, longitude: 77.5040 } },
  { aliases: ['noida'], center: NOIDA_CENTER },
  { aliases: ['ghaziabad'], center: { latitude: 28.6692, longitude: 77.4538 } },
  { aliases: ['gurugram', 'gurgaon'], center: { latitude: 28.4595, longitude: 77.0266 } },
  { aliases: ['new delhi', 'delhi'], center: { latitude: 28.6139, longitude: 77.2090 } },
  { aliases: ['bengaluru', 'bangalore'], center: { latitude: 12.9716, longitude: 77.5946 } },
  { aliases: ['mumbai', 'bombay'], center: { latitude: 19.0760, longitude: 72.8777 } },
  { aliases: ['pune'], center: { latitude: 18.5204, longitude: 73.8567 } },
  { aliases: ['chennai', 'madras'], center: { latitude: 13.0827, longitude: 80.2707 } },
  { aliases: ['hyderabad'], center: { latitude: 17.3850, longitude: 78.4867 } },
  { aliases: ['kolkata', 'calcutta'], center: { latitude: 22.5726, longitude: 88.3639 } },
  { aliases: ['ahmedabad'], center: { latitude: 23.0225, longitude: 72.5714 } },
  { aliases: ['jaipur'], center: { latitude: 26.9124, longitude: 75.7873 } },
  { aliases: ['lucknow'], center: { latitude: 26.8467, longitude: 80.9462 } },
  { aliases: ['chandigarh'], center: { latitude: 30.7333, longitude: 76.7794 } },
  { aliases: ['indore'], center: { latitude: 22.7196, longitude: 75.8577 } },
  { aliases: ['kochi', 'cochin'], center: { latitude: 9.9312, longitude: 76.2673 } },
  { aliases: ['bhopal'], center: { latitude: 23.2599, longitude: 77.4126 } },
  { aliases: ['patna'], center: { latitude: 25.5941, longitude: 85.1376 } },
  { aliases: ['guwahati'], center: { latitude: 26.1445, longitude: 91.7362 } },
];

export function mapCenterForCity(city) {
  const normalized = String(city || '').trim().toLocaleLowerCase('en-IN');
  if (!normalized) return null;
  const match = CITY_CENTERS.find(({ aliases }) => aliases.some((alias) => normalized === alias || normalized.startsWith(`${alias},`) || normalized.startsWith(`${alias} `)));
  return match?.center || null;
}

export function hasValidCoordinates(latitude, longitude) {
  if (latitude === null || latitude === undefined || latitude === '' || longitude === null || longitude === undefined || longitude === '') return false;
  if ((typeof latitude === 'string' && !latitude.trim()) || (typeof longitude === 'string' && !longitude.trim())) return false;
  const lat = Number(latitude);
  const lon = Number(longitude);
  // A zero/zero pair is the common database default for a missing pin and sends
  // local rescue maps to the Gulf of Guinea. Treat it as unset.
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0);
}

// Round coordinates to a grid measured in metres before sending a location to
// an OSM-backed service. The exact GPS fix remains local to the app.
export function roundCoordinatesToMeters(latitude, longitude, gridMeters = 50) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!hasValidCoordinates(lat, lon)) return null;
  const stepLat = gridMeters / 111320;
  const stepLon = gridMeters / Math.max(1000, 111320 * Math.cos((lat * Math.PI) / 180));
  return {
    latitude: Number((Math.round(lat / stepLat) * stepLat).toFixed(6)),
    longitude: Number((Math.round(lon / stepLon) * stepLon).toFixed(6)),
  };
}

const PLACE_SEARCH_ENDPOINT = 'https://photon.komoot.io/api/';
const placeCache = new Map();
let nextPlaceSearchAt = 0;

export async function searchPlaces(query, near = null) {
  const normalized = String(query || '').trim();
  if (normalized.length < 2) return [];
  const roundedNear = roundCoordinatesToMeters(near?.latitude, near?.longitude, 50);
  const cacheBias = roundedNear ? `${roundedNear.latitude},${roundedNear.longitude}` : '';
  const cacheKey = `${normalized.toLocaleLowerCase('en')}|${cacheBias}`;
  if (placeCache.has(cacheKey)) return placeCache.get(cacheKey);

  // Searches run only when a person presses Search; keep public geocoder traffic modest.
  const now = Date.now();
  const delay = Math.max(0, nextPlaceSearchAt - now);
  nextPlaceSearchAt = Math.max(now, nextPlaceSearchAt) + 1000;
  if (delay) await new Promise((resolve) => setTimeout(resolve, delay));

  const params = new URLSearchParams({ q: normalized, limit: '5', lang: 'en' });
  if (roundedNear) {
    params.set('lat', String(roundedNear.latitude));
    params.set('lon', String(roundedNear.longitude));
    params.set('zoom', '10');
    params.set('location_bias_scale', '0.1');
  }
  const response = await fetch(`${PLACE_SEARCH_ENDPOINT}?${params.toString()}`);
  if (!response.ok) throw new Error('Place search is temporarily unavailable.');
  const payload = await response.json();
  const results = (payload.features || []).map((feature) => {
    const [longitude, latitude] = feature.geometry?.coordinates || [];
    const properties = feature.properties || {};
    const name = properties.name || properties.street || properties.city || properties.county || properties.state;
    const detail = [properties.district, properties.city, properties.state, properties.country]
      .filter((value, index, values) => value && value !== name && values.indexOf(value) === index)
      .join(', ');
    return { label: [name, detail].filter(Boolean).join(', '), detail, latitude: Number(latitude), longitude: Number(longitude) };
  }).filter((result) => result.label && hasValidCoordinates(result.latitude, result.longitude));
  placeCache.set(cacheKey, results);
  return results;
}

function htmlEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

export function buildRescueMapHtml({ center, reports = [], userLocation = null }) {
  const reportPins = reports.filter((report) => hasValidCoordinates(report.latitude, report.longitude)).map((report) => ({
    latitude: Number(report.latitude), longitude: Number(report.longitude),
    name: htmlEscape(report.name || 'Animal report'), place: htmlEscape(report.place || ''),
    type: htmlEscape(report.type || 'Rescue report'), priority: htmlEscape(report.priority || 'Needs help'),
    locationApproximate: !!report.locationApproximate,
  }));
  const roundedUserLocation = roundCoordinatesToMeters(userLocation?.latitude, userLocation?.longitude, 50);
  const data = {
    center: hasValidCoordinates(center?.latitude, center?.longitude) ? [Number(center.latitude), Number(center.longitude)] : null,
    reports: reportPins,
    user: roundedUserLocation ? [roundedUserLocation.latitude, roundedUserLocation.longitude] : null,
  };
  const safeData = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>html,body,#map{height:100%;width:100%;margin:0;padding:0;background:#eaf1e7}.leaflet-container{font:13px Arial,sans-serif}.pin{display:block;width:20px;height:20px;border:3px solid white;border-radius:50%;box-shadow:0 2px 7px #263b2a99}.report-pin{background:#d84f46}.user-pin{background:#258a50;width:18px;height:18px;box-shadow:0 0 0 5px #258a5033,0 2px 7px #263b2a99}.leaflet-popup-content{line-height:1.45}.leaflet-popup-content strong{color:#183d2d}.directions-link{display:inline-block;margin-top:7px;padding:6px 10px;border-radius:8px;background:#183d2d;color:#fff;font-weight:700;text-decoration:none}</style></head>
<body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script>(function(){const data=${safeData};const fallback=[20.5937,78.9629];const map=L.map('map',{zoomControl:true,scrollWheelZoom:true});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);const red=L.divIcon({className:'',html:'<span class="pin report-pin"></span>',iconSize:[26,26],iconAnchor:[13,13]});const green=L.divIcon({className:'',html:'<span class="pin user-pin"></span>',iconSize:[26,26],iconAnchor:[13,13]});const points=[];data.reports.forEach(function(report){const point=[report.latitude,report.longitude];points.push(point);const destination=encodeURIComponent(point.join(','));const origin=data.user?'&origin='+encodeURIComponent(data.user.join(',')):'';const directionsUrl='https://www.google.com/maps/dir/?api=1&destination='+destination+origin;const directions='<br><a class="directions-link" href="'+htmlEscape(directionsUrl)+'" target="_blank" rel="noopener noreferrer" onclick="if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify({type:\'openDirections\',url:this.href}));return false;}">Get directions ↗</a>';L.marker(point,{icon:red}).addTo(map).bindPopup('<strong>'+report.name+'</strong><br>'+report.type+(report.place?'<br>'+report.place:'')+(report.locationApproximate?'<br><em>Approximate place center, not exact animal GPS</em>':'')+'<br>'+report.priority+directions)});if(data.user){points.push(data.user);L.marker(data.user,{icon:green,zIndexOffset:1000}).addTo(map).bindPopup('<strong>You are here</strong><br>This map location is rounded to about 50 m. Exact GPS stays in EcoGuardian unless you choose directions.')}if(data.center){map.setView(data.center,14)}else if(points.length===1){map.setView(points[0],14)}else if(points.length>1){map.fitBounds(L.latLngBounds(points),{padding:[24,24],maxZoom:14})}else{map.setView(fallback,4)}setTimeout(function(){map.invalidateSize()},120)})()</script></body></html>`;
}

