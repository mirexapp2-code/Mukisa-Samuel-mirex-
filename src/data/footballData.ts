import type { Message } from '../types/mirex';

export interface FootballPlayer {
  id: string;
  name: string;
  era: 'current' | 'legend';
  region: 'world' | 'africa-uganda';
  nationality: string;
  flag: string;
  position: 'Forward' | 'Midfielder' | 'Defender' | 'Goalkeeper';
  jerseyNumber: string;
  currentOrIconicClub: string;
  clubs: string[];
  activeYears: string;
  kitColor: string;
  honours: string[];
  careerStats: {
    appearances: string;
    goals: string;
    assistsOrCleanSheets: string;
    statLabel3: string;
    trophies: string;
  };
  signatureStyle: string;
  bio: string;
  youtubeQuery: string;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  fullContent: string[];
  keyHighlights: string[];
  source: string;
  time: string;
  category: string;
  team: string;
  image: string;
}

export interface MatchFixture {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  date: string;
  time: string;
  stadium: string;
  competition: 'Premier League' | 'Uganda Premier League' | 'Champions League' | 'La Liga';
  status: 'live' | 'upcoming' | 'ft';
  score: string;
  minute?: number;
  liveEvents?: string[];
}

export interface TableRow {
  position: number;
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsDiff: string;
  points: number;
  form: Array<'W' | 'D' | 'L'>;
}

export interface TopScorerRow {
  rank: number;
  player: string;
  club: string;
  goals: number;
  assists: number;
}

export interface TeamChatGroup {
  id: string;
  name: string;
  shortName: string;
  league: string;
  leagueKey?: LeagueKey;
  kind?: 'football' | 'empire';
  label: string;
  description: string;
  colorBg: string;
  badgeBg: string;
  crestPrimary: string;
  crestSecondary: string;
  crestAccent: string;
  stadium: string;
  squadPlayers: string[];
}

export const FOOTBALL_HERO_IMAGE = '/src/assets/images/football_stadium_hero_1795698504153.jpg';

export const LIVE_TICKERS: string[] = [];

export const FOOTBALL_NEWS: NewsItem[] = [];

export const MATCH_FIXTURES: MatchFixture[] = [];

export type LeagueKey = 'premier_league' | 'la_liga' | 'champions_league' | 'upl';

export const LEAGUE_META: Record<
  LeagueKey,
  { apiCode: string; label: string; region: string; season: string; rows: TableRow[]; scorers: TopScorerRow[] }
> = {
  premier_league: {
    apiCode: 'eng.1',
    label: 'Premier League',
    region: 'England',
    season: 'Live Season',
    rows: [],
    scorers: [],
  },
  la_liga: {
    apiCode: 'esp.1',
    label: 'La Liga',
    region: 'Spain',
    season: 'Live Season',
    rows: [],
    scorers: [],
  },
  champions_league: {
    apiCode: 'uefa.champions',
    label: 'Champions League',
    region: 'Europe',
    season: 'Live Season',
    rows: [],
    scorers: [],
  },
  upl: {
    apiCode: 'ug.1',
    label: 'Uganda Premier League',
    region: 'Uganda',
    season: 'Live Season',
    rows: [],
    scorers: [],
  },
};

