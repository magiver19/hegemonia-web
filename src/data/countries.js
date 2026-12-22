// Complete registry of Sovereign States & Historical Empires (1900–2026)
// Zero duplicate countries; dynamic era governance profiles.

export const ERA_BOOKMARKS = [
  { year: 1900, label: '1900 · Belle Époque', desc: 'Impérios coloniais, padrão-ouro e ascensão industrial.' },
  { year: 1919, label: '1919 · Pós-Grande Guerra', desc: 'Queda de impérios centrais, Versalhes e novos Estados.' },
  { year: 1936, label: '1936 · Crise Global', desc: 'Rearmamento, depressão econômica e blocos rivais.' },
  { year: 1950, label: '1950 · Guerra Fria', desc: 'Bipolaridade EUA-URSS e descolonização asiática.' },
  { year: 1991, label: '1991 · Nova Ordem', desc: 'Dissolução da URSS, globalização e unificação europeia.' },
  { year: 2026, label: '2026 · Mundo Multipolar', desc: 'Transição energética, terras raras e blocos regionais.' }
];

const C = (id, name, continentId, color, gov, ideology, eras = {}) => ({
  id,
  name,
  continentId,
  color,
  defaultGov: gov,
  defaultIdeology: ideology,
  eras
});

export const COUNTRIES_LIST = [
  // === AMÉRICA DO NORTE, CENTRAL E CARIBE ===
  C('US', 'Estados Unidos', 'NA', '#3B6EA5', 'presidential_republic', 'liberal', {
    1900: { name: 'Estados Unidos da América', gov: 'presidential_republic', ideology: 'conservative' },
    1950: { name: 'Estados Unidos da América', gov: 'presidential_republic', ideology: 'liberal' },
    2026: { name: 'Estados Unidos da América', gov: 'presidential_republic', ideology: 'liberal' }
  }),
  C('CA', 'Canadá', 'NA', '#C95B5B', 'parliamentary_democracy', 'liberal', {
    1900: { name: 'Domínio do Canadá', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'Canadá', gov: 'parliamentary_democracy', ideology: 'liberal' },
    2026: { name: 'Canadá', gov: 'parliamentary_democracy', ideology: 'liberal' }
  }),
  C('MX', 'México', 'NA', '#3D8C5A', 'presidential_republic', 'nationalist', {
    1900: { name: 'República Mexicana (Porfiriato)', gov: 'authoritarian_regime', ideology: 'conservative' },
    1936: { name: 'Estados Unidos Mexicanos', gov: 'presidential_republic', ideology: 'socialist' },
    2026: { name: 'México', gov: 'presidential_republic', ideology: 'socialist' }
  }),
  C('CU', 'Cuba', 'NA', '#457B9D', 'socialist_state', 'socialist', {
    1900: { name: 'Cuba', gov: 'presidential_republic', ideology: 'liberal' },
    1950: { name: 'República de Cuba', gov: 'authoritarian_regime', ideology: 'conservative' },
    1991: { name: 'República de Cuba', gov: 'socialist_state', ideology: 'socialist' },
    2026: { name: 'Cuba', gov: 'socialist_state', ideology: 'socialist' }
  }),
  C('GT', 'Guatemala', 'NA', '#4D908E', 'presidential_republic', 'conservative'),
  C('HN', 'Honduras', 'NA', '#577590', 'presidential_republic', 'conservative'),
  C('SV', 'El Salvador', 'NA', '#43AA8B', 'presidential_republic', 'nationalist'),
  C('NI', 'Nicarágua', 'NA', '#5E60CE', 'presidential_republic', 'socialist'),
  C('CR', 'Costa Rica', 'NA', '#2A9D8F', 'presidential_republic', 'liberal'),
  C('PA', 'Panamá', 'NA', '#6D597A', 'presidential_republic', 'liberal'),
  C('HT', 'Haiti', 'NA', '#7F4F24', 'presidential_republic', 'nationalist'),
  C('DO', 'República Dominicana', 'NA', '#355070', 'presidential_republic', 'conservative'),
  C('JM', 'Jamaica', 'NA', '#4F772D', 'parliamentary_democracy', 'liberal'),
  C('BZ', 'Belize', 'NA', '#52796F', 'parliamentary_democracy', 'liberal'),
  C('BS', 'Bahamas', 'NA', '#4895EF', 'parliamentary_democracy', 'liberal'),
  C('TT', 'Trinidad e Tobago', 'NA', '#7A547A', 'parliamentary_democracy', 'liberal'),
  C('AG', 'Antígua e Barbuda', 'NA', '#4A8E9E', 'parliamentary_democracy', 'liberal'),
  C('BB', 'Barbados', 'NA', '#3C6E9E', 'parliamentary_democracy', 'liberal'),
  C('DM', 'Dominica', 'NA', '#4B825C', 'parliamentary_democracy', 'liberal'),
  C('GD', 'Granada', 'NA', '#9E6248', 'parliamentary_democracy', 'liberal'),
  C('KN', 'São Cristóvão e Névis', 'NA', '#4E7D54', 'parliamentary_democracy', 'liberal'),
  C('LC', 'Santa Lúcia', 'NA', '#548CA8', 'parliamentary_democracy', 'liberal'),
  C('VC', 'São Vicente e Granadinas', 'NA', '#4E8268', 'parliamentary_democracy', 'liberal'),

  // === AMÉRICA DO SUL ===
  C('BR', 'Brasil', 'SA', '#3B8A56', 'presidential_republic', 'conservative', {
    1900: { name: 'República dos Estados Unidos do Brasil', gov: 'presidential_republic', ideology: 'conservative' },
    1936: { name: 'Brasil (Era Vargas)', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1950: { name: 'Estados Unidos do Brasil', gov: 'presidential_republic', ideology: 'liberal' },
    1991: { name: 'República Federativa do Brasil', gov: 'presidential_republic', ideology: 'liberal' },
    2026: { name: 'República Federativa do Brasil', gov: 'presidential_republic', ideology: 'socialist' }
  }),
  C('AR', 'Argentina', 'SA', '#5E98C4', 'presidential_republic', 'liberal', {
    1900: { name: 'República Argentina', gov: 'presidential_republic', ideology: 'conservative' },
    1950: { name: 'República Argentina', gov: 'presidential_republic', ideology: 'nationalist' },
    2026: { name: 'Argentina', gov: 'presidential_republic', ideology: 'liberal' }
  }),
  C('CL', 'Chile', 'SA', '#A64B4B', 'presidential_republic', 'liberal'),
  C('UY', 'Uruguai', 'SA', '#67A3D9', 'presidential_republic', 'liberal'),
  C('PY', 'Paraguai', 'SA', '#B85D5D', 'presidential_republic', 'conservative'),
  C('BO', 'Bolívia', 'SA', '#8F843C', 'presidential_republic', 'socialist'),
  C('PE', 'Peru', 'SA', '#B55B4A', 'presidential_republic', 'conservative'),
  C('EC', 'Equador', 'SA', '#C9A23F', 'presidential_republic', 'liberal'),
  C('CO', 'Colômbia', 'SA', '#C9973B', 'presidential_republic', 'conservative'),
  C('VE', 'Venezuela', 'SA', '#9B4D54', 'presidential_republic', 'nationalist', {
    1900: { name: 'Estados Unidos da Venezuela', gov: 'authoritarian_regime', ideology: 'conservative' },
    2026: { name: 'República Bolivariana da Venezuela', gov: 'authoritarian_regime', ideology: 'socialist' }
  }),
  C('GY', 'Guiana', 'SA', '#4D8B55', 'presidential_republic', 'socialist'),
  C('SR', 'Suriname', 'SA', '#3D7A5A', 'presidential_republic', 'liberal'),

  // === EUROPA ===
  C('UK', 'Reino Unido', 'EU', '#B84A4A', 'constitutional_monarchy', 'conservative', {
    1900: { name: 'Império Britânico', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'Reino Unido', gov: 'constitutional_monarchy', ideology: 'socialist' },
    2026: { name: 'Reino Unido', gov: 'constitutional_monarchy', ideology: 'socialist' }
  }),
  C('IE', 'Irlanda', 'EU', '#3A8E59', 'parliamentary_democracy', 'liberal'),
  C('FR', 'França', 'EU', '#3B64A1', 'presidential_republic', 'liberal', {
    1900: { name: 'Terceira República Francesa', gov: 'parliamentary_democracy', ideology: 'liberal' },
    1950: { name: 'Quarta República Francesa', gov: 'parliamentary_democracy', ideology: 'liberal' },
    1991: { name: 'República Francesa', gov: 'presidential_republic', ideology: 'socialist' },
    2026: { name: 'República Francesa', gov: 'presidential_republic', ideology: 'liberal' }
  }),
  C('ES', 'Espanha', 'EU', '#C7A03B', 'constitutional_monarchy', 'conservative', {
    1900: { name: 'Reino da Espanha', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1936: { name: 'Segunda República Espanhola', gov: 'parliamentary_democracy', ideology: 'socialist' },
    1950: { name: 'Estado Espanhol', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1991: { name: 'Reino da Espanha', gov: 'constitutional_monarchy', ideology: 'socialist' },
    2026: { name: 'Reino da Espanha', gov: 'constitutional_monarchy', ideology: 'socialist' }
  }),
  C('PT', 'Portugal', 'EU', '#2F7A54', 'parliamentary_democracy', 'liberal', {
    1900: { name: 'Reino de Portugal', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1936: { name: 'República Portuguesa (Estado Novo)', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1991: { name: 'República Portuguesa', gov: 'parliamentary_democracy', ideology: 'socialist' },
    2026: { name: 'República Portuguesa', gov: 'parliamentary_democracy', ideology: 'conservative' }
  }),
  C('DE', 'Alemanha', 'EU', '#5C6470', 'parliamentary_democracy', 'conservative', {
    1900: { name: 'Império Alemão', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1919: { name: 'República de Weimar', gov: 'parliamentary_democracy', ideology: 'socialist' },
    1936: { name: 'Alemanha (III Reich)', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1950: { name: 'República Federal da Alemanha', gov: 'parliamentary_democracy', ideology: 'conservative' },
    2026: { name: 'República Federal da Alemanha', gov: 'parliamentary_democracy', ideology: 'technocrat' }
  }),
  C('DDR', 'Alemanha Oriental', 'EU', '#8C4646', 'socialist_state', 'socialist'),
  C('IT', 'Itália', 'EU', '#4E8F5B', 'parliamentary_democracy', 'conservative', {
    1900: { name: 'Reino da Itália', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1936: { name: 'Reino da Itália', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1950: { name: 'República Italiana', gov: 'parliamentary_democracy', ideology: 'conservative' },
    2026: { name: 'República Italiana', gov: 'parliamentary_democracy', ideology: 'nationalist' }
  }),
  C('NL', 'Países Baixos', 'EU', '#C77438', 'constitutional_monarchy', 'liberal'),
  C('BE', 'Bélgica', 'EU', '#A68E3F', 'constitutional_monarchy', 'liberal'),
  C('LU', 'Luxemburgo', 'EU', '#5C9EAD', 'constitutional_monarchy', 'liberal'),
  C('CH', 'Suíça', 'EU', '#B34747', 'parliamentary_democracy', 'liberal'),
  C('AH', 'Áustria-Hungria', 'EU', '#B59B5C', 'constitutional_monarchy', 'conservative', {
    1900: { name: 'Império Austro-Húngaro', gov: 'constitutional_monarchy', ideology: 'conservative' }
  }),
  C('AT', 'Áustria', 'EU', '#A34848', 'parliamentary_democracy', 'conservative'),
  C('HU', 'Hungria', 'EU', '#4B7D59', 'parliamentary_democracy', 'nationalist'),
  C('CZ', 'Tchéquia', 'EU', '#4A6FA5', 'parliamentary_democracy', 'liberal', {
    1919: { name: 'Tchecoslováquia', gov: 'parliamentary_democracy', ideology: 'liberal' },
    1950: { name: 'Tchecoslováquia', gov: 'socialist_state', ideology: 'socialist' }
  }),
  C('SK', 'Eslováquia', 'EU', '#5B7FA6', 'parliamentary_democracy', 'conservative'),
  C('PL', 'Polônia', 'EU', '#B85A6A', 'parliamentary_democracy', 'conservative', {
    1919: { name: 'Segunda República Polonesa', gov: 'presidential_republic', ideology: 'nationalist' },
    1950: { name: 'República Popular da Polônia', gov: 'socialist_state', ideology: 'socialist' },
    2026: { name: 'República da Polônia', gov: 'parliamentary_democracy', ideology: 'liberal' }
  }),
  C('DK', 'Dinamarca', 'EU', '#9E4747', 'constitutional_monarchy', 'socialist'),
  C('NO', 'Noruega', 'EU', '#3C5F8C', 'constitutional_monarchy', 'socialist'),
  C('SE', 'Suécia', 'EU', '#3B6EA8', 'constitutional_monarchy', 'socialist'),
  C('FI', 'Finlândia', 'EU', '#668BB0', 'parliamentary_democracy', 'liberal'),
  C('IS', 'Islândia', 'EU', '#4F77AA', 'parliamentary_democracy', 'liberal'),
  C('EE', 'Estônia', 'EU', '#486C94', 'parliamentary_democracy', 'liberal'),
  C('LV', 'Letônia', 'EU', '#7A3E48', 'parliamentary_democracy', 'conservative'),
  C('LT', 'Lituânia', 'EU', '#8C7A3E', 'parliamentary_democracy', 'conservative'),
  C('BY', 'Bielorrússia', 'EU', '#5C7A58', 'authoritarian_regime', 'nationalist'),
  C('UA', 'Ucrânia', 'EU', '#C2A83E', 'presidential_republic', 'liberal'),
  C('MD', 'Moldávia', 'EU', '#687C9C', 'parliamentary_democracy', 'liberal'),
  C('RO', 'Romênia', 'EU', '#B08D3C', 'presidential_republic', 'liberal', {
    1900: { name: 'Reino da Romênia', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'República Popular da Romênia', gov: 'socialist_state', ideology: 'socialist' }
  }),
  C('BG', 'Bulgária', 'EU', '#497A5C', 'parliamentary_democracy', 'conservative', {
    1900: { name: 'Principado da Bulgária', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'República Popular da Bulgária', gov: 'socialist_state', ideology: 'socialist' }
  }),
  C('GR', 'Grécia', 'EU', '#4A7DB5', 'parliamentary_democracy', 'conservative'),
  C('CY', 'Chipre', 'EU', '#B8894E', 'presidential_republic', 'liberal'),
  C('MT', 'Malta', 'EU', '#9E5454', 'parliamentary_democracy', 'liberal'),
  C('RS', 'Sérvia', 'EU', '#7D5466', 'parliamentary_democracy', 'nationalist', {
    1900: { name: 'Reino da Sérvia', gov: 'constitutional_monarchy', ideology: 'nationalist' },
    1919: { name: 'Reino da Iugoslávia', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'Iugoslávia (RSFI)', gov: 'socialist_state', ideology: 'socialist' }
  }),
  C('HR', 'Croácia', 'EU', '#8C5E5E', 'parliamentary_democracy', 'conservative'),
  C('SI', 'Eslovênia', 'EU', '#5E8C7D', 'parliamentary_democracy', 'liberal'),
  C('BA', 'Bósnia e Herzegovina', 'EU', '#5E6E8C', 'parliamentary_democracy', 'conservative'),
  C('AL', 'Albânia', 'EU', '#8C3E3E', 'parliamentary_democracy', 'conservative'),
  C('MK', 'Macedônia do Norte', 'EU', '#9E6E3E', 'parliamentary_democracy', 'conservative'),
  C('ME', 'Montenegro', 'EU', '#7A4A4A', 'parliamentary_democracy', 'conservative'),
  C('XK', 'Kosovo', 'EU', '#4A6FA8', 'parliamentary_democracy', 'liberal'),
  C('AD', 'Andorra', 'EU', '#5C6F9E', 'parliamentary_democracy', 'conservative'),
  C('LI', 'Liechtenstein', 'EU', '#4A6294', 'constitutional_monarchy', 'conservative'),
  C('MC', 'Mônaco', 'EU', '#A64B4B', 'constitutional_monarchy', 'conservative'),
  C('SM', 'San Marino', 'EU', '#5C8EA8', 'parliamentary_democracy', 'conservative'),
  C('VA', 'Vaticano', 'EU', '#B89B4F', 'theocracy', 'conservative'),
  C('RU', 'Rússia', 'EU', '#3C6E47', 'authoritarian_regime', 'nationalist', {
    1900: { name: 'Império Russo', gov: 'absolute_monarchy', ideology: 'conservative' },
    1919: { name: 'RSFS da Rússia', gov: 'socialist_state', ideology: 'socialist' },
    1936: { name: 'União Soviética (URSS)', gov: 'socialist_state', ideology: 'socialist' },
    1950: { name: 'União Soviética (URSS)', gov: 'socialist_state', ideology: 'socialist' },
    1991: { name: 'Federação Russa', gov: 'presidential_republic', ideology: 'liberal' },
    2026: { name: 'Federação Russa', gov: 'authoritarian_regime', ideology: 'nationalist' }
  }),

  // === ÁFRICA (Todos os 54 países + Saara Ocidental) ===
  C('MA', 'Marrocos', 'AF', '#9E4B4B', 'constitutional_monarchy', 'conservative'),
  C('EH', 'Saara Ocidental', 'AF', '#8A7A58', 'authoritarian_regime', 'nationalist'),
  C('DZ', 'Argélia', 'AF', '#45855A', 'presidential_republic', 'nationalist'),
  C('TN', 'Tunísia', 'AF', '#A85252', 'presidential_republic', 'conservative'),
  C('LY', 'Líbia', 'AF', '#4D7C5B', 'authoritarian_regime', 'nationalist'),
  C('EG', 'Egito', 'AF', '#B89B4F', 'presidential_republic', 'nationalist', {
    1900: { name: 'Quedivato do Egito (Britânico)', gov: 'colonial_administration', ideology: 'conservative' },
    1936: { name: 'Reino do Egito', gov: 'constitutional_monarchy', ideology: 'nationalist' },
    1950: { name: 'Reino do Egito', gov: 'constitutional_monarchy', ideology: 'nationalist' },
    2026: { name: 'República Árabe do Egito', gov: 'authoritarian_regime', ideology: 'nationalist' }
  }),
  C('MR', 'Mauritânia', 'AF', '#5B8058', 'presidential_republic', 'conservative'),
  C('ML', 'Mali', 'AF', '#7C8C48', 'authoritarian_regime', 'nationalist'),
  C('NE', 'Níger', 'AF', '#B57B45', 'authoritarian_regime', 'nationalist'),
  C('TD', 'Chade', 'AF', '#667A8C', 'authoritarian_regime', 'nationalist'),
  C('SD', 'Sudão', 'AF', '#8F6A4A', 'authoritarian_regime', 'nationalist'),
  C('SS', 'Sudão do Sul', 'AF', '#587A6A', 'presidential_republic', 'nationalist'),
  C('ER', 'Eritreia', 'AF', '#7D5C52', 'authoritarian_regime', 'socialist'),
  C('ET', 'Etiópia', 'AF', '#5E8A47', 'parliamentary_democracy', 'nationalist', {
    1900: { name: 'Império Etíope', gov: 'absolute_monarchy', ideology: 'conservative' },
    1936: { name: 'África Oriental Italiana', gov: 'colonial_administration', ideology: 'nationalist' },
    1950: { name: 'Império Etíope', gov: 'absolute_monarchy', ideology: 'conservative' },
    2026: { name: 'República Democrática Federal da Etiópia', gov: 'parliamentary_democracy', ideology: 'nationalist' }
  }),
  C('DJ', 'Djibuti', 'AF', '#4F8C7D', 'presidential_republic', 'conservative'),
  C('SO', 'Somália', 'AF', '#4F7FA6', 'presidential_republic', 'conservative'),
  C('SN', 'Senegal', 'AF', '#4E8C5E', 'presidential_republic', 'liberal'),
  C('GM', 'Gâmbia', 'AF', '#5E7C99', 'presidential_republic', 'liberal'),
  C('CV', 'Cabo Verde', 'AF', '#3B6496', 'parliamentary_democracy', 'liberal'),
  C('GW', 'Guiné-Bissau', 'AF', '#8A6F45', 'presidential_republic', 'socialist'),
  C('GN', 'Guiné', 'AF', '#6A8C4A', 'authoritarian_regime', 'nationalist'),
  C('SL', 'Serra Leoa', 'AF', '#4D8A70', 'presidential_republic', 'liberal'),
  C('LR', 'Libéria', 'AF', '#4A6D94', 'presidential_republic', 'conservative'),
  C('CI', 'Costa do Marfim', 'AF', '#B57C45', 'presidential_republic', 'liberal'),
  C('BF', 'Burkina Faso', 'AF', '#66804A', 'authoritarian_regime', 'nationalist'),
  C('GH', 'Gana', 'AF', '#9E7B3B', 'presidential_republic', 'liberal'),
  C('TG', 'Togo', 'AF', '#5D7A4C', 'presidential_republic', 'conservative'),
  C('BJ', 'Benim', 'AF', '#827E42', 'presidential_republic', 'liberal'),
  C('NG', 'Nigéria', 'AF', '#3B8256', 'presidential_republic', 'conservative'),
  C('CM', 'Camarões', 'AF', '#4D7D5C', 'presidential_republic', 'conservative'),
  C('CF', 'Rep. Centro-Africana', 'AF', '#58788C', 'presidential_republic', 'conservative'),
  C('GQ', 'Guiné Equatorial', 'AF', '#5D8C6D', 'authoritarian_regime', 'nationalist'),
  C('GA', 'Gabão', 'AF', '#4E8C6F', 'presidential_republic', 'conservative'),
  C('ST', 'São Tomé e Príncipe', 'AF', '#4D7C56', 'parliamentary_democracy', 'liberal'),
  C('CG', 'República do Congo', 'AF', '#4C8256', 'presidential_republic', 'socialist'),
  C('CD', 'R. D. do Congo', 'AF', '#4A75A1', 'presidential_republic', 'nationalist', {
    1900: { name: 'Estado Livre do Congo', gov: 'colonial_administration', ideology: 'conservative' },
    1936: { name: 'Congo Belga', gov: 'colonial_administration', ideology: 'conservative' },
    1950: { name: 'Congo Belga', gov: 'colonial_administration', ideology: 'conservative' },
    2026: { name: 'República Democrática do Congo', gov: 'presidential_republic', ideology: 'nationalist' }
  }),
  C('UG', 'Uganda', 'AF', '#8C6C42', 'presidential_republic', 'nationalist'),
  C('KE', 'Quênia', 'AF', '#587A4A', 'presidential_republic', 'liberal'),
  C('RW', 'Ruanda', 'AF', '#4A7E99', 'presidential_republic', 'technocrat'),
  C('BI', 'Burundi', 'AF', '#7A5454', 'presidential_republic', 'nationalist'),
  C('TZ', 'Tanzânia', 'AF', '#4B8268', 'presidential_republic', 'socialist'),
  C('AO', 'Angola', 'AF', '#944C4C', 'presidential_republic', 'socialist'),
  C('ZM', 'Zâmbia', 'AF', '#3F7D4E', 'presidential_republic', 'liberal'),
  C('MW', 'Malaui', 'AF', '#665E4D', 'presidential_republic', 'liberal'),
  C('MZ', 'Moçambique', 'AF', '#4B7D60', 'presidential_republic', 'socialist'),
  C('ZW', 'Zimbábue', 'AF', '#6F7D45', 'presidential_republic', 'nationalist'),
  C('BW', 'Botsuana', 'AF', '#5E8CA8', 'parliamentary_democracy', 'liberal'),
  C('NA', 'Namíbia', 'AF', '#4E7094', 'presidential_republic', 'socialist'),
  C('ZA', 'África do Sul', 'AF', '#457A5C', 'parliamentary_democracy', 'socialist', {
    1900: { name: 'Colônia do Cabo / Transvaal', gov: 'colonial_administration', ideology: 'conservative' },
    1919: { name: 'União Sul-Africana', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'África do Sul', gov: 'authoritarian_regime', ideology: 'nationalist' },
    2026: { name: 'República da África do Sul', gov: 'parliamentary_democracy', ideology: 'socialist' }
  }),
  C('LS', 'Lesoto', 'AF', '#4B6F99', 'constitutional_monarchy', 'liberal'),
  C('SZ', 'Essuatíni', 'AF', '#7C624A', 'absolute_monarchy', 'conservative'),
  C('MG', 'Madagascar', 'AF', '#8A5A4E', 'presidential_republic', 'liberal'),
  C('KM', 'Comores', 'AF', '#467D5C', 'presidential_republic', 'conservative'),
  C('MU', 'Maurício', 'AF', '#4E829E', 'parliamentary_democracy', 'liberal'),
  C('SC', 'Seicheles', 'AF', '#4D8294', 'presidential_republic', 'liberal'),

  // === ÁSIA & ORIENTE MÉDIO ===
  C('TR', 'Turquia', 'AS', '#A84848', 'presidential_republic', 'nationalist', {
    1900: { name: 'Império Otomano', gov: 'absolute_monarchy', ideology: 'conservative' },
    1936: { name: 'República da Turquia', gov: 'presidential_republic', ideology: 'nationalist' },
    2026: { name: 'República da Turquia', gov: 'presidential_republic', ideology: 'nationalist' }
  }),
  C('SY', 'Síria', 'AS', '#6E5A54', 'presidential_republic', 'nationalist'),
  C('LB', 'Líbano', 'AS', '#8C5858', 'parliamentary_democracy', 'conservative'),
  C('IL', 'Israel', 'AS', '#4C769E', 'parliamentary_democracy', 'conservative'),
  C('PS', 'Palestina', 'AS', '#4B7D59', 'presidential_republic', 'nationalist'),
  C('JO', 'Jordânia', 'AS', '#6A5B4E', 'constitutional_monarchy', 'conservative'),
  C('IQ', 'Iraque', 'AS', '#7A644E', 'parliamentary_democracy', 'conservative'),
  C('SA', 'Arábia Saudita', 'AS', '#3D7850', 'absolute_monarchy', 'conservative', {
    1900: { name: 'Emirados Árabes (Négede/Hejaz)', gov: 'absolute_monarchy', ideology: 'conservative' },
    1936: { name: 'Reino da Arábia Saudita', gov: 'absolute_monarchy', ideology: 'conservative' },
    2026: { name: 'Reino da Arábia Saudita', gov: 'absolute_monarchy', ideology: 'conservative' }
  }),
  C('YE', 'Iêmen', 'AS', '#8C4D4D', 'authoritarian_regime', 'nationalist'),
  C('OM', 'Omã', 'AS', '#7A4E54', 'absolute_monarchy', 'conservative'),
  C('AE', 'Emirados Árabes', 'AS', '#527A64', 'absolute_monarchy', 'technocrat'),
  C('QA', 'Catar', 'AS', '#783E52', 'absolute_monarchy', 'conservative'),
  C('BH', 'Bahrein', 'AS', '#96424A', 'constitutional_monarchy', 'conservative'),
  C('KW', 'Kuwait', 'AS', '#4E7A70', 'constitutional_monarchy', 'conservative'),
  C('IR', 'Irã', 'AS', '#56805C', 'authoritarian_regime', 'conservative', {
    1900: { name: 'Pérsia (Dinastia Qajar)', gov: 'absolute_monarchy', ideology: 'conservative' },
    1936: { name: 'Estado Imperial do Irã', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1991: { name: 'República Islâmica do Irã', gov: 'authoritarian_regime', ideology: 'conservative' },
    2026: { name: 'República Islâmica do Irã', gov: 'authoritarian_regime', ideology: 'conservative' }
  }),
  C('AFG', 'Afeganistão', 'AS', '#6B5C4E', 'authoritarian_regime', 'conservative'),
  C('PK', 'Paquistão', 'AS', '#3D7A54', 'parliamentary_democracy', 'conservative'),
  C('IN', 'Índia', 'AS', '#C47E3E', 'parliamentary_democracy', 'nationalist', {
    1900: { name: 'Raj Britânico (Índia)', gov: 'colonial_administration', ideology: 'conservative' },
    1950: { name: 'República da Índia', gov: 'parliamentary_democracy', ideology: 'socialist' },
    2026: { name: 'República da Índia', gov: 'parliamentary_democracy', ideology: 'nationalist' }
  }),
  C('NP', 'Nepal', 'AS', '#8C4652', 'parliamentary_democracy', 'socialist'),
  C('BT', 'Butão', 'AS', '#BA7C3E', 'constitutional_monarchy', 'technocrat'),
  C('BD', 'Bangladesh', 'AS', '#3D6E5C', 'parliamentary_democracy', 'liberal'),
  C('LK', 'Sri Lanka', 'AS', '#8F6A42', 'presidential_republic', 'nationalist'),
  C('MV', 'Maldivas', 'AS', '#4B8294', 'presidential_republic', 'conservative'),
  C('MM', 'Mianmar', 'AS', '#687C4E', 'authoritarian_regime', 'nationalist'),
  C('TH', 'Tailândia', 'AS', '#56648C', 'constitutional_monarchy', 'conservative', {
    1900: { name: 'Reino do Sião', gov: 'absolute_monarchy', ideology: 'conservative' },
    1950: { name: 'Reino da Tailândia', gov: 'constitutional_monarchy', ideology: 'conservative' }
  }),
  C('LA', 'Laos', 'AS', '#5B6C8C', 'socialist_state', 'socialist'),
  C('KH', 'Camboja', 'AS', '#4B5E8C', 'constitutional_monarchy', 'conservative'),
  C('VN', 'Vietnã', 'AS', '#A34848', 'socialist_state', 'socialist'),
  C('MY', 'Malásia', 'AS', '#4A6594', 'constitutional_monarchy', 'conservative'),
  C('SG', 'Singapura', 'AS', '#9E4D56', 'parliamentary_democracy', 'technocrat'),
  C('BN', 'Brunei', 'AS', '#A89445', 'absolute_monarchy', 'conservative'),
  C('ID', 'Indonésia', 'AS', '#A6524B', 'presidential_republic', 'nationalist'),
  C('TL', 'Timor-Leste', 'AS', '#9C5242', 'presidential_republic', 'liberal'),
  C('PH', 'Filipinas', 'AS', '#4B72A6', 'presidential_republic', 'conservative'),
  C('CN', 'China', 'AS', '#BA4B42', 'socialist_state', 'socialist', {
    1900: { name: 'Império Grande Qing', gov: 'absolute_monarchy', ideology: 'conservative' },
    1919: { name: 'República da China', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1936: { name: 'República da China', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1950: { name: 'República Popular da China', gov: 'socialist_state', ideology: 'socialist' },
    2026: { name: 'República Popular da China', gov: 'socialist_state', ideology: 'technocrat' }
  }),
  C('TW', 'Taiwan', 'AS', '#4D7BA6', 'presidential_republic', 'liberal'),
  C('MN', 'Mongólia', 'AS', '#54738C', 'parliamentary_democracy', 'liberal'),
  C('KP', 'Coreia do Norte', 'AS', '#7D4248', 'socialist_state', 'nationalist'),
  C('KR', 'Coreia do Sul', 'AS', '#4A71A3', 'presidential_republic', 'technocrat', {
    1900: { name: 'Império da Coreia', gov: 'absolute_monarchy', ideology: 'conservative' },
    1919: { name: 'Coreia (Ocupação Japonesa)', gov: 'colonial_administration', ideology: 'nationalist' },
    1950: { name: 'República da Coreia', gov: 'authoritarian_regime', ideology: 'conservative' },
    2026: { name: 'República da Coreia', gov: 'presidential_republic', ideology: 'technocrat' }
  }),
  C('JP', 'Japão', 'AS', '#B35B6A', 'constitutional_monarchy', 'conservative', {
    1900: { name: 'Império do Japão', gov: 'constitutional_monarchy', ideology: 'nationalist' },
    1936: { name: 'Império do Japão', gov: 'authoritarian_regime', ideology: 'nationalist' },
    1950: { name: 'Japão', gov: 'constitutional_monarchy', ideology: 'conservative' },
    2026: { name: 'Japão', gov: 'constitutional_monarchy', ideology: 'conservative' }
  }),
  C('KZ', 'Cazaquistão', 'AS', '#4B879E', 'presidential_republic', 'conservative'),
  C('UZ', 'Uzbequistão', 'AS', '#528A8C', 'presidential_republic', 'nationalist'),
  C('TM', 'Turcomenistão', 'AS', '#4A7C64', 'authoritarian_regime', 'nationalist'),
  C('KG', 'Quirguistão', 'AS', '#7D5C4E', 'presidential_republic', 'conservative'),
  C('TJ', 'Tajiquistão', 'AS', '#667554', 'authoritarian_regime', 'nationalist'),
  C('GE', 'Geórgia', 'AS', '#945B5B', 'parliamentary_democracy', 'liberal'),
  C('AM', 'Armênia', 'AS', '#8C624A', 'parliamentary_democracy', 'liberal'),
  C('AZ', 'Azerbaijão', 'AS', '#4E7C8C', 'presidential_republic', 'nationalist'),

  // === OCEANIA ===
  C('AU', 'Austrália', 'OC', '#C29346', 'parliamentary_democracy', 'liberal', {
    1900: { name: 'Colônias da Austrália (Brit.)', gov: 'constitutional_monarchy', ideology: 'conservative' },
    1950: { name: 'Comunidade da Austrália', gov: 'parliamentary_democracy', ideology: 'conservative' },
    2026: { name: 'Austrália', gov: 'parliamentary_democracy', ideology: 'liberal' }
  }),
  C('NZ', 'Nova Zelândia', 'OC', '#4C6E8C', 'parliamentary_democracy', 'liberal'),
  C('PG', 'Papua-Nova Guiné', 'OC', '#6E7D4A', 'parliamentary_democracy', 'conservative'),
  C('SB', 'Ilhas Salomão', 'OC', '#487C6A', 'parliamentary_democracy', 'liberal'),
  C('VU', 'Vanuatu', 'OC', '#5A8054', 'parliamentary_democracy', 'liberal'),
  C('FJ', 'Fiji', 'OC', '#4C8A9E', 'parliamentary_democracy', 'liberal'),
  C('KI', 'Kiribati', 'OC', '#4E7D9E', 'presidential_republic', 'liberal'),
  C('MH', 'Ilhas Marshall', 'OC', '#4A6FA5', 'presidential_republic', 'liberal'),
  C('FM', 'Micronésia', 'OC', '#4E8CA8', 'presidential_republic', 'liberal'),
  C('NR', 'Nauru', 'OC', '#4B6B9E', 'parliamentary_democracy', 'liberal'),
  C('PW', 'Palau', 'OC', '#4B8EA8', 'presidential_republic', 'liberal'),
  C('WS', 'Samoa', 'OC', '#4E6B94', 'parliamentary_democracy', 'conservative'),
  C('TO', 'Tonga', 'OC', '#9E4848', 'constitutional_monarchy', 'conservative'),
  C('TV', 'Tuvalu', 'OC', '#4D829E', 'parliamentary_democracy', 'liberal')
];

export const COUNTRY_MAP = Object.fromEntries(COUNTRIES_LIST.map((c) => [c.id, c]));

// Bandeiras históricas que não podem ser obtidas apenas pelo código ISO atual.
// Os demais países usam o código de duas letras do cadastro como fallback.
const HISTORICAL_FLAGS = {
  AH: { before: 1919, value: '🇦🇹🇭🇺' },
  DDR: { before: 1991, value: '🇩🇪' },
  UK: { before: 1927, value: '🇬🇧' },
  RU: { before: 1918, value: '🇷🇺' },
  TR: { before: 1923, value: '🇹🇷' }
};

function flagFromIso(id) {
  if (!/^[A-Z]{2}$/.test(id || '')) return '🏳️';
  return String.fromCodePoint(
    ...id.split('').map((letter) => 127397 + letter.charCodeAt(0))
  );
}

/** Retorna a bandeira visual adequada ao país e à era ativa, sem dependências externas. */
export function getCountryFlag(countryOrId, year = 2026) {
  const id = typeof countryOrId === 'string' ? countryOrId : countryOrId?.id;
  if (!id) return '🏳️';
  const historical = HISTORICAL_FLAGS[id];
  if (historical && Number(year) < historical.before) return historical.value;
  return flagFromIso(id);
}
