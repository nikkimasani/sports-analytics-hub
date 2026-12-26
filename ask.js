/* ============================================================
   ASK STATVAULT
   Plain-English questions, answered from live ESPN data.
   parseQuestion() is pure: words in, a structured request out. The run* functions
   fetch the numbers. If part of a question isn't understood, the answer says so.
   ============================================================ */
const HISTORY_START = { nba: 1985, nfl: 1993, mlb: 1984 }; // first season with complete league tables on ESPN
const ASK_FILLER = new Set(('a an the is are was were be been do does did has have had of for in on at to by with and or who whos what whats which how many much show me tell give list get find see top best most highest leading leader leaders lead leads led league season seasons year this current currently now right so far per game games average averages averaging averaged avg total totals stats stat statistics numbers player players team teams his her their its he she they than that any all my please can you i want know ranked rank ranking rankings by from as his record records it im about against vs versus v compare compared comparison better between playing play plays played score scored scoring scores scorer scorers have hit hits good number no thats up nfl nba mlb ncaa football basketball baseball college pro every each going will win make get go chance chances odds more least fewest lowest worst during while when next').split(' '));
const NICKNAMES = { wemby: 'victor wembanyama', sga: 'shai gilgeousalexander', steph: 'stephen curry', kd: 'kevin durant', bron: 'lebron james', 'greek freak': 'giannis antetokounmpo', cp3: 'chris paul', shaq: 'shaquille oneal', kobe: 'kobe bryant', mj: 'michael jordan', kat: 'karlanthony towns', dame: 'damian lillard', gronk: 'rob gronkowski', megatron: 'calvin johnson', cmc: 'christian mccaffrey', 'a-rod': 'alex rodriguez', arod: 'alex rodriguez', 'the beard': 'james harden', ceedee: 'ceedee lamb', hakeem: 'hakeem olajuwon', shohei: 'shohei ohtani', altuve: 'jose altuve', yordan: 'yordan alvarez' };
const TEAM_NICK = { sixers: '76ers', cavs: 'cavaliers', mavs: 'mavericks', wolves: 'timberwolves', blazers: 'trail blazers', niners: '49ers', pats: 'patriots', bucs: 'buccaneers', dbacks: 'diamondbacks', jags: 'jaguars', stros: 'astros', longhorns: 'texas longhorns', aggies: 'texas am aggies', coogs: 'houston cougars', ut: 'texas longhorns' };

// [id, words, label, unit, kind, league column, league total column, career [table, column], career total, game log column, field on live players, lower is better]
const defStat = (id, words, label, unit, kind, o) => ({ id, words, label, unit, kind, ...o });
const ASK_STATS = {
    nba: [
        defStat('td', ['triple doubles', 'triple double'], 'TD3', 'triple-doubles', 'total', { lg: 'general.tripleDouble', car: ['misc', 'tripleDouble'] }),
        defStat('dd', ['double doubles', 'double double'], 'DD2', 'double-doubles', 'total', { lg: 'general.doubleDouble', car: ['misc', 'doubleDouble'] }),
        defStat('tpp', ['three point percentage', '3 point percentage', '3pt percentage', '3p%', '3 point %', 'three point %', '3pt %', 'shooting from three', 'percentage from three'], '3P%', '% from three', 'rate', { lg: 'offensive.threePointFieldGoalPct', car: ['averages', 'threePointFieldGoalPct'], log: '%threePointFieldGoalsMade-threePointFieldGoalsAttempted', team: 'offensive.threePointFieldGoalPct' }),
        defStat('ftp', ['free throw percentage', 'ft percentage', 'ft%', 'free throw %', 'free throw shooters', 'free throws', 'free throw'], 'FT%', '% at the line', 'rate', { lg: 'offensive.freeThrowPct', car: ['averages', 'freeThrowPct'], log: '%freeThrowsMade-freeThrowsAttempted', team: 'offensive.freeThrowPct', live: 'ft' }),
        defStat('fgp', ['field goal percentage', 'shooting percentage', 'fg percentage', 'fg%', 'field goal %'], 'FG%', '% from the field', 'rate', { lg: 'offensive.fieldGoalPct', car: ['averages', 'fieldGoalPct'], log: '%fieldGoalsMade-fieldGoalsAttempted', team: 'offensive.fieldGoalPct', live: 'fg' }),
        defStat('tpm', ['three pointers', 'three pointer', '3 pointers', '3 pointer', 'threes', '3s', '3pm', '3pt', 'three point', '3 point', 'treys'], '3PM', 'threes', 'avg', { lg: 'offensive.avgThreePointFieldGoalsMade', lgTot: 'offensive.threePointFieldGoalsMade', car: ['averages', 'avgThreePointFieldGoalsMade'], carTot: ['totals', 'threePointFieldGoalsMade'], log: 'threePointFieldGoalsMade', team: 'offensive.avgThreePointFieldGoalsMade' }),
        defStat('reb', ['rebounds', 'rebound', 'rebounding', 'rebounder', 'rebounders', 'boards', 'rpg', 'reb'], 'REB', 'rebounds', 'avg', { lg: 'general.avgRebounds', lgTot: 'general.rebounds', car: ['averages', 'avgRebounds'], carTot: ['totals', 'totalRebounds'], log: 'totalRebounds', team: 'general.avgRebounds', live: 'rpg' }),
        defStat('ast', ['assists', 'assist', 'dimes', 'apg', 'ast'], 'AST', 'assists', 'avg', { lg: 'offensive.avgAssists', lgTot: 'offensive.assists', car: ['averages', 'avgAssists'], carTot: ['totals', 'assists'], log: 'assists', team: 'offensive.avgAssists', live: 'apg' }),
        defStat('stl', ['steals', 'steal', 'spg', 'stl'], 'STL', 'steals', 'avg', { lg: 'defensive.avgSteals', lgTot: 'defensive.steals', car: ['averages', 'avgSteals'], carTot: ['totals', 'steals'], log: 'steals', team: 'defensive.avgSteals', live: 'spg' }),
        defStat('blk', ['blocks', 'blocked shots', 'block', 'bpg', 'blk', 'shot blocker', 'shot blockers'], 'BLK', 'blocks', 'avg', { lg: 'defensive.avgBlocks', lgTot: 'defensive.blocks', car: ['averages', 'avgBlocks'], carTot: ['totals', 'blocks'], log: 'blocks', team: 'defensive.avgBlocks', live: 'bpg' }),
        defStat('to', ['turnovers', 'turnover'], 'TO', 'turnovers', 'avg', { lg: 'offensive.avgTurnovers', lgTot: 'offensive.turnovers', car: ['averages', 'avgTurnovers'], carTot: ['totals', 'turnovers'], log: 'turnovers', team: 'offensive.avgTurnovers', live: 'tpg' }),
        defStat('min', ['minutes', 'mpg'], 'MIN', 'minutes', 'avg', { lg: 'general.avgMinutes', lgTot: 'general.minutes', car: ['averages', 'avgMinutes'], log: 'minutes', live: 'mpg' }),
        defStat('pts', ['points', 'point', 'ppg', 'pts', 'scoring', 'scorer', 'scorers', 'scored', 'score', 'scores'], 'PTS', 'points', 'avg', { lg: 'offensive.avgPoints', lgTot: 'offensive.points', car: ['averages', 'avgPoints'], carTot: ['totals', 'points'], log: 'points', team: 'offensive.avgPoints', live: 'ppg' }),
    ],
    nfl: [
        defStat('ptd', ['passing touchdowns', 'passing touchdown', 'passing tds', 'passing td', 'pass tds', 'pass td', 'td passes', 'touchdown passes'], 'Pass TD', 'passing touchdowns', 'total', { lg: 'passing.passingTouchdowns', car: ['passing', 'passingTouchdowns'], log: 'passingTouchdowns', team: 'passing.passingTouchdowns', live: 'passTd' }),
        defStat('rtd', ['rushing touchdowns', 'rushing touchdown', 'rushing tds', 'rushing td', 'rush tds', 'rush td'], 'Rush TD', 'rushing touchdowns', 'total', { lg: 'rushing.rushingTouchdowns', car: ['rushing', 'rushingTouchdowns'], log: 'rushingTouchdowns', team: 'rushing.rushingTouchdowns', live: 'rushTd' }),
        defStat('retd', ['receiving touchdowns', 'receiving touchdown', 'receiving tds', 'receiving td', 'touchdown catches', 'td catches', 'rec tds'], 'Rec TD', 'receiving touchdowns', 'total', { lg: 'receiving.receivingTouchdowns', car: ['receiving', 'receivingTouchdowns'], log: 'receivingTouchdowns', team: 'receiving.receivingTouchdowns', live: 'recTd' }),
        defStat('pyd', ['passing yards', 'passing yard', 'pass yards', 'passing yds', 'passing', 'passer', 'passers'], 'Pass yds', 'passing yards', 'total', { lg: 'passing.passingYards', lgPg: 'passing.passingYardsPerGame', car: ['passing', 'passingYards'], log: 'passingYards', team: 'passing.netPassingYardsPerGame', live: 'passYds' }),
        defStat('ryd', ['rushing yards', 'rushing yard', 'rush yards', 'rushing yds', 'rushing', 'rusher', 'rushers', 'ground yards'], 'Rush yds', 'rushing yards', 'total', { lg: 'rushing.rushingYards', lgPg: 'rushing.rushingYardsPerGame', car: ['rushing', 'rushingYards'], log: 'rushingYards', team: 'rushing.rushingYardsPerGame', live: 'rushYds' }),
        defStat('reyd', ['receiving yards', 'receiving yard', 'rec yards', 'receiving yds', 'receiving'], 'Rec yds', 'receiving yards', 'total', { lg: 'receiving.receivingYards', lgPg: 'receiving.receivingYardsPerGame', car: ['receiving', 'receivingYards'], log: 'receivingYards', live: 'recYds' }),
        defStat('rec', ['receptions', 'reception', 'catches', 'catch'], 'Rec', 'receptions', 'total', { lg: 'receiving.receptions', car: ['receiving', 'receptions'], log: 'receptions', live: 'rec' }),
        defStat('tgt', ['targets', 'target'], 'Targets', 'targets', 'total', { lg: 'receiving.receivingTargets', car: ['receiving', 'receivingTargets'], log: 'receivingTargets', live: 'targets' }),
        defStat('car', ['carries', 'rushing attempts', 'rush attempts'], 'Carries', 'carries', 'total', { lg: 'rushing.rushingAttempts', car: ['rushing', 'rushingAttempts'], log: 'rushingAttempts' }),
        defStat('ypc', ['yards per carry', 'ypc'], 'YPC', 'yards per carry', 'rate', { lg: 'rushing.yardsPerRushAttempt', car: ['rushing', 'yardsPerRushAttempt'], team: 'rushing.yardsPerRushAttempt' }),
        defStat('cmp', ['completion percentage', 'completion %', 'comp %', 'completion pct'], 'Cmp%', '% completions', 'rate', { lg: 'passing.completionPct', car: ['passing', 'completionPct'], team: 'passing.completionPct', live: 'comp' }),
        defStat('rtg', ['passer rating', 'qb rating', 'quarterback rating'], 'Rating', 'passer rating', 'rate', { lg: 'passing.QBRating', car: ['passing', 'QBRating'], team: 'passing.QBRating', live: 'qbr' }),
        defStat('qbr', ['qbr', 'total qbr'], 'QBR', 'QBR', 'rate', { lg: 'passing.adjQBR', car: ['passing', 'adjQBR'], log: 'adjQBR' }),
        defStat('sck', ['sacks', 'sack'], 'Sacks', 'sacks', 'total', { lg: 'defensive.sacks', car: ['defensive', 'sacks'], log: 'sacks' }),
        defStat('tkl', ['tackles', 'tackle', 'tacklers'], 'Tackles', 'tackles', 'total', { lg: 'defensive.totalTackles', car: ['defensive', 'totalTackles'], log: 'totalTackles' }),
        defStat('int', ['interceptions', 'interception', 'picks', 'ints'], 'INT', 'interceptions', 'total', { lg: 'defensiveinterceptions.interceptions', car: ['defensive', 'interceptions'], log: 'interceptions', team: 'defensiveinterceptions.interceptions', qb: { lg: 'passing.interceptions', car: ['passing', 'interceptions'], live: 'ints' } }),
        defStat('tds', ['touchdowns', 'touchdown', 'tds', 'td'], 'TD', 'touchdowns', 'total', { lg: 'scoring.totalTouchdowns', car: ['scoring', 'totalTouchdowns'], logSum: ['rushingTouchdowns', 'receivingTouchdowns'] }),
        defStat('fgm', ['field goals', 'field goal'], 'FG', 'field goals', 'total', { lg: 'kicking.fieldGoalsMade', car: ['kicking', 'fieldGoalsMade'], team: 'kicking.fieldGoalsMade' }),
        defStat('pts', ['points', 'ppg', 'pts', 'scoring', 'scorer', 'scorers'], 'PTS', 'points', 'total', { lg: 'scoring.totalPoints', car: ['scoring', 'totalPoints'], team: 'passing.totalPointsPerGame' }),
        defStat('yds', ['total yards', 'yards per game', 'yards'], 'Yds/G', 'yards per game', 'rate', { teamOnly: true, team: 'passing.yardsPerGame' }),
    ],
    mlb: [
        defStat('hr', ['home runs', 'home run', 'homers', 'homer', 'hrs', 'hr', 'dingers'], 'HR', 'home runs', 'total', { lg: 'batting.homeRuns', car: ['career-batting', 'homeRuns'], log: 'homeRuns', team: 'batting.homeRuns', live: 'hr' }),
        defStat('rbi', ['runs batted in', 'rbis', 'rbi'], 'RBI', 'RBIs', 'total', { lg: 'batting.RBIs', car: ['career-batting', 'RBIs'], log: 'RBIs', team: 'batting.RBIs', live: 'rbi' }),
        defStat('avg', ['batting average', 'batting avg', 'batting title', 'hitting', 'hitter', 'hitters'], 'AVG', 'batting average', 'rate', { lg: 'batting.avg', car: ['career-batting', 'avg'], team: 'batting.avg', live: 'avg', dec: 3 }),
        defStat('ops', ['ops'], 'OPS', 'OPS', 'rate', { lg: 'batting.OPS', car: ['career-batting', 'OPS'], team: 'batting.OPS', live: 'ops', dec: 3 }),
        defStat('obp', ['on base percentage', 'obp'], 'OBP', 'on-base percentage', 'rate', { lg: 'batting.onBasePct', car: ['career-batting', 'onBasePct'], team: 'batting.onBasePct', live: 'obp', dec: 3 }),
        defStat('slg', ['slugging percentage', 'slugging', 'slg'], 'SLG', 'slugging percentage', 'rate', { lg: 'batting.slugAvg', car: ['career-batting', 'slugAvg'], team: 'batting.slugAvg', live: 'slg', dec: 3 }),
        defStat('sb', ['stolen bases', 'stolen base', 'steals', 'sb'], 'SB', 'stolen bases', 'total', { lg: 'batting.stolenBases', car: ['career-batting', 'stolenBases'], log: 'stolenBases', team: 'batting.stolenBases', live: 'sb' }),
        defStat('2b', ['doubles'], '2B', 'doubles', 'total', { lg: 'batting.doubles', car: ['career-batting', 'doubles'], log: 'doubles', team: 'batting.doubles' }),
        defStat('3b', ['triples'], '3B', 'triples', 'total', { lg: 'batting.triples', car: ['career-batting', 'triples'], log: 'triples', team: 'batting.triples' }),
        defStat('era', ['earned run average', 'era'], 'ERA', 'ERA', 'rate', { lg: 'pitching.ERA', car: ['pitching', 'ERA'], team: 'pitching.ERA', live: 'era', low: true, dec: 2, arm: true }),
        defStat('whip', ['whip'], 'WHIP', 'WHIP', 'rate', { lg: 'pitching.WHIP', car: ['pitching', 'WHIP'], team: 'pitching.WHIP', live: 'whip', low: true, dec: 2, arm: true }),
        defStat('k', ['strikeouts', 'strikeout', 'ks', 'punchouts'], 'K', 'strikeouts', 'total', { lg: 'pitching.strikeouts', car: ['pitching', 'strikeouts'], log: 'strikeouts', team: 'pitching.strikeouts', live: 'so', arm: true, bat: { lg: 'batting.strikeouts', car: ['career-batting', 'strikeouts'] } }),
        defStat('sv', ['saves', 'save', 'closer', 'closers'], 'SV', 'saves', 'total', { lg: 'pitching.saves', car: ['pitching', 'saves'], team: 'pitching.saves', arm: true }),
        defStat('w', ['wins', 'winningest pitcher'], 'W', 'wins', 'total', { lg: 'pitching.wins', car: ['pitching', 'wins'], live: 'wins', arm: true }),
        defStat('ip', ['innings pitched', 'innings'], 'IP', 'innings', 'total', { lg: 'pitching.innings', car: ['pitching', 'innings'], live: 'ip', arm: true }),
        defStat('war', ['wins above replacement', 'war'], 'WAR', 'WAR', 'total', { lg: 'batting.WARBR', car: ['career-batting', 'WARBR'], live: 'war', dec: 1, armAlt: { lg: 'pitching.WARBR', car: ['pitching', 'WARBR'] } }),
        defStat('bb', ['walks', 'walk'], 'BB', 'walks', 'total', { lg: 'batting.walks', car: ['career-batting', 'walks'], log: 'walks', team: 'batting.walks' }),
        defStat('h', ['hits', 'hit'], 'H', 'hits', 'total', { lg: 'batting.hits', car: ['career-batting', 'hits'], log: 'hits', team: 'batting.hits' }),
        defStat('r', ['runs scored', 'runs', 'run', 'scoring'], 'R', 'runs', 'total', { lg: 'batting.runs', car: ['career-batting', 'runs'], log: 'runs', team: 'batting.runs', live: 'r' }),
    ],
};
ASK_STATS.ncaa = ASK_STATS.nfl.filter(s => s.live);
const ASK_POS = { nba: { guard: ['G', 'PG', 'SG'], 'point guard': ['PG'], 'shooting guard': ['SG'], forward: ['F', 'SF', 'PF'], 'power forward': ['PF'], 'small forward': ['SF'], center: ['C'], 'big man': ['C', 'PF'] }, nfl: { quarterback: ['QB'], qb: ['QB'], 'running back': ['RB', 'FB'], rb: ['RB', 'FB'], 'wide receiver': ['WR'], receiver: ['WR'], wr: ['WR'], 'tight end': ['TE'], te: ['TE'], kicker: ['PK', 'K'] }, mlb: { shortstop: ['SS'], catcher: ['C'], 'first baseman': ['1B'], 'second baseman': ['2B'], 'third baseman': ['3B'], outfielder: ['LF', 'CF', 'RF', 'OF'], 'designated hitter': ['DH'], pitcher: ['SP', 'RP', 'P'] } };
ASK_POS.ncaa = ASK_POS.nfl;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const CANT = [[/\b(playoffs?|postseason)\b(?!\s*(odds|chances?|race|picture))/, 'playoff stats'], [/\b(since|before|after) (19|20)\d\d\b|\bbetween (19|20)\d\d\b|\b(over|in) the (last|past) (\d+|two|three|four|five|ten) (seasons|years)\b/, 'ranges of seasons'], [/\b(all[- ]time|ever|in history|of all time)\b/, 'all-time league lists'], [/\b(quarter|half|overtime|clutch|fourth down|third down|red zone)\b/, 'parts of a game'], [/\b(back[- ]to[- ]backs?|days? rest|without|when .* (is )?out|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?)\b/, 'that kind of split'], [/\b(plus[- ]?minus|net rating|usage|true shooting|per 36|per 100|win shares|vorp|bpm)\b/, 'that advanced stat'], [/\b(against the spread|ats|over\/under record|moneyline)\b/, 'betting records']];