export const FAMOUS_PLAYERS: FootballPlayer[] = [
  // CURRENT STARS
  {
    id: 'p_saka',
    name: 'Bukayo Saka',
    era: 'current',
    region: 'world',
    nationality: 'England',
    flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    position: 'Forward',
    jerseyNumber: '7',
    currentOrIconicClub: 'Arsenal FC',
    clubs: ['Arsenal FC'],
    activeYears: '2018 – Present',
    kitColor: '#DC2626',
    honours: ['FA Cup', '2x FA Community Shield', '2x England Player of the Year'],
    careerStats: { appearances: '260+', goals: '72+', assistsOrCleanSheets: '68+', statLabel3: 'Assists', trophies: '3 Major' },
    signatureStyle: 'Explosive right-wing cut-ins, razor-sharp left-foot finishing & tireless pressing',
    bio: 'Hale End academy graduate and heartbeat of Arsenal’s title charge, Saka combines elite creativity with relentless consistency in the Premier League and for England.',
    youtubeQuery: 'Bukayo Saka best goals skills Arsenal England',
  },
  {
    id: 'p_yamal',
    name: 'Lamine Yamal',
    era: 'current',
    region: 'world',
    nationality: 'Spain',
    flag: '🇪🇸',
    position: 'Forward',
    jerseyNumber: '19',
    currentOrIconicClub: 'FC Barcelona',
    clubs: ['FC Barcelona'],
    activeYears: '2023 – Present',
    kitColor: '#1D4ED8',
    honours: ['UEFA Euro 2024 Winner', 'La Liga Champion', 'Kopa Trophy & Golden Boy'],
    careerStats: { appearances: '115+', goals: '28+', assistsOrCleanSheets: '42+', statLabel3: 'Assists', trophies: '4 Major' },
    signatureStyle: 'Silk-smooth close dribbling, trivela crosses & curling top-corner strikes',
    bio: 'A generational La Masia prodigy who broke international records at 16 and lifted Euro 2024 with Spain before leading FC Barcelona’s thrilling attack.',
    youtubeQuery: 'Lamine Yamal highlights skills goals Barcelona Spain',
  },
  {
    id: 'p_mbappe',
    name: 'Kylian Mbappé',
    era: 'current',
    region: 'world',
    nationality: 'France',
    flag: '🇫🇷',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'Real Madrid',
    clubs: ['AS Monaco', 'Paris Saint-Germain', 'Real Madrid'],
    activeYears: '2015 – Present',
    kitColor: '#1E293B',
    honours: ['2018 FIFA World Cup Winner', 'World Cup Golden Boot', '7x Ligue 1 Champion'],
    careerStats: { appearances: '490+', goals: '355+', assistsOrCleanSheets: '140+', statLabel3: 'Assists', trophies: '19 Major' },
    signatureStyle: 'Blistering acceleration, clinical 1v1 finishing & big-stage World Cup aura',
    bio: 'One of football’s most devastating forwards, Mbappé scored a World Cup final hat-trick in 2022 and now spearheads Real Madrid’s attack at the Bernabéu.',
    youtubeQuery: 'Kylian Mbappe best goals speed highlights Real Madrid France',
  },
  {
    id: 'p_haaland',
    name: 'Erling Haaland',
    era: 'current',
    region: 'world',
    nationality: 'Norway',
    flag: '🇳🇴',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'Manchester City',
    clubs: ['Molde', 'RB Salzburg', 'Borussia Dortmund', 'Manchester City'],
    activeYears: '2016 – Present',
    kitColor: '#0284C7',
    honours: ['UEFA Champions League', '2x Premier League Golden Boot', 'European Golden Shoe'],
    careerStats: { appearances: '330+', goals: '285+', assistsOrCleanSheets: '55+', statLabel3: 'Assists', trophies: '10 Major' },
    signatureStyle: 'Unstoppable penalty-box movement, aerial dominance & thunderous left-foot power',
    bio: 'A record-shattering goal machine who broke the Premier League single-season scoring record in his debut campaign and led Manchester City to a historic treble.',
    youtubeQuery: 'Erling Haaland all goals highlights Manchester City',
  },
  {
    id: 'p_bellingham',
    name: 'Jude Bellingham',
    era: 'current',
    region: 'world',
    nationality: 'England',
    flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    position: 'Midfielder',
    jerseyNumber: '5',
    currentOrIconicClub: 'Real Madrid',
    clubs: ['Birmingham City', 'Borussia Dortmund', 'Real Madrid'],
    activeYears: '2019 – Present',
    kitColor: '#334155',
    honours: ['UEFA Champions League', 'La Liga Player of the Season', 'Golden Boy'],
    careerStats: { appearances: '290+', goals: '78+', assistsOrCleanSheets: '58+', statLabel3: 'Assists', trophies: '6 Major' },
    signatureStyle: 'Box-to-box command, clutch stoppage-time winners & effortless ball carrying',
    bio: 'Wearing Zidane’s iconic No. 5 at Real Madrid, Bellingham delivers midfield mastery alongside dramatic late goals on Europe’s brightest nights.',
    youtubeQuery: 'Jude Bellingham highlights goals Real Madrid England',
  },
  {
    id: 'p_vinicius',
    name: 'Vinícius Júnior',
    era: 'current',
    region: 'world',
    nationality: 'Brazil',
    flag: '🇧🇷',
    position: 'Forward',
    jerseyNumber: '7',
    currentOrIconicClub: 'Real Madrid',
    clubs: ['Flamengo', 'Real Madrid'],
    activeYears: '2017 – Present',
    kitColor: '#0F172A',
    honours: ['2x UEFA Champions League Winner', 'FIFA The Best Men’s Player', '3x La Liga'],
    careerStats: { appearances: '350+', goals: '110+', assistsOrCleanSheets: '92+', statLabel3: 'Assists', trophies: '14 Major' },
    signatureStyle: 'Fearless touchline 1v1 take-ons, step-overs & Champions League final goals',
    bio: 'Brazilian flair embodied on the left wing, Vinícius Júnior has scored in multiple Champions League finals to cement himself among the elite.',
    youtubeQuery: 'Vinicius Junior skills goals Champions League highlights',
  },
  {
    id: 'p_salah',
    name: 'Mohamed Salah',
    era: 'current',
    region: 'africa-uganda',
    nationality: 'Egypt',
    flag: '🇪🇬',
    position: 'Forward',
    jerseyNumber: '11',
    currentOrIconicClub: 'Liverpool FC',
    clubs: ['El Mokawloon', 'Basel', 'Chelsea', 'Fiorentina', 'AS Roma', 'Liverpool FC'],
    activeYears: '2010 – Present',
    kitColor: '#B91C1C',
    honours: ['UEFA Champions League', 'Premier League Champion', '3x Premier League Golden Boot', '2x CAF African Player of the Year'],
    careerStats: { appearances: '620+', goals: '320+', assistsOrCleanSheets: '150+', statLabel3: 'Assists', trophies: '12 Major' },
    signatureStyle: 'Signature curling left-foot curler from the right flank & electric counter-attacks',
    bio: 'The "Egyptian King" and one of Africa’s greatest ever exports, Salah has rewritten Liverpool’s Premier League scoring record books with unwavering brilliance.',
    youtubeQuery: 'Mohamed Salah best goals Liverpool Egypt highlights',
  },
  {
    id: 'p_rodri',
    name: 'Rodri',
    era: 'current',
    region: 'world',
    nationality: 'Spain',
    flag: '🇪🇸',
    position: 'Midfielder',
    jerseyNumber: '16',
    currentOrIconicClub: 'Manchester City',
    clubs: ['Villarreal', 'Atlético Madrid', 'Manchester City'],
    activeYears: '2015 – Present',
    kitColor: '#0369A1',
    honours: ['2024 Ballon d’Or Winner', 'UEFA Euro 2024 Winner', 'UEFA Champions League', '4x Premier League'],
    careerStats: { appearances: '430+', goals: '44+', assistsOrCleanSheets: '48+', statLabel3: 'Assists', trophies: '14 Major' },
    signatureStyle: 'Metronomic tempo control, press resistance & decisive long-range strikes',
    bio: 'The 2024 Ballon d’Or winner and tactical brain of both Manchester City and Spain, famous for steering teams through pressure and scoring UCL final winners.',
    youtubeQuery: 'Rodri Ballon dOr highlights skills passing Manchester City',
  },
  {
    id: 'p_osimhen',
    name: 'Victor Osimhen',
    era: 'current',
    region: 'africa-uganda',
    nationality: 'Nigeria',
    flag: '🇳🇬',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'Super Eagles / Europe',
    clubs: ['Wolfsburg', 'Charleroi', 'Lille', 'Napoli', 'Galatasaray'],
    activeYears: '2017 – Present',
    kitColor: '#15803D',
    honours: ['Serie A Champion & Capocannoniere', 'CAF African Footballer of the Year'],
    careerStats: { appearances: '260+', goals: '145+', assistsOrCleanSheets: '32+', statLabel3: 'Assists', trophies: '5 Major' },
    signatureStyle: 'Relentless pressing, towering headers & explosive runs behind high lines',
    bio: 'Nigeria’s masked goal-scoring talisman who fired Napoli to their first Scudetto in 33 years and claimed the CAF African Footballer of the Year crown.',
    youtubeQuery: 'Victor Osimhen goals headers highlights Napoli Nigeria',
  },
  {
    id: 'p_okello',
    name: 'Allan Okello',
    era: 'current',
    region: 'africa-uganda',
    nationality: 'Uganda',
    flag: '🇺🇬',
    position: 'Midfielder',
    jerseyNumber: '10',
    currentOrIconicClub: 'Vipers SC & Uganda Cranes',
    clubs: ['KCCA FC', 'Paradou AC', 'Vipers SC'],
    activeYears: '2017 – Present',
    kitColor: '#047857',
    honours: ['Uganda Premier League Champion', 'FUFA Male Player of the Year', 'CECAFA Cup'],
    careerStats: { appearances: '210+', goals: '68+', assistsOrCleanSheets: '54+', statLabel3: 'Assists', trophies: '6 Major' },
    signatureStyle: 'Silky left-foot playmaking, set-piece deadliness & vision between the lines',
    bio: 'Uganda’s creative maestro and crowd favourite at both Kitende and Lugogo, inspiring a new generation of Cranes supporters across Kampala and East Africa.',
    youtubeQuery: 'Allan Okello best goals skills Uganda Cranes Vipers KCCA',
  },
  {
    id: 'p_messi',
    name: 'Lionel Messi',
    era: 'current',
    region: 'world',
    nationality: 'Argentina',
    flag: '🇦🇷',
    position: 'Forward',
    jerseyNumber: '10',
    currentOrIconicClub: 'Inter Miami / FC Barcelona Legend',
    clubs: ['FC Barcelona', 'Paris Saint-Germain', 'Inter Miami'],
    activeYears: '2004 – Present',
    kitColor: '#0EA5E9',
    honours: ['8x Ballon d’Or Winner', '2022 FIFA World Cup Champion', '4x UEFA Champions League', '2x Copa América'],
    careerStats: { appearances: '1,080+', goals: '850+', assistsOrCleanSheets: '380+', statLabel3: 'Assists', trophies: '46 (Record)' },
    signatureStyle: 'Low-center-of-gravity slalom dribbling, surreal vision & pinpoint free kicks',
    bio: 'Widely revered as the most decorated player in football history, Messi’s eight Ballons d’Or and 2022 World Cup triumph in Qatar completed an immortal career.',
    youtubeQuery: 'Lionel Messi magical goals assists World Cup Barcelona highlights',
  },
  {
    id: 'p_ronaldo',
    name: 'Cristiano Ronaldo',
    era: 'current',
    region: 'world',
    nationality: 'Portugal',
    flag: '🇵🇹',
    position: 'Forward',
    jerseyNumber: '7',
    currentOrIconicClub: 'Al-Nassr / Real Madrid Legend',
    clubs: ['Sporting CP', 'Manchester United', 'Real Madrid', 'Juventus', 'Al-Nassr'],
    activeYears: '2002 – Present',
    kitColor: '#EAB308',
    honours: ['5x Ballon d’Or Winner', '5x UEFA Champions League', 'UEFA Euro 2016 Champion', '900+ Official Career Goals'],
    careerStats: { appearances: '1,250+', goals: '910+', assistsOrCleanSheets: '255+', statLabel3: 'Assists', trophies: '35 Major' },
    signatureStyle: 'Sky-high leaps, knuckleball free kicks & unmatched clutch mentality',
    bio: 'Football’s all-time top official goalscorer and Champions League king, Ronaldo’s relentless drive powered historic reigns across England, Spain, Italy, and Portugal.',
    youtubeQuery: 'Cristiano Ronaldo 900 goals bicycle kick Champions League highlights',
  },

  // PAST LEGENDS (ALL-TIME GREATS)
  {
    id: 'p_pele',
    name: 'Pelé (Edson Arantes do Nascimento)',
    era: 'legend',
    region: 'world',
    nationality: 'Brazil',
    flag: '🇧🇷',
    position: 'Forward',
    jerseyNumber: '10',
    currentOrIconicClub: 'Santos FC & Brazil Legend',
    clubs: ['Santos FC', 'New York Cosmos'],
    activeYears: '1956 – 1977',
    kitColor: '#CA8A04',
    honours: ['3x FIFA World Cup Winner (1958, 1962, 1970)', '2x Copa Libertadores', 'FIFA Player of the Century'],
    careerStats: { appearances: '831', goals: '767 (Official)', assistsOrCleanSheets: '350+', statLabel3: 'Assists', trophies: '37 Major' },
    signatureStyle: 'Acrobatic bicycle kicks, two-footed genius, dazzling feints & joyful artistry',
    bio: 'O Rei ("The King") — the only player in history to win three FIFA World Cups, Pelé turned football into "The Beautiful Game" and inspired every generation that followed.',
    youtubeQuery: 'Pele best skills goals 1970 World Cup documentary',
  },
  {
    id: 'p_maradona',
    name: 'Diego Maradona',
    era: 'legend',
    region: 'world',
    nationality: 'Argentina',
    flag: '🇦🇷',
    position: 'Midfielder',
    jerseyNumber: '10',
    currentOrIconicClub: 'SSC Napoli & Argentina Legend',
    clubs: ['Argentinos Juniors', 'Boca Juniors', 'FC Barcelona', 'SSC Napoli', 'Sevilla'],
    activeYears: '1976 – 1997',
    kitColor: '#0284C7',
    honours: ['1986 FIFA World Cup Winner & Golden Ball', '2x Serie A with Napoli', 'UEFA Cup'],
    careerStats: { appearances: '680', goals: '346', assistsOrCleanSheets: '230+', statLabel3: 'Assists', trophies: '12 Major' },
    signatureStyle: 'Velvet left foot, impossible close control at full sprint & fearless leadership',
    bio: 'Maradona’s 1986 World Cup campaign — featuring the "Goal of the Century" against England — and his transformation of Napoli into Italian champions remain pure football folklore.',
    youtubeQuery: 'Diego Maradona 1986 World Cup Napoli best skills goals',
  },
  {
    id: 'p_zidane',
    name: 'Zinedine Zidane',
    era: 'legend',
    region: 'world',
    nationality: 'France',
    flag: '🇫🇷',
    position: 'Midfielder',
    jerseyNumber: '5 / 10',
    currentOrIconicClub: 'Real Madrid & Juventus Legend',
    clubs: ['Cannes', 'Bordeaux', 'Juventus', 'Real Madrid'],
    activeYears: '1989 – 2006',
    kitColor: '#1E3A8A',
    honours: ['1998 Ballon d’Or', '1998 FIFA World Cup Winner', 'UEFA Euro 2000', '2002 Champions League (Iconic Volley)'],
    careerStats: { appearances: '789', goals: '156', assistsOrCleanSheets: '190+', statLabel3: 'Assists', trophies: '15 Major' },
    signatureStyle: 'The Marseille Roulette, balletic first touch & big-final mastery',
    bio: 'Zizou glided across the pitch with unmatched elegance, scoring twice in the 1998 World Cup final and netting arguably the greatest Champions League final volley in 2002.',
    youtubeQuery: 'Zinedine Zidane roulette skills volley Champions League 1998 World Cup',
  },
  {
    id: 'p_ronaldinho',
    name: 'Ronaldinho Gaúcho',
    era: 'legend',
    region: 'world',
    nationality: 'Brazil',
    flag: '🇧🇷',
    position: 'Midfielder',
    jerseyNumber: '10',
    currentOrIconicClub: 'FC Barcelona & AC Milan Legend',
    clubs: ['Grêmio', 'PSG', 'FC Barcelona', 'AC Milan', 'Flamengo', 'Atlético Mineiro'],
    activeYears: '1998 – 2015',
    kitColor: '#7C2D12',
    honours: ['2005 Ballon d’Or', '2002 FIFA World Cup Winner', 'UEFA Champions League', 'Copa Libertadores'],
    careerStats: { appearances: '720+', goals: '280+', assistsOrCleanSheets: '215+', statLabel3: 'Assists', trophies: '16 Major' },
    signatureStyle: 'Elastico flip-flap, no-look passes & smiling magic that earned standing ovations at the Bernabéu',
    bio: 'Football’s ultimate entertainer who played with pure street-ball joy, earning a legendary standing ovation from Real Madrid fans while wearing Barcelona’s No. 10.',
    youtubeQuery: 'Ronaldinho magic skills elastico no look passes Barcelona highlights',
  },
  {
    id: 'p_henry',
    name: 'Thierry Henry',
    era: 'legend',
    region: 'world',
    nationality: 'France',
    flag: '🇫🇷',
    position: 'Forward',
    jerseyNumber: '14',
    currentOrIconicClub: 'Arsenal "Invincibles" King',
    clubs: ['AS Monaco', 'Juventus', 'Arsenal', 'FC Barcelona', 'New York Red Bulls'],
    activeYears: '1994 – 2014',
    kitColor: '#B91C1C',
    honours: ['1998 FIFA World Cup Winner', 'UEFA Euro 2000', 'Premier League Invincibles 2003/04', 'UEFA Champions League', '4x PL Golden Boot'],
    careerStats: { appearances: '794', goals: '360', assistsOrCleanSheets: '177', statLabel3: 'Assists', trophies: '20 Major' },
    signatureStyle: 'Effortless stride, side-foot far-post curler & electric Arsenal counter-attacks',
    bio: 'The King of Highbury and icon of Arsenal’s unbeaten Invincibles season, Henry revolutionized the modern striker role with lethal pace and artistry.',
    youtubeQuery: 'Thierry Henry Arsenal Invincibles best goals highlights',
  },
  {
    id: 'p_r9',
    name: 'Ronaldo Nazário (R9)',
    era: 'legend',
    region: 'world',
    nationality: 'Brazil',
    flag: '🇧🇷',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'Inter Milan, Real Madrid & Brazil Legend',
    clubs: ['Cruzeiro', 'PSV', 'FC Barcelona', 'Inter Milan', 'Real Madrid', 'AC Milan'],
    activeYears: '1993 – 2011',
    kitColor: '#EAB308',
    honours: ['2x Ballon d’Or (1997, 2002)', '2x FIFA World Cup Winner', '2002 World Cup Golden Boot (8 goals)'],
    careerStats: { appearances: '518', goals: '352', assistsOrCleanSheets: '98', statLabel3: 'Assists', trophies: '18 Major' },
    signatureStyle: 'Hypnotic step-overs at blistering speed & rounding goalkeepers with ease',
    bio: 'Known simply as "O Fenômeno", R9 terrified defenders with unmatched burst and finishing, returning from career-threatening injuries to win the 2002 World Cup.',
    youtubeQuery: 'Ronaldo Nazario R9 Fenomeno skills goals Inter Barcelona World Cup',
  },
  {
    id: 'p_drogba',
    name: 'Didier Drogba',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Ivory Coast',
    flag: '🇨🇮',
    position: 'Forward',
    jerseyNumber: '11',
    currentOrIconicClub: 'Chelsea FC & Ivory Coast Legend',
    clubs: ['Le Mans', 'Guingamp', 'Marseille', 'Chelsea', 'Galatasaray'],
    activeYears: '1998 – 2018',
    kitColor: '#1D4ED8',
    honours: ['UEFA Champions League 2012 (Final Hero)', '4x Premier League', '2x African Footballer of the Year'],
    careerStats: { appearances: '688', goals: '300', assistsOrCleanSheets: '126', statLabel3: 'Assists', trophies: '18 Major' },
    signatureStyle: 'Colossal physical power, clutch cup-final headers & iconic Wembley/Munich moments',
    bio: 'The ultimate big-game striker who scored in 10 cup finals for Chelsea—including the 88th-minute equalizer and winning penalty in Munich 2012—and helped inspire peace in Ivory Coast.',
    youtubeQuery: 'Didier Drogba Chelsea Champions League 2012 best goals highlights',
  },
  {
    id: 'p_etoo',
    name: 'Samuel Eto’o',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Cameroon',
    flag: '🇨🇲',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'FC Barcelona, Inter Milan & Cameroon Legend',
    clubs: ['Real Madrid', 'Mallorca', 'FC Barcelona', 'Inter Milan', 'Chelsea'],
    activeYears: '1997 – 2019',
    kitColor: '#047857',
    honours: ['3x UEFA Champions League (Back-to-Back Trebles)', '4x African Footballer of the Year (Record)', '2x AFCON Winner', 'Olympic Gold 2000'],
    careerStats: { appearances: '764', goals: '371', assistsOrCleanSheets: '115', statLabel3: 'Assists', trophies: '20 Major' },
    signatureStyle: 'Lightning movement in behind, ruthless clinical finishing & relentless pressing',
    bio: 'The only player in history to win consecutive European trebles with two different clubs (Barcelona 2009, Inter Milan 2010) and a record four-time African Player of the Year.',
    youtubeQuery: 'Samuel Etoo Barcelona Inter Milan Cameroon best goals highlights',
  },
  {
    id: 'p_weah',
    name: 'George Weah',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Liberia',
    flag: '🇱🇷',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'AC Milan, PSG & African Icon',
    clubs: ['Tonnerre Yaoundé', 'AS Monaco', 'Paris Saint-Germain', 'AC Milan', 'Chelsea'],
    activeYears: '1985 – 2003',
    kitColor: '#991B1B',
    honours: ['1995 Ballon d’Or (First & Only African Winner)', 'FIFA World Player of the Year 1995', '2x Serie A'],
    careerStats: { appearances: '530+', goals: '230+', assistsOrCleanSheets: '75+', statLabel3: 'Assists', trophies: '11 Major' },
    signatureStyle: 'Box-to-box solo slalom runs (like his coast-to-coast AC Milan goal vs Verona)',
    bio: 'King George made history in 1995 as the first African footballer ever to win the Ballon d’Or, carrying Liberia’s flag onto the global stage before later serving as President of Liberia.',
    youtubeQuery: 'George Weah coast to coast goal AC Milan Ballon dOr highlights',
  },
  {
    id: 'p_okocha',
    name: 'Jay-Jay Okocha',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Nigeria',
    flag: '🇳🇬',
    position: 'Midfielder',
    jerseyNumber: '10',
    currentOrIconicClub: 'Bolton Wanderers, PSG & Super Eagles Legend',
    clubs: ['Eintracht Frankfurt', 'Fenerbahçe', 'PSG', 'Bolton Wanderers'],
    activeYears: '1990 – 2008',
    kitColor: '#166534',
    honours: ['1994 AFCON Winner', '1996 Olympic Gold Medal', 'BBC African Footballer of the Year'],
    careerStats: { appearances: '520+', goals: '105+', assistsOrCleanSheets: '130+', statLabel3: 'Assists', trophies: '6 Major' },
    signatureStyle: '"So good they named him twice" — rainbow flicks, outrageous nutmegs & joyful flair',
    bio: 'One of the most skillful midfielders to ever lace up boots, Okocha mentored Ronaldinho at PSG and mesmerized the Premier League with Bolton Wanderers.',
    youtubeQuery: 'Jay Jay Okocha skills nutmegs Bolton Nigeria highlights',
  },
  {
    id: 'p_maldini',
    name: 'Paolo Maldini',
    era: 'legend',
    region: 'world',
    nationality: 'Italy',
    flag: '🇮🇹',
    position: 'Defender',
    jerseyNumber: '3',
    currentOrIconicClub: 'AC Milan One-Club Legend',
    clubs: ['AC Milan (25 Seasons)'],
    activeYears: '1984 – 2009',
    kitColor: '#7F1D1D',
    honours: ['5x UEFA Champions League Winner', '7x Serie A Champion', '902 AC Milan Appearances'],
    careerStats: { appearances: '902 (Milan)', goals: '33', assistsOrCleanSheets: '400+', statLabel3: 'Clean Sheets', trophies: '26 Major' },
    signatureStyle: 'Peerless reading of the game, surgical sliding tackles & 25 years of leadership',
    bio: 'Widely hailed as the greatest defender in football history, Maldini stayed loyal to AC Milan for a quarter-century and lifted five European Cups.',
    youtubeQuery: 'Paolo Maldini defending tackles AC Milan Italy legend highlights',
  },
  {
    id: 'p_musisi',
    name: 'Majid Musisi',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Uganda',
    flag: '🇺🇬',
    position: 'Forward',
    jerseyNumber: '9',
    currentOrIconicClub: 'SC Villa, Stade Rennais & Uganda Cranes Legend',
    clubs: ['SC Villa', 'Stade Rennais (France)', 'Bursaspor (Turkey)'],
    activeYears: '1985 – 2004',
    kitColor: '#1E40AF',
    honours: ['Uganda’s Pioneer European Striker', 'Multiple Uganda Premier League & Uganda Cup Titles', 'CECAFA Top Scorer'],
    careerStats: { appearances: '340+', goals: '185+', assistsOrCleanSheets: '45+', statLabel3: 'Assists', trophies: '10 Major' },
    signatureStyle: 'Fearless pace, thunderbolt shooting & trailblazing Ugandan football pride in Europe',
    bio: 'Remembered across Kampala as "Magic Majid", Musisi blazed the trail for Ugandan footballers in Europe (France and Turkey) after dominating domestic scoring charts with SC Villa.',
    youtubeQuery: 'Majid Musisi Uganda football legend goals story',
  },
  {
    id: 'p_onyango',
    name: 'Denis Onyango',
    era: 'legend',
    region: 'africa-uganda',
    nationality: 'Uganda',
    flag: '🇺🇬',
    position: 'Goalkeeper',
    jerseyNumber: '18',
    currentOrIconicClub: 'Mamelodi Sundowns & Uganda Cranes Legend',
    clubs: ['SC Villa', 'St. George', 'SuperSport United', 'Mamelodi Sundowns'],
    activeYears: '2004 – 2025',
    kitColor: '#CA8A04',
    honours: ['CAF Champions League Winner 2016', 'CAF African-Based Player of the Year 2016', '8+ PSL Titles', 'Led Uganda to AFCON 2017 & 2019'],
    careerStats: { appearances: '500+', goals: '0', assistsOrCleanSheets: '215+', statLabel3: 'Clean Sheets', trophies: '16 Major' },
    signatureStyle: 'Commanding penalty-box presence, miraculous reflex saves & AFCON heroics',
    bio: 'Uganda Cranes’ iconic longtime captain who ended Uganda’s 39-year AFCON wait and lifted the CAF Champions League while ranked among Africa’s greatest goalkeepers.',
    youtubeQuery: 'Denis Onyango best saves Uganda Cranes Mamelodi Sundowns',
  },
];

