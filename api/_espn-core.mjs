const VALID_SPORTS = ['basketball', 'football', 'baseball'];
const VALID_LEAGUES = ['nba', 'nfl', 'mlb', 'college-football', 'mens-college-basketball'];
const VALID_ENDPOINTS = ['athletes', 'scoreboard', 'teams', 'standings', 'allteams', 'athlete-stats', 'athlete-gamelog', 'news', 'summary', 'athlete-season', 'player-search', 'health', 'roster', 'draft-ranks', 'recent-games', 'cfb-leaders', 'cfb-players'];
const API_VERSION = '2026-12-26';
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// ESPN serves the same public API from two hosts. site.api.espn.com is the
// primary; site.web.api.espn.com often answers 403 to server-side (datacenter)
// requests, so it is only used as a fallback.
const ESPN_HOSTS = ['https://site.api.espn.com', 'https://site.web.api.espn.com'];

function buildEspnPath(sport, league, endpoint, query) {
  const base = `/apis/site/v2/sports/${sport}/${league}`;
  if (endpoint === 'athletes' && query.team) return `${base}/teams/${query.team}/roster`;
  if (endpoint === 'athlete-stats' && query.athleteId) return `${base}/athletes/${query.athleteId}`;
  if (endpoint === 'athlete-gamelog' && query.athleteId) return `${base}/athletes/${query.athleteId}/statistics`;
  if (endpoint === 'summary' && query.eventId) return `${base}/summary?event=${encodeURIComponent(query.eventId)}`;
  if (endpoint === 'news') return `${base}/news?limit=20`;
  if (endpoint === 'allteams') return `${base}/teams?limit=200`;
  if (endpoint === 'standings') return `/apis/v2/sports/${sport}/${league}/standings?level=3`;
  const params = new URLSearchParams();
  if (query.page) params.set('page', query.page);
  if (query.limit) params.set('limit', query.limit);
  if (query.dates) params.set('dates', query.dates);
  return `${base}/${endpoint}${params.size ? `?${params}` : ''}`;
}

const UPSTREAM_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Referer: 'https://www.espn.com/',
  Origin: 'https://www.espn.com',
};

async function fetchEspn(path) {
  let last = { status: 502, text: '', url: '' };
  for (const host of ESPN_HOSTS) {
    const url = host + path;
    try {
      const res = await fetch(url, { headers: UPSTREAM_HEADERS, cf: { cacheTtl: 0 } });
      const text = await res.text();
      if (res.ok) return { ok: true, status: res.status, text, url };
      last = { status: res.status, text, url };
    } catch (err) {
      last = { status: 502, text: err.message, url };
    }
  }
  return { ok: false, ...last };
}


// ---- Live season stats -------------------------------------------------
// The season ESPN is currently playing (or most recently finished).
function currentSeasonYear(sport, now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth(); // 0 = Jan
  if (sport === 'basketball') return m >= 9 ? y + 1 : y;   // NBA 2026-27 season = 2027
  if (sport === 'football') return m >= 7 ? y : y - 1;     // NFL/CFB season named for its start year
  return m >= 2 ? y : y - 1;                               // MLB
}

function flattenCoreStats(json) {
  const flat = {};
  for (const cat of json?.splits?.categories || []) {
    for (const st of cat.stats || []) {
      const v = typeof st.value === 'number' ? st.value : parseFloat(st.value);
      if (!Number.isFinite(v)) continue;
      flat[`${cat.name}.${st.name}`] = v;
      if (!(st.name in flat)) flat[st.name] = v;
    }
  }
  return flat;
}

function flattenOverviewStats(json) {
  const st = json?.statistics;
  const split = st?.splits?.find(s => /regular|season/i.test(s.displayName || '')) || st?.splits?.[0];
  if (!st?.names || !split?.stats) return {};
  const flat = {};
  st.names.forEach((n, i) => { const v = parseFloat(String(split.stats[i]).replace(/,/g, '')); if (Number.isFinite(v)) flat[n] = v; });
  return flat;
}