const askNorm = q => String(q).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/'s\b/g, '').replace(/s'(?=\s|$)/g, 's').replace(/'/g, '').replace(/[?!,;:"()]|\.(?!\d)/g, ' ').replace(/(\w)-(?=[a-z])/g, '$1 ').replace(/\s+/g, ' ').trim();
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = w => new RegExp(`(^|[^a-z0-9])${reEsc(w)}(?![a-z0-9])`);

// everyone the parser can recognize: [name, sport, espnId, prominence, live player or null, position]
function buildPeople(players, past) {
    const people = [], have = new Set();
    for (const sport of ['nba', 'nfl', 'mlb', 'ncaa']) {
        const list = players[sport] || [], ranked = [...list].filter(p => p.fantasyPts > 0).sort((a, b) => b.fantasyPts - a.fantasyPts), rank = new Map(ranked.map((p, i) => [p, i]));
        for (const p of list) {
            if (!p.espnId) continue;
            const best = Math.min(rank.get(p) ?? 999, p.adp ? p.adp : 999);
            have.add(sport + p.espnId);
            people.push({ name: p.name, key: normName(p.name), sport, id: p.espnId, live: p, pos: p.pos, score: best < 999 ? 2000 - best * 6 + (sport === 'ncaa' ? -900 : 0) : 0 });
        }
    }
    for (const sport in past || {}) for (const [id, name, pos, score] of past[sport]) if (!have.has(sport + id)) people.push({ name, key: normName(name), sport, id: String(id), live: null, pos, score: Math.min(1700, score * 2.2) });
    const byKey = new Map(), byWord = new Map();
    for (const p of people) {
        if (!byKey.has(p.key)) byKey.set(p.key, []); byKey.get(p.key).push(p);
        if (p.score < 700) continue; // single names only work for well-known players
        const w = p.key.split(' ');
        new Set([w[0], w[w.length - 1], w.slice(1).join(' ')]).forEach(x => { if (x.length > 2) { if (!byWord.has(x)) byWord.set(x, []); byWord.get(x).push(p); } });
    }
    return { byKey, byWord };
}
function buildTeamWords(teams) { // teams: {sport: [{id, ab, name, short}]}
    const words = new Map(), add = (w, t, weight) => { w = askNorm(w); if (w.length < 2) return; if (!words.has(w)) words.set(w, []); if (!words.get(w).some(x => x.t === t)) words.get(w).push({ t, weight }); };
    for (const sport in teams) for (const t of teams[sport]) {
        t.sport = sport;
        add(t.name, t, 3);
        if (sport === 'ncaa') { add(t.short, t, 1); const nick = t.name.startsWith(t.short) ? t.name.slice(t.short.length).trim() : ''; if (nick) add(nick, t, 0.5); }
        else { add(t.short, t, 3); add(t.name.replace(new RegExp(`\\s*${reEsc(t.short || '')}$`), ''), t, 2); }
        if ((t.ab || '').length === 3) add(t.ab, t, 0.4);
    }
    return words;
}
const NOT_NAMES = new Set('love green price young white best bell long day game games points most last this next will king rose may june chase mark case sale story brown black jones smith johnson williams davis'.split(' ')); // ordinary words and shared surnames: ask for the full name

function parseQuestion(raw, ctx) {
    const { people, teamWords, current, seasonNow } = ctx;
    let text = ' ' + askNorm(raw) + ' ';
    const r = { raw, players: [], alts: [], teams: [], ignored: [] };
    const take = re => { const m = text.match(re); if (m) text = text.replace(m[0], ' ~ '); return m; };
    for (const [re, what] of CANT) if (re.test(text) && !(what === 'playoff stats' && /\b(make|making|miss|odds|chances?|reach|get to|will|clinch)\b/.test(text))) { r.cant = what; }

    // sport words
    if (/\b(college|ncaa|cfb)\b/.test(text)) r.sport = 'ncaa'; else if (/\b(nba|basketball)\b/.test(text)) r.sport = 'nba'; else if (/\b(nfl|super bowl)\b/.test(text)) r.sport = 'nfl'; else if (/\b(mlb|baseball|world series)\b/.test(text)) r.sport = 'mlb';
    r.explicitSport = !!r.sport;

    // time
    let m;
    if ((m = take(/\b((?:19|20)\d\d)-(\d\d)\b/))) r.year = Number(m[1]) + 1, r.yearExact = true;
    else if ((m = take(/\b(?:in |of |during |from )?(?:the )?((?:19|20)\d\d)\b(?: season)?/))) r.year = Number(m[1]);
    else if (take(/\b(last|previous) (season|year)\b/)) r.yearOffset = -1;
    if (take(/\b(last night|yesterday)\b/)) r.night = 'last';
    else if (take(/\b(today|tonight)\b/)) r.night = 'now';
    if ((m = take(/\b(?:in )?(?:his |her |the |their )?(?:last|past|previous|recent) (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty) (?:games?|starts?|outings?)\b/))) r.lastN = Number(m[1]) || { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20 }[m[1]];
    else if (take(/\b(?:last|latest|most recent|previous) (?:game|start|outing)\b/)) r.lastN = 1;
    else if (take(/\b(game ?logs?|recent games|lately|recently)\b/)) r.lastN = 10;
    if (take(/\b(career highs?|personal best)\b/)) r.high = 'career'; else if (take(/\b(season highs?|best games?|biggest games?|highest scoring games?)\b/)) r.high = 'season';
    if (take(/\b(career|lifetime|by season|by year|each season|every season|year by year)\b/)) r.career = true;
    if (take(/\bat home\b|\bhome games?\b/)) r.loc = 'home'; else if (take(/\bon the road\b|\broad games?\b|\baway games?\b|\baway\b/)) r.loc = 'away';
    if (take(/\bin wins\b|\bin a win\b/)) r.res = 'W'; else if (take(/\bin (losses|a loss)\b/)) r.res = 'L';
    if ((m = take(new RegExp(`\\bin (${MONTHS.join('|')})\\b`)))) r.month = MONTHS.indexOf(m[1]);
    if ((m = take(/\btop (\d{1,2})\b/))) r.top = Math.min(50, Number(m[1]));
    r.lowWord = /\b(fewest|lowest|least)\b/.test(text); r.worst = /\bworst\b/.test(text); r.highWord = /\bhighest\b/.test(text);
    if (take(/\brookies?\b/)) r.rookie = true;
    if (/\b(total)\b/.test(text)) r.total = true;
    if (/\bper game\b|\baverag|\bavg\b/.test(text)) r.perGame = true;

    // full names first, so "Magic Johnson" isn't the Orlando Magic
    const words = text.trim().split(' ');
    for (let n = 4; n >= 2; n--) for (let i = 0; i + n <= words.length; i++) {
        const part = words.slice(i, i + n); if (part.includes('~') || part.some(w => w === '')) continue;
        const hit = people.byKey.get(normName(part.join(' ')));
        if (hit) { const list = [...hit].sort((a, b) => (b.sport === r.sport) - (a.sport === r.sport) || b.score - a.score); r.players.push({ ...list[0], at: text.indexOf(part.join(' ')) }); list.slice(1).forEach(x => r.alts.push(x)); for (let j = i; j < i + n; j++) words[j] = '~'; }
    }
    text = ' ' + words.join(' ') + ' ';
    for (const nick in NICKNAMES) if (wordRe(nick).test(text)) {
        const hit = people.byKey.get(NICKNAMES[nick])?.[0]; if (!hit || r.players.some(p => p.id === hit.id)) continue;
        r.players.push(hit); text = text.replace(wordRe(nick), '$1 ~ ').replace(wordRe(hit.key.split(' ').pop()), '$1 ~ '); // "steph curry"
    }

    // teams
    for (const nick in TEAM_NICK) if (!text.includes(TEAM_NICK[nick])) text = text.replace(wordRe(nick), `$1${TEAM_NICK[nick]}`);
    const statHit = sport => { let best = null; for (const s of ASK_STATS[sport] || []) for (const w of s.words) { if (wordRe(w).test(text) && (!best || w.length > best.w.length)) best = { s, w }; } return best; };
    const keys = [...teamWords.keys()].sort((a, b) => b.length - a.length);
    const rough = r.sport || r.players[0]?.sport || (statHit(current) ? current : ['nba', 'nfl', 'mlb'].find(s => statHit(s))) || current;
    for (const w of keys) {
        if (r.teams.length === 2 || !wordRe(w).test(text)) continue;
        if (w.length <= 3 && !new RegExp(`\\b${w.toUpperCase()}\\b`).test(raw)) continue; // LAL, HOU: only when typed as letters
        const hits = teamWords.get(w).filter(x => !r.sport || x.t.sport === r.sport).sort((a, b) => (b.t.sport === rough) - (a.t.sport === rough) || (b.t.sport === current) - (a.t.sport === current) || b.weight - a.weight);
        if (!hits.length) continue;
        const pos = text.search(wordRe(w));
        r.teams.push({ t: hits[0].t, pos }); r.teamAlts = hits.slice(1).filter(x => x.weight >= 1 && x.t.sport !== hits[0].t.sport).map(x => x.t);
        text = text.replace(wordRe(w), '$1 ~ ');
    }
    r.teams.sort((a, b) => a.pos - b.pos); r.teams = r.teams.map(x => x.t);

    // well-known single names
    text = ' ' + text.trim().split(' ').map(w => {
        const hit = !ASK_FILLER.has(w) && !NOT_NAMES.has(w) && people.byWord.get(w);
        if (!hit || r.players.length >= 2) return w;
        if (['nba', 'nfl', 'mlb'].some(s => ASK_STATS[s].some(x => x.words.includes(w)))) return w;
        const want = r.sport || r.teams[0]?.sport, fame = p => p.score + (p.sport === current ? 250 : 0) + (p.key.endsWith(' ' + w) ? 400 : 0), list = [...hit].filter(p => !want || p.sport === want).sort((a, b) => fame(b) - fame(a));
        if (!list.length) return w;
        const mate = r.players[0], same = mate && list.find(p => p.sport === mate.sport); if (same) list.splice(list.indexOf(same), 1), list.unshift(same);
        r.players.push(list[0]); list.slice(1, 4).forEach(x => r.alts.push(x));
        return '~';
    }).join(' ') + ' ';

    const said = ' ' + askNorm(raw) + ' ', where = p => Math.min(...p.key.split(' ').concat(Object.keys(NICKNAMES).filter(n => NICKNAMES[n] === p.key)).map(w => said.search(wordRe(w))).filter(i => i >= 0), 999);
    r.players.sort((a, b) => where(a) - where(b)); // keep the order they were asked in
    r.sport ||= r.players[0]?.sport || r.teams[0]?.sport || (statHit(current) ? current : ['nba', 'nfl', 'mlb'].find(s => statHit(s))) || current;
    if (r.players.length > 1) r.players = r.players.filter(p => p.sport === r.players[0].sport).slice(0, 2);

    // "40 point games", "games with 10+ assists"
    const number = '(\\d{1,3})\\s*(?:\\+|plus|or more)?';
    for (const s of ASK_STATS[r.sport] || []) for (const w of [...s.words].sort((a, b) => b.length - a.length)) {
        if (r.threshold) break;
        const a = text.match(new RegExp(`\\b${number}[\\s-]*${reEsc(w)}(?![a-z0-9]) games?`)), b = text.match(new RegExp(`\\bgames? (?:with|of) (?:at least |over |more than )?${number}\\s*${reEsc(w)}(?![a-z0-9])`));
        const hit = a || b; if (hit && s.log) { r.threshold = Number(hit[1]); r.stat = s; text = text.replace(hit[0], ' ~ '); }
    }
    if (!r.stat) { const hit = statHit(r.sport); if (hit) { r.stat = hit.s; text = text.replace(wordRe(hit.w), '$1 ~ '); } }
    for (const w of Object.keys(ASK_POS[r.sport]).sort((a, b) => b.length - a.length)) if (!r.pos && wordRe(w).test(text) || !r.pos && wordRe(w + 's').test(text)) { r.pos = ASK_POS[r.sport][w]; r.posWord = w + 's'; text = text.replace(new RegExp(`\\b${w}s?\\b`), ' ~ '); }

    r.season = r.year || (seasonNow(r.sport) + (r.yearOffset || 0));
    r.current = r.season === seasonNow(r.sport);
    r.offense = /\boffen[sc]e|offensive\b/.test(text); r.defense = /\bdefen[sc]e|defensive\b/.test(text);
    const asks = re => re.test(' ' + askNorm(raw) + ' ');
    r.odds = asks(/\b(odds|chances?|favou?rites?|probability|will (the )?.* (make|win)|who will win|going to win|playoff race|make the playoffs|win the (title|division|championship|super bowl|world series|finals))\b/);
    r.schedule = asks(/\b(schedule|next game|when do|when does|when is|play next|upcoming)\b/);
    r.standings = asks(/\b(standings)\b/); r.record = asks(/\b(records?)\b/) && !r.stat;
    r.diff = asks(/\b(power rankings?)\b/); r.margin = asks(/\b(point|run|scoring) (differential|difference|margin)s?\b/); if (r.margin) r.diff = true;
    if (r.diff) r.stat = undefined;
    r.teamsWord = asks(/\b(teams?|offen[sc]es?|defen[sc]es?|clubs?)\b/);
    text.replace(/\b(offen[sc]es?|offensive|defen[sc]es?|defensive|title|division|championship|super|bowl|world|series|finals|make|playoffs?|favou?rites?|schedule|standings|upcoming|differential|net|rating|difference|power|race|probability|conference|east|west|eastern|western|afc|nfc|scores?)\b/g, ' ').split(' ').forEach(w => { if (w && w !== '~' && !ASK_FILLER.has(w) && !/^\d+$/.test(w)) r.ignored.push(w); });

    const [p, q] = r.players, t = r.teams[0];
    if (!p && t && r.night && !r.stat) { if (r.night === 'last') r.lastN = 1; else r.schedule = true; r.night = null; }
    r.kind = r.cant ? 'cant'
        : p && q ? 'compare' : p && r.threshold ? 'threshold' : p && r.high ? 'high' : p && (r.lastN || r.loc || r.res || r.month !== undefined || (t && /\b(vs|versus|against|v)\b/.test(askNorm(raw)))) ? 'games' : p && r.career ? 'career' : p ? 'player'
        : r.odds ? 'odds' : r.schedule && t ? 'schedule' : t && r.lastN ? 'results' : r.teams.length === 2 ? 'series'
        : r.night && !(t && r.stat) ? 'night' : r.standings ? 'standings' : t && (r.record || (!r.stat && !r.offense && !r.defense && !r.diff)) ? 'team'
        : t && r.stat && asks(/\b(leader|leads?|leading|top|most|who|best|scorer)\b/) ? 'leaders'
        : t ? 'teamstat' : r.diff || r.teamsWord || r.record || (r.stat?.teamOnly) ? 'teamrank' : r.stat ? 'leaders' : r.rookie || r.pos ? 'unknown' : 'unknown';
    return r;
}

/* ---------- Helpers ---------- */
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const sLabel = (sport, y) => seasonLabel(sport, y);
const inSeason = (sport, y) => y === currentSeasonYearClient(sport) ? 'this season' : `in ${sLabel(sport, y)}`;
const cell = p => `<span class="fc-team">${playerAvatarHtml(p, 26)}<span>${svEsc(p.name)}</span></span>`;
const askVal = (s, v) => { if (v == null || v === '' || Number.isNaN(v)) return '—'; if (typeof v === 'string') return v; if (s?.dec === 3) return v.toFixed(3).replace(/^0/, ''); if (s?.dec) return v.toFixed(s.dec); return s && s.kind !== 'total' ? v.toFixed(1) : Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1); };
const colName = s => s.kind === 'avg' ? `${s.unit} per game` : s.unit;
class AskError extends Error {}
const askTeams = () => fcOnce('askTeams', async () => {
    const out = {};
    await Promise.all(['nba', 'nfl', 'mlb'].map(async sport => { out[sport] = (await fetchESPNTeams(sport)).filter(t => t.name && t.abbreviation).map(t => ({ id: String(t.id), ab: t.abbreviation, name: t.name, short: t.shortName || t.name, logo: t.logo })); }));
    if (!out.nba.length && !out.nfl.length) throw new Error('no teams'); // don't remember a failed load
    out.ncaa = await getPowerIndex('ncaa').then(d => d.teams.map(t => ({ id: t.id, ab: t.ab, name: t.name, short: t.short, logo: t.logo }))).catch(() => []);
    return out;
}, 60 * 60 * 1000);
const getCareer = (p, arm) => fcOnce(`car${p.sport}${p.id}${arm ? 'arm' : ''}`, async () => (await liveGet(p.sport, 'career', `&athleteId=${p.id}${arm ? '&table=pitching' : ''}`)).categories);
// Two-way players and pitchers who also batted: get the table that has the stat
async function careerFor(p, s) { const cats = await getCareer(p); if (p.sport !== 'mlb' || !s?.arm || cats.some(c => c.name.includes('pitching'))) return cats; try { const more = await getCareer(p, true); return more.some(c => c.name.includes('pitching')) ? more : cats; } catch { return cats; } }
const getLeague = (sport, season, sort, extra = '') => fcOnce(`lg${sport}${season}${sort}${extra}`, () => liveGet(sport, 'league-stats', `&season=${season}&sort=${sort}${extra}`));
const getTeamStats = (sport, season) => fcOnce(`ts${sport}${season}`, () => liveGet(sport, 'team-stats', `&season=${season}`));
const personOf = p => ({ name: p.name, headshot: p.live?.headshot || `https://a.espncdn.com/i/headshots/${p.sport === 'ncaa' ? 'college-football' : p.sport}/players/full/${p.id}.png` });
const isArm = p => /^(SP|RP|P|CP)$/.test(p.pos || '');
// the version of a stat that fits this player (a pitcher's strikeouts, a quarterback's interceptions)
const fitStat = (s, p) => s.qb && p.pos === 'QB' ? { ...s, ...s.qb } : s.bat && !isArm(p) && p.name !== 'Shohei Ohtani' ? { ...s, ...s.bat, arm: false, live: undefined } : s.armAlt && isArm(p) ? { ...s, ...s.armAlt } : s;

