// Linha do Tempo de Eventos Históricos (1900–2026) — Hegemonia
// Cada evento moldou o mundo real, mas o jogador tem liberdade para seguir
// o curso histórico ou escolher caminhos alternativos com impactos reais em
// prestígio, infâmia, pontos diplomáticos, vassalos/colônias, economia e guerras.

export const HISTORICAL_EVENTS = [
  {
    id: 'ev_1900_boxer',
    year: 1900,
    month: 6,
    category: 'war',
    title: '1900 · Rebelião dos Boxers',
    desc: 'Movimentos anti-estrangeiros cercam as legações em Pequim. O Império Grande Qing precisa decidir entre apoiar os revoltosos ou negociar com as potências ocidentais.',
    relevantCountries: ['CN', 'UK', 'FR', 'DE', 'RU', 'US', 'JP', 'IT', 'AH'],
    choices: [
      {
        id: 'historical',
        label: 'Intervenção / Confronto (Histórico)',
        desc: 'Potências consolidam zonas de influência; China sofre perdas e pressão reformista.',
        effects: { prestige: 12, infamy: 3.5, treasury: -180, westernization: 6, militancyDelta: 0.4 }
      },
      {
        id: 'compromise',
        label: 'Mediação Diplomática e Reformas',
        desc: 'Reduz escalada militar, eleva estabilidade e acelera reformas institucionais.',
        effects: { prestige: 6, infamy: -1.5, diploPoints: 18, westernization: 12, militancyDelta: -0.3 }
      }
    ]
  },
  {
    id: 'ev_1900_boer',
    year: 1900,
    month: 3,
    category: 'war',
    title: '1900 · Guerra dos Bôeres',
    desc: 'As repúblicas mineradoras do sul da África desafiam a hegemonia britânica. O mundo observa os custos da guerra colonial moderna.',
    relevantCountries: ['UK', 'DE', 'NL'],
    choices: [
      {
        id: 'press_campaign',
        label: 'Assegurar Domínio Imperial',
        desc: 'Consolida o controle sobre ouro e rotas africanas, mas gera infâmia.',
        effects: { prestige: 14, infamy: 5, treasury: 280, militancyDelta: 0.25 }
      },
      {
        id: 'federate_peace',
        label: 'Conceder Autonomia Federativa',
        desc: 'Menor desgaste interno e ganho de reputação internacional.',
        effects: { prestige: 8, infamy: -2, diploPoints: 15, militancyDelta: -0.25 }
      }
    ]
  },
  {
    id: 'ev_1901_australia_fed',
    year: 1901,
    month: 1,
    category: 'decolonization',
    title: '1901 · Federação da Austrália',
    desc: 'As colônias australianas propõem unir-se em um Domínio autônomo sob a Coroa Britânica.',
    relevantCountries: ['UK', 'AU'],
    choices: [
      {
        id: 'grant_dominion',
        label: 'Reconhecer Domínio Protetorado (Histórico)',
        desc: 'A Austrália torna-se protetorado autônomo fiel, elevando comércio e prestígio.',
        effects: {
          prestige: 10,
          diploPoints: 12,
          setSubject: { subjectId: 'AU', overlordId: 'UK', subjectType: 'protectorate' }
        }
      },
      {
        id: 'keep_colony',
        label: 'Manter Controle Colonial Direto',
        desc: 'Preserva maior extração direta de recursos ao custo de agitação local.',
        effects: { treasury: 260, infamy: 2.5, militancyDelta: 0.35 }
      }
    ]
  },
  {
    id: 'ev_1902_anglo_jp',
    year: 1902,
    month: 2,
    category: 'diplomacy',
    title: '1902 · Aliança Anglo-Japonesa',
    desc: 'Londres e Tóquio avaliam um pacto estratégico para conter a expansão russa na Ásia Oriental.',
    relevantCountries: ['UK', 'JP', 'RU'],
    choices: [
      {
        id: 'sign_alliance',
        label: 'Firmar Aliança Estratégica (Histórico)',
        desc: 'Estreita laços UK–Japão e amplia o prestígio asiático japonês.',
        effects: {
          prestige: 14,
          diploPoints: 16,
          relationPair: { a: 'UK', b: 'JP', delta: 85, pact: 'defensive', trade: true }
        }
      },
      {
        id: 'stay_neutral',
        label: 'Preservar Liberdade de Ação',
        desc: 'Evita antagonizar outras potências europeias e preserva diplomacia aberta.',
        effects: { infamy: -1.5, diploPoints: 10, treasury: 150 }
      }
    ]
  },
  {
    id: 'ev_1903_panama',
    year: 1903,
    month: 11,
    category: 'economy',
    title: '1903 · Questão do Canal do Panamá',
    desc: 'O comércio global exige uma ligação rápida entre o Atlântico e o Pacífico pelo istmo centro-americano.',
    relevantCountries: ['US', 'CO', 'UK', 'FR'],
    choices: [
      {
        id: 'build_canal',
        label: 'Patrocinar o Canal Estratégico (Histórico)',
        desc: 'Acelera rotas marítimas, comércio e projeção naval.',
        effects: { prestige: 18, infamy: 3.5, treasury: -320, industrialScore: 15 }
      },
      {
        id: 'diplomatic_consortium',
        label: 'Consórcio Internacional Neutro',
        desc: 'Menor custo e melhor relação com nações americanas.',
        effects: { prestige: 8, infamy: -1.5, diploPoints: 14, treasury: 180 }
      }
    ]
  },
  {
    id: 'ev_1904_russo_jp',
    year: 1904,
    month: 2,
    category: 'war',
    title: '1904 · Guerra Russo-Japonesa',
    desc: 'A disputa pela Coreia e Manchúria coloca frente a frente o Império Russo e o Japão recém-modernizado.',
    relevantCountries: ['RU', 'JP', 'KR', 'CN'],
    choices: [
      {
        id: 'fight_east',
        label: 'Sustentar a Disputa Imperial (Histórico)',
        desc: 'Abre hostilidades ou reforça a mobilização naval no Pacífico.',
        effects: {
          prestige: 16,
          infamy: 4,
          startWarPair: { a: 'JP', b: 'RU', onlyIfInvolved: true }
        }
      },
      {
        id: 'mediate_portsmouth',
        label: 'Mediação e Divisão de Esferas',
        desc: 'Evita sangria militar e garante bônus diplomático.',
        effects: { prestige: 8, infamy: -2, diploPoints: 20, treasury: 200 }
      }
    ]
  },
  {
    id: 'ev_1904_entente',
    year: 1904,
    month: 4,
    category: 'diplomacy',
    title: '1904 · Entente Cordiale',
    desc: 'Reino Unido e França estudam encerrar séculos de rivalidade colonial para equilibrar o Império Alemão.',
    relevantCountries: ['UK', 'FR', 'DE'],
    choices: [
      {
        id: 'ratify_entente',
        label: 'Consolidar a Entente (Histórico)',
        desc: 'Fortalece o eixo Londres–Paris e amplia comércio colonial.',
        effects: {
          prestige: 12,
          diploPoints: 15,
          relationPair: { a: 'UK', b: 'FR', delta: 75, pact: 'alliance', trade: true }
        }
      },
      {
        id: 'colonial_detente',
        label: 'Détente com Todos os Impérios',
        desc: 'Reduz tensões na Europa e melhora o mercado internacional.',
        effects: { infamy: -2.5, diploPoints: 18, marketMult: { steel: 0.94, consumer_goods: 0.96 } }
      }
    ]
  },
  {
    id: 'ev_1905_morocco',
    year: 1905,
    month: 3,
    category: 'diplomacy',
    title: '1905 · Primeira Crise do Marrocos',
    desc: 'A rivalidade entre França e Alemanha em torno da soberania marroquina ameaça desencadear uma conferência explosiva.',
    relevantCountries: ['MA', 'FR', 'DE', 'ES', 'UK'],
    choices: [
      {
        id: 'assert_influence',
        label: 'Exigir Protetorado / Esfera (Histórico)',
        desc: 'Aumenta influência sobre o norte africano, elevando a tensão europeia.',
        effects: {
          prestige: 10,
          infamy: 4,
          setSubject: { subjectId: 'MA', overlordId: 'FR', subjectType: 'protectorate' }
        }
      },
      {
        id: 'guarantee_sovereignty',
        label: 'Respeitar Soberania Marroquina',
        desc: 'Reduz a infâmia global e incentiva a modernização marroquina.',
        effects: { prestige: 7, infamy: -2.5, diploPoints: 16, westernization: 10 }
      }
    ]
  },
  {
    id: 'ev_1908_young_turks',
    year: 1908,
    month: 7,
    category: 'politics',
    title: '1908 · Revolução dos Jovens Turcos',
    desc: 'Oficiais reformistas pressionam por uma constituição otomana enquanto a Bulgária busca independência plena.',
    relevantCountries: ['TR', 'BG', 'AH', 'RU'],
    choices: [
      {
        id: 'constitutional_reform',
        label: 'Promulgar Reformas e Independência Búlgara (Histórico)',
        desc: 'Moderniza o Estado Otomano e reconhece a soberania da Bulgária.',
        effects: {
          prestige: 8,
          westernization: 18,
          militancyDelta: -0.5,
          releaseSubject: { subjectId: 'BG' }
        }
      },
      {
        id: 'imperial_clampdown',
        label: 'Preservar Ordem Imperial Centralizada',
        desc: 'Mantém tributos vassalos, mas agrava instabilidade e infâmia.',
        effects: { treasury: 250, infamy: 3.5, militancyDelta: 0.65 }
      }
    ]
  },
  {
    id: 'ev_1911_xinhai',
    year: 1911,
    month: 10,
    category: 'modernization',
    title: '1911 · Revolução Xinhai — Fim da Dinastia Qing',
    desc: 'O levante republicano encerra mais de dois mil anos de monarquia imperial na China e abre caminho para a modernização.',
    relevantCountries: ['CN', 'MN', 'JP', 'UK', 'RU'],
    choices: [
      {
        id: 'found_republic',
        label: 'Fundar a República da China (Histórico)',
        desc: 'Grande salto de modernização, mas a Mongólia proclama autonomia.',
        effects: {
          prestige: 14,
          westernization: 28,
          setGov: { id: 'CN', gov: 'presidential_republic', ideology: 'nationalist', name: 'República da China' },
          releaseSubject: { subjectId: 'MN' }
        }
      },
      {
        id: 'constitutional_qing',
        label: 'Monarquia Constitucional Qing',
        desc: 'Transição gradual preservando a unidade territorial e estabilidade.',
        effects: {
          prestige: 9,
          westernization: 16,
          militancyDelta: -0.6,
          setGov: { id: 'CN', gov: 'constitutional_monarchy', ideology: 'conservative' }
        }
      }
    ]
  },
  {
    id: 'ev_1912_balkan_wars',
    year: 1912,
    month: 10,
    category: 'war',
    title: '1912 · Guerras Balcânicas',
    desc: 'A Liga Balcânica mobiliza seus exércitos para redefinir o mapa do sudeste europeu, inflamando o "Barril de Pólvora".',
    relevantCountries: ['TR', 'RS', 'GR', 'BG', 'AH', 'RU'],
    choices: [
      {
        id: 'balkan_escalation',
        label: 'Intervir na Disputa dos Bálcãs',
        desc: 'Eleva prestígio militar e demanda por aço e armamentos.',
        effects: { prestige: 12, infamy: 4, marketMult: { armaments: 1.22, steel: 1.15 } }
      },
      {
        id: 'diplomatic_conference',
        label: 'Conferência de Londres (Contenção)',
        desc: 'Reduz risco de guerra continental e fortalece reservas diplomáticas.',
        effects: { infamy: -2, diploPoints: 22, prestige: 6 }
      }
    ]
  },
  {
    id: 'ev_1914_ww1',
    year: 1914,
    month: 7,
    category: 'war',
    title: '1914 · Crise de Sarajevo — A Grande Guerra',
    desc: 'O atentado contra o arquiduque Francisco Ferdinando ativa a cadeia de alianças europeias. O mundo inteiro entra em alerta máximo.',
    scope: 'global',
    choices: [
      {
        id: 'mobilize_war',
        label: 'Mobilização Nacional Total (Histórico)',
        desc: 'Eleva poderio militar e demanda global por aço e armamentos; intensifica alianças.',
        effects: {
          prestige: 16,
          infamy: 3,
          militaryBoost: 18,
          marketMult: { steel: 1.28, armaments: 1.38, oil: 1.2 },
          startWarPair: { a: 'DE', b: 'FR', onlyHistorical: true }
        }
      },
      {
        id: 'armed_neutrality',
        label: 'Neutralidade Armada e Comércio',
        desc: 'Protege a economia interna, reduz infâmia e lucra com exportações globais.',
        effects: {
          treasury: 550,
          infamy: -2.5,
          diploPoints: 20,
          militancyDelta: -0.35
        }
      }
    ]
  },
  {
    id: 'ev_1917_russian_rev',
    year: 1917,
    month: 11,
    category: 'politics',
    title: '1917 · Revolução Russa',
    desc: 'A exaustão da guerra e a fome derrubam o czarismo. Um novo Estado socialista emerge no coração da Eurásia.',
    relevantCountries: ['RU', 'DE', 'UK', 'FR', 'US', 'CN'],
    choices: [
      {
        id: 'soviet_path',
        label: 'Consolidar o Estado Socialista (Histórico)',
        desc: 'Muda a ideologia russa e reduz a militância após o choque revolucionário.',
        effects: {
          prestige: 10,
          westernization: 18,
          setGov: { id: 'RU', gov: 'socialist_state', ideology: 'socialist', name: 'RSFS da Rússia' },
          militancyDelta: -1.0
        }
      },
      {
        id: 'provisional_republic',
        label: 'Apoiar República Parlamentar',
        desc: 'Mantém integração comercial com as democracias ocidentais.',
        effects: {
          prestige: 8,
          diploPoints: 18,
          treasury: 320,
          setGov: { id: 'RU', gov: 'parliamentary_democracy', ideology: 'liberal', name: 'República Russa' }
        }
      }
    ]
  },
  {
    id: 'ev_1919_versailles',
    year: 1919,
    month: 6,
    category: 'diplomacy',
    title: '1919 · Tratado de Versalhes e Liga das Nações',
    desc: 'As potências vencedoras debatem reparações pesadas contra os derrotados ou uma paz conciliadora baseada na cooperação.',
    scope: 'global',
    choices: [
      {
        id: 'punitive_peace',
        label: 'Reparações Severas (Histórico)',
        desc: 'Gera ganhos fiscais imediatos aos vencedores, mas alimenta ressentimento futuro.',
        effects: { prestige: 18, treasury: 600, infamy: 2 }
      },
      {
        id: 'conciliatory_league',
        label: 'Fortalecer a Liga das Nações',
        desc: 'Reduz infâmia mundial, acelera diplomacia e estabiliza os mercados.',
        effects: { prestige: 14, infamy: -5, diploPoints: 28, militancyDelta: -0.45 }
      }
    ]
  },
  {
    id: 'ev_1929_depression',
    year: 1929,
    month: 10,
    category: 'economy',
    title: '1929 · Quebra de Wall Street — Grande Depressão',
    desc: 'A crise financeira global contrai o crédito, derruba preços de commodities e desafia todos os governos industriais.',
    scope: 'global',
    choices: [
      {
        id: 'stimulus_works',
        label: 'Obras Públicas e Estímulo Estatal',
        desc: 'Protege empregos e reduz militância mediante investimento do Tesouro.',
        effects: { treasury: -420, industrialScore: 18, militancyDelta: -0.55, prestige: 8 }
      },
      {
        id: 'austerity_tariffs',
        label: 'Austeridade e Protecionismo',
        desc: 'Preserva o Tesouro e reserva cambial ao custo de pressão social.',
        effects: { treasury: 320, infamy: 1.5, militancyDelta: 0.65, marketMult: { grain: 0.78, consumer_goods: 0.8, steel: 0.8 } }
      }
    ]
  },
  {
    id: 'ev_1931_manchuria',
    year: 1931,
    month: 9,
    category: 'war',
    title: '1931 · Crise da Manchúria',
    desc: 'A expansão militar japonesa no nordeste da China desafia a autoridade da Liga das Nações.',
    relevantCountries: ['JP', 'CN', 'US', 'UK', 'RU'],
    choices: [
      {
        id: 'expand_empire',
        label: 'Política de Esfera / Resistência Armada',
        desc: 'Eleva poder militar, mas gera condenação internacional e infâmia.',
        effects: { infamy: 6.5, militaryBoost: 14, prestige: 8 }
      },
      {
        id: 'sanctions_diplomacy',
        label: 'Sanções e Arbitragem da Liga',
        desc: 'Aumenta prestígio diplomático e contém a escalada bélica.',
        effects: { infamy: -2, diploPoints: 20, prestige: 10 }
      }
    ]
  },
  {
    id: 'ev_1936_spanish_cw',
    year: 1936,
    month: 7,
    category: 'war',
    title: '1936 · Guerra Civil Espanhola',
    desc: 'A Espanha torna-se palco de choque ideológico global. Potências decidem entre intervenção ou não-ingerência.',
    relevantCountries: ['ES', 'DE', 'IT', 'FR', 'UK', 'RU', 'PT'],
    choices: [
      {
        id: 'intervene_spain',
        label: 'Enviar Voluntários e Suprimentos',
        desc: 'Ganha experiência militar e prestígio ideológico com leve infâmia.',
        effects: { militaryBoost: 12, prestige: 12, infamy: 3, treasury: -250 }
      },
      {
        id: 'non_intervention',
        label: 'Pacto de Não-Intervenção',
        desc: 'Preserva o Tesouro e reduz tensões diplomáticas.',
        effects: { diploPoints: 16, infamy: -2, treasury: 200 }
      }
    ]
  },
  {
    id: 'ev_1939_ww2',
    year: 1939,
    month: 9,
    category: 'war',
    title: '1939 · Eclosão da Segunda Guerra Mundial',
    desc: 'A diplomacia europeia colapsa. Economias inteiras se voltam para aviação, blindados, combustível e produção em massa.',
    scope: 'global',
    choices: [
      {
        id: 'war_economy',
        label: 'Economia de Guerra e Rearmamento (Histórico)',
        desc: 'Grande impulso militar e industrial; eleva preços estratégicos.',
        effects: {
          militaryBoost: 28,
          industrialScore: 22,
          prestige: 16,
          infamy: 2.5,
          marketMult: { oil: 1.38, steel: 1.3, armaments: 1.45, rubber: 1.3 }
        }
      },
      {
        id: 'defense_neutrality',
        label: 'Bloco de Neutralidade e Exportações',
        desc: 'Evita desgaste humano, fortalece o Tesouro e acolhe comércio internacional.',
        effects: { treasury: 780, infamy: -3, diploPoints: 22, militancyDelta: -0.3 }
      }
    ]
  },
  {
    id: 'ev_1945_un_bretton',
    year: 1945,
    month: 10,
    category: 'diplomacy',
    title: '1945 · Criação da ONU e Bretton Woods',
    desc: 'Após o conflito mais devastador da história, nasce uma nova arquitetura financeira e diplomática multilateral.',
    scope: 'global',
    choices: [
      {
        id: 'join_un',
        label: 'Aderir à Nova Ordem Multilateral (Histórico)',
        desc: 'Grande bônus de prestígio, pontos diplomáticos e redução de infâmia.',
        effects: { prestige: 22, infamy: -8, diploPoints: 30, westernization: 15 }
      },
      {
        id: 'sovereign_course',
        label: 'Priorizar Soberania Econômica Nacional',
        desc: 'Fortalece o Tesouro e a indústria doméstica com menor engajamento externo.',
        effects: { treasury: 600, industrialScore: 20, prestige: 8 }
      }
    ]
  },
  {
    id: 'ev_1947_india_partition',
    year: 1947,
    month: 8,
    category: 'decolonization',
    title: '1947 · Independência da Índia e Onda Anticolonial',
    desc: 'O movimento de independência no sul da Ásia inaugura o desmantelamento dos grandes impérios coloniais.',
    relevantCountries: ['UK', 'IN', 'PK', 'FR', 'NL', 'PT', 'BE'],
    choices: [
      {
        id: 'peaceful_decol',
        label: 'Transição Pacífica e Commonwealth (Histórico)',
        desc: 'Reduz fortemente a infâmia, libera colônias e mantém prestígio diplomático.',
        effects: { prestige: 16, infamy: -6, diploPoints: 26, westernization: 12, militancyDelta: -0.5 }
      },
      {
        id: 'hold_empire',
        label: 'Resistir à Descolonização',
        desc: 'Mantém receitas coloniais temporariamente sob grave infâmia e agitação.',
        effects: { treasury: 480, infamy: 8, militancyDelta: 1.0 }
      }
    ]
  },
  {
    id: 'ev_1949_prc',
    year: 1949,
    month: 10,
    category: 'politics',
    title: '1949 · Proclamação da República Popular da China',
    desc: 'Após décadas de conflito civil, a China unifica o continente sob novo regime focado em industrialização pesada.',
    relevantCountries: ['CN', 'TW', 'RU', 'US', 'JP'],
    choices: [
      {
        id: 'prc_path',
        label: 'Alinhamento e Industrialização Pesada (Histórico)',
        desc: 'Avança a modernização chinesa e transforma o equilíbrio da Ásia.',
        effects: {
          prestige: 18,
          westernization: 25,
          industrialScore: 28,
          setGov: { id: 'CN', gov: 'socialist_state', ideology: 'socialist', name: 'República Popular da China' }
        }
      },
      {
        id: 'open_pragmatic',
        label: 'Reforma Pragmática e Comércio Aberto',
        desc: 'Menor atrito diplomático com potências marítimas.',
        effects: { prestige: 12, diploPoints: 22, treasury: 500, westernization: 20 }
      }
    ]
  },
  {
    id: 'ev_1950_cold_war',
    year: 1950,
    month: 6,
    category: 'war',
    title: '1950 · Guerra Fria e Conflito da Coreia',
    desc: 'A bipolaridade global divide o mundo em blocos rivais, elevando corridas armamentistas e disputas por influência.',
    scope: 'global',
    choices: [
      {
        id: 'pick_bloc',
        label: 'Integrar um Bloco Estratégico',
        desc: 'Acesso a cooperação militar, prestígio e modernização tecnológica.',
        effects: { prestige: 14, militaryBoost: 18, diploPoints: 14, westernization: 12 }
      },
      {
        id: 'non_aligned',
        label: 'Movimento Não Alinhado',
        desc: 'Autonomia diplomática, comércio amplo e redução de infâmia.',
        effects: { prestige: 10, infamy: -3.5, diploPoints: 24, treasury: 420 }
      }
    ]
  },
  {
    id: 'ev_1956_suez',
    year: 1956,
    month: 10,
    category: 'decolonization',
    title: '1956 · Crise de Suez',
    desc: 'A nacionalização do Canal de Suez marca o declínio definitivo do imperialismo europeu clássico frente às superpotências.',
    relevantCountries: ['EG', 'UK', 'FR', 'US', 'RU', 'IL'],
    choices: [
      {
        id: 'respect_un_ceasefire',
        label: 'Acatar Cessar-Fogo da ONU (Histórico)',
        desc: 'Fortalece a ordem internacional e evita sanções econômicas.',
        effects: { prestige: 12, infamy: -4, diploPoints: 22 }
      },
      {
        id: 'assert_control',
        label: 'Defender Controle Estratégico do Canal',
        desc: 'Garante vantagem tarifária local sob risco de alta infâmia.',
        effects: { treasury: 450, infamy: 6.5, prestige: 6 }
      }
    ]
  },
  {
    id: 'ev_1960_africa_year',
    year: 1960,
    month: 7,
    category: 'decolonization',
    title: '1960 · O Ano da África',
    desc: 'Dezessete nações africanas conquistam independência em um único ano, redesenhando o mapa político e a ONU.',
    scope: 'global',
    choices: [
      {
        id: 'support_sovereignty',
        label: 'Apoiar Autodeterminação e Cooperação',
        desc: 'Gera prestígio, novos parceiros comerciais e menor infâmia.',
        effects: { prestige: 15, infamy: -4.5, diploPoints: 22, westernization: 10 }
      },
      {
        id: 'economic_influence',
        label: 'Consolidar Contratos de Matéria-Prima',
        desc: 'Amplia receitas de recursos estratégicos com custo diplomático moderado.',
        effects: { treasury: 520, infamy: 2.5, industrialScore: 12 }
      }
    ]
  },
  {
    id: 'ev_1962_cuban_missiles',
    year: 1962,
    month: 10,
    category: 'diplomacy',
    title: '1962 · Crise dos Mísseis',
    desc: 'O mundo chega à beira da guerra nuclear. A firmeza diplomática e o recuo estratégico definem a sobrevivência global.',
    relevantCountries: ['US', 'RU', 'CU', 'UK', 'FR'],
    choices: [
      {
        id: 'backchannel_detente',
        label: 'Negociação Secreta e Linha Direta (Histórico)',
        desc: 'Alívio global imediato, grande salto de prestígio e queda de infâmia.',
        effects: { prestige: 24, infamy: -6, diploPoints: 30, militancyDelta: -0.5 }
      },
      {
        id: 'hardline_standoff',
        label: 'Postura de Contenção Firme',
        desc: 'Eleva projeção militar ao custo de maior tensão internacional.',
        effects: { militaryBoost: 22, infamy: 4, prestige: 10 }
      }
    ]
  },
  {
    id: 'ev_1973_oil_crisis',
    year: 1973,
    month: 10,
    category: 'economy',
    title: '1973 · Primeiro Choque do Petróleo',
    desc: 'Embargos e cortes de produção disparam o preço do barril no mercado mundial, forçando a eficiência energética.',
    scope: 'global',
    choices: [
      {
        id: 'energy_transition',
        label: 'Investir em Eficiência e Reservas',
        desc: 'Aumenta indústria moderna e reduz dependência externa.',
        effects: { treasury: -450, industrialScore: 26, prestige: 12, marketMult: { oil: 1.48 } }
      },
      {
        id: 'export_boom',
        label: 'Priorizar Receita e Reservas Cambiais',
        desc: 'Reforça o caixa imediato e reduz custos internos.',
        effects: { treasury: 520, militancyDelta: 0.35, marketMult: { oil: 1.55 } }
      }
    ]
  },
  {
    id: 'ev_1989_berlin_wall',
    year: 1989,
    month: 11,
    category: 'politics',
    title: '1989 · Queda do Muro de Berlim',
    desc: 'Manifestações pacíficas derrubam a barreira símbolo da Guerra Fria, abrindo caminho para a reunificação europeia.',
    scope: 'global',
    choices: [
      {
        id: 'open_integration',
        label: 'Apoiar Reunificação e Integração (Histórico)',
        desc: 'Grande ganho de prestígio, diplomacia e queda de tensões.',
        effects: { prestige: 22, infamy: -5, diploPoints: 28, industrialScore: 18 }
      },
      {
        id: 'cautious_border',
        label: 'Transição Prudente e Proteção Fiscal',
        desc: 'Reforça estabilidade interna e evita choques no Tesouro.',
        effects: { treasury: 600, militancyDelta: -0.4, prestige: 10 }
      }
    ]
  },
  {
    id: 'ev_1991_ussr_end',
    year: 1991,
    month: 12,
    category: 'politics',
    title: '1991 · Fim da URSS e Nova Ordem Global',
    desc: 'A dissolução soviética inaugura uma era de globalização acelerada, abertura comercial e redefinição de superpotências.',
    scope: 'global',
    choices: [
      {
        id: 'global_trade_boom',
        label: 'Abertura Comercial e Tecnologia',
        desc: 'Acelera indústria, prestígio e modernização institucional.',
        effects: { prestige: 18, industrialScore: 28, diploPoints: 24, westernization: 15, marketMult: { consumer_goods: 1.18, rare_minerals: 1.2 } }
      },
      {
        id: 'national_sovereignty',
        label: 'Fortalecer Mercado Interno e Soberania',
        desc: 'Blindagem econômica e reforço de estabilidade.',
        effects: { treasury: 700, militancyDelta: -0.5, prestige: 10 }
      }
    ]
  },
  {
    id: 'ev_2008_financial_crisis',
    year: 2008,
    month: 9,
    category: 'economy',
    title: '2008 · Crise Financeira Sistêmica Global',
    desc: 'A quebra de grandes bancos globais seca o crédito internacional e pressiona cadeias produtivas em todos os continentes.',
    scope: 'global',
    choices: [
      {
        id: 'fiscal_rescue',
        label: 'Resgate e Estímulo Industrial',
        desc: 'Mantém a economia aquecida e o prestígio de liderança.',
        effects: { treasury: -650, industrialScore: 26, prestige: 14, militancyDelta: -0.45 }
      },
      {
        id: 'reserve_prudence',
        label: 'Regulação Severa e Reservas',
        desc: 'Preserva o Tesouro com leve desaceleração imediata.',
        effects: { treasury: 420, infamy: -2, militancyDelta: 0.35 }
      }
    ]
  },
  {
    id: 'ev_2022_multipolar_ai',
    year: 2022,
    month: 6,
    category: 'economy',
    title: '2022 · Era Multipolar, Terras Raras e IA',
    desc: 'Semicondutores, transição energética e inteligência estratégica redefinem o que significa ser uma Superpotência no século XXI.',
    scope: 'global',
    choices: [
      {
        id: 'tech_leadership',
        label: 'Corrida por Semicondutores e Transição Verde',
        desc: 'Impulsiona prestígio, indústria avançada e exportações.',
        effects: { treasury: -700, industrialScore: 42, prestige: 26, marketMult: { rare_minerals: 1.4, machinery: 1.22 } }
      },
      {
        id: 'resource_diplomacy',
        label: 'Diplomacia de Blocos e Insumos Críticos',
        desc: 'Gera caixa imediato e pontos diplomáticos com menor risco.',
        effects: { treasury: 780, diploPoints: 28, prestige: 14 }
      }
    ]
  }
];