async function getJson(url, extra, onFail) {
  try {
    const res = await fetch(url, { headers: { ...UPSTREAM_HEADERS, ...extra } });
    if (!res.ok) { if (res.status !== 404) onFail?.(res.status); return null; }
    return await res.json();
  } catch (e) { onFail?.(e.message); return null; }
}

async function athleteSeason(sport, league, id) {
  const year = currentSeasonYear(sport);
  // ESPN's core API is the canonical source for season totals/averages
  let hiccup = false;
  for (const season of [year, year - 1]) {
    const json = await getJson(`https://sports.core.api.espn.com/v2/sports/${sport}/leagues/${league}/seasons/${season}/types/2/athletes/${id}/statistics?lang=en&region=us`, null, () => { hiccup = true; });
    if (hiccup) return { error: true }; // not a 404: the player may well have stats
    const stats = flattenCoreStats(json);
    if (Object.keys(stats).length) return { season, current: season === year, source: 'espn-core', stats };
  }
  // Fallback: athlete overview (current season splits)
  const ov = await getJson(`https://site.web.api.espn.com/apis/common/v3/sports/${sport}/${league}/athletes/${id}/overview`);
  const stats = flattenOverviewStats(ov);
  if (Object.keys(stats).length) return { season: year, current: true, source: 'espn-overview', stats };
  return null;
}

// ---- Player lookup (for missing / wrong headshots) ----------------------
function headshotPath(league) {
  return { nba: 'nba', nfl: 'nfl', mlb: 'mlb', 'college-football': 'college-football', 'mens-college-basketball': 'mens-college-basketball' }[league] || league;
}

function collectAthletes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach(n => collectAthletes(n, out)); return out; }
  const name = node.displayName || node.name;
  const id = node.id || node.uid?.match(/a:(\d+)/)?.[1];
  const isAthlete = node.type === 'player' || node.type === 'athlete' || /~a:\d+/.test(node.uid || '') || node.headshot;
  if (isAthlete && id && name) {
    const img = node.headshot?.href || node.image?.default || node.images?.[0]?.url || node.image?.href || null;
    out.push({ id: String(id).match(/\d+/)?.[0], name, image: img, league: node.league || node.sport || '' });
  }
  for (const v of Object.values(node)) if (v && typeof v === 'object') collectAthletes(v, out);
  return out;
}

async function playerSearch(sport, league, q) {
  const enc = encodeURIComponent(q);
  const urls = [
    `https://site.web.api.espn.com/apis/common/v3/search?query=${enc}&limit=10&mode=prefix&type=player`,
    `https://site.api.espn.com/apis/common/v3/search?query=${enc}&limit=10&mode=prefix&type=player`,
    `https://site.web.api.espn.com/apis/search/v2?query=${enc}&limit=10&type=player`,
  ];
  for (const url of urls) {
    const json = await getJson(url);
    if (!json) continue;
    const seen = new Set();
    const results = collectAthletes(json).filter(a => a.id && !seen.has(a.id) && seen.add(a.id)).map(a => ({
      ...a,
      image: a.image || `https://a.espncdn.com/i/headshots/${headshotPath(league)}/players/full/${a.id}.png`,
    }));
    if (results.length) return results.slice(0, 10);
  }
  return [];
}

// ---- Compact live rosters -------------------------------------------------
// ESPN sends NFL/MLB rosters grouped ({position, items:[...]}) but NBA rosters
// as one flat list. Handle both, and strip ~98% of the payload for phones.
export function rosterAthletes(json) {
  return (json?.athletes || []).flatMap(a => Array.isArray(a?.items) ? a.items : (a?.id ? [a] : []));
}

export function compactRoster(json) {
  return rosterAthletes(json).map(a => {
    const salary = a.contract?.salary ?? a.contracts?.[0]?.salary;
    const injury = a.injuries?.[0]?.status || '';
    return {
      id: String(a.id), name: a.displayName || a.fullName, pos: a.position?.abbreviation || '?',
      headshot: a.headshot?.href || null, age: a.age ?? null, exp: a.experience?.years ?? null,
      injury: /^active$/i.test(injury) ? '' : injury, salary: salary > 0 ? salary : null,
    };
  }).filter(a => a.name);
}