// Pure: read one value out of an ESPN career table. Handles "622-1492" columns.
function careerCell(cats, [table, col], row) {
    for (const c of cats) {
        if (!c.name.includes(table)) continue;
        let i = c.names.indexOf(col), side = 0;
        if (i < 0) { i = c.names.findIndex(n => n.split('-').includes(col)); if (i < 0) continue; side = c.names[i].split('-').indexOf(col); }
        const vals = row === 'career' ? c.totals : c.rows.filter(x => x.year === row).map(x => x.stats);
        if (row !== 'career') { if (!vals.length) continue; return vals.map(v => pick(v[i], side)); }
        const v = pick(vals?.[i], side); if (v !== undefined) return [v];
    }
    return [];
    function pick(v, k) { if (v === undefined || /^-+$/.test(v)) return undefined; return k || /^-?[\d.,]+-[\d.,]+$/.test(v) ? v.split('-')[k] : v; }
}
const toNum = v => v === undefined ? undefined : parseFloat(String(v).replace(/,/g, ''));
// Pure: a player's value for a season or career. Players traded mid-season have one row per team, so combine them.
function careerValue(sport, cats, s, row, total) {
    const spec = total && s.carTot ? s.carTot : s.car; if (!spec) return undefined;
    const vals = careerCell(cats, spec, row).map(toNum);
    if (row === 'career' && s.kind === 'total' && (!vals.length || vals[0] === undefined || Number.isNaN(vals[0]))) { const each = careerYears(cats).map(y => careerValue(sport, cats, s, y)).filter(v => v !== undefined && !Number.isNaN(v)); return each.length ? each.reduce((a, b) => a + b, 0) : undefined; } // no career line given (WAR)
    if (!vals.length || vals.every(v => v === undefined)) return undefined;
    if (vals.length === 1) return vals[0];
    const gps = careerCell(cats, [spec[0] === 'totals' || spec[0] === 'misc' ? 'averages' : spec[0], 'gamesPlayed'], row).map(v => toNum(v) || 0);
    const big = gps.findIndex((g, i) => gps.length > 2 && g === gps.reduce((a, b) => a + b, 0) - g); if (big >= 0) return vals[big]; // ESPN already gave a combined row
    if (s.kind === 'total' || (total && s.carTot)) return vals.reduce((a, b) => a + (b || 0), 0);
    const g = gps.reduce((a, b) => a + b, 0) || 1; return vals.reduce((a, b, i) => a + (b || 0) * gps[i], 0) / g;
}
const careerGames = (cats, table, row) => { const g = careerCell(cats, [table, 'gamesPlayed'], row).map(v => toNum(v) || 0), all = g.reduce((a, b) => a + b, 0); return g.length > 2 && g.some(x => x === all - x) ? all / 2 : all; }; // traded players also get a combined row
const careerYears = cats => [...new Set(cats.flatMap(c => c.rows.map(r => r.year)))].filter(Boolean).sort((a, b) => a - b);
const careerTeam = (cats, year) => [...new Set(cats.flatMap(c => c.rows.filter(r => r.year === year).map(r => r.team)).filter(Boolean))].join(', ');
function linesFor(sport, p) {
    const ids = sport === 'nba' ? ['pts', 'reb', 'ast', 'stl', 'blk', 'fgp', 'tpp'] : sport === 'mlb' ? (isArm(p) ? ['era', 'w', 'k', 'whip', 'ip', 'sv'] : ['avg', 'hr', 'rbi', 'r', 'sb', 'ops']) : { QB: ['pyd', 'ptd', 'int', 'cmp', 'rtg', 'ryd'], RB: ['ryd', 'rtd', 'ypc', 'rec', 'reyd', 'retd'], WR: ['rec', 'reyd', 'retd', 'tgt'], TE: ['rec', 'reyd', 'retd', 'tgt'], PK: ['fgm', 'pts'], K: ['fgm', 'pts'] }[p.pos] || ['tkl', 'sck', 'int'];
    return ids.map(id => fitStat(ASK_STATS[sport].find(s => s.id === id), p));
}
const tableOf = (sport, s) => sport === 'nba' ? 'averages' : s.car[0] === 'scoring' ? '' : s.car[0];
const RARE_START = 1996; // ESPN didn't count double-doubles and triple-doubles before 1995-96

