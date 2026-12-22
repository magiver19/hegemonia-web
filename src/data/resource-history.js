// Distribuição regional de recursos para a camada histórica do mapa.
// A base permanece como fallback para províncias sem uma regra específica.
const OVERRIDES = new Map([
  ['FR|Guiana Francesa', 'timber'], ['FR|Antilhas Francesas', 'cotton'], ['FR|Hauts-de-France', 'grain'],
  ['FR|Grande Leste (Alsácia-Lorena)', 'iron'], ['FR|Provence-Alpes-Côte-d\'Azur', 'grain'],
  ['FR|Auvergne-Rhône-Alpes', 'iron'], ['FR|Nouvelle-Aquitaine', 'grain'], ['FR|Occitanie', 'grain'],
  ['FR|Bourgogne-Franche-Comté', 'timber'], ['FR|Nova Caledônia', 'rare_minerals'], ['FR|Pays de la Loire', 'grain'],
  ['FR|Bretagne', 'timber'], ['FR|Normandie', 'grain'], ['FR|Polinésia Francesa', 'timber'],
  ['FR|Terras Austrais', 'timber'], ['FR|Réunion', 'cotton'], ['FR|Reunião e Mayotte', 'timber'],
  ['FR|Corse', 'timber'], ['FR|Centre-Val de Loire', 'grain'], ['FR|Île-de-France (Paris)', 'grain'],

  ['AR|Misiones', 'timber'], ['AR|Neuquén', 'oil'], ['AR|Chubut', 'oil'], ['AR|Santa Cruz', 'oil'],
  ['AR|Terra do Fogo', 'oil'], ['AR|Catamarca', 'rare_minerals'], ['AR|San Juan', 'rare_minerals'],
  ['AR|Mendoza', 'grain'], ['AR|Salta', 'grain'], ['AR|Jujuy', 'cotton'], ['AR|Buenos Aires', 'grain'],
  ['AR|Santa Fé', 'grain'], ['AR|Córdova', 'grain'], ['AR|La Pampa', 'grain'],

  ['CL|de Arica e Parinacota', 'rare_minerals'], ['CL|de Tarapacá', 'rare_minerals'], ['CL|de Antofagasta', 'rare_minerals'],
  ['CL|de Atacama', 'rare_minerals'], ['CL|de Coquimbo', 'iron'], ['CL|Metropolitana de Santiago', 'grain'],
  ['CL|de Valparaíso', 'grain'], ['CL|de Maule', 'grain'], ['CL|de O\'Higgins', 'grain'], ['CL|Ñuble', 'grain'],
  ['CL|da Araucanía', 'timber'], ['CL|de Bío-Bío', 'coal'], ['CL|de Los Rios', 'timber'], ['CL|de Los Lagos', 'timber'],
  ['CL|Aisén', 'timber'], ['CL|Magalhães e Antártica Chilena', 'oil'],

  ['CD|Équateur', 'rubber'], ['CD|Bandundu', 'timber'], ['CD|Kinshasa', 'rubber'], ['CD|Congo Central', 'rubber'],
  ['CD|Orientale', 'timber'], ['CD|Sud-Kivu', 'rare_minerals'], ['CD|Katanga', 'iron'], ['CD|Nord-Kivu', 'rare_minerals'],
  ['CD|Kasaï Ocidental', 'timber'], ['CD|Kasaï-Oriental', 'rare_minerals'], ['CD|Maniema', 'timber'],

  ['PK|Gilgit-Baltistão', 'rare_minerals'], ['PK|Khyber Pakhtunkhwa', 'timber'], ['PK|Território Federal das Áreas Tribais', 'coal'],
  ['PK|Baluchistão', 'oil'], ['PK|Punjab', 'grain'], ['PK|Sind', 'cotton'], ['PK|Caxemira Livre', 'timber'],
  ['PK|Território da Capital Islamabad', 'grain'],

  ['TR|Anatólia Oriental', 'iron'], ['TR|Mármara (Istambul)', 'coal'], ['TR|Anatólia Central (Ancara)', 'grain'], ['TR|Anatólia Ocidental (Esmirna)', 'cotton'],

  ['DE|Saxónia', 'coal'], ['DE|Brandemburgo', 'grain'], ['DE|Mecklemburgo-Pomerânia Ocidental', 'grain'],
  ['DE|Baviera', 'grain'], ['DE|Baden-Württemberg', 'iron'], ['DE|Hesse', 'iron'], ['DE|Turíngia', 'coal'], ['DE|Berlim', 'grain'],
  ['DE|Renânia-Palatinado', 'iron'], ['DE|Sarre', 'coal'], ['DE|Renânia do Norte-Vestfália', 'coal'], ['DE|Schleswig-Holstein', 'grain'],
  ['DE|Saxônia-Anhalt', 'grain'], ['DE|Baixa Saxônia', 'timber'],

  ['ES|Andaluzia', 'cotton'], ['ES|Foral de Navarra', 'grain'], ['ES|Galicia', 'timber'], ['ES|Castilla y León', 'grain'],
  ['ES|Murcia', 'cotton'], ['ES|Cantabria', 'iron'], ['ES|Islas Baleares', 'grain'], ['ES|País Basco', 'iron'],
  ['ES|Asturias', 'coal'], ['ES|Aragón', 'iron'], ['ES|La Rioja', 'grain'], ['ES|Castilla-La Mancha', 'grain'],
  ['ES|Catalunha', 'iron'], ['ES|Extremadura', 'grain'], ['ES|Canary Is.', 'oil'], ['ES|Madrid', 'grain'], ['ES|Valenciana', 'cotton'],

  ['IT|Valle d\'Aosta', 'iron'], ['IT|Emilia-Romagna', 'grain'], ['IT|Apulia', 'grain'], ['IT|Campania', 'grain'], ['IT|Piemonte', 'iron'],
  ['IT|Calabria', 'timber'], ['IT|Umbria', 'iron'], ['IT|Lombardia (Milão)', 'grain'], ['IT|Marche', 'grain'], ['IT|Molise', 'grain'],
  ['IT|Sardenha', 'coal'], ['IT|Trentino-Alto Adige', 'timber'], ['IT|Liguria', 'iron'], ['IT|Friuli-Venezia Giulia', 'grain'],
  ['IT|Abruzzo', 'timber'], ['IT|Toscana', 'marble'], ['IT|Sicily', 'oil'], ['IT|Veneto', 'grain'], ['IT|Basilicata', 'oil'], ['IT|Lácio (Roma)', 'grain']
]);

const ALLOWED = new Set(['grain', 'coal', 'iron', 'oil', 'rubber', 'timber', 'cotton', 'rare_minerals']);

export function getRegionalHistoricalResource(prov, year = 1900) {
  const key = `${prov?.modernCountryId || ''}|${prov?.name || ''}`;
  const value = OVERRIDES.get(key);
  if (!ALLOWED.has(value)) return null;
  // Recursos estratégicos existem antes de serem plenamente explorados; a economia
  // aplica demanda/tecnologia por era, evitando apagar depósitos históricos.
  return value;
}