// ---- Current ESPN fantasy draft rankings (id -> rank) ----------------------
const FANTASY = { nba: ['fba', 1, 'STANDARD'], nfl: ['ffl', 3, 'PPR'], mlb: ['flb', 1, 'STANDARD'] };
async function draftRanks(sport, league) {
  const f = FANTASY[league];
  if (!f) return { ranks: {} };
  const year = currentSeasonYear(sport);
  const filter = { players: { limit: 600, sortDraftRanks: { sortPriority: 1, sortAsc: true, value: f[2] } } };
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/${f[0]}/seasons/${year}/segments/0/leaguedefaults/${f[1]}?view=mDraftDetail&view=players_wl`;
  const json = await getJson(url, { 'X-Fantasy-Filter': JSON.stringify(filter) });
  const ranks = {}, positions = {};
  (json?.players || []).forEach((x, i) => {
    if (!(x.player?.id > 0)) return;
    if (i < 300) ranks[x.player.id] = i + 1;
    if (league === 'nba') positions[x.player.id] = x.player.defaultPositionId; // rosters only say G / F / C
  });
  return { ranks, positions };
}

// ---- Real game-by-game log --------------------------------------------------
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const innings = v => { const n = num(v), whole = Math.trunc(n); return whole + (n - whole) * 10 / 3; }; // "6.1" = 6 1/3

export function gameFantasyPoints(sport, g) {
  if (sport === 'basketball') return num(g.points) + 1.2 * num(g.totalRebounds) + 1.5 * num(g.assists) + 3 * num(g.steals) + 3 * num(g.blocks) - num(g.turnovers);
  if (sport === 'football') return num(g.passingYards) * 0.04 + num(g.passingTouchdowns) * 4 - num(g.interceptions) * 2
    + num(g.rushingYards) * 0.1 + num(g.rushingTouchdowns) * 6 + num(g.receptions) + num(g.receivingYards) * 0.1 + num(g.receivingTouchdowns) * 6;
  if ('innings' in g) return innings(g.innings) * 3 + num(g.strikeouts) - num(g.earnedRuns) * 2 - num(g.hits) - num(g.walks)
    + (/^W/.test(g['wins-losses'] || '') ? 5 : 0) + (/^SV?\b/.test(g['saves-blownSaves-holds'] || '') ? 5 : 0);
  return num(g.runs) + num(g.RBIs) + 2 * num(g.stolenBases) + 4 * num(g.homeRuns) + num(g.hits) + num(g.walks);
}

export function parseGameLog(sport, json, limit = 10) {
  const names = json?.names || [];
  const regular = (json?.seasonTypes || []).filter(t => /regular/i.test(t.displayName || ''));
  const games = [];
  for (const type of regular) for (const cat of type.categories || []) for (const ev of cat.events || []) {
    const meta = json.events?.[ev.eventId];
    if (!meta) continue;
    const stats = {};
    names.forEach((n, i) => { stats[n] = ev.stats?.[i]; });
    games.push({
      date: meta.gameDate || null, opp: meta.opponent?.abbreviation || '', at: meta.atVs || '', result: meta.gameResult || '',
      fp: +gameFantasyPoints(sport, stats).toFixed(1), stats,
    });
  }
  games.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const avg = games.length ? games.reduce((s, g) => s + g.fp, 0) / games.length : null;
  return { played: games.length, avg: avg === null ? null : +avg.toFixed(1), games: games.slice(0, limit) };
}

async function recentGames(sport, league, id) {
  const path = `/apis/common/v3/sports/${sport}/${league}/athletes/${id}/gamelog?season=${currentSeasonYear(sport)}`;
  for (const host of ['https://site.web.api.espn.com', 'https://site.api.espn.com']) {
    const json = await getJson(host + path);
    if (json) return parseGameLog(sport, json);
  }
  return null;
}

// ---- College football: this season's real statistical leaders ---------------
async function cfbLeaders() {
  const year = currentSeasonYear('football');
  const json = await getJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons/${year}/types/2/leaders?limit=25`);
  const wanted = new Set(['passingYards', 'rushingYards', 'receivingYards', 'passingTouchdowns', 'rushingTouchdowns', 'receivingTouchdowns']);
  const out = new Map();
  for (const cat of json?.categories || []) if (wanted.has(cat.name)) for (const l of cat.leaders || []) {
    const id = l.athlete?.$ref?.match(/athletes\/(\d+)/)?.[1], team = l.team?.$ref?.match(/teams\/(\d+)/)?.[1];
    if (id && team) out.set(id, team);
  }
  return [...out].map(([id, team]) => `${id}:${team}`);
}