/* ---------- Game logs ---------- */
function logValue(s, stats) {
    if (s.logSum) return s.logSum.some(k => k in stats) ? s.logSum.reduce((a, k) => a + logNum(stats[k]), 0) : undefined;
    if (!s.log) return undefined;
    if (s.log[0] === '%') { const v = String(stats[s.log.slice(1)] ?? '').split('-').map(Number); return v.length === 2 ? v : undefined; }
    if (s.log in stats) return logNum(stats[s.log]);
    const k = Object.keys(stats).find(n => n.split('-').includes(s.log)); return k ? logNum(String(stats[k]).split('-')[k.split('-').indexOf(s.log)]) : undefined;
}
// Pure: average over games, using makes and attempts for percentages
function logAverage(s, games) {
    const vals = games.map(g => logValue(s, g.stats)).filter(v => v !== undefined); if (!vals.length) return undefined;
    if (Array.isArray(vals[0])) { const a = vals.reduce((t, v) => t + v[1], 0); return a ? vals.reduce((t, v) => t + v[0], 0) / a * 100 : 0; }
    return vals.reduce((a, b) => a + b, 0) / vals.length;
}
function logColumns(sport, p, games) {
    const base = sport === 'nba' ? ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tpm'] : sport === 'mlb' ? (isArm(p) ? ['k'] : ['h', 'hr', 'rbi', 'r', 'sb', 'bb']) : linesFor(sport, p).map(s => s.id).filter(i => !['cmp', 'rtg', 'ypc', 'pts', 'fgm'].includes(i));
    return base.map(id => fitStat(ASK_STATS[sport].find(s => s.id === id), p)).filter(s => games.some(g => logValue(s, g.stats) !== undefined)).slice(0, 7);
}
function gamesTable(sport, p, games, hl) {
    const cols = logColumns(sport, p, games);
    if (hl && !cols.some(c => c.id === hl.id) && games.some(g => logValue(hl, g.stats) !== undefined)) cols.unshift(hl);
    const show = v => Array.isArray(v) ? v.join('/') : v ?? '—';
    return { head: ['Date', 'Game', 'Result', ...cols.map(c => c.label)], hl: hl ? 3 + cols.findIndex(c => c.id === hl.id) : -1,
        rows: games.map(g => [svDate(g.date) + (new Date(g.date).getFullYear() !== new Date().getFullYear() ? ` ${new Date(g.date).getFullYear()}` : ''), `${g.at || ''} ${g.opp}`, `${g.result} ${g.score || ''}`, ...cols.map(c => show(logValue(c, g.stats)))].map(x => svEsc(String(x)))) };
}
async function seasonsOfGames(p, years) {
    const out = [], got = {}; let missed = 0;
    await pool(years, 5, async y => { try { const d = await getGameLog(p.sport, p.id, y); got[y] = d.games.length; d.games.forEach(g => out.push({ ...g, year: y })); } catch { missed++; } });
    if (missed) throw new AskError(`ESPN didn’t return ${missed} of his ${years.length} seasons, so the count would be wrong. Try again in a minute.`);
    out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (years.length > 1) { // ESPN has no game-by-game record for some older seasons: say which
        const none = [...years].sort((a, b) => a - b).filter(y => !got[y]);
        if (none.length) out.gaps = `ESPN has no game logs for ${none.length === 1 ? sLabel(p.sport, none[0]) : `${none.length} of his seasons (${sLabel(p.sport, none[0])} to ${sLabel(p.sport, none[none.length - 1])})`}, so those games aren’t counted.`;
        if (none.length > years.length / 2) throw new AskError(`ESPN has game logs for only ${years.length - none.length} of ${p.name}’s ${years.length} seasons, not enough to answer that.`);
    }
    return out;
}

