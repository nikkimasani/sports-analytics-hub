/* ============================================================
   STATVAULT LIVE DATA
   ESPN is the only source for teams, stats, injuries, rankings and trends.
   If ESPN can't be reached the app shows the last saved live data with its
   time, or nothing. It never falls back to built-in numbers.
   ============================================================ */
const SV_SPORT_MAP = { nba: {sport:'basketball',league:'nba'}, nfl: {sport:'football',league:'nfl'}, mlb: {sport:'baseball',league:'mlb'}, ncaa: {sport:'football',league:'college-football'} };
const LIVE_KEY = 'sv_live_v5_';
const LIVE_FRESH_MS = 15 * 60 * 1000;                 // refresh a sport when its data is older than this
const LIVE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;      // never show saved data older than a week
const LIVE_ID_BASE = { nba: 1e8, nfl: 2e8, mlb: 3e8, ncaa: 4e8 }; // stable ids for players without a built-in id
const LIVE_STATUS = {};
const LIVE_RUNS = {};
const RECENT_LOADING = {};
const NBA_FANTASY_POS = { 1: 'PG', 2: 'SG', 3: 'SF', 4: 'PF', 5: 'C' };
const NFL_SKILL = new Set(['QB', 'RB', 'WR', 'TE', 'K']);
const LIVE_IDENTITY = ['id', 'espnId', 'name', 'team', 'pos', 'draft', 'headshot', 'age', 'exp', 'injury', 'salary', 'adp', 'year'];

// Remove data saved by older versions, which mixed in 2024 numbers and wrong teams
try {
    Object.keys(localStorage).filter(k => k === 'statvault_rosters_v1' || k === 'sv_headshots_v1' || /^sv_live_v[34]_/.test(k) || /^sv_live_stats_v\d_/.test(k) || /^sv_api_v2_roster_/.test(k))
        .forEach(k => localStorage.removeItem(k));
} catch {}