async function cfbPlayers(pairs) {
  const base = `https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons/${currentSeasonYear('football')}`;
  const teams = {};
  await Promise.all([...new Set(pairs.map(p => p[1]))].map(async t => { teams[t] = await getJson(`${base}/teams/${t}?lang=en&region=us`); }));
  const players = await Promise.all(pairs.map(async ([id, t]) => {
    const a = await getJson(`${base}/athletes/${id}?lang=en&region=us`);
    if (!a?.displayName) return null;
    return { id, name: a.displayName, pos: a.position?.abbreviation || '?', team: teams[t]?.shortDisplayName || teams[t]?.location || teams[t]?.abbreviation || '',
      headshot: a.headshot?.href || null, age: a.age ?? null, exp: null, injury: '', salary: null, year: a.experience?.displayValue || '' };
  }));
  return players.filter(Boolean);
}

function cacheSeconds(endpoint) {
  if (endpoint === 'athlete-season' || endpoint === 'recent-games') return 1800;
  if (endpoint === 'roster') return 900;
  if (endpoint === 'player-search') return 86400;
  if (endpoint === 'scoreboard') return 60;
  if (endpoint === 'news') return 300;
  if (endpoint === 'standings') return 900;
  return 3600;
}

// Real data is cached briefly; an ESPN failure is reported as one and never cached.
function live(data, endpoint) {
  if (!data) return Response.json({ error: 'ESPN data unavailable' }, { status: 502, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' } });
  const s = cacheSeconds(endpoint);
  return Response.json(data, { headers: { ...CORS_HEADERS, 'Cache-Control': `public, max-age=${s}, s-maxage=${s}` } });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const sport = url.searchParams.get('sport');
  const league = url.searchParams.get('league');
  const endpoint = url.searchParams.get('endpoint');
  const team = url.searchParams.get('team');
  const page = url.searchParams.get('page');
  const limit = url.searchParams.get('limit');
  const athleteId = url.searchParams.get('athleteId');
  const eventId = url.searchParams.get('eventId');
  const datesRaw = url.searchParams.get('dates');
  const dates = datesRaw && /^\d{8}(-\d{8})?$/.test(datesRaw) ? datesRaw : null;

  if (!sport || !league || !endpoint) {
    return Response.json({ error: 'Missing required query params: sport, league, endpoint' }, { status: 400, headers: CORS_HEADERS });
  }
  if (!VALID_SPORTS.includes(sport) || !VALID_LEAGUES.includes(league) || !VALID_ENDPOINTS.includes(endpoint)) {
    return Response.json({ error: 'Invalid sport, league, or endpoint' }, { status: 400, headers: CORS_HEADERS });
  }
  if (endpoint === 'health') {
    const probe = await fetchEspn(buildEspnPath(sport, league, 'scoreboard', {}));
    let events = null; try { events = JSON.parse(probe.text).events?.length ?? null; } catch {}
    return Response.json({ version: API_VERSION, season: currentSeasonYear(sport), scoreboard: { ok: probe.ok, status: probe.status, host: probe.url?.split('/')[2], events } }, { headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' } });
  }
  if (endpoint === 'athlete-season') {
    const ids = (url.searchParams.get('ids') || athleteId || '').split(',').map(x => x.trim()).filter(x => /^\d{1,12}$/.test(x)).slice(0, 12);
    if (!ids.length) return Response.json({ error: 'athlete-season requires ids' }, { status: 400, headers: CORS_HEADERS });
    const out = {};
    await Promise.all(ids.map(async id => { out[id] = await athleteSeason(sport, league, id); }));
    const s = Object.values(out).some(x => x?.error) ? 0 : cacheSeconds(endpoint);
    return Response.json({ season: currentSeasonYear(sport), athletes: out }, { headers: { ...CORS_HEADERS, 'Cache-Control': `public, max-age=${s}, s-maxage=${s}` } });
  }
  if (endpoint === 'roster') {
    if (!/^\d{1,6}$/.test(team || '')) return Response.json({ error: 'roster requires a numeric team' }, { status: 400, headers: CORS_HEADERS });
    const up = await fetchEspn(`/apis/site/v2/sports/${sport}/${league}/teams/${team}/roster`);
    let players = []; try { if (up.ok) players = compactRoster(JSON.parse(up.text)); } catch {}
    return live(players.length ? { team, players } : null, endpoint);
  }
  if (endpoint === 'draft-ranks') {
    const data = await draftRanks(sport, league);
    return live(Object.keys(data.ranks).length ? data : null, endpoint);
  }
  if (endpoint === 'recent-games') {
    if (!/^\d{1,12}$/.test(athleteId || '')) return Response.json({ error: 'recent-games requires athleteId' }, { status: 400, headers: CORS_HEADERS });
    return live(await recentGames(sport, league, athleteId), endpoint);
  }
  if (endpoint === 'cfb-leaders') {
    const ids = await cfbLeaders();
    return live(ids.length ? { ids } : null, endpoint);
  }
  if (endpoint === 'cfb-players') {
    const pairs = (url.searchParams.get('ids') || '').split(',').filter(x => /^\d{1,12}:\d{1,6}$/.test(x)).slice(0, 12).map(x => x.split(':'));
    const players = pairs.length ? await cfbPlayers(pairs) : [];
    return live(players.length ? { players } : null, endpoint);
  }
  if (endpoint === 'player-search') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
    if (q.length < 2) return Response.json({ error: 'player-search requires q' }, { status: 400, headers: CORS_HEADERS });
    const results = await playerSearch(sport, league, q);
    return Response.json({ results }, { headers: { ...CORS_HEADERS, 'Cache-Control': results.length ? `public, max-age=${cacheSeconds(endpoint)}` : 'no-store' } });
  }
  if (endpoint === 'athletes' && !team) return Response.json({ error: 'athletes endpoint requires a team query param' }, { status: 400, headers: CORS_HEADERS });
  if (endpoint === 'summary' && !eventId) return Response.json({ error: 'summary endpoint requires an eventId query param' }, { status: 400, headers: CORS_HEADERS });
  if ((endpoint === 'athlete-stats' || endpoint === 'athlete-gamelog') && !athleteId) {
    return Response.json({ error: `${endpoint} endpoint requires an athleteId query param` }, { status: 400, headers: CORS_HEADERS });
  }

  try {
    const upstream = await fetchEspn(buildEspnPath(sport, league, endpoint, { team, page, limit, athleteId, eventId, dates }));
    const text = upstream.text;
    if (!upstream.ok) {
      return Response.json({ error: 'ESPN API request failed', detail: `ESPN API returned ${upstream.status}`, upstream: text.slice(0, 300) }, { status: upstream.status, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' } });
    }
    let data = JSON.parse(text);
    if (endpoint === 'allteams' && data.sports) {
      const teams = [];
      for (const sportData of data.sports) for (const leagueData of sportData.leagues || []) for (const teamData of leagueData.teams || []) {
        const info = teamData.team || teamData;
        teams.push({ id: info.id, name: info.displayName || info.name, abbreviation: info.abbreviation, shortName: info.shortDisplayName || info.shortName, logo: info.logos?.[0]?.href || null });
      }
      data = { league, count: teams.length, teams };
    }
    return new Response(JSON.stringify(data), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${cacheSeconds(endpoint)}` },
    });
  } catch (error) {
    return Response.json({ error: 'ESPN API request failed', detail: error.message }, { status: 502, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' } });
  }
}