/* ---------- Answers ---------- */
const ASK_RUN = {
    async cant(r) { throw new AskError(`I can’t look up ${r.cant} yet. I can do a player’s season, career, last games, home and road splits or games against a team, plus league leaders for any one season, team rankings, schedules and odds.`); },
    async unknown() { throw new AskError('I couldn’t match that to a player, team or stat. Check the spelling, or start from one of these.'); },

    async player(r) {
        const p = r.players[0], sport = p.sport;
        if (sport === 'ncaa') return collegePlayer(p, r);
        const cats = await careerFor(p, r.stat && fitStat(r.stat, p)), years = careerYears(cats); let y = r.season, moved = '';
        if (!years.length) throw new AskError(`ESPN has no season stats for ${p.name}.`);
        if (!years.includes(y)) { if (r.year || r.yearOffset) throw new AskError(`${p.name} has no ${sLabel(sport, y)} stats on ESPN. ${years.length > 1 ? `His seasons there run from ${sLabel(sport, years[0])} to ${sLabel(sport, years[years.length - 1])}.` : ''}`); if (!p.live) return ASK_RUN.career(r); y = years[years.length - 1]; moved = `He hasn’t played ${inSeason(sport, r.season)}, so this is ${sLabel(sport, y)}.`; }
        const now = y === currentSeasonYearClient(sport), lines = linesFor(sport, r.stat?.arm && cats.some(c => c.name === 'pitching') ? { ...p, pos: 'SP' } : p), s = r.stat && !r.stat.teamOnly ? fitStat(r.stat, p) : null;
        if (s && (s.id === 'td' || s.id === 'dd') && y < RARE_START) throw new AskError(`ESPN didn’t count ${s.unit} before 1995-96.`);
        const main = s || lines[0], total = r.total && !!main.carTot; let v = careerValue(sport, cats, main, y, total);
        const gp = careerGames(cats, tableOf(sport, main), y);
        if (v === undefined) throw new AskError(`ESPN doesn’t list ${main.unit} for ${p.name} ${inSeason(sport, y)}.`);
        const perGame = r.perGame && main.kind === 'total' && gp; if (perGame) v = v / gp;
        const over = sport !== 'nba' && isOver(sport), verb = now && !over;
        const what = main.kind === 'avg' && !total ? `${verb ? 'is averaging' : 'averaged'} ${askVal(main, v)} ${main.unit} per game` : perGame ? `${verb ? 'is averaging' : 'averaged'} ${v.toFixed(1)} ${main.unit} per game` : main.kind === 'rate' ? (/^%/.test(main.unit) ? `${verb ? 'is shooting' : 'shot'} ${askVal(main, v)}${main.unit}`.replace(/(is shooting|shot) (.*)% completions/, (_, a, n) => `${a === 'shot' ? 'completed' : 'is completing'} ${n}% of his passes`) : `${verb ? 'has' : 'had'} a ${askVal(main, v)} ${main.unit}`) : `${verb ? 'has' : 'had'} ${askVal({ ...main, kind: 'total' }, v)} ${main.unit}`;
        const row = (yy) => [sLabel(sport, yy), careerTeam(cats, yy) || '—', careerGames(cats, sport === 'nba' ? 'averages' : lines[0].car[0], yy) || '—', ...lines.map(l => askVal(l, careerValue(sport, cats, l, yy)))].map(x => svEsc(String(x)));
        return { title: `${p.name} ${what}${gp ? ` in ${gp} games` : ''} ${now && over ? `in ${sLabel(sport, y)}` : inSeason(sport, y)}.`, who: p, meta: `${careerTeam(cats, y) || p.live?.team || ''} · ${p.live?.pos || p.pos}`, stats: lines.map(l => [l.label, askVal(l, careerValue(sport, cats, l, y))]),
            table: { caption: 'Season by season', head: ['Season', 'Team', 'GP', ...lines.map(l => l.label)], hl: s ? 3 + lines.findIndex(l => l.id === s.id) : -1, rows: [...years].reverse().map(row) }, note: moved,
            chips: [`${p.name} last 10 games`, `${p.name} career ${main.unit.replace(/^% .*/, 'stats')}`, `${sport.toUpperCase()} ${main.unit.replace(/^% from three/, '3P%').replace(/^% from the field/, 'FG%').replace(/^% at the line/, 'FT%').replace(/^% completions/, 'completion percentage')} leaders${now ? '' : ` ${sLabel(sport, y)}`}`] };
    },
    async career(r) {
        const p = r.players[0], sport = p.sport; if (sport === 'ncaa') return collegePlayer(p, r);
        const cats = await careerFor(p, r.stat && fitStat(r.stat, p)), years = careerYears(cats), lines = linesFor(sport, r.stat?.arm && cats.some(c => c.name === 'pitching') ? { ...p, pos: 'SP' } : p); if (!years.length) throw new AskError(`ESPN has no season stats for ${p.name}.`);
        const s = r.stat && !r.stat.teamOnly ? fitStat(r.stat, p) : null, main = s || lines[0];
        if ((main.id === 'td' || main.id === 'dd') && years[0] < RARE_START) throw new AskError(`ESPN didn’t count ${main.unit} before 1995-96, so a career number for ${p.name} would be wrong.`);
        const avg = careerValue(sport, cats, main, 'career'), tot = main.carTot ? careerValue(sport, cats, main, 'career', true) : undefined;
        if (avg === undefined) throw new AskError(`ESPN doesn’t list career ${main.unit} for ${p.name}.`);
        const active = years.includes(currentSeasonYearClient(sport));
        const title = main.kind === 'avg' ? (r.stat && tot !== undefined && !r.perGame ? `${p.name} ${active ? 'has' : 'finished with'} ${tot.toLocaleString()} career ${main.unit}, ${avg.toFixed(1)} per game.` : `${p.name} ${active ? 'is averaging' : 'averaged'} ${avg.toFixed(1)} ${main.unit} per game for his career.`) : main.kind === 'rate' ? `${p.name}’s career ${main.label} is ${askVal(main, avg)}.` : `${p.name} ${active ? 'has' : 'finished with'} ${askVal(main, avg)} career ${main.unit}.`;
        const row = yy => [yy === 'career' ? 'Career' : sLabel(sport, yy), yy === 'career' ? '' : careerTeam(cats, yy) || '—', careerGames(cats, sport === 'nba' ? 'averages' : lines[0].car[0], yy) || '—', ...lines.map(l => askVal(l, careerValue(sport, cats, l, yy)))].map(x => svEsc(String(x)));
        const nums = years.map(y => careerValue(sport, cats, main, y) ?? 0);
        return { title, who: p, meta: `${years.length} seasons, ${sLabel(sport, years[0])} to ${sLabel(sport, years[years.length - 1])}`, stats: lines.map(l => [l.label, askVal(l, careerValue(sport, cats, l, 'career'))]), bars: { label: `${colName(main)} by season`, items: years.map((y, i) => [String(y).slice(-2), nums[i], sLabel(sport, y)]), stat: main },
            table: { head: ['Season', 'Team', 'GP', ...lines.map(l => l.label)], hl: s ? 3 + lines.findIndex(l => l.id === s.id) : -1, rows: [row('career'), ...[...years].reverse().map(row)] }, note: '', chips: [`${p.name} career high`, ...(active ? [`${p.name} last 10 games`] : [])] };
    },
    async games(r) {
        const p = r.players[0], sport = p.sport, opp = r.teams[0];
        const years = r.career ? careerYears(await getCareer(p)) : [r.season]; let all = await seasonsOfGames(p, years);
        const why = []; let g = all;
        if (opp) { g = g.filter(x => x.opp === opp.ab); why.push(`against the ${opp.short}`); }
        if (r.loc) { g = g.filter(x => (x.at === 'vs') === (r.loc === 'home')); why.push(r.loc === 'home' ? 'at home' : 'on the road'); }
        if (r.res) { g = g.filter(x => x.result === r.res); why.push(r.res === 'W' ? 'in wins' : 'in losses'); }
        if (r.month !== undefined) { g = g.filter(x => new Date(new Date(x.date) - 6 * 3600e3).getUTCMonth() === r.month); why.push(`in ${MONTHS[r.month][0].toUpperCase()}${MONTHS[r.month].slice(1)}`); }
        if (r.lastN) g = g.slice(0, r.lastN);
        const span = r.career ? 'in his career' : inSeason(sport, r.season);
        if (!g.length) throw new AskError(`${p.name} has no games ${why.join(' ')} ${span}.`.replace('  ', ' '));
        const cols = logColumns(sport, p, g), s = r.stat && logValue(fitStat(r.stat, p), g[0].stats) !== undefined ? fitStat(r.stat, p) : cols.find(c => c.id !== 'min') || cols[0];
        if (!s) throw new AskError(`ESPN’s game log for ${p.name} doesn’t break out that stat.`);
        const v = logAverage(s, g), one = g.length === 1, wins = g.filter(x => x.result === 'W').length, val1 = logValue(s, g[0].stats);
        const title = one ? `${p.name} had ${Array.isArray(val1) ? val1.join('-for-') : val1} ${s.kind === 'rate' ? 'shooting' : s.unit} ${g[0].at === '@' ? 'at' : 'against'} ${g[0].opp} on ${svDate(g[0].date)} (${g[0].result} ${g[0].score}).`
            : `${p.name} ${s.kind === 'rate' ? `shot ${v.toFixed(1)}${s.unit}` : `averaged ${v.toFixed(1)} ${s.unit}`} ${r.lastN ? `over his last ${g.length} games` : `in ${g.length} games`}${why.length ? ' ' + why.join(' ') : ''}${r.lastN && !why.length ? '' : ` ${span}`}.`;
        return { title, who: p, meta: `Team went ${wins}-${g.length - wins} in ${one ? 'this game' : 'these games'}`, stats: cols.map(c => { const a = logAverage(c, g); return [c.label, a === undefined ? '—' : one ? String(logValue(c, g[0].stats)) : a.toFixed(1)]; }),
            bars: one ? null : { label: `${s.unit}, oldest to newest`, items: [...g].slice(0, 40).reverse().map(x => { const n = logValue(s, x.stats); return [x.opp, Array.isArray(n) ? (n[1] ? n[0] / n[1] * 100 : 0) : n || 0, `${svDate(x.date)} ${x.at} ${x.opp}`]; }), stat: { ...s, kind: 'total' } },
            table: gamesTable(sport, p, g.slice(0, 100), r.stat ? s : null), note: `${sport === 'ncaa' ? 'Bowl games included.' : 'Regular season games.'} ${all.gaps || ''}`, chips: [`${p.name} this season`, ...(opp ? [`${p.name} career vs ${opp.short}`] : [`${p.name} at home`, `${p.name} on the road`])] };
    },
    async threshold(r) {
        const p = r.players[0], sport = p.sport, s = fitStat(r.stat, p), years = r.career ? careerYears(await getCareer(p)) : [r.season], all = await seasonsOfGames(p, years);
        const hits = all.filter(g => { const v = logValue(s, g.stats); return typeof v === 'number' && v >= r.threshold; }), span = r.career ? 'in his career' : inSeason(sport, r.season);
        const wins = hits.filter(g => g.result === 'W').length;
        return { title: `${p.name} has ${hits.length || 'no'} game${hits.length === 1 ? '' : 's'} with ${r.threshold}+ ${s.unit} ${span}, out of ${all.length} in ESPN’s game logs.`, who: p, meta: hits.length ? `Team went ${wins}-${hits.length - wins} in those games` : '', table: hits.length ? gamesTable(sport, p, hits.slice(0, 100), s) : null,
            note: `${sport === 'ncaa' ? 'Bowl games included.' : 'Regular season games.'}${hits.length > 100 ? ' Showing the latest 100.' : ''} ${all.gaps || ''}`, chips: [`${p.name} season high`, r.career ? `${p.name} career` : `${p.name} career ${r.threshold} ${s.words.find(w => !/s$/.test(w)) || s.words[0]} games`] };
    },
    async high(r) {
        const p = r.players[0], sport = p.sport, years = r.high === 'career' || r.career ? careerYears(await getCareer(p)) : [r.season], all = await seasonsOfGames(p, years); if (!all.length) throw new AskError(`${p.name} hasn’t played ${inSeason(sport, r.season)}.`);
        const s = r.stat ? fitStat(r.stat, p) : logColumns(sport, p, all).find(c => c.id !== 'min'), val = g => { const v = logValue(s, g.stats); return typeof v === 'number' ? v : -1; };
        const top = [...all].sort((a, b) => val(b) - val(a) || String(b.date).localeCompare(a.date)).slice(0, 10), g = top[0], isCareer = years.length > 1;
        if (val(g) < 0) throw new AskError(`ESPN’s game log for ${p.name} doesn’t break out that stat.`);
        return { title: `${p.name}’s ${isCareer ? 'career' : 'season'} high${all.gaps ? ' in the games ESPN has' : ''} is ${val(g)} ${s.unit}, ${g.at === '@' ? 'at' : 'against'} ${g.opp} on ${new Date(g.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`, who: p, meta: 'Top 10 games', table: gamesTable(sport, p, top, s), note: `${sport === 'ncaa' ? 'Bowl games included.' : 'Regular season games.'} ${all.gaps || ''}`, chips: [isCareer ? `${p.name} season high` : `${p.name} career high`, `${p.name} career`] };
    },
    async compare(r) {
        const [a, b] = r.players, sport = a.sport; if (sport === 'ncaa') throw new AskError('I can’t compare college players yet. Ask about one at a time.');
        const [ca, cb] = await Promise.all([getCareer(a), getCareer(b)]), lines = linesFor(sport, a), ya = careerYears(ca), yb = careerYears(cb);
        const career = r.career || (!r.year && (!ya.includes(r.season) || !yb.includes(r.season))), row = career ? 'career' : r.season;
        if (!career && (!ya.includes(row) || !yb.includes(row))) throw new AskError(`They didn’t both play in ${sLabel(sport, row)}.`);
        if (r.stat && !lines.some(l => l.id === r.stat.id) && r.stat.car) lines.unshift(fitStat(r.stat, a));
        let wins = [0, 0]; const rows = lines.map(l => { const x = careerValue(sport, ca, l, row), z = careerValue(sport, cb, l, row), low = l.low || (l.id === 'int' && a.pos === 'QB'); const w = x === undefined || z === undefined || x === z ? -1 : (x > z) !== !!low ? 0 : 1; if (w >= 0) wins[w]++; return [l.label, w === 0 ? `<b class="ask-win">${askVal(l, x)}</b>` : askVal(l, x), w === 1 ? `<b class="ask-win">${askVal(l, z)}</b>` : askVal(l, z)]; });
        rows.unshift(['GP', careerGames(ca, sport === 'nba' ? 'averages' : lines[0].car[0], row) || '—', careerGames(cb, sport === 'nba' ? 'averages' : lines[0].car[0], row) || '—']);
        const m = r.stat ? lines.find(l => l.id === r.stat.id) : lines[0], va = careerValue(sport, ca, m, row), vb = careerValue(sport, cb, m, row), when = career ? 'for their careers' : inSeason(sport, row);
        return { title: va === vb ? `${a.name} and ${b.name} are even in ${colName(m)} ${when}, at ${askVal(m, va)}.` : `${(((va ?? -1) > (vb ?? -1)) !== !!m.low) ? a.name : b.name} has the edge in ${colName(m)} ${when}, ${askVal(m, ((va ?? -1) > (vb ?? -1)) !== !!m.low ? va : vb)} to ${askVal(m, ((va ?? -1) > (vb ?? -1)) !== !!m.low ? vb : va)}.`, two: [a, b], table: { head: ['', svEsc(a.name), svEsc(b.name)], rows, compare: true }, chips: [career ? '' : `${a.name} vs ${b.name} career`, `${a.name} last 10 games`, `${b.name} last 10 games`].filter(Boolean) };
    },
    async leaders(r) {
        const sport = r.sport, s0 = r.stat, n = r.top || 10, t = r.teams[0], s = r.pos?.includes('QB') && s0.qb ? { ...s0, ...s0.qb } : s0; const low = r.lowWord ? true : r.worst ? !s.low : r.highWord ? false : !!s.low, odd = low !== !!s.low; // odd: asked for the bad end of the list
        if (!r.current && r.season < (HISTORY_START[sport] || 9999)) throw new AskError(sport === 'ncaa' ? 'College leaders are only available for this season.' : `ESPN’s league tables start in ${sLabel(sport, HISTORY_START[sport])}.`);
        if (r.season > currentSeasonYearClient(sport)) throw new AskError('That season hasn’t been played yet.');
        if (s.teamOnly) return ASK_RUN.teamrank(r);
        const total = r.total && s.lgTot, pg = r.perGame && s.lgPg; let rows, note = '';
        if (sport === 'ncaa' || t || r.rookie) {
            if (!r.current && sport !== 'ncaa' && r.rookie) throw new AskError('I can only pick out rookies for the current season.');
            if (!r.current && t) { const d = await getLeague(sport, r.season, `${s.lg}:${low ? 'asc' : 'desc'}`, '&limit=100'); rows = d.players.filter(p => p.team === t.ab).map(p => ({ p, v: p.stats[s.lg], gp: p.stats['general.gamesPlayed'] || p.stats['batting.gamesPlayed'] })); note = 'Only players with enough games to qualify.'; }
            else {
                if (!s.live) throw new AskError(`I can’t sort ${t ? `the ${t.short}` : r.rookie ? 'rookies' : 'college players'} by ${s.unit} yet.`);
                await ensureLive(sport); if (sport === 'ncaa' && !r.current) throw new AskError('College leaders are only available for this season.');
                rows = qualifiedPlayers(sport).filter(p => (!t || (sport === 'ncaa' ? p.team === t.short : p.team === t.ab)) && (!r.rookie || p.exp === 0) && (!r.pos || r.pos.includes(p.pos)) && (sport !== 'mlb' || !!s.arm === isArm(p)) && typeof p[s.live] === 'number').sort((a, b) => (low ? 1 : -1) * (a[s.live] - b[s.live])).map(p => ({ p, v: askVal(s, p[s.live]), gp: p.gp }));
                note = sport === 'ncaa' ? 'Among this season’s FBS statistical leaders on ESPN.' : 'Players who have appeared in at least 30% of games.';
            }
        } else {
            const key = total ? s.lgTot : pg ? s.lgPg : s.lg, counting = s.kind === 'total' && !pg;
            const d = await getLeague(sport, r.season, `${key}:${low ? 'asc' : 'desc'}`, `${counting && !low ? '&all=1' : ''}&limit=${r.pos ? 100 : Math.max(n, 10)}`);
            rows = d.players.filter(p => !r.pos || r.pos.includes(p.pos)).map(p => ({ p, v: p.stats[key], gp: p.stats[s.arm ? 'pitching.gamesPlayed' : sport === 'mlb' ? 'batting.gamesPlayed' : 'general.gamesPlayed'] })).filter(x => x.v !== undefined);
            if (!counting) note = 'Only players with enough games to qualify.';
        }
        rows = rows.slice(0, n); if (!rows.length) throw new AskError(`ESPN has no ${s.unit} leaders for that.`);
        const a = rows[0], b = rows[1], label = pg || (s.kind === 'avg' && !total) ? `${s.unit} per game` : s.kind === 'rate' && /^%/.test(s.unit) ? s.unit.slice(2) : s.unit, over = isOver(sport) || !r.current;
        const group = [r.rookie ? 'rookies' : '', r.posWord || ''].filter(Boolean).join(' ').replace('rookies ', 'rookie '), where = t ? `the ${t.short}` : group ? `${sport === 'ncaa' ? 'college' : `${sport.toUpperCase()}`} ${group}` : sport === 'ncaa' ? 'college football' : `the ${sport.toUpperCase()}`;
        const title = `${a.p.name} ${odd ? `${over ? 'had' : 'has'} the ${low ? 'lowest' : 'highest'} mark in ${where}: ${a.v} ${label}` : `${over ? 'led' : 'leads'} ${where} with ${s.kind === 'rate' && !/^%/.test(s.unit) ? 'a ' : ''}${a.v}${/^%/.test(s.unit) ? '%' : ''} ${label}`} ${r.current && over ? `in ${sLabel(sport, r.season)}` : inSeason(sport, r.season)}${b && !odd ? `, ahead of ${b.p.name} (${b.v})` : ''}.`;
        const person = { name: a.p.name, sport, id: a.p.espnId || a.p.id, live: a.p.espnId ? a.p : { headshot: a.p.headshot }, pos: a.p.pos };
        return { title, who: person, meta: `${a.p.team} · ${a.p.pos}`, table: { head: ['#', 'Player', 'Team', 'GP', total ? `Total ${s.label}` : pg ? `${s.label}/G` : s.label], hl: 4, rows: rows.map((x, i) => [i + 1, cell(x.p), svEsc(x.p.team), svEsc(String(x.gp ?? '—')), svEsc(String(x.v))]) }, note, chips: [`${a.p.name} last 10 games`, `${sport.toUpperCase()} ${label.replace(' per game', '')} leaders ${sLabel(sport, r.season - 1)}`, b ? `${a.p.name} vs ${b.p.name}` : ''].filter(Boolean) };
    },
    async team(r) {
        const t = r.teams[0], sport = t.sport;
        if (r.year && !r.current) { const { record, games } = await liveGet(sport, 'team-schedule', `&team=${t.id}&season=${r.season}`); const w = games.filter(g => g.won).length, d = games.filter(g => g.done).length; if (!d) throw new AskError(`ESPN has no ${sLabel(sport, r.season)} results for the ${t.short}.`); return { title: `The ${t.name} went ${w}-${d - w} in ${sLabel(sport, r.season)}.`, team: t, table: resultsTable(games.filter(g => g.done).reverse()), note: 'Regular season games.', chips: [`${t.short} record`] }; }
        const [rate, sched] = await Promise.all([getRatings(sport), liveGet(sport, 'team-schedule', `&team=${t.id}`)]);
        const x = rate.find(y => y.id === t.id), done = sched.games.filter(g => g.done).reverse(), next = sched.games.find(g => !g.done), rank = [...rate].filter(y => y.rating != null).sort((a, b) => b.rating - a.rating).findIndex(y => y.id === t.id) + 1;
        const rec = x ? `${x.w}-${x.l}${x.t ? '-' + x.t : ''}` : sched.record, over = isOver(sport) && !next;
        return { title: `The ${t.name} ${over ? 'finished' : 'are'} ${rec}${rank && rate.length > 20 ? ` and rank ${ord(rank)} of ${rate.length} in ${sport === 'mlb' ? 'run difference' : `ESPN’s ${FC_MODEL[sport].index}`}` : ''}.`, team: t, meta: next ? `Next: ${next.home || next.neutral ? 'vs' : 'at'} ${next.oppName}, ${gameTime(next)}` : '',
            stats: [['Record', rec], x?.streak ? ['Streak', x.streak] : null, x?.playoffs != null && !over ? ['Playoffs', fcPct(x.playoffs)] : null, x?.title != null && !over ? ['Title', fcPct(x.title)] : null, x?.projW != null && !over ? ['Projected', `${x.projW.toFixed(0)}-${x.projL.toFixed(0)}`] : null].filter(Boolean), table: { caption: 'Last 10', ...resultsTable(done.slice(0, 10)) }, note: x?.playoffs != null && !over ? 'Odds and projected record are ESPN’s.' : '', chips: [`${t.short} schedule`, ...(sport === 'ncaa' ? [] : [`${t.short} ${sport === 'nba' ? 'leading scorer' : sport === 'nfl' ? 'receiving yards leader' : 'home run leader'}`])] };
    },
    async schedule(r) {
        const t = r.teams[0], { games } = await liveGet(t.sport, 'team-schedule', `&team=${t.id}`), left = games.filter(g => !g.done), g = left[0];
        if (!g) throw new AskError(`The ${t.name} have no games left on ESPN’s schedule.`);
        return { title: `The ${t.name} play ${g.home || g.neutral ? 'the ' : 'at the '}${g.oppName}${g.neutral ? ' at a neutral site' : g.home ? ' at home' : ''} next, ${gameTime(g)}${g.tv ? ` on ${g.tv}` : ''}.`, team: t, table: { head: ['Date', 'Game', 'Time', 'TV'], rows: left.slice(0, 20).map(x => [new Date(x.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), `${x.home || x.neutral ? 'vs' : '@'} ${x.oppName}`, x.tbd ? 'TBD' : new Date(x.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), x.tv || '—'].map(svEsc)) }, note: 'Times are in your time zone.', chips: [`${t.short} last 10 games`, `${t.short} record`] };
    },
    async results(r) {
        const t = r.teams[0], { games } = await liveGet(t.sport, 'team-schedule', `&team=${t.id}`), g = games.filter(x => x.done).reverse().slice(0, r.lastN); if (!g.length) throw new AskError(`The ${t.name} haven’t played yet this season.`);
        const w = g.filter(x => x.won).length, a = g[0];
        return { title: r.lastN === 1 ? `The ${t.name} ${a.won ? 'beat' : 'lost to'} the ${a.oppName} ${a.won ? `${a.us}-${a.them}` : `${a.them}-${a.us}`} on ${svDate(a.date)}.` : `The ${t.name} are ${w}-${g.length - w} in their last ${g.length} games.`, team: t, table: resultsTable(g), chips: [`${t.short} schedule`, `${t.short} record`] };
    },
    async series(r) {
        const [a, b] = r.teams; if (a.sport !== b.sport) throw new AskError('Those teams play different sports.');
        const { games } = await liveGet(a.sport, 'team-schedule', `&team=${a.id}${r.current ? '' : `&season=${r.season}`}`), g = games.filter(x => x.opp === b.ab), done = g.filter(x => x.done), w = done.filter(x => x.won).length, next = g.find(x => !x.done);
        if (!g.length) throw new AskError(`The ${a.short} and ${b.short} don’t play each other in the ${sLabel(a.sport, r.season)} regular season.`);
        const lead = w * 2 === done.length ? `are tied ${w}-${w}` : w * 2 > done.length ? `lead ${w}-${done.length - w}` : `trail ${w}-${done.length - w}`;
        let odds = ''; if (next) { const rt = await getRatings(a.sport), x = rt.find(y => y.id === a.id), y = rt.find(z => z.id === b.id); if (x?.rating != null && y?.rating != null) { const p = (next.home ? winChance(a.sport, x.rating, y.rating) : 1 - winChance(a.sport, y.rating, x.rating)) * 100; odds = `Next: ${gameTime(next)}. The ${a.short} have about a ${p.toFixed(0)}% chance, from ${a.sport === 'mlb' ? 'run difference' : 'ESPN’s team ratings'} and home advantage.`; } }
        return { title: done.length ? `The ${a.name} ${lead} against the ${b.short} ${inSeason(a.sport, r.season)}.` : `The ${a.short} and ${b.short} meet for the first time this season on ${svDate(next.date)}.`, teams: [a, b], table: done.length ? resultsTable([...done].reverse()) : null, note: odds, chips: [`${a.short} record`, `${b.short} record`] };
    },
    async teamstat(r) { return ASK_RUN.teamrank(r); },
    async teamrank(r) {
        const sport = r.sport, t = r.teams[0];
        if (r.margin && sport !== 'ncaa') {
            const list = (await getStandings(sport)).sort((a, b) => (r.lowWord || r.worst ? 1 : -1) * (a.diff - b.diff)), a = list[0], f = x => (x > 0 ? '+' : '') + x.toFixed(1);
            return { title: `The ${a.name} have the ${(r.lowWord || r.worst) ? 'worst' : 'best'} ${sport === 'mlb' ? 'run' : 'point'} differential in the ${sport.toUpperCase()}, ${f(a.diff)} per game.`, team: a, table: { head: ['#', 'Team', 'Record', 'Per game'], hl: 3, rows: list.map((x, i) => [i + 1, `<span class="fc-team">${fcLogo(x)}${svEsc(x.name)}</span>`, `${x.w}-${x.l}${x.t ? '-' + x.t : ''}`, f(x.diff)]) }, chips: [`${sport.toUpperCase()} power rankings`] };
        }
        if (sport === 'ncaa' || r.diff || (r.record && !r.stat)) {
            const list = (await getRatings(sport)).filter(x => r.record ? true : x.rating != null).sort((a, b) => r.record ? (b.w / ((b.w + b.l) || 1)) - (a.w / ((a.w + a.l) || 1)) : b.rating - a.rating); if ((r.lowWord || r.worst)) list.reverse();
            const a = list[0], idx = sport === 'mlb' ? 'run-difference rating' : `ESPN ${FC_MODEL[sport].index}`;
            return { title: r.record ? `The ${a.name} have the ${(r.lowWord || r.worst) ? 'worst' : 'best'} record ${sport === 'ncaa' ? 'in college football' : `in the ${sport.toUpperCase()}`}, ${a.w}-${a.l}${a.t ? '-' + a.t : ''}.` : `The ${a.name} are ${(r.lowWord || r.worst) ? 'last' : 'first'} in ${idx} at ${a.rating > 0 ? '+' : ''}${a.rating.toFixed(1)}.`, team: a, table: { head: ['#', 'Team', 'Record', 'Rating'], hl: r.record ? 2 : 3, rows: list.slice(0, r.top || 30).map((x, i) => [i + 1, `<span class="fc-team">${fcLogo(x)}${svEsc(x.name)}</span>`, `${x.w}-${x.l}${x.t ? '-' + x.t : ''}`, x.rating == null ? '—' : x.rating.toFixed(1)]) }, chips: [`${a.short} schedule`] };
        }
        const spec = r.defense ? { nba: ['opp.offensive.avgPoints', 'points allowed per game', true], nfl: ['opp.passing.totalPointsPerGame', 'points allowed per game', true], mlb: ['pitching.ERA', 'ERA', true] }[sport] : r.stat?.team ? [r.stat.team, { avg: `${r.stat.unit} per game`, rate: r.stat.unit.replace(/^% /, '') + (/^%/.test(r.stat.unit) ? ' percentage' : ''), total: /PerGame$/.test(r.stat.team) ? `${r.stat.unit} per game` : r.stat.unit }[r.stat.kind], !!r.stat.low] : r.stat ? null : { nba: ['offensive.avgPoints', 'points per game', false], nfl: ['passing.totalPointsPerGame', 'points per game', false], mlb: ['batting.runs', 'runs', false] }[sport];
        if (!spec) throw new AskError(`ESPN doesn’t rank teams by ${r.stat.unit}.`);
        const { teams } = await getTeamStats(sport, r.season), [key, label, lowGood] = spec, asc = r.lowWord ? true : r.worst ? !lowGood : r.highWord ? false : lowGood;
        const list = teams.filter(x => x.stats[key] !== undefined).sort((a, b) => (asc ? 1 : -1) * (toNum(a.stats[key]) - toNum(b.stats[key]))); if (!list.length) throw new AskError(`ESPN has no team ${label} for ${sLabel(sport, r.season)}.`);
        const at = t ? list.findIndex(x => x.id === t.id) : 0; if (at < 0) throw new AskError(`ESPN has no ${label} for the ${t.short}.`); const a = list[at], v = a.stats[key];
        return { title: t ? `The ${a.name} ${isOver(sport) || !r.current ? 'ranked' : 'rank'} ${ord(at + 1)} of ${list.length} in ${label} ${r.current && isOver(sport) ? `in ${sLabel(sport, r.season)}` : inSeason(sport, r.season)}, at ${v}.` : `The ${a.name} ${isOver(sport) || !r.current ? 'had' : 'have'} the ${asc ? 'fewest' : 'most'} ${label} ${r.current && isOver(sport) ? `in ${sLabel(sport, r.season)}` : inSeason(sport, r.season)}: ${v}.`.replace(/fewest ERA|fewest WHIP/, x => 'lowest ' + x.split(' ')[1]).replace(/most (.*(percentage|average|OPS|ERA|WHIP|rating))/, 'highest $1').replace(/fewest (.*(percentage|average|OPS|rating))/, 'lowest $1'), team: a, table: { head: ['#', 'Team', label[0].toUpperCase() + label.slice(1)], hl: 2, mark: t ? at : -1, rows: list.map((x, i) => [i + 1, `<span class="fc-team">${fcLogo(x)}${svEsc(x.name)}</span>`, svEsc(x.stats[key])]) }, chips: [`${sport.toUpperCase()} best offense`, `${sport.toUpperCase()} best defense`, `${sport.toUpperCase()} best record`] };
    },
    async standings(r) {
        const list = await getStandings(r.sport), want = /\b(east|eastern|afc|american)\b/i.test(r.raw) ? /east|american|afc|^al$/i : /\b(west|western|nfc|national)\b/i.test(r.raw) ? /west|national|nfc|^nl$/i : null;
        const shown = (want ? list.filter(t => want.test(t.conf)) : list).sort((a, b) => b.pct - a.pct); if (!shown.length) throw new AskError('ESPN has no standings for that.');
        const a = shown[0]; return { title: `The ${a.name} ${isOver(r.sport) ? 'finished' : 'are'} on top at ${a.w}-${a.l}${a.t ? '-' + a.t : ''}.`, team: a, table: { head: ['#', 'Team', 'W', 'L', 'Pct', 'Streak'], rows: shown.slice(0, 32).map((t, i) => [i + 1, `<span class="fc-team">${fcLogo(t)}${svEsc(t.name)}</span>`, t.w, t.l, t.pct.toFixed(3).replace(/^0/, ''), svEsc(t.streak || '—')]) }, chips: [`${r.sport.toUpperCase()} playoff odds`] };
    },
    async odds(r) {
        const sport = r.sport, t = r.teams[0]; let list;
        if (sport === 'mlb') { const g = await getRemainingGames('mlb').catch(() => []); if (!g.length) throw new AskError('The MLB regular season is over. Odds come back when the next season starts.'); list = simulateSeason('mlb', await getRatings('mlb'), g, 3000); } else list = (await getRatings(sport)).filter(x => x.title != null);
        const playoff = /playoff/.test(askNorm(r.raw)), key = playoff ? 'playoffs' : /division/.test(askNorm(r.raw)) ? 'division' : 'title', what = { playoffs: 'to make the playoffs', division: 'to win the division', title: { nba: 'to win the NBA title', nfl: 'to win the Super Bowl', mlb: 'to win the World Series', ncaa: 'to win the national title' }[sport] }[key];
        list.sort((a, b) => (b[key] || 0) - (a[key] || 0)); const a = t ? list.find(x => x.id === t.id) : list[0]; if (!a) throw new AskError(`ESPN has no odds for the ${t.short}.`);
        return { title: `The ${a.name} have a ${fcPct(a[key])} chance ${what}${t ? '' : ', the best of any team'}.`, team: a, stats: [['Record', `${a.w}-${a.l}`], ['Projected', a.projW != null ? `${a.projW.toFixed(0)}-${a.projL.toFixed(0)}` : '—'], ['Playoffs', fcPct(a.playoffs)], ['Title', fcPct(a.title)]], table: { head: ['#', 'Team', 'Record', 'Playoffs', 'Title'], hl: key === 'title' ? 4 : 3, mark: t ? list.indexOf(a) : -1, rows: list.slice(0, 32).map((x, i) => [i + 1, `<span class="fc-team">${fcLogo(x)}${svEsc(x.name)}</span>`, `${x.w}-${x.l}`, fcPct(x.playoffs), fcPct(x.title)]) }, note: sport === 'mlb' ? 'From playing out the real remaining schedule 3,000 times.' : `Published by ESPN (${FC_MODEL[sport].index}).`, chips: [`${a.short} schedule`, `${a.short} record`] };
    },
    async night(r) {
        const big = await getBigGames(r.sport, r.night === 'now' ? 0 : 1); if (!big.games.length) throw new AskError(`There were no ${r.sport === 'ncaa' ? 'college football' : r.sport.toUpperCase()} games ${r.night === 'now' ? 'today' : 'last night'}.`);
        const a = big.stars[0], final = big.games.filter(g => g.done).length;
        return { title: a ? `${a.name} had the biggest ${r.night === 'now' ? 'game today' : 'night'}: ${a.line}.` : `${big.games.length} games on the schedule${final ? `, ${final} final` : ''}.`, who: a ? { name: a.name, sport: r.sport, id: a.id, live: { headshot: a.headshot } } : null, meta: a?.game, table: { head: ['Game', 'Score', 'Status'], rows: big.games.map(g => [`${g.away} @ ${g.home}`, g.state === 'pre' ? '—' : `${g.as}-${g.hs}`, g.status].map(svEsc)) }, more: big.stars.length > 1 ? { head: ['Player', 'Line', 'Game'], rows: big.stars.map(s => [cell(s), svEsc(s.line), svEsc(s.game)]) } : null, chips: [`${r.sport.toUpperCase()} standings`] };
    },
};
const isOver = sport => (sport === 'mlb' && [10, 11, 0, 1].includes(new Date().getMonth()));
const gameTime = g => { const d = new Date(g.date); return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) + (g.tbd ? ' (time not set)' : ` at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`); };
const resultsTable = games => ({ head: ['Date', 'Opponent', 'Result', 'Score'], rows: games.map(g => [svEsc(svDate(g.date)), svEsc(`${g.home || g.neutral ? 'vs' : '@'} ${g.oppName}`), g.won ? '<b class="ask-win">W</b>' : 'L', `${g.us}-${g.them}`]) });
async function collegePlayer(p, r) {
    if (!r.current) throw new AskError('For college players I only have this season.');
    await ensureLive('ncaa'); const x = p.live, lines = linesFor('nfl', p).filter(l => l.live && typeof x[l.live] === 'number'), s = (r.stat && lines.find(l => l.id === r.stat.id)) || lines[0];
    if (!s) throw new AskError(`ESPN has no stats for ${p.name} yet.`);
    return { title: `${p.name} has ${askVal(s, x[s.live])} ${s.unit}${x.gp ? ` in ${x.gp} games` : ''} for ${x.team} this season.`, who: p, meta: `${x.team} · ${x.pos}`, stats: lines.map(l => [l.label, askVal(l, x[l.live])]), chips: ['college football passing yards leaders'] };
}