function normName(n) {
    return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
}
function seasonLabel(sport, year) {
    if (!year) return '';
    return (sport === 'nba') ? `${year - 1}-${String(year).slice(-2)}` : String(year);
}
function currentSeasonYearClient(sport) {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth();
    if (sport === 'nba') return m >= 9 ? y + 1 : y;
    if (sport === 'nfl' || sport === 'ncaa') return m >= 7 ? y : y - 1;
    return m >= 2 ? y : y - 1;
}
async function liveGet(sport, endpoint, extra) {
    const m = SV_SPORT_MAP[sport];
    const res = await fetch(`/api/espn?sport=${m.sport}&league=${m.league}&endpoint=${endpoint}${extra || ''}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `ESPN request failed (${res.status})`);
    return data;
}
async function pool(items, size, fn) {
    const queue = [...items];
    await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
}

/* ---------- Saved copy (shown instantly, always labeled with its time) ---------- */
function saveLive(sport) {
    try {
        const players = (PLAYERS[sport] || []).filter(p => p.fantasyPts > 0 || p.adp || p.injury).map(p => { const { log, ...rest } = p; return rest; });
        localStorage.setItem(LIVE_KEY + sport, JSON.stringify({ ts: LIVE_STATUS[sport]?.at || Date.now(), players }));
    } catch {}
}
function restoreLive() {
    for (const sport of Object.keys(SV_SPORT_MAP)) {
        try {
            const saved = JSON.parse(localStorage.getItem(LIVE_KEY + sport) || 'null');
            if (!saved?.players?.length || Date.now() - saved.ts > LIVE_MAX_AGE_MS) continue;
            PLAYERS[sport] = saved.players;
            LIVE_STATUS[sport] = { state: 'saved', at: saved.ts };
        } catch {}
    }
}

/* ---------- Rosters: who plays where today ---------- */
function livePos(sport, espnPos, fantasyPos, knownPos) {
    if (sport === 'nba') {
        if (NBA_FANTASY_POS[fantasyPos]) return NBA_FANTASY_POS[fantasyPos];
        if (/^(PG|SG|SF|PF|C)$/.test(espnPos)) return espnPos;
        if (knownPos && (espnPos === 'G' ? /G$/ : espnPos === 'F' ? /F$/ : /^C$/).test(knownPos)) return knownPos;
        return espnPos;
    }
    if (sport === 'nfl' || sport === 'ncaa') return { PK: 'K', FB: 'RB' }[espnPos] || espnPos;
    return espnPos;
}
function sameRole(sport, a, b) {
    if (sport === 'nba' || !a || !b) return true;
    if (sport === 'mlb') return /^(SP|RP|P|CP)$/.test(a) === /^(SP|RP|P|CP)$/.test(b);
    const group = p => NFL_SKILL.has(p) ? p : 'D';
    return group(a) === group(b);
}

// Pure: turns ESPN roster entries into the app's player list. A player is on the
// list only because ESPN has him on a roster today, and only on that team.
function buildLivePlayers(sport, entries, ranks, positions, previous) {
    const prev = new Map((previous || []).map(p => [String(p.espnId), p]));
    const known = new Map();
    for (const [id, name, pos, draft] of PLAYER_IDENTITIES[sport] || []) {
        const key = normName(name);
        if (!known.has(key)) known.set(key, []);
        known.get(key).push({ id, pos, draft });
    }
    const seen = new Set(), out = [];
    for (const a of entries) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        const p = { ...(prev.get(a.id) || {}) };
        const espnPos = livePos(sport, a.pos);
        const matches = known.get(normName(a.name)) || [];
        const at = matches.findIndex(k => sameRole(sport, k.pos, espnPos));
        const who = at >= 0 ? matches.splice(at, 1)[0] : null; // each identity is used once
        p.id = who ? who.id : LIVE_ID_BASE[sport] + Number(a.id);
        p.espnId = a.id;
        p.name = a.name;
        p.team = a.team;
        p.pos = livePos(sport, a.pos, positions?.[a.id], who?.pos);
        p.draft = who?.draft || '';
        p.headshot = a.headshot || null;
        p.age = a.age ?? undefined;
        p.exp = a.exp ?? undefined;
        p.year = a.year || undefined;
        p.injury = a.injury || '';
        p.salary = a.salary ? `$${(a.salary / 1e6).toFixed(1)}M` : '';
        p.adp = ranks ? (ranks[a.id] || null) : (p.adp || null);
        p.fantasyPts = p.fantasyPts || 0;
        p.trend = p.trend || 'stable';
        out.push(p);
    }
    return out;
}

const CFB_GAMES = {}; // official games played, by ESPN id
async function fetchRosterEntries(sport) {
    if (sport === 'ncaa') { const { players } = await liveGet(sport, 'cfb-leaders', '&rev=2'); players.forEach(a => { CFB_GAMES[a.id] = a.gp; }); return players; }
    const teams = await fetchESPNTeams(sport);
    if (!teams.length) throw new Error('No teams returned');
    const entries = []; const missed = [];
    const load = async t => {
        try { (await liveGet(sport, 'roster', `&team=${t.id}`)).players.forEach(a => entries.push({ ...a, team: t.abbreviation || t.shortName })); }
        catch { missed.push(t); }
    };
    await pool(teams, 8, load);
    if (missed.length) await pool(missed.splice(0), 4, load); // one retry
    if (missed.length) throw new Error(`${missed.length} team rosters unavailable`);
    return entries;
}

/* ---------- Season stats ---------- */
function clearStats(p) { for (const k of Object.keys(p)) if (!LIVE_IDENTITY.includes(k)) delete p[k]; p.fantasyPts = 0; p.trend = 'stable'; }

async function loadSeasonStats(sport) {
    const statable = PLAYERS[sport].filter(p => p.espnId && (sport === 'nfl' || sport === 'ncaa' ? NFL_SKILL.has(p.pos) : true))
        .sort((a, b) => (a.adp || 9999) - (b.adp || 9999) || (b.fantasyPts || 0) - (a.fantasyPts || 0));
    const byId = new Map(statable.map(p => [p.espnId, p]));
    const size = sport === 'ncaa' ? 8 : 12, batches = []; for (let i = 0; i < statable.length; i += size) batches.push(statable.slice(i, i + size).map(p => p.espnId));
    let done = 0, failed = 0, missed = 0, drawn = false;
    const older = [];
    await pool(batches, 5, async ids => {
        try {
            const { athletes } = await liveGet(sport, 'athlete-season', `&rev=3&ids=${ids.join(',')}`);
            for (const id of ids) {
                const p = byId.get(id), entry = athletes?.[id];
                if (entry?.error) { missed++; continue; } // keep the last good numbers
                if (sport === 'ncaa' && entry?.stats && entry.current && CFB_GAMES[id]) entry.stats.gamesPlayed = entry.stats['general.gamesPlayed'] = CFB_GAMES[id];
                const mapped = entry?.stats ? mapLiveStats(sport, p, entry.stats) : null;
                const { recent, recentAvg, recentAt, trend, trendPct } = p;
                clearStats(p);
                if (!mapped) continue;
                if (!entry.current) { older.push([p, mapped, entry.season]); continue; }
                Object.assign(p, mapped, { liveSeason: entry.season, liveCurrent: true });
                if (recent) Object.assign(p, { recent, recentAvg, recentAt, trend, trendPct });
            }
        } catch { failed++; }
        done += ids.length;
        LIVE_STATUS[sport] = { ...LIVE_STATUS[sport], state: 'loading', done, total: statable.length };
        updateLiveStatsStatus();
        if (!drawn && done >= 120) { drawn = true; refreshLiveView(sport); } // top-ranked players are in
    });
    // Before opening day nobody has current stats: show last season, labeled as such. Once the season is on, never mix the two.
    if (!PLAYERS[sport].some(p => p.liveCurrent)) older.forEach(([p, mapped, season]) => Object.assign(p, mapped, { liveSeason: season, liveCurrent: false }));
    if (failed > batches.length / 4 || missed > statable.length / 4) throw new Error('Too many stat requests failed');
}

/* ---------- Real recent form ---------- */
// Pure: trend = last 5 games vs. the player's own season average
function formFromGames(data) {
    const fps = (data?.games || []).map(g => g.fp); // newest first
    if (!fps.length) return { recent: [], trend: 'stable', trendPct: 0 };
    const last5 = fps.slice(0, 5), recentAvg = last5.reduce((s, v) => s + v, 0) / last5.length;
    const pct = data.played >= 6 && data.avg > 0 ? (recentAvg - data.avg) / data.avg * 100 : 0;
    return { recent: [...fps].reverse(), recentAvg: +recentAvg.toFixed(1), trendPct: +pct.toFixed(1), trend: pct >= 10 ? 'up' : pct <= -10 ? 'down' : 'stable' };
}
function loadRecent(sport, p) {
    if (p.recentAt && Date.now() - p.recentAt < 60 * 60 * 1000 && (p.log || p.recent)) return Promise.resolve(p);
    return loadGameLog(sport, p);
}
function loadGameLog(sport, p) {
    if (!p.espnId) return Promise.resolve(p);
    const key = sport + p.espnId;
    if (!RECENT_LOADING[key]) {
        RECENT_LOADING[key] = liveGet(sport, 'recent-games', `&athleteId=${p.espnId}`)
            .then(d => { Object.assign(p, formFromGames(d), { log: d.games, recentAt: Date.now() }); return p; })
            .catch(() => { p.recentAt = Date.now(); return p; })
            .finally(() => { delete RECENT_LOADING[key]; });
    }
    return RECENT_LOADING[key];
}

// Players with enough games that a per-game average means something (one hot game can't top the league)
function qualifiedPlayers(sport) {
    const list = (PLAYERS[sport] || []).filter(p => p.fantasyPts > 0);
    const role = p => sport === 'mlb' && /^(SP|RP|P|CP)$/.test(p.pos) ? 'P' : 'X';
    const max = {}; list.forEach(p => { max[role(p)] = Math.max(max[role(p)] || 0, p.gp || 0); });
    return list.filter(p => (p.gp || 0) >= max[role(p)] * 0.3);
}
function trackedForForm(sport) {
    const favs = getFavorites();
    const top = [...qualifiedPlayers(sport)].sort((a, b) => b.fantasyPts - a.fantasyPts).slice(0, 40);
    return [...new Set([...top, ...(PLAYERS[sport] || []).filter(p => favs.includes(p.id))])];
}

/* ---------- Orchestration ---------- */
function refreshLiveView(sport, first) {
    // Redraw only screens that are safe to redraw; never reset a draft, form or simulation in progress
    const safe = ['dashboard', 'players', 'leaders', 'trends', 'fantasy-hub', 'waiver', 'watchlist', 'injury-dash', 'streak-tracker', 'depth-charts', 'my-team'];
    updateLiveStatsStatus();
    if (first || (sport === State.currentSport && safe.includes(State.currentView)) || State.currentView === 'watchlist') initView(State.currentView);
}

function ensureLive(sport, force) {
    if (LIVE_RUNS[sport]) return LIVE_RUNS[sport];
    const st = LIVE_STATUS[sport];
    if (!force && st?.state === 'live' && Date.now() - st.at < LIVE_FRESH_MS) return Promise.resolve();
    LIVE_RUNS[sport] = runLive(sport).finally(() => { delete LIVE_RUNS[sport]; });
    return LIVE_RUNS[sport];
}
async function runLive(sport) {
    const savedAt = LIVE_STATUS[sport]?.at;
    const before = {}; const favs = getFavorites();
    (PLAYERS[sport] || []).forEach(p => { if (favs.includes(p.id)) before[p.id] = { injury: p.injury || '', fantasyPts: p.fantasyPts || 0 }; });
    LIVE_STATUS[sport] = { state: 'loading', at: savedAt };
    updateLiveStatsStatus();
    try {
        const [entries, r] = await Promise.all([fetchRosterEntries(sport), sport === 'ncaa' ? null : liveGet(sport, 'draft-ranks').catch(() => null)]);
        const wasEmpty = !(PLAYERS[sport] || []).length;
        PLAYERS[sport] = buildLivePlayers(sport, entries, r?.ranks, r?.positions, PLAYERS[sport]);
        if (!wasEmpty) refreshLiveView(sport);
        await loadSeasonStats(sport);
        await fillMissingStats(sport).catch(e => console.warn('[StatVault] extra stats', e.message));
        LIVE_STATUS[sport] = { state: 'live', at: Date.now(), season: PLAYERS[sport].find(p => p.liveSeason)?.liveSeason };
        saveLive(sport);
        refreshLiveView(sport, wasEmpty && sport === State.currentSport);
        await pool(trackedForForm(sport), 6, p => loadRecent(sport, p));
        saveLive(sport);
        if (Object.keys(before).length) checkFavoriteAlerts(before, sport);
        refreshLiveView(sport);
    } catch (e) {
        console.warn('[StatVault] live update failed', sport, e.message);
        LIVE_STATUS[sport] = { state: 'error', at: savedAt };
        refreshLiveView(sport);
    }
}
async function loadFullRosters() { // "Refresh live data" button
    const btn = document.getElementById('btnLoadRosters');
    if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
    await ensureLive(State.currentSport, true);
    if (btn) { btn.disabled = false; btn.textContent = '↻ Refresh live data'; }
}
async function startLiveData() {
    await ensureLive(State.currentSport);
    for (const sport of Object.keys(SV_SPORT_MAP)) await ensureLive(sport);
}

function liveStatusText(sport) {
    const st = LIVE_STATUS[sport]; if (!st) return '';
    const when = st.at ? new Date(st.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    const season = seasonLabel(sport, st.season || (PLAYERS[sport] || []).find(p => p.liveSeason)?.liveSeason);
    if (st.state === 'live') return `<span style="color:var(--success);">●</span> Live from ESPN · ${season} season · updated ${when}`;
    if (st.state === 'loading') return `Updating from ESPN…${st.total ? ` ${st.done}/${st.total} players` : ''}${when ? ` (showing data from ${when})` : ''}`;
    if (st.state === 'error') return `<span style="color:var(--danger);">●</span> Couldn’t reach ESPN.${when ? ` Showing data from ${when}.` : ' Nothing to show yet.'}`;
    return `Showing data from ${when}`;
}
function updateLiveStatsStatus() {
    for (const id of ['rosterStatus', 'dashLiveStatus']) { const el = document.getElementById(id); if (el) el.innerHTML = liveStatusText(State.currentSport); }
}
