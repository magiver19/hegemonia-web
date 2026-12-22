export const CONTINENTS = [
  { id: 'NA', name: 'América do Norte e Central', color: '#4E7A9E', center: [-98, 42] },
  { id: 'SA', name: 'América do Sul', color: '#568B6E', center: [-60, -16] },
  { id: 'EU', name: 'Europa', color: '#8C6D46', center: [15, 51] },
  { id: 'AF', name: 'África', color: '#A37A48', center: [20, 4] },
  { id: 'AS', name: 'Ásia', color: '#945B5B', center: [92, 36] },
  { id: 'OC', name: 'Oceania', color: '#6E7F8D', center: [138, -24] }
];

export const CONTINENT_MAP = Object.fromEntries(CONTINENTS.map((c) => [c.id, c]));