/* ---------- Biggest performances, from the scoreboard ---------- */
const getBigGames = (sport, back) => fcOnce(`bg${sport}${back}`, async () => {
    const football = sport === 'nfl' || sport === 'ncaa', d = new Date(Date.now() - back * 864e5), day = d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).replace(/-/g, '');
    const { events = [] } = await liveGet(sport, 'scoreboard', football && !back ? '' : `&dates=${day}`);
    const games = [], stars = [];
    for (const e of events) {
        const c = e.competitions?.[0], h = c?.competitors?.find(x => x.homeAway === 'home'), a = c?.competitors?.find(x => x.homeAway === 'away'); if (!h || !a) continue;
        const type = (c.status || e.status)?.type || {}, g = { home: h.team.abbreviation, away: a.team.abbreviation, hs: h.score, as: a.score, done: !!type.completed, state: type.state, status: type.shortDetail || type.description || '' };
        games.push(g); if (type.state === 'pre') continue;
        const game = `${g.away} ${g.as}, ${g.home} ${g.hs}`, put = (l, line, weight) => { const at = l?.athlete; if (at?.id) stars.push({ id: String(at.id), name: at.displayName, headshot: at.headshot?.href || at.headshot || null, line, weight, game, done: g.done }); };
        if (football) for (const l of c.leaders || []) { const x = l.leaders?.[0]; if (/^(passing|rushing|receiving)Yards$/.test(l.name)) put(x, x?.displayValue || '', (x?.value || 0) * (l.name === 'passingYards' ? 0.35 : 1)); }
        else for (const t of [h, a]) { const f = n => t.leaders?.find(l => l.name === n)?.leaders?.[0], p = f('points'); if (sport === 'nba' && p) { const id = p.athlete?.id, r = f('rebounds'), s = f('assists'); put(p, [`${p.displayValue} points`, r?.athlete?.id === id ? `${r.displayValue} rebounds` : '', s?.athlete?.id === id ? `${s.displayValue} assists` : ''].filter(Boolean).join(', '), p.value + (r?.athlete?.id === id ? r.value : 0) + (s?.athlete?.id === id ? s.value * 1.3 : 0)); } }
    }
    return { games, stars: stars.sort((x, y) => y.weight - x.weight).slice(0, 6) };
}, 3 * 60 * 1000);