export const PINNED_OFFICIAL_TEAM_IDS = [
  'g_arsenal',
  'g_manutd',
  'g_liverpool',
  'g_chicago_empire',
  'g_32_gang_empire',
  'g_killer_road_empire',
  'g_busamaga_turf_empire',
] as const;

export const TEAM_CHAT_GROUPS: TeamChatGroup[] = [
  {
    id: 'g_arsenal',
    name: 'Arsenal',
    shortName: 'Arsenal',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Gunners Family',
    description: 'Official Arsenal supporters club — live match talk, lineups, and banter.',
    colorBg: 'bg-red-600',
    badgeBg: 'bg-red-600',
    crestPrimary: '#EF0107',
    crestSecondary: '#9C824A',
    crestAccent: '#FFFFFF',
    stadium: 'Emirates Stadium, London',
    squadPlayers: ['Bukayo Saka', 'Martin Ødegaard', 'Declan Rice', 'William Saliba', 'Gabriel Magalhães', 'David Raya'],
  },
  {
    id: 'g_manutd',
    name: 'Man United',
    shortName: 'Man United',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Red Devils Army',
    description: 'Official Man United fans group — Old Trafford matchdays and club news.',
    colorBg: 'bg-red-700',
    badgeBg: 'bg-red-700',
    crestPrimary: '#DA291C',
    crestSecondary: '#FBE122',
    crestAccent: '#111827',
    stadium: 'Old Trafford, Manchester',
    squadPlayers: ['Bruno Fernandes', 'Kobbie Mainoo', 'Marcus Rashford', 'Alejandro Garnacho', 'Lisandro Martínez', 'André Onana'],
  },
  {
    id: 'g_liverpool',
    name: 'Liverpool',
    shortName: 'Liverpool',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Kop Family',
    description: 'Official Liverpool supporters room — YNWA, Anfield scores, and live chat.',
    colorBg: 'bg-red-800',
    badgeBg: 'bg-red-800',
    crestPrimary: '#C8102E',
    crestSecondary: '#00B2A9',
    crestAccent: '#F6EB61',
    stadium: 'Anfield, Liverpool',
    squadPlayers: ['Mohamed Salah', 'Virgil van Dijk', 'Trent Alexander-Arnold', 'Alexis Mac Allister', 'Luis Díaz', 'Alisson Becker'],
  },
  {
    id: 'g_chicago_empire',
    name: 'Chicago Empire',
    shortName: 'Chicago Empire',
    league: 'Official Empire',
    kind: 'empire',
    label: 'Legalized by Founder',
    description: 'Official Chicago Empire crew — real-time group chat, meetups, and community updates.',
    colorBg: 'bg-amber-600',
    badgeBg: 'bg-amber-600',
    crestPrimary: '#111827',
    crestSecondary: '#F59E0B',
    crestAccent: '#38BDF8',
    stadium: 'Chicago Empire HQ',
    squadPlayers: [],
  },
  {
    id: 'g_32_gang_empire',
    name: '32 Gang Empire',
    shortName: '32 Gang Empire',
    league: 'Official Empire',
    kind: 'empire',
    label: 'Legalized by Founder',
    description: 'Official 32 Gang Empire group — legalized by Founder for all 32 Gang members.',
    colorBg: 'bg-purple-800',
    badgeBg: 'bg-purple-800',
    crestPrimary: '#4C1D95',
    crestSecondary: '#F59E0B',
    crestAccent: '#E9D5FF',
    stadium: '32 Gang HQ',
    squadPlayers: [],
  },
  {
    id: 'g_killer_road_empire',
    name: 'Killer Road Empire',
    shortName: 'Killer Road Empire',
    league: 'Official Empire',
    kind: 'empire',
    label: 'Legalized by Founder',
    description: 'Official Killer Road Empire squad — join the brotherhood chat and live voice/video.',
    colorBg: 'bg-rose-700',
    badgeBg: 'bg-rose-700',
    crestPrimary: '#7F1D1D',
    crestSecondary: '#FBBF24',
    crestAccent: '#FFFFFF',
    stadium: 'Killer Road HQ',
    squadPlayers: [],
  },
  {
    id: 'g_busamaga_turf_empire',
    name: 'Busamaga Turf Empire',
    shortName: 'Busamaga Turf Empire',
    league: 'Official Empire',
    kind: 'empire',
    label: 'Legalized by Founder',
    description: 'Official Busamaga Turf Empire — Mbale & Busamaga turf matches, crew chat, and events.',
    colorBg: 'bg-emerald-800',
    badgeBg: 'bg-emerald-800',
    crestPrimary: '#065F46',
    crestSecondary: '#FACC15',
    crestAccent: '#FFFFFF',
    stadium: 'Busamaga Turf Arena',
    squadPlayers: [],
  },
  {
    id: 'g_chelsea',
    name: 'Chelsea',
    shortName: 'Chelsea',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Blues Pride',
    description: 'Official Chelsea Blues supporters community — Stamford Bridge and Premier League.',
    colorBg: 'bg-blue-700',
    badgeBg: 'bg-blue-700',
    crestPrimary: '#034694',
    crestSecondary: '#DBA111',
    crestAccent: '#FFFFFF',
    stadium: 'Stamford Bridge, London',
    squadPlayers: ['Cole Palmer', 'Enzo Fernández', 'Moisés Caicedo', 'Nicolas Jackson', 'Reece James', 'Levi Colwill'],
  },
  {
    id: 'g_mancity',
    name: 'Man City',
    shortName: 'Man City',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Citizens Blue',
    description: 'Official Manchester City fan hub — Etihad fixtures, tactical talk, and highlights.',
    colorBg: 'bg-sky-600',
    badgeBg: 'bg-sky-600',
    crestPrimary: '#6CABDD',
    crestSecondary: '#1C2C5B',
    crestAccent: '#FFC659',
    stadium: 'Etihad Stadium, Manchester',
    squadPlayers: ['Erling Haaland', 'Rodri', 'Phil Foden', 'Kevin De Bruyne', 'Rúben Dias', 'Ederson'],
  },
  {
    id: 'g_realmadrid',
    name: 'Real Madrid',
    shortName: 'Real Madrid',
    league: 'La Liga',
    leagueKey: 'la_liga',
    kind: 'football',
    label: 'Los Blancos',
    description: 'Official Real Madrid fan group — Bernabéu nights, La Liga, and Champions League.',
    colorBg: 'bg-slate-800',
    badgeBg: 'bg-slate-800',
    crestPrimary: '#FFFFFF',
    crestSecondary: '#FEBE10',
    crestAccent: '#00529F',
    stadium: 'Santiago Bernabéu, Madrid',
    squadPlayers: ['Kylian Mbappé', 'Vinícius Júnior', 'Jude Bellingham', 'Federico Valverde', 'Rodrygo', 'Thibaut Courtois'],
  },
  {
    id: 'g_barcelona',
    name: 'Barcelona',
    shortName: 'Barcelona',
    league: 'La Liga',
    leagueKey: 'la_liga',
    kind: 'football',
    label: 'Blaugrana Pride',
    description: 'Official FC Barcelona Culers community — Camp Nou, La Masia, and match chat.',
    colorBg: 'bg-blue-900',
    badgeBg: 'bg-blue-900',
    crestPrimary: '#004D98',
    crestSecondary: '#A50044',
    crestAccent: '#EDBB00',
    stadium: 'Spotify Camp Nou, Barcelona',
    squadPlayers: ['Lamine Yamal', 'Raphinha', 'Pedri', 'Robert Lewandowski', 'Gavi', 'Pau Cubarsí'],
  },
  {
    id: 'g_kcca',
    name: 'KCCA FC',
    shortName: 'KCCA',
    league: 'Uganda PL',
    leagueKey: 'upl',
    kind: 'football',
    label: 'Kasasiro Boys',
    description: 'Official KCCA FC supporters group — Lugogo matchdays and Uganda PL updates.',
    colorBg: 'bg-amber-500',
    badgeBg: 'bg-amber-500',
    crestPrimary: '#FACC15',
    crestSecondary: '#1E3A8A',
    crestAccent: '#FFFFFF',
    stadium: 'MTN Omondi Stadium, Lugogo',
    squadPlayers: ['Arafat Usama', 'Muhammad Shaban', 'Ashraf Mugume', 'Julius Poloto', 'Saad Kibirango', 'Filbert Obenchan'],
  },
  {
    id: 'g_vipers',
    name: 'Vipers SC',
    shortName: 'Vipers',
    league: 'Uganda PL',
    leagueKey: 'upl',
    kind: 'football',
    label: 'Venoms Pride',
    description: 'Official Vipers SC Venoms fan group — Kitende football and UPL fixtures.',
    colorBg: 'bg-emerald-700',
    badgeBg: 'bg-emerald-700',
    crestPrimary: '#047857',
    crestSecondary: '#DC2626',
    crestAccent: '#FACC15',
    stadium: 'St. Mary’s Stadium, Kitende',
    squadPlayers: ['Allan Okello', 'Milton Karisa', 'Yunus Sentamu', 'Livingstone Mulondo', 'Abdul Karim Watambala', 'Alfred Mudekereza'],
  },
  {
    id: 'g_cranes',
    name: 'Uganda Cranes',
    shortName: 'Cranes',
    league: 'International',
    kind: 'football',
    label: 'Cranes Nation',
    description: 'Official Uganda Cranes national team supporters group — Namboole & AFCON.',
    colorBg: 'bg-amber-600',
    badgeBg: 'bg-amber-600',
    crestPrimary: '#D97706',
    crestSecondary: '#111827',
    crestAccent: '#DC2626',
    stadium: 'Mandela National Stadium, Namboole',
    squadPlayers: ['Allan Okello', 'Khalid Aucho', 'Steven Mukwala', 'Bevis Mugabi', 'Rogers Mato', 'Denis Onyango (Legend)'],
  },
  {
    id: 'g_tottenham',
    name: 'Tottenham Hotspur',
    shortName: 'Spurs',
    league: 'Premier League',
    leagueKey: 'premier_league',
    kind: 'football',
    label: 'Spurs Army',
    description: 'Official Tottenham Hotspur fan group — North London matches and club chat.',
    colorBg: 'bg-indigo-900',
    badgeBg: 'bg-indigo-900',
    crestPrimary: '#132257',
    crestSecondary: '#E2E8F0',
    crestAccent: '#38BDF8',
    stadium: 'Tottenham Hotspur Stadium, London',
    squadPlayers: ['Son Heung-min', 'James Maddison', 'Dejan Kulusevski', 'Cristian Romero', 'Pedro Porro', 'Guglielmo Vicario'],
  },
  {
    id: 'g_bayern',
    name: 'Bayern Munich',
    shortName: 'Bayern',
    league: 'Champions League',
    leagueKey: 'champions_league',
    kind: 'football',
    label: 'Die Roten',
    description: 'Official FC Bayern Munich supporters club — Allianz Arena & European nights.',
    colorBg: 'bg-red-600',
    badgeBg: 'bg-red-600',
    crestPrimary: '#DC052D',
    crestSecondary: '#0066B2',
    crestAccent: '#FFFFFF',
    stadium: 'Allianz Arena, Munich',
    squadPlayers: ['Harry Kane', 'Jamal Musiala', 'Michael Olise', 'Joshua Kimmich', 'Alphonso Davies', 'Manuel Neuer'],
  },
  {
    id: 'g_express',
    name: 'Express FC',
    shortName: 'Express',
    league: 'Uganda PL',
    leagueKey: 'upl',
    kind: 'football',
    label: 'Red Eagles',
    description: 'Official Express FC Mukwano Gwabangi fan group — Nakivubo & Uganda PL.',
    colorBg: 'bg-red-600',
    badgeBg: 'bg-red-600',
    crestPrimary: '#B91C1C',
    crestSecondary: '#FFFFFF',
    crestAccent: '#F59E0B',
    stadium: 'Hamz Stadium, Nakivubo',
    squadPlayers: ['Sam Ssenyonjo', 'Geoffrey Gagganga', 'Emmanuel Wasswa', 'Rashid Kawawa', 'Arthur Kiggundu', 'Abdul Kimera'],
  },
];

export function findTeamGroupByTitle(title: string): TeamChatGroup | undefined {
  const lower = title.toLowerCase().trim();
  if (!lower) return undefined;
  if (lower.includes('manchester united') || lower === 'man utd' || lower.includes('man united')) {
    return TEAM_CHAT_GROUPS.find((g) => g.id === 'g_manutd');
  }
  return TEAM_CHAT_GROUPS.find((g) => {
    const nameLow = g.name.toLowerCase();
    const shortLow = g.shortName.toLowerCase();
    return (
      lower === nameLow ||
      lower === shortLow ||
      lower.includes(nameLow) ||
      nameLow.includes(lower) ||
      (shortLow.length >= 4 && lower.includes(shortLow))
    );
  });
}


