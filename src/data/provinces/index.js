import provincesData from '../provinces-data.json';

export const ALL_PROVINCES = provincesData.map((prov, idx) => ({
  ...prov,
  idx
}));

export const PROVINCE_BY_ID = Object.fromEntries(ALL_PROVINCES.map((p) => [p.id, p]));

export function getEraKeyForYear(year) {
  if (year < 1918) return 1900;
  if (year < 1933) return 1919;
  if (year < 1946) return 1936;
  if (year < 1990) return 1950;
  if (year < 2015) return 1991;
  return 2026;
}

export function getCountryEraProfile(country, year) {
  const eraKeys = [1900, 1919, 1936, 1950, 1991, 2026];
  let chosen = null;
  for (const k of eraKeys) {
    if (k <= year && country.eras && country.eras[k]) {
      chosen = country.eras[k];
    }
  }
  return {
    name: chosen?.name || country.name,
    gov: chosen?.gov || country.defaultGov,
    ideology: chosen?.ideology || country.defaultIdeology
  };
}