/* ---------- Screen ---------- */
const ASK_EXAMPLES = {
    nba: ['Giannis last 10 games', 'Who leads the NBA in assists?', 'Rockets record', 'How many 40 point games does Luka have?', 'NBA title odds', 'Hakeem Olajuwon career blocks'],
    nfl: ['Who leads the NFL in rushing yards?', 'Texans next game', 'Patrick Mahomes career', 'NFL best defense', 'Super Bowl odds', 'Most passing yards in 2013'],
    mlb: ['Yordan Alvarez home runs', 'Most home runs in 2001', 'Astros record', 'Lowest ERA', 'Altuve career hits', 'Best MLB offense'],
    ncaa: ['Texas Longhorns record', 'Texas Longhorns next game', 'College football title odds', 'College passing yards leaders'],
};
// Home page: one row of three, so the labels are short; a tap asks the full question
const HOME_EXAMPLES = {
    nba: [['Giannis last 10', 'Giannis last 10 games'], ['Assist leaders', 'Who leads the NBA in assists?'], ['Rockets record', 'Rockets record']],
    nfl: [['Rush leaders', 'Who leads the NFL in rushing yards?'], ['Texans next', 'Texans next game'], ['Best defense', 'NFL best defense']],
    mlb: [['Yordan HRs', 'Yordan Alvarez home runs'], ['Lowest ERA', 'Lowest ERA'], ['Astros record', 'Astros record']],
    ncaa: [['Texas record', 'Texas Longhorns record'], ['Texas next', 'Texas Longhorns next game'], ['Title odds', 'College football title odds']],
};
const askStore = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v)); } catch { return []; } };
let ASK_TOKEN = 0, ASK_LAST = '';
const askForm = id => `<form class="ask-form" onsubmit="event.preventDefault();askQuestion(this.q.value)"><input id="${id}" name="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="140" placeholder="Player, team or stat" aria-label="Ask a stats question"><button type="submit">Ask</button></form>`;
const askChips = list => `<div class="ask-chips">${list.map(q => `<button type="button" data-q="${svEsc(q)}" onclick="askQuestion(this.dataset.q)">${svEsc(q)}</button>`).join('')}</div>`;
function renderAskView() {
    const box = document.getElementById('askBox'); if (!box.innerHTML) box.innerHTML = askForm('askInput');
    if (!ASK_LAST) askIdle();
}
function askIdle() {
    const recent = askStore('sv_ask_recent').slice(0, 6);
    document.getElementById('askAnswer').innerHTML = `${recent.length ? `<h3 class="ask-sub">Recent</h3>${askChips(recent)}` : ''}<h3 class="ask-sub">Try one</h3>${askChips(ASK_EXAMPLES[State.currentSport])}`;
}
async function askQuestion(q) {
    q = String(q || '').trim().slice(0, 140); if (!q) return;
    const token = ++ASK_TOKEN; ASK_LAST = q;
    if (State.currentView !== 'ask') showView('ask'); else renderAskView();
    const input = document.getElementById('askInput'), out = document.getElementById('askAnswer'); input.value = q; input.blur(); window.scrollTo({ top: 0 });
    out.innerHTML = `<div class="ask-card ask-wait"><p>Looking it up…</p></div>`;
    let r;
    try {
        const teams = await askTeams(), run = () => { r = parseQuestion(q, { people: buildPeople(PLAYERS, PAST_STARS), teamWords: buildTeamWords(teams), current: State.currentSport, seasonNow: currentSeasonYearClient }); };
        run();
        if (r.kind === 'unknown' || (!r.players.length && r.ignored.length && r.kind !== 'cant')) { // rosters may still be loading, or it's a lesser-known player
            const found = await askFindPlayer(r); if (token !== ASK_TOKEN) return;
            if (found) { r.players = [found]; r.sport = found.sport; r.season = r.year || currentSeasonYearClient(found.sport) + (r.yearOffset || 0); r.current = r.season === currentSeasonYearClient(found.sport); r.ignored = []; r.kind = r.threshold ? 'threshold' : r.high ? 'high' : r.lastN || r.loc || r.teams.length ? 'games' : r.career ? 'career' : 'player'; }
        }
        if (r.kind === 'leaders' && !r.players.length && r.ignored.length && !/\b(who|most|top|leads?|leaders?|leading|best|highest|lowest|fewest|worst)\b/.test(askNorm(q))) throw new AskError(`I don’t recognize “${r.ignored.join(' ')}”. Check the spelling, or use the full name.`);
        const a = await ASK_RUN[r.kind](r); if (token !== ASK_TOKEN) return;
        out.innerHTML = askAnswerHtml(q, r, a);
        askStore('sv_ask_recent', [q, ...askStore('sv_ask_recent').filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 12));
    } catch (e) {
        if (token !== ASK_TOKEN) return; if (!(e instanceof AskError)) console.warn('[Ask]', e);
        out.innerHTML = `<div class="ask-card"><h3 class="ask-answer">${svEsc(e instanceof AskError ? e.message : 'ESPN didn’t answer that one. Try again in a minute.')}</h3></div><h3 class="ask-sub">Try one</h3>${askChips(ASK_EXAMPLES[r?.sport || State.currentSport])}`;
    }
}
async function askFindPlayer(r) {
    const words = askNorm(r.raw).split(' ').filter(w => r.ignored.includes(w)).join(' '); if (words.length < 4) return null;
    for (const sport of [r.sport, ...['nba', 'nfl', 'mlb'].filter(s => s !== r.sport)]) {
        if (sport === 'ncaa') continue;
        try { const { results } = await liveGet(sport, 'player-search', `&q=${encodeURIComponent(words)}`); const hit = results.find(x => normName(x.name).includes(normName(words)) && String(x.league || '').toLowerCase() === sport); if (hit) { const live = (PLAYERS[sport] || []).find(p => p.espnId === hit.id); return { name: hit.name, sport, id: hit.id, live: live || { headshot: hit.image }, pos: live?.pos || (sport === 'nfl' ? 'WR' : '') }; } } catch { }
        if (r.explicitSport) break;
    }
    return null;
}
function askAnswerHtml(q, r, a) {
    const pic = a.who ? playerAvatarHtml(personOf(a.who), 76) : a.team ? fcLogo(a.team, 72) : a.teams ? a.teams.map(t => fcLogo(t, 56)).join('') : a.two ? a.two.map(p => playerAvatarHtml(personOf(p), 64)).join('') : '';
    const tbl = t => !t ? '' : `<div class="ask-card ask-table">${t.caption ? `<div class="ask-cap">${svEsc(t.caption)}</div>` : ''}<div class="fc-scroll"><table class="data-table ${t.compare ? 'ask-compare' : ''}"><thead><tr>${t.head.map((h, i) => `<th class="${i === t.hl ? 'ask-hl' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${t.rows.map((row, k) => `<tr class="${k === t.mark ? 'ask-mark' : ''}">${row.map((c, i) => `<td class="${i === t.hl ? 'ask-hl' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    let bars = ''; if (a.bars && a.bars.items.length > 1) { const top = Math.max(...a.bars.items.map(x => x[1]), 0.001), many = a.bars.items.length > 14; bars = `<div class="ask-card"><div class="ask-cap">${svEsc(a.bars.label[0].toUpperCase() + a.bars.label.slice(1))}</div><div class="ask-bars ${many ? 'many' : ''}">${a.bars.items.map(([l, v, t]) => `<div title="${svEsc(t)}: ${svEsc(askVal(a.bars.stat, v))}"><b>${svEsc(askVal(a.bars.stat.kind === 'total' && !Number.isInteger(v) ? { kind: 'avg' } : a.bars.stat, v))}</b><i style="height:${Math.max(1, v / top * 100)}%"></i><span>${svEsc(l)}</span></div>`).join('')}</div></div>`; }
    const alts = [...(r.alts || []).filter(p => p.score > 900).slice(0, 2).map(p => q.toLowerCase().includes(p.key) ? '' : p.name), ...(r.teamAlts || []).slice(0, 2).map(t => `${t.name} ${r.schedule ? 'schedule' : 'record'}`)].filter(Boolean);
    return `<article class="ask-card ask-main ${svEsc(r.sport)}">${pic ? `<div class="ask-pic">${pic}</div>` : ''}<div class="ask-text"><h3 class="ask-answer">${svEsc(a.title)}</h3>${a.meta ? `<p class="ask-meta">${svEsc(a.meta)}</p>` : ''}</div>
        ${a.stats?.length ? `<dl class="ask-line">${a.stats.map(([l, v]) => `<div><dd>${svEsc(v)}</dd><dt>${svEsc(l)}</dt></div>`).join('')}</dl>` : ''}
        <footer><span>${[a.note, r.ignored.length ? `I skipped: “${r.ignored.slice(0, 5).join(' ')}”.` : '', 'Source: ESPN.'].filter(Boolean).map(svEsc).join(' ')}</span><button type="button" data-q="${svEsc(q)}" onclick="askShare(this)">Share</button></footer></article>
        ${alts.length ? `<p class="ask-alt">Did you mean ${alts.map(x => `<button type="button" data-q="${svEsc(x)}" onclick="askQuestion(this.dataset.q)">${svEsc(x)}</button>`).join(' or ')}?</p>` : ''}
        ${tbl(a.more)}${bars}${tbl(a.table)}${a.chips?.length ? `<h3 class="ask-sub">Keep going</h3>${askChips(a.chips.filter((x, i, l) => x && l.indexOf(x) === i))}` : ''}`;
}
async function askShare(btn) {
    const q = btn.dataset.q, url = `${location.origin}/?ask=${encodeURIComponent(q)}`, text = document.querySelector('#askAnswer .ask-answer')?.textContent || q;
    try { if (navigator.share) await navigator.share({ title: 'StatVault', text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); showToast('Copied', 'success'); } } catch { }
}

/* ---------- Home ---------- */
function renderHome(sport) {
    const ask = document.getElementById('homeAsk'), input = document.getElementById('homeAskInput');
    if (!input) ask.innerHTML = `<div class="ask-hero"><h3>What do you want to know?</h3>${askForm('homeAskInput')}<div id="homeAskChips"></div></div>`;
    const chips = document.getElementById('homeAskChips'); if (chips.dataset.sport !== sport) { chips.dataset.sport = sport; chips.innerHTML = `<div class="home-try">${HOME_EXAMPLES[sport].map(([label, q]) => `<button type="button" data-q="${svEsc(q)}" onclick="askQuestion(this.dataset.q)">${svEsc(label)}</button>`).join('')}</div>`; }
    const tiles = document.getElementById('dashboardStats'), big = document.getElementById('homeBig');
    if (tiles.dataset.sport !== sport) { tiles.dataset.sport = sport; tiles.innerHTML = ''; big.innerHTML = ''; }
    homeTiles(sport).then(list => { if (State.currentSport !== sport) return; tiles.innerHTML = list.map(t => `<button type="button" class="stat-tile ${sport} home-tile" data-q="${svEsc(t.q)}" onclick="askQuestion(this.dataset.q)"><span class="label">${svEsc(t.label)}</span><span class="home-team">${fcLogo(t.team, 34)}<span class="value">${svEsc(t.value)}</span></span><span class="home-name">${svEsc(t.team.short || t.team.name)}</span></button>`).join(''); }).catch(() => { });
    homeBig(sport).then(x => { if (State.currentSport !== sport) return; big.innerHTML = x ? `<section class="card home-big"><div class="card-title">${svEsc(x.title)}</div><div class="home-stars">${x.stars.slice(0, 4).map(s => `<button type="button" data-q="${svEsc(s.name)} ${sport === 'ncaa' ? '' : 'last 5 games'}" onclick="askQuestion(this.dataset.q)">${playerAvatarHtml(s, 52)}<span><b>${svEsc(s.name)}</b><em>${svEsc(s.line)}</em><small>${svEsc(s.game)}</small></span></button>`).join('')}</div></section>` : ''; }).catch(() => { });
}
const homeTiles = sport => fcOnce('ht' + sport, async () => {
    const S = sport.toUpperCase(), pctOf = t => (t.w + (t.t || 0) / 2) / ((t.w + t.l + (t.t || 0)) || 1), teams = await getRatings(sport), best = [...teams].sort((a, b) => pctOf(b) - pctOf(a) || b.w - a.w)[0];
    const out = [{ label: 'Best record', team: best, value: `${best.w}-${best.l}${best.t ? '-' + best.t : ''}`, q: sport === 'ncaa' ? 'college football best record' : `Best record in the ${S}` }];
    if (sport === 'ncaa') { const f = [...teams].filter(t => t.rating != null).sort((a, b) => b.rating - a.rating)[0]; out.push({ label: 'Top rated', team: f, value: `+${f.rating.toFixed(1)}`, q: 'college football power rankings' }); }
    else { const { teams: ts } = await getTeamStats(sport, currentSeasonYearClient(sport)), by = (k, asc) => [...ts].filter(t => t.stats[k] !== undefined).sort((a, b) => (asc ? 1 : -1) * (toNum(a.stats[k]) - toNum(b.stats[k])))[0], full = t => ({ ...teams.find(x => x.id === t.id), ...t });
        const o = { nba: ['offensive.avgPoints', 'Best offense', 'PPG'], nfl: ['passing.totalPointsPerGame', 'Best offense', 'PPG'], mlb: ['batting.runs', 'Most runs', ''] }[sport], d = { nba: 'opp.offensive.avgPoints', nfl: 'opp.passing.totalPointsPerGame', mlb: 'pitching.ERA' }[sport], a = by(o[0]), b = by(d, true);
        if (a) out.push({ label: o[1], team: full(a), value: a.stats[o[0]], q: `${S} best offense` }); if (b) out.push({ label: sport === 'mlb' ? 'Lowest ERA' : 'Fewest allowed', team: full(b), value: b.stats[d], q: `${S} best defense` }); }
    const fav = teams.filter(t => t.title > 0).sort((a, b) => b.title - a.title)[0]; if (fav) out.push({ label: 'Title favorite', team: fav, value: fcPct(fav.title).replace(/\.\d%/, '%'), q: { nba: 'NBA title odds', nfl: 'Super Bowl odds', ncaa: 'College football title odds' }[sport] });
    return out;
});
async function homeBig(sport) {
    const football = sport === 'nfl' || sport === 'ncaa';
    for (const back of football ? [0] : [0, 1, 2]) { const { stars } = await getBigGames(sport, back), done = stars.filter(s => s.done); if (done.length >= (football ? 1 : 2)) return { title: football ? 'Biggest games this week' : back === 0 ? 'Biggest games today' : back === 1 ? 'Biggest games last night' : 'Biggest recent games', stars: done }; }
    return null;
}
document.addEventListener('DOMContentLoaded', () => { const q = new URLSearchParams(location.search).get('ask'); if (q) { history.replaceState(null, '', location.pathname); askQuestion(q); } });
