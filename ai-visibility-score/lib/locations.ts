/**
 * Location detection for the "city, county or state in title/H1" check.
 * Matches: US state names, 2-letter state codes (in upper case), the words
 * County/Parish/Borough/Township after a place name, and a list of large
 * US cities. Add your own markets to EXTRA_CITIES.
 */

export const US_STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
  OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  DC: 'District of Columbia', PR: 'Puerto Rico',
};

/** State codes that are also common English words; only count them after a comma ("Portland, OR"). */
const AMBIGUOUS_CODES = new Set(['IN', 'OR', 'ME', 'OK', 'HI', 'ID', 'AL', 'LA', 'MA', 'PA', 'DE', 'CO', 'OH', 'MS']);

export const MAJOR_CITIES = [
  'New York City', 'Los Angeles', 'Chicago', 'Houston', 'Phoenix', 'Philadelphia', 'San Antonio',
  'San Diego', 'Dallas', 'San Jose', 'Austin', 'Jacksonville', 'Fort Worth', 'Columbus', 'Charlotte',
  'Indianapolis', 'San Francisco', 'Seattle', 'Denver', 'Oklahoma City', 'Nashville', 'El Paso',
  'Boston', 'Portland', 'Las Vegas', 'Detroit', 'Memphis', 'Louisville', 'Baltimore', 'Milwaukee',
  'Albuquerque', 'Tucson', 'Fresno', 'Sacramento', 'Mesa', 'Kansas City', 'Atlanta', 'Omaha',
  'Colorado Springs', 'Raleigh', 'Long Beach', 'Virginia Beach', 'Miami', 'Oakland', 'Minneapolis',
  'Tulsa', 'Bakersfield', 'Wichita', 'Arlington', 'Aurora', 'Tampa', 'New Orleans', 'Cleveland',
  'Honolulu', 'Anaheim', 'Lexington', 'Stockton', 'Corpus Christi', 'Henderson', 'Riverside',
  'Newark', 'Saint Paul', 'St. Paul', 'Santa Ana', 'Cincinnati', 'Irvine', 'Orlando', 'Pittsburgh',
  'St. Louis', 'Saint Louis', 'Greensboro', 'Jersey City', 'Anchorage', 'Lincoln', 'Plano',
  'Durham', 'Buffalo', 'Chandler', 'Chula Vista', 'Toledo', 'Madison', 'Gilbert', 'Reno',
  'Fort Wayne', 'North Las Vegas', 'St. Petersburg', 'Lubbock', 'Irving', 'Laredo', 'Winston-Salem',
  'Chesapeake', 'Glendale', 'Garland', 'Scottsdale', 'Norfolk', 'Boise', 'Fremont', 'Spokane',
  'Santa Clarita', 'Baton Rouge', 'Richmond', 'Hialeah', 'San Bernardino', 'Tacoma', 'Modesto',
  'Huntsville', 'Des Moines', 'Yonkers', 'Rochester', 'Moreno Valley', 'Fayetteville', 'Fontana',
  'Columbus', 'Worcester', 'Port St. Lucie', 'Little Rock', 'Augusta', 'Oxnard', 'Birmingham',
  'Montgomery', 'Frisco', 'Amarillo', 'Salt Lake City', 'Grand Rapids', 'Huntington Beach',
  'Overland Park', 'Grand Prairie', 'Tallahassee', 'Cape Coral', 'Mobile', 'Knoxville',
  'Shreveport', 'Brownsville', 'Fort Lauderdale', 'Providence', 'Newport News', 'Chattanooga',
  'Tempe', 'Paterson', 'Elizabeth', 'Trenton', 'Camden', 'Edison', 'Hoboken', 'Brooklyn', 'Queens',
  'Bronx', 'Staten Island', 'Manhattan', 'Long Island', 'Miami Beach', 'Palm Beach', 'Boca Raton',
  'San Juan', 'Bay Area', 'Silicon Valley', 'Twin Cities', 'Dallas-Fort Worth', 'DFW',
];

/** Add your own service areas here (towns, neighborhoods, regions). */
export const EXTRA_CITIES: string[] = [];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const stateNameRe = new RegExp(`\\b(${Object.values(US_STATES).map(escape).join('|')})\\b`, 'i');
const cityRe = new RegExp(`\\b(${[...MAJOR_CITIES, ...EXTRA_CITIES].map(escape).join('|')})\\b`, 'i');
const safeCodes = Object.keys(US_STATES).filter((c) => !AMBIGUOUS_CODES.has(c));
// Case-sensitive: "NJ" counts, "nj" does not.
const codeRe = new RegExp(`(?:^|[^A-Za-z])(${safeCodes.join('|')})(?![A-Za-z])`);
const codeAfterCommaRe = new RegExp(`,\\s*(${Object.keys(US_STATES).join('|')})(?![A-Za-z])`);
const regionRe = /\b([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+)*)\s+(County|Parish|Borough|Township)\b/;
const spanishRegionRe = /\b(Condado de)\s+([A-Z][\w.'-]+)/;

/** Returns the location phrase found, or null. */
export function findLocation(text: string): string | null {
  if (!text) return null;
  const tests: Array<() => string | null> = [
    () => text.match(regionRe)?.[0] ?? null,
    () => text.match(spanishRegionRe)?.[0] ?? null,
    () => text.match(stateNameRe)?.[0] ?? null,
    () => text.match(codeAfterCommaRe)?.[1] ?? null,
    () => text.match(codeRe)?.[1] ?? null,
    () => text.match(cityRe)?.[0] ?? null,
  ];
  for (const t of tests) {
    const hit = t();
    if (hit) return hit.trim();
  }
  return null;
}