export const HISTORICAL_EVENT_MAP = Object.fromEntries(HISTORICAL_EVENTS.map((e) => [e.id, e]));

// Cadeias alinhadas de eventos canônicos: conduzem protagonistas historicamente até o conflito real
// (a menos que o jogador controle um protagonista e escolha um caminho alternativo).
export const CANONICAL_WAR_CHAINS = [
  {
    id: 'chain_russo_japanese',
    name: 'Escalada Russo-Japonesa (Manchúria e Coreia)',
    protagonists: ['JP', 'RU'],
    stages: [
      {
        id: 'rj_stage_1',
        year: 1903,
        month: 8,
        title: '1903 · Ruptura nas Negociações pela Manchúria',
        desc: 'Tóquio exige o reconhecimento da Coreia como esfera exclusiva enquanto São Petersburgo reforça Port Arthur.',
        effects: { relationPair: { a: 'JP', b: 'RU', delta: -45 } }
      },
      {
        id: 'rj_stage_2',
        year: 1904,
        month: 2,
        title: '1904 · Guerra Russo-Japonesa',
        desc: 'A Marinha Imperial Japonesa ataca Port Arthur, iniciando a disputa decisiva pela hegemonia no Extremo Oriente.',
        startWar: {
          id: 'canon_1904_russo_japanese',
          name: 'Guerra Russo-Japonesa',
          description: 'Disputa imperial pelo controle da Manchúria e da Península da Coreia.',
          leadAttackerId: 'JP',
          leadDefenderId: 'RU',
          attackers: ['JP'],
          defenders: ['RU'],
          cbType: 'imperial_vassal',
          cbLabel: 'Esfera da Manchúria e Coreia'
        }
      }
    ]
  },
  {
    id: 'chain_ww1',
    name: 'Caminho para a Grande Guerra (1912–1914)',
    protagonists: ['AH', 'DE', 'RU', 'FR', 'UK', 'RS', 'TR'],
    stages: [
      {
        id: 'ww1_stage_1',
        year: 1912,
        month: 10,
        title: '1912 · Primeira Guerra Balcânica',
        desc: 'A Liga Balcânica desafia os domínios otomanos na Europa, inflamando o nacionalismo em toda a região.',
        effects: { relationPair: { a: 'RS', b: 'TR', delta: -60 } },
        startWar: {
          id: 'canon_1912_balkan',
          name: 'Guerra Balcânica',
          description: 'Sérvia e Grécia enfrentam o Império Otomano pelos Bálcãs.',
          leadAttackerId: 'RS',
          leadDefenderId: 'TR',
          attackers: ['RS', 'GR'],
          defenders: ['TR'],
          cbType: 'territorial_claim',
          cbLabel: 'Libertação dos Bálcãs'
        }
      },
      {
        id: 'ww1_stage_2',
        year: 1914,
        month: 6,
        title: '1914 · Crise de Sarajevo',
        desc: 'O atentado contra o Arquiduque Francisco Ferdinando leva Viena e Berlim a um ultimato contra a Sérvia.',
        effects: { relationPair: { a: 'AH', b: 'RS', delta: -90 }, relationPair2: { a: 'DE', b: 'FR', delta: -45 } }
      },
      {
        id: 'ww1_stage_3',
        year: 1914,
        month: 8,
        title: '1914 · Eclosão da Primeira Guerra Mundial',
        desc: 'O sistema de alianças europeu entra em colapso: Potências Centrais enfrentam a Tríplice Entente em guerra total.',
        startWar: {
          id: 'canon_1914_ww1',
          name: 'Primeira Guerra Mundial',
          description: 'Conflito global entre as Potências Centrais (Alemanha e Áustria-Hungria) e a Tríplice Entente (França, Rússia e Reino Unido).',
          leadAttackerId: 'DE',
          leadDefenderId: 'FR',
          attackers: ['DE', 'AH'],
          defenders: ['FR', 'RU', 'UK', 'RS'],
          cbType: 'great_war_hegemony',
          cbLabel: 'Hegemonia da Grande Guerra'
        }
      }
    ]
  },
  {
    id: 'chain_sino_jp',
    name: 'Escalada da Segunda Guerra Sino-Japonesa',
    protagonists: ['JP', 'CN'],
    stages: [
      {
        id: 'sj_stage_1',
        year: 1937,
        month: 7,
        title: '1937 · Incidente da Ponte Marco Polo',
        desc: 'Choques próximos a Pequim ampliam o conflito fronteiriço em uma guerra em larga escala entre Japão e China.',
        effects: { relationPair: { a: 'JP', b: 'CN', delta: -85 } },
        startWar: {
          id: 'canon_1937_sino_jp',
          name: 'Segunda Guerra Sino-Japonesa',
          description: 'Ofensiva geral japonesa contra o interior da China.',
          leadAttackerId: 'JP',
          leadDefenderId: 'CN',
          attackers: ['JP'],
          defenders: ['CN'],
          cbType: 'revisionist_claim',
          cbLabel: 'Campanha Continental'
        }
      }
    ]
  },
  {
    id: 'chain_ww2_eu',
    name: 'Caminho para a Segunda Guerra Mundial (1938–1939)',
    protagonists: ['DE', 'PL', 'UK', 'FR', 'RU', 'IT'],
    stages: [
      {
        id: 'ww2_stage_1',
        year: 1938,
        month: 9,
        title: '1938 · Crise dos Sudetos e Acordo de Munique',
        desc: 'A pressão alemã sobre fronteiras europeias acelera o rearmamento de Paris, Londres e Moscou.',
        effects: { relationPair: { a: 'DE', b: 'PL', delta: -65 }, relationPair2: { a: 'DE', b: 'UK', delta: -55 } }
      },
      {
        id: 'ww2_stage_2',
        year: 1939,
        month: 9,
        title: '1939 · Invasão da Polônia e Segunda Guerra Mundial',
        desc: 'Após a rejeição do ultimato de Danzig, a Alemanha invade a Polônia e Reino Unido e França declaram guerra.',
        startWar: {
          id: 'canon_1939_ww2',
          name: 'Segunda Guerra Mundial (Teatro Europeu)',
          description: 'Alemanha e aliados enfrentam Polônia, Reino Unido e França pela ordem europeia.',
          leadAttackerId: 'DE',
          leadDefenderId: 'PL',
          attackers: ['DE'],
          defenders: ['PL', 'UK', 'FR'],
          cbType: 'ideological_crusade',
          cbLabel: 'Corredor de Danzig e Hegemonia'
        }
      }
    ]
  },
  {
    id: 'chain_korea',
    name: 'Escalada da Guerra da Coreia (1950)',
    protagonists: ['KP', 'KR', 'US', 'CN'],
    stages: [
      {
        id: 'kor_stage_1',
        year: 1950,
        month: 6,
        title: '1950 · Guerra da Coreia',
        desc: 'Forças norte-coreanas cruzam o Paralelo 38; Estados Unidos e China mobilizam apoio aos dois lados da península.',
        startWar: {
          id: 'canon_1950_korean_war',
          name: 'Guerra da Coreia',
          description: 'Conflito decisivo da Guerra Fria pelo controle da Península Coreana.',
          leadAttackerId: 'KP',
          leadDefenderId: 'KR',
          attackers: ['KP', 'CN'],
          defenders: ['KR', 'US'],
          cbType: 'coldwar_containment',
          cbLabel: 'Paralelo 38'
        }
      }
    ]
  },
  {
    id: 'chain_yugoslavia',
    name: 'Crise dos Bálcãs (1991)',
    protagonists: ['RS', 'HR'],
    stages: [
      {
        id: 'yug_stage_1',
        year: 1991,
        month: 7,
        title: '1991 · Guerras de Independência Iugoslavas',
        desc: 'Declarações de independência desencadeiam confronto armado nas fronteiras dos Bálcãs.',
        startWar: {
          id: 'canon_1991_yugoslav',
          name: 'Guerra dos Bálcãs (Iugoslávia)',
          description: 'Conflito pela dissolução da Iugoslávia entre Sérvia e Croácia.',
          leadAttackerId: 'RS',
          leadDefenderId: 'HR',
          attackers: ['RS'],
          defenders: ['HR'],
          cbType: 'strategic_intervention',
          cbLabel: 'Disputa de Fronteira dos Bálcãs'
        }
      }
    ]
  }
];

