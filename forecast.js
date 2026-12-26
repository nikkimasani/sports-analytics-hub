/* ============================================================
   STATVAULT FORECASTS
   Projections, odds, simulators, props and DFS.
   Inputs are published or official: ESPN power index, ESPN fantasy projections,
   the league schedule, real standings, real game logs and DraftKings salaries.
   When a source has nothing for a sport, the screen says so.
   ============================================================ */
const FC_CACHE = {};
function fcOnce(key, load, ttl = 15 * 60 * 1000) {
    const c = FC_CACHE[key];
    if (c && Date.now() - c.at < ttl) return c.p;
    const p = load();
    FC_CACHE[key] = { at: Date.now(), p };
    p.catch(() => { delete FC_CACHE[key]; });
    return p;
}
const getPowerIndex = sport => fcOnce('pi' + sport, () => liveGet(sport, 'power-index'));
const getRemainingGames = sport => fcOnce('rg' + sport, async () => (await liveGet(sport, 'pro-schedule')).games);
const getStandingsRaw = sport => fcOnce('st' + sport, () => liveGet(sport, 'standings'), 5 * 60 * 1000);

function fcEmpty(title, sub) { return `<div class="empty-state"><div class="title">${svEsc(title)}</div><div class="subtitle">${svEsc(sub || '')}</div></div>`; }
function fcFail(what) { return fcEmpty(`Couldn’t load ${what}`, 'ESPN didn’t answer. Try again in a minute.'); }
const fcPct = v => v == null ? '—' : v >= 99.95 ? '100%' : v > 0 && v < 0.1 ? '<0.1%' : `${v.toFixed(1)}%`;
const fcLogo = (t, s = 22) => t.logo ? `<img src="${svEsc(t.logo)}" alt="" width="${s}" height="${s}" loading="lazy" onerror="this.style.visibility='hidden'" style="object-fit:contain;flex-shrink:0;">` : '';
const fcBar = v => `<div class="fc-bar"><i style="width:${Math.max(0, Math.min(100, v || 0))}%"></i></div>`;
const fcTable = (head, rows) => `<div class="fc-scroll"><table class="data-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;

/* ---------- Standings: the official record, for every league ---------- */
function parseStandings(json) {
    const out = [];
    const walk = (node, path) => {
        const names = path.concat(node.abbreviation || node.name || '');
        for (const e of node.standings?.entries || []) {
            const s = {}, d = {};
            (e.stats || []).forEach(x => { s[x.name] = Number(x.value); d[x.name] = x.displayValue; });
            const w = s.wins || 0, l = s.losses || 0, t = s.ties || 0, gp = w + l + t;
            const pf = s.pointsFor || 0, pa = s.pointsAgainst || 0;
            out.push({ id: String(e.team?.id), ab: e.team?.abbreviation, name: e.team?.displayName, short: e.team?.shortDisplayName || e.team?.name, logo: e.team?.logos?.[0]?.href || '',
                conf: names[1] || '', div: names[names.length - 1], divName: node.name, w, l, t, gp, pct: gp ? (w + t / 2) / gp : 0, streak: d.streak || '', last10: d['Last Ten Games'] || '',
                diff: gp ? (s.avgPointsFor && s.avgPointsAgainst ? s.avgPointsFor - s.avgPointsAgainst : (pf - pa) / gp) : 0, seed: s.playoffSeed || null });
        }
        (node.children || []).forEach(c => walk(c, names));
    };
    walk(json, []);
    return [...new Map(out.map(t => [t.id, t])).values()];
}
const getStandings = async sport => parseStandings(await getStandingsRaw(sport));

/* ---------- Team strength ---------- */
// Expected margin vs an average team. NBA/NFL/college: ESPN's index. MLB: run difference, pulled halfway to average.
const FC_MODEL = {
    nba: { hfa: 2.2, sd: 12.2, drift: 2.0, unit: 'points', index: 'BPI' },
    nfl: { hfa: 1.7, sd: 12.8, drift: 2.2, unit: 'points', index: 'FPI' },
    ncaa: { hfa: 2.5, sd: 15.5, drift: 0, unit: 'points', index: 'FPI' },
    mlb: { hfa: 0.18, sd: 4.3, drift: 0.2, unit: 'runs', index: 'run difference' },
};
async function getRatings(sport) {
    if (sport === 'mlb') return (await getStandings('mlb')).map(t => ({ ...t, rating: t.diff * 0.5, games: t.gp }));
    const { teams } = await getPowerIndex(sport);
    if (sport === 'ncaa') return teams;
    const live = await getStandings(sport).catch(() => []); // records update faster than the index does
    return teams.map(t => { const s = live.find(x => x.id === t.id); return s ? { ...t, w: s.w, l: s.l, t: s.t, streak: s.streak, diff: s.diff } : t; });
}
function normCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const p = 0.3989422804 * Math.exp(-z * z / 2) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
}
const winChance = (sport, home, away, neutral) => normCdf((home - away + (neutral ? 0 : FC_MODEL[sport].hfa)) / FC_MODEL[sport].sd);

/* ---------- Season simulator: the real remaining schedule, one game at a time ---------- */
// Pure and testable. teams: [{id, conf, div, w, l, t, rating}], games: [[homeId, awayId]]
function simulateSeason(sport, teams, games, sims, rand = Math.random) {
    const m = FC_MODEL[sport], n = teams.length, ix = new Map(teams.map((t, i) => [t.id, i]));
    const list = games.map(g => [ix.get(g[0]), ix.get(g[1])]).filter(g => g[0] !== undefined && g[1] !== undefined);
    const base = teams.map(t => t.w + (t.t || 0) / 2), confs = [...new Set(teams.map(t => t.conf))];
    const byConf = confs.map(c => teams.map((t, i) => i).filter(i => teams[i].conf === c));
    const res = teams.map(() => ({ wins: 0, playoffs: 0, division: 0, title: 0 }));
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const r = new Float64Array(n), wins = new Float64Array(n), key = new Float64Array(n);
    const beats = (a, b, neutral) => rand() < winChance(sport, r[a], r[b], neutral); // a is home
    const homePattern = { 3: [1, 1, 1], 5: [1, 1, 0, 0, 1], 7: [1, 1, 0, 0, 1, 0, 1] };
    const series = (hi, lo, best) => {
        if (best === 1) return beats(hi, lo) ? hi : lo;
        let a = 0, b = 0; const need = (best + 1) / 2;
        for (const home of homePattern[best]) { if (home ? beats(hi, lo) : !beats(lo, hi)) a++; else b++; if (a === need) return hi; if (b === need) return lo; }
    };
    for (let s = 0; s < sims; s++) {
        for (let i = 0; i < n; i++) { r[i] = teams[i].rating + gauss() * m.drift; wins[i] = base[i]; }
        for (const [h, a] of list) wins[beats(h, a) ? h : a]++;
        for (let i = 0; i < n; i++) { res[i].wins += wins[i]; key[i] = wins[i] + rand() * 0.01; } // ties broken at random
        const champs = byConf.map(members => {
            const order = [...members].sort((x, y) => key[y] - key[x]);
            const divWinners = []; const seen = new Set();
            for (const i of order) if (!seen.has(teams[i].div)) { seen.add(teams[i].div); divWinners.push(i); res[i].division++; }
            if (sport === 'nba') {
                const seeds = order.slice(0, 6), [s7, s8, s9, s10] = order.slice(6, 10);
                const win7 = beats(s7, s8) ? s7 : s8, lose7 = win7 === s7 ? s8 : s7, win9 = beats(s9, s10) ? s9 : s10;
                seeds.push(win7, beats(lose7, win9) ? lose7 : win9);
                seeds.forEach(i => res[i].playoffs++);
                const p = (x, y) => seeds.indexOf(x) < seeds.indexOf(y) ? series(x, y, 7) : series(y, x, 7);
                return p(p(p(seeds[0], seeds[7]), p(seeds[3], seeds[4])), p(p(seeds[1], seeds[6]), p(seeds[2], seeds[5])));
            }
            const wild = order.filter(i => !divWinners.includes(i)).slice(0, 3), seeds = [...divWinners, ...wild];
            seeds.forEach(i => res[i].playoffs++);
            const p = (x, y, best) => seeds.indexOf(x) < seeds.indexOf(y) ? series(x, y, best) : series(y, x, best);
            if (sport === 'nfl') {
                let left = [seeds[0], p(seeds[1], seeds[6], 1), p(seeds[2], seeds[5], 1), p(seeds[3], seeds[4], 1)].sort((x, y) => seeds.indexOf(x) - seeds.indexOf(y));
                return p(p(left[0], left[3], 1), p(left[1], left[2], 1), 1);
            }
            return p(p(seeds[0], p(seeds[3], seeds[4], 3), 5), p(seeds[1], p(seeds[2], seeds[5], 3), 5), 7); // MLB
        });
        if (champs.length === 2) {
            const [a, b] = champs;
            const w = sport === 'nfl' ? (beats(a, b, true) ? a : b) : key[a] >= key[b] ? series(a, b, 7) : series(b, a, 7);
            res[w].title++;
        }
    }
    const total = teams.map(t => t.w + t.l + (t.t || 0)); list.forEach(([h, a]) => { total[h]++; total[a]++; });
    return teams.map((t, i) => ({ ...t, projW: res[i].wins / sims, projL: total[i] - res[i].wins / sims, playoffs: res[i].playoffs / sims * 100, division: res[i].division / sims * 100, title: res[i].title / sims * 100 }));
}

async function renderSeasonSim() {
    const sport = document.getElementById('simSport').value, el = document.getElementById('simDisplay');
    el.innerHTML = fcEmpty('Loading the schedule…');
    try {
        const [teams, games] = await Promise.all([getRatings(sport), getRemainingGames(sport)]);
        if (!games.length) { el.innerHTML = await seasonOverHtml(sport); return; }
        el.innerHTML = `<div class="card"><div class="card-title">Ready to play it out</div><p class="fc-note">${teams.length} teams, ${games.length.toLocaleString()} regular-season games left. Real records are locked in. Each remaining game is played using ${sport === 'mlb' ? 'each team’s run difference' : `ESPN’s ${FC_MODEL[sport].index} rating`} and home advantage.</p></div>`;
    } catch { el.innerHTML = fcFail('the schedule'); }
}
async function seasonOverHtml(sport) {
    const teams = (await getStandings(sport)).sort((a, b) => b.pct - a.pct);
    return `<div class="card"><div class="card-title">The ${sport.toUpperCase()} regular season is over</div><p class="fc-note">There are no games left to simulate. This comes back when the next schedule starts. Final records:</p>
        ${fcTable(['#', 'Team', 'W', 'L', 'Pct'], teams.slice(0, 30).map((t, i) => `<tr><td class="rank">${i + 1}</td><td><span class="fc-team">${fcLogo(t)}${svEsc(t.name)}</span></td><td>${t.w}</td><td>${t.l}</td><td>${t.pct.toFixed(3).replace(/^0/, '')}</td></tr>`))}</div>`;
}
async function runSeasonSim() {
    const sport = document.getElementById('simSport').value, sims = parseInt(document.getElementById('simCount').value), el = document.getElementById('simDisplay');
    el.innerHTML = fcEmpty(`Playing ${sims.toLocaleString()} seasons…`);
    try {
        const [teams, games] = await Promise.all([getRatings(sport), getRemainingGames(sport)]);
        if (!games.length) { el.innerHTML = await seasonOverHtml(sport); return; }
        await new Promise(r => setTimeout(r, 30));
        const espn = new Map(teams.map(t => [t.id, t]));
        const out = simulateSeason(sport, teams, games, sims).sort((a, b) => b.title - a.title || b.playoffs - a.playoffs);
        const showEspn = sport !== 'mlb';
        el.innerHTML = `<div class="card"><div class="card-title">${sims.toLocaleString()} seasons played out</div>
            ${fcTable(['Team', 'Title', ...(showEspn ? ['ESPN title'] : []), 'Playoffs', 'Now', 'Avg finish', 'Division'], out.map(t => `<tr><td><span class="fc-team">${fcLogo(t)}${svEsc(t.short || t.ab)}</span></td><td class="fc-strong">${fcPct(t.title)}</td>${showEspn ? `<td class="fc-dim">${fcPct(espn.get(t.id)?.title)}</td>` : ''}<td>${fcPct(t.playoffs)}${fcBar(t.playoffs)}</td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td><td>${t.projW.toFixed(1)}-${t.projL.toFixed(1)}</td><td>${fcPct(t.division)}</td></tr>`))}
            <p class="fc-note">${games.length.toLocaleString()} real remaining games, ${sport === 'mlb' ? 'run difference' : `ESPN ${FC_MODEL[sport].index}`} ratings, home advantage, then the real playoff format. Tied teams are split at random instead of by league tiebreakers.${showEspn ? ' ESPN’s own title odds are alongside for comparison.' : ''}</p></div>`;
    } catch (e) { console.warn(e); el.innerHTML = fcFail('the schedule'); }
}

/* ---------- Playoff odds: published by ESPN ---------- */
async function renderPlayoffOddsView() {
    const sport = State.currentSport, el = document.getElementById('playoffOddsContainer');
    el.innerHTML = fcEmpty('Loading odds from ESPN…');
    try {
        if (sport === 'mlb') {
            const games = await getRemainingGames('mlb').catch(() => []);
            if (!games.length) { el.innerHTML = await seasonOverHtml('mlb'); return; }
            const out = simulateSeason('mlb', await getRatings('mlb'), games, 4000).sort((a, b) => b.playoffs - a.playoffs || b.title - a.title);
            el.innerHTML = `<div class="card">${oddsTable(out)}<p class="fc-note">ESPN doesn’t publish MLB odds, so these come from playing out the ${games.length.toLocaleString()} real remaining games 4,000 times.</p></div>`;
            return;
        }
        const pi = await getPowerIndex(sport);
        const teams = (await getRatings(sport)).filter(t => t.playoffs != null).sort((a, b) => b.playoffs - a.playoffs || b.title - a.title);
        const shown = sport === 'ncaa' ? teams.filter(t => t.playoffs > 0 || t.title > 0) : teams;
        if (sport !== State.currentSport || State.currentView !== 'playoff-odds') return;
        el.innerHTML = `<div class="card">${oddsTable(shown, sport === 'ncaa')}<p class="fc-note">Published by ESPN (${FC_MODEL[sport].index})${pi.updated ? `, updated ${svDate(pi.updated)}` : ''}.${sport === 'ncaa' ? ' College teams with no path left are hidden.' : ''}</p></div>`;
    } catch (e) { console.warn(e); el.innerHTML = fcFail('playoff odds'); }
}
function oddsTable(teams, college) {
    return fcTable(['#', 'Team', 'Playoffs', 'Title', 'Record', 'Projected', college ? 'Conference' : 'Division'], teams.map((t, i) => `<tr><td class="rank">${i + 1}</td><td><span class="fc-team">${fcLogo(t)}${svEsc(t.short || t.name)}</span></td><td class="fc-strong">${fcPct(t.playoffs)}${fcBar(t.playoffs)}</td><td class="fc-strong">${fcPct(t.title)}</td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td><td>${t.projW != null ? `${t.projW.toFixed(1)}-${t.projL.toFixed(1)}` : '—'}</td><td>${fcPct(college ? t.conference : t.division)}</td></tr>`));
}
const svDate = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/* ---------- Power rankings ---------- */
async function renderPowerRankings() {
    const sport = document.getElementById('prSport').value, el = document.getElementById('prDisplay');
    el.innerHTML = fcEmpty('Loading ratings…');
    try {
        const teams = (await getRatings(sport)).filter(t => t.rating != null).sort((a, b) => b.rating - a.rating);
        const top = teams[0].rating, low = teams[teams.length - 1].rating, m = FC_MODEL[sport];
        el.innerHTML = `<div class="card"><div class="card-title">${sport.toUpperCase()} power rankings</div>${fcTable(['#', 'Team', 'Record', 'Rating', '', 'Streak'], teams.map((t, i) => `<tr><td class="rank">${i + 1}</td><td><span class="fc-team">${fcLogo(t)}${svEsc(t.short || t.name)}</span></td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td><td class="fc-strong">${t.rating > 0 ? '+' : ''}${t.rating.toFixed(1)}</td><td style="min-width:90px">${fcBar((t.rating - low) / (top - low || 1) * 100)}</td><td>${svEsc(t.streak || '—')}</td></tr>`))}
            <p class="fc-note">${sport === 'mlb' ? 'Rating is half of each team’s run difference per game: how many runs better than an average team they look.' : `Rating is ESPN’s ${m.index}: how many points better than an average team, on a neutral ${sport === 'nba' ? 'court' : 'field'}.`}</p></div>`;
    } catch (e) { console.warn(e); el.innerHTML = fcFail('power rankings'); }
}

/* ---------- Matchup win chance ---------- */
async function initWinProb() {
    const sport = document.getElementById('wpSport').value, h = document.getElementById('wpHome'), a = document.getElementById('wpAway');
    h.innerHTML = a.innerHTML = '<option>Loading…</option>';
    try {
        const teams = (await getRatings(sport)).filter(t => t.rating != null).sort((x, y) => (x.name || '').localeCompare(y.name || ''));
        const opts = sel => teams.map((t, i) => `<option value="${svEsc(t.id)}" ${i === sel ? 'selected' : ''}>${svEsc(t.name)}</option>`).join('');
        h.innerHTML = opts(0); a.innerHTML = opts(1);
    } catch { document.getElementById('wpDisplay').innerHTML = fcFail('teams'); }
}
async function renderWinProb() {
    const sport = document.getElementById('wpSport').value, el = document.getElementById('wpDisplay'), m = FC_MODEL[sport];
    const hid = document.getElementById('wpHome').value, aid = document.getElementById('wpAway').value;
    if (hid === aid) { el.innerHTML = fcEmpty('Pick two different teams'); return; }
    try {
        const teams = await getRatings(sport), home = teams.find(t => t.id === hid), away = teams.find(t => t.id === aid);
        if (!home || !away) return;
        const p = winChance(sport, home.rating, away.rating) * 100, margin = home.rating - away.rating + m.hfa, fav = margin >= 0 ? home : away;
        const side = (t, v, where) => `<div class="card fc-side">${fcLogo(t, 56)}<div class="fc-big">${v.toFixed(0)}%</div><div class="fc-strong">${svEsc(t.name)}</div><div class="fc-dim">${where} · ${t.w}-${t.l} · rating ${t.rating > 0 ? '+' : ''}${t.rating.toFixed(1)}</div></div>`;
        el.innerHTML = `<div class="fc-two">${side(home, p, 'Home')}${side(away, 100 - p, 'Away')}</div>
            <div class="card" style="margin-top:16px;"><div class="card-title">${svEsc(fav.short || fav.name)} by ${Math.abs(margin).toFixed(1)} ${m.unit}</div><p class="fc-note">${sport === 'mlb' ? 'Based on each team’s run difference this season' : `Based on ESPN’s ${m.index} ratings`}, plus ${m.hfa} ${m.unit} for playing at home. Injuries and starting pitchers aren’t added separately.</p></div>`;
    } catch { el.innerHTML = fcFail('team ratings'); }
}

/* ---------- Projections: ESPN's published player projections ---------- */
async function getFantasyProj(sport) {
    return fcOnce('fp' + sport, async () => {
        const first = await liveGet(sport, 'fantasy-proj'), pages = sport === 'nba' ? 8 : 3, rest = [];
        await pool(Array.from({ length: pages - 1 }, (_, i) => (i + 1) * first.size), 4, async offset => { try { rest.push(...(await liveGet(sport, 'fantasy-proj', `&offset=${offset}`)).players); } catch { } });
        return { ...first, players: [...first.players, ...rest] };
    }, 60 * 60 * 1000);
}
// Pure: one row per player ESPN has projected
function buildProjections(sport, players, fp, gamesLeft, playsThisWeek) {
    const byId = new Map(players.map(p => [String(p.espnId), p])), out = [];
    for (const f of fp.players) {
        const p = byId.get(f.id), s = f.proj;
        if (!p || !s) continue;
        const left = gamesLeft.get(f.team) || 0;
        if (sport === 'nba') {
            const gp = s[42]; if (!gp) continue;
            const a = k => (s[k] || 0) / gp;
            const v = { pts: a(0), reb: a(6), ast: a(3), stl: a(2), blk: a(1), tpm: a(17), fg: (s[19] || 0) * 100, ft: (s[20] || 0) * 100 };
            const per = v.pts + 1.2 * v.reb + 1.5 * v.ast + 3 * v.stl + 3 * v.blk - a(11);
            out.push({ p, per, left, total: per * left, now: p.liveCurrent ? p.fantasyPts : 0, v });
        } else {
            const played = !playsThisWeek?.has(f.team), done = played ? f.week || 0 : 0; // ESPN's total keeps this week's game in it even after it's been played
            const total = (f.projPts || 0) - done; if (!left || total <= 0.5) continue;
            out.push({ p, per: total / left, left, total, week: played ? null : f.week, scale: f.projPts ? total / f.projPts : 1, now: p.liveCurrent ? p.fantasyPts : 0,
                v: { passYds: s[3] || 0, passTd: s[4] || 0, rushYds: s[24] || 0, rushTd: s[25] || 0, rec: s[53] || 0, recYds: s[42] || 0, recTd: s[43] || 0 } });
            const row = out[out.length - 1]; for (const k in row.v) row.v[k] *= row.scale;
        }
    }
    return out;
}
const nextTuesday = () => { const d = new Date(); d.setDate(d.getDate() + ((9 - d.getDay()) % 7 || 7)); d.setHours(6, 0, 0, 0); return d.getTime(); }; // the NFL week turns over on Tuesday
async function loadProjections(sport) {
    const [fp, games] = await Promise.all([getFantasyProj(sport), getRemainingGames(sport)]);
    const left = new Map(), soon = new Set(), end = nextTuesday();
    games.forEach(g => g.slice(0, 2).forEach(id => { left.set(id, (left.get(id) || 0) + 1); if (g[2] < end) soon.add(id); }));
    return { week: fp.week, rows: buildProjections(sport, PLAYERS[sport] || [], fp, left, soon) };
}
async function renderProjections() {
    const sport = State.currentSport, el = document.getElementById('projectionsContainer'), pos = document.getElementById('projPos'), sort = document.getElementById('projSort').value;
    const list = { nba: ['PG', 'SG', 'SF', 'PF', 'C'], nfl: ['QB', 'RB', 'WR', 'TE', 'K'] }[sport] || [];
    if (pos.dataset.sport !== sport) { pos.dataset.sport = sport; pos.innerHTML = '<option value="all">All Positions</option>' + list.map(p => `<option>${p}</option>`).join(''); }
    if (sport === 'mlb') { el.innerHTML = fcEmpty('No MLB projections right now', `ESPN publishes them before the season starts. The numbers on Player Stats are the real ${currentSeasonYearClient('mlb')} season.`); return; }
    if (sport === 'ncaa') { el.innerHTML = fcEmpty('No college projections', 'ESPN doesn’t publish player projections for college football. Playoff Odds has its team forecasts.'); return; }
    el.innerHTML = fcEmpty('Loading ESPN projections…');
    try {
        const { rows, week } = await loadProjections(sport);
        if (State.currentSport !== sport) return;
        if (!rows.length) { el.innerHTML = (PLAYERS[sport] || []).length ? fcEmpty('No projections published', 'ESPN has none for the games that are left.') : liveEmptyHtml(sport); return; }
        const by = { projected: r => r.total, pergame: r => r.per, week: r => r.week ?? -1, beating: r => r.now ? r.now - r.per : -99, behind: r => r.now ? r.per - r.now : -99 }[sort] || (r => r.total);
        const shown = rows.filter(r => (pos.value === 'all' || r.p.pos === pos.value) && (!/beating|behind/.test(sort) || (r.now && (r.p.gp || 0) >= (sport === 'nba' ? 10 : 4) && r.per >= (sport === 'nba' ? 18 : 7)))).sort((a, b) => by(b) - by(a)).slice(0, 60);
        const n1 = v => v.toFixed(1), n0 = v => Math.round(v).toLocaleString();
        const cols = sport === 'nba'
            ? [['PTS', r => n1(r.v.pts)], ['REB', r => n1(r.v.reb)], ['AST', r => n1(r.v.ast)], ['STL', r => n1(r.v.stl)], ['BLK', r => n1(r.v.blk)], ['3PM', r => n1(r.v.tpm)], ['FG%', r => n1(r.v.fg)], ['FT%', r => n1(r.v.ft)]]
            : [['Pass yds', r => n0(r.v.passYds)], ['Pass TD', r => n1(r.v.passTd)], ['Rush yds', r => n0(r.v.rushYds)], ['Rec', r => n1(r.v.rec)], ['Rec yds', r => n0(r.v.recYds)], ['Rush+rec TD', r => n1(r.v.rushTd + r.v.recTd)]];
        el.innerHTML = `<div class="card"><div class="card-title">${sport === 'nba' ? 'ESPN projections, per game' : `ESPN projections, rest of season (from week ${week || '—'})`}</div>
            ${fcTable(['#', 'Player', 'Pos', ...(sport === 'nfl' ? [`Week ${week || ''}`] : []), 'Proj/game', 'So far', '+/−', 'Games left', 'Rest of season', ...cols.map(c => c[0])], shown.map((r, i) => {
                const d = r.now ? r.now - r.per : null;
                return `<tr onclick="showPlayerProfile(${r.p.id})" style="cursor:pointer"><td class="rank">${i + 1}</td><td><span class="fc-team">${playerAvatarHtml(r.p, 26)}<span>${svEsc(r.p.name)} <small class="fc-dim">${svEsc(r.p.team)}${r.p.injury ? ` · <span style="color:var(--danger)">${svEsc(r.p.injury)}</span>` : ''}</small></span></span></td><td>${svEsc(r.p.pos)}</td>${sport === 'nfl' ? `<td class="fc-strong">${r.week ? n1(r.week) : '—'}</td>` : ''}<td class="fc-strong">${n1(r.per)}</td><td>${r.now ? n1(r.now) : '—'}</td><td style="color:${d == null ? 'inherit' : d >= 0 ? 'var(--success)' : 'var(--danger)'}">${d == null ? '—' : (d >= 0 ? '+' : '−') + n1(Math.abs(d))}</td><td>${r.left}</td><td class="fc-strong">${n0(r.total)}</td>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`;
            }))}
            <p class="fc-note">${sport === 'nba' ? 'Fantasy points per game from ESPN’s season projection. “Rest of season” multiplies that by the games left on his team’s real schedule, so it assumes he plays all of them.' : 'PPR fantasy points from ESPN’s remaining weekly projections. ESPN already lowers these for players expected to miss games.'} “So far” is his real average this season.</p></div>`;
    } catch (e) { console.warn(e); el.innerHTML = fcFail('projections'); }
}

/* ---------- Player props: his real games against the line ---------- */
const pairMade = v => parseFloat(String(v ?? '').split('-')[0]) || 0;
const logNum = v => parseFloat(String(v ?? '').replace(/,/g, '')) || 0;
const PROP_TYPES = {
    nba: { Points: g => logNum(g.points), Rebounds: g => logNum(g.totalRebounds), Assists: g => logNum(g.assists), Steals: g => logNum(g.steals), Blocks: g => logNum(g.blocks), '3-Pointers': g => pairMade(g['threePointFieldGoalsMade-threePointFieldGoalsAttempted']), 'Pts+Reb+Ast': g => logNum(g.points) + logNum(g.totalRebounds) + logNum(g.assists) },
    nfl: { 'Pass Yards': g => logNum(g.passingYards), 'Pass TDs': g => logNum(g.passingTouchdowns), 'Rush Yards': g => logNum(g.rushingYards), Receptions: g => logNum(g.receptions), 'Rec Yards': g => logNum(g.receivingYards) },
    mlb: { Hits: g => logNum(g.hits), 'Home Runs': g => logNum(g.homeRuns), RBIs: g => logNum(g.RBIs), Runs: g => logNum(g.runs), 'Strikeouts (P)': g => logNum(g.strikeouts) },
};
const getGameLog = (sport, espnId, season) => fcOnce(`gl${sport}${espnId}${season || ''}`, () => liveGet(sport, 'recent-games', `&all=1&athleteId=${espnId}${season ? `&season=${season}` : ''}`), 10 * 60 * 1000);
function updatePropPlayers() {
    const sport = document.getElementById('propSport').value;
    const players = (PLAYERS[sport] || []).filter(p => p.fantasyPts > 0 && p.espnId).sort((a, b) => a.name.localeCompare(b.name));
    document.getElementById('propPlayer').innerHTML = players.map(p => `<option value="${p.id}">${svEsc(p.name)} (${svEsc(p.team)})</option>`).join('');
    document.getElementById('propType').innerHTML = Object.keys(PROP_TYPES[sport]).map(t => `<option>${t}</option>`).join('');
}
// Chance of going over next game, from his own season: average, spread and (for small counts) whole numbers
function chanceOver(vals, line) {
    const n = vals.length, mean = vals.reduce((s, v) => s + v, 0) / n, sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, n - 1));
    if (mean < 6) { let term = Math.exp(-mean), cum = 0; for (let k = 0; k <= Math.floor(line); k++) { cum += term; term *= mean / (k + 1); } return 1 - cum; }
    return sd ? 1 - normCdf(((Number.isInteger(line) ? line + 0.5 : line) - mean) / sd) : (mean > line ? 1 : 0);
}
async function analyzeProp() {
    const sport = document.getElementById('propSport').value, type = document.getElementById('propType').value, line = parseFloat(document.getElementById('propLine').value);
    const player = (PLAYERS[sport] || []).find(p => p.id == document.getElementById('propPlayer').value), el = document.getElementById('propDisplay');
    if (!player) return;
    el.innerHTML = fcEmpty(`Loading ${player.name}’s games…`);
    let log; try { log = await getGameLog(sport, player.espnId); } catch { el.innerHTML = fcFail('his game log'); return; }
    const games = log.games.map(g => ({ ...g, v: PROP_TYPES[sport][type](g.stats) }));
    if (!games.length) { el.innerHTML = fcEmpty('No games this season', `${player.name} hasn’t played yet.`); return; }
    const vals = games.map(g => g.v), avg = a => a.reduce((s, v) => s + v, 0) / a.length, season = avg(vals);
    if (Number.isNaN(line)) { el.innerHTML = `<div class="card"><p>${svEsc(player.name)} averages <strong>${season.toFixed(1)}</strong> ${svEsc(type.toLowerCase())} in ${games.length} games. Enter a line to check it.</p></div>`; return; }
    const over = a => a.filter(v => v > line).length, p = chanceOver(vals, line) * 100, l5 = vals.slice(0, 5), l10 = vals.slice(0, 10);
    const tile = (l, v, c) => `<div class="fc-tile"><span>${l}</span><b style="${c ? `color:${c}` : ''}">${v}</b></div>`;
    const recent = games.slice(0, 20).reverse(), top = Math.max(line * 1.15, ...recent.map(g => g.v), 1);
    el.innerHTML = `<div class="fc-tiles">${tile('Season avg', season.toFixed(1))}${tile('Last 5 avg', avg(l5).toFixed(1))}${tile('Over this season', `${over(vals)} of ${vals.length}`)}${tile('Over last 10', `${over(l10)} of ${l10.length}`)}${tile('Est. chance over', `${p.toFixed(0)}%`, p >= 55 ? 'var(--success)' : p <= 45 ? 'var(--danger)' : '')}</div>
        <div class="card"><div class="card-title">${svEsc(player.name)}: last ${recent.length} games vs ${line} ${svEsc(type.toLowerCase())}</div>
            <div class="fc-chart"><em style="bottom:${line / top * 100}%"><span>${line}</span></em>${recent.map(g => `<i class="${g.v > line ? 'over' : ''}" style="height:${Math.max(2, g.v / top * 100)}%" title="${svEsc(svDate(g.date))} ${svEsc(g.at)} ${svEsc(g.opp)}: ${g.v}"><b>${g.v}</b></i>`).join('')}</div>
            <p class="fc-note">Oldest to newest, real games only. The estimate uses his season average and how much he varies game to game. It doesn’t know the opponent, minutes limits or injuries.</p></div>`;
}

/* ---------- DFS: real DraftKings slates and salaries ---------- */
async function renderDFSView() {
    const sport = State.currentSport, sel = document.getElementById('dfsSlate'), el = document.getElementById('dfsContainer');
    sel.innerHTML = '<option>Loading…</option>'; el.innerHTML = fcEmpty('Loading DraftKings slates…');
    try {
        const { slates } = await fcOnce('ds' + sport, () => liveGet(sport, 'dfs-slates'), 5 * 60 * 1000);
        if (State.currentSport !== sport) return;
        if (!slates.length) { sel.innerHTML = '<option value="">None open</option>'; el.innerHTML = fcEmpty(`No open ${sport.toUpperCase()} slates`, 'DraftKings has no Classic contests posted for this sport right now.'); return; }
        sel.innerHTML = slates.map(s => `<option value="${Number(s.id)}">${new Date(s.start).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${s.name ? ` · ${svEsc(s.name)}` : ''} · ${Number(s.games)} games</option>`).join('');
        el.innerHTML = fcEmpty('Pick a slate, then tap Build lineup', 'Salaries come straight from DraftKings.');
    } catch { sel.innerHTML = '<option value="">Unavailable</option>'; el.innerHTML = dkBlockedHtml(); }
}
function dkBlockedHtml() {
    const other = location.hostname.endsWith('pages.dev');
    return `<div class="empty-state"><div class="title">Couldn’t get DraftKings salaries</div><div class="subtitle">${other ? 'DraftKings doesn’t share salaries with this copy of StatVault. They work on <a href="https://sports-analytics-hub-eight.vercel.app" style="color:var(--accent)">the main copy</a>.' : 'DraftKings didn’t answer. Try again in a minute.'}</div></div>`;
}
// Pure: the best lineup under the cap. Exact, by dynamic programming over (slots filled, salary).
function bestLineup(players, slots, cap) {
    const step = 100, C = Math.floor(cap / step), full = (1 << slots.length) - 1;
    const slotMask = p => slots.reduce((m, s, i) => p.slots.includes(s.id) ? m | (1 << i) : m, 0);
    let pool = players.filter(p => p.pts > 0 && p.salary > 0).map(p => ({ ...p, mask: slotMask(p), cost: Math.ceil(p.salary / step) })).filter(p => p.mask);
    // Drop anyone who could always be swapped for a cheaper, better player at the same positions
    const bits = m => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
    pool = pool.filter((p, i) => {
        const better = pool.filter((q, j) => j !== i && (q.mask & p.mask) === p.mask && q.cost <= p.cost && (q.pts > p.pts || (q.pts === p.pts && (q.cost < p.cost || j < i))));
        return better.length < bits(better.reduce((m, q) => m | q.mask, 0)) || !better.length; // someone better is always free once they outnumber their slots
    });
    const W = C + 1, best = new Float32Array((full + 1) * W).fill(-1), from = pool.map(() => null);
    best[0] = 0;
    pool.forEach((p, k) => {
        const took = new Uint8Array((full + 1) * W); // slot+1 used to reach this state with player k
        for (let mask = full; mask > 0; mask--) {
            for (let s = 0; s < slots.length; s++) {
                const bit = 1 << s;
                if (!(mask & bit) || !(p.mask & bit)) continue;
                if (s && slots[s - 1].id === slots[s].id && !(mask & (bit >> 1))) continue; // identical slots fill in order
                const prev = (mask ^ bit) * W, cur = mask * W;
                for (let c = C; c >= p.cost; c--) { const b = best[prev + c - p.cost]; if (b >= 0 && b + p.pts > best[cur + c]) { best[cur + c] = b + p.pts; took[cur + c] = s + 1; } }
            }
        }
        from[k] = took;
    });
    let c = 0; for (let i = 0; i <= C; i++) if (best[full * W + i] > best[full * W + c]) c = i;
    if (best[full * W + c] < 0) return null;
    const lineup = new Array(slots.length); let mask = full;
    for (let k = pool.length - 1; k >= 0 && mask; k--) { const s = from[k][mask * W + c]; if (s) { lineup[s - 1] = pool[k]; mask ^= 1 << (s - 1); c -= pool[k].cost; } }
    return mask ? null : lineup;
}
async function runDFSOptimizer() {
    const sport = State.currentSport, slate = document.getElementById('dfsSlate').value, el = document.getElementById('dfsContainer');
    if (!/^\d+$/.test(slate)) return;
    el.innerHTML = fcEmpty('Building the best lineup…');
    let data; try { data = await fcOnce('dk' + sport + slate, () => liveGet(sport, 'dfs-salaries', `&slate=${slate}`), 5 * 60 * 1000); } catch { el.innerHTML = dkBlockedHtml(); return; }
    let players = data.players.filter(p => !p.out).map(p => ({ ...p, pts: p.fppg, src: 'avg' })), week = null;
    if (sport === 'nfl') {
        try { // ESPN's projection for this week beats a season average
            const fp = await getFantasyProj('nfl'), names = new Map();
            fp.players.forEach(f => { const p = (PLAYERS.nfl || []).find(x => x.espnId === f.id); if (p && f.week > 0) names.set(normName(p.name) + '|' + p.pos, f.week); });
            const slateName = document.getElementById('dfsSlate').selectedOptions[0]?.text || '', first = (await FC_CACHE['dsnfl'].p).slates.find(x => String(x.id) === slate);
            if (names.size && first && new Date(first.start) < nextTuesday() && !/Thu/.test(slateName.split('·')[1] || '')) { week = fp.week; players = players.map(p => { const w = names.get(normName(p.name) + '|' + p.pos); return w ? { ...p, pts: w, src: 'espn' } : { ...p, pts: p.pos === 'DST' ? p.fppg : 0 }; }); }
        } catch {}
    }
    await new Promise(r => setTimeout(r, 30));
    const { slots, cap } = data;
    let lineup = bestLineup(players, slots, cap);
    if (lineup && new Set(lineup.map(p => p.game)).size < 2) lineup = lineup.map(x => bestLineup(players.filter(p => p.id !== x.id), slots, cap)).filter(l => l && new Set(l.map(p => p.game)).size > 1).sort((a, b) => b.reduce((s, p) => s + p.pts, 0) - a.reduce((s, p) => s + p.pts, 0))[0]; // DraftKings needs two games
    if (!lineup) { el.innerHTML = fcEmpty('No full lineup fits', 'Not enough active players are posted for this slate yet.'); return; }
    const pts = lineup.reduce((s, p) => s + p.pts, 0), sal = lineup.reduce((s, p) => s + p.salary, 0);
    el.innerHTML = `<div class="fc-tiles"><div class="fc-tile"><span>Projected</span><b>${pts.toFixed(1)}</b></div><div class="fc-tile"><span>Salary</span><b>$${sal.toLocaleString()}</b></div><div class="fc-tile"><span>Left over</span><b>$${(cap - sal).toLocaleString()}</b></div></div>
        <div class="card"><div class="card-title">Best lineup under $${cap.toLocaleString()}</div>${fcTable(['Slot', 'Player', 'Game', 'Salary', 'Points', 'Per $1K'], lineup.map((p, i) => `<tr><td><span class="position-tag">${svEsc(slots[i].name)}</span></td><td class="fc-strong">${svEsc(p.name)}${p.status ? ` <small style="color:var(--danger)">${svEsc(p.status)}</small>` : ''}</td><td class="fc-dim">${svEsc(p.game)}</td><td>$${p.salary.toLocaleString()}</td><td class="fc-strong">${p.pts.toFixed(1)}</td><td>${(p.pts / p.salary * 1000).toFixed(1)}</td></tr>`))}
        <p class="fc-note">Real DraftKings Classic salaries; players ruled out are skipped. ${week ? `Points are ESPN’s week ${week} projections, and defenses use their DraftKings season average.` : 'Points are each player’s real DraftKings average this season.'} Check late injury news before you enter.</p></div>`;
}

/* ---------- Fill stats ESPN's per-player feed leaves out (needed on the Cloudflare copy) ---------- */
// Player efficiency rating, by Hollinger's published formula, from ESPN's official season totals
function computePER(rows) {
    const T = r => ({ id: r.id, team: r.team, pts: +r.real[0] || 0, blk: +r.real[1] || 0, stl: +r.real[2] || 0, ast: +r.real[3] || 0, orb: +r.real[4] || 0, trb: +r.real[6] || 0, pf: +r.real[9] || 0, to: +r.real[11] || 0, fg: +r.real[13] || 0, fga: +r.real[14] || 0, ft: +r.real[15] || 0, fta: +r.real[16] || 0, tp: +r.real[17] || 0, min: +r.real[40] || 0 });
    const all = rows.filter(r => r.real?.[40] > 0).map(T), sum = list => list.reduce((o, r) => { for (const k in r) if (k !== 'id' && k !== 'team') o[k] = (o[k] || 0) + r[k]; return o; }, {});
    if (all.length < 100) return new Map();
    const lg = sum(all), teams = {}; all.forEach(r => { (teams[r.team] ||= []).push(r); }); for (const k in teams) teams[k] = sum(teams[k]);
    const pace = t => (t.fga - t.orb + t.to + 0.44 * t.fta) / t.min, vop = lg.pts / (lg.fga - lg.orb + lg.to + 0.44 * lg.fta), drb = (lg.trb - lg.orb) / lg.trb, factor = 2 / 3 - (0.5 * lg.ast / lg.fg) / (2 * lg.fg / lg.ft);
    const a = all.map(r => {
        const t = teams[r.team], af = t.ast / t.fg;
        const u = (r.tp + 2 / 3 * r.ast + (2 - factor * af) * r.fg + r.ft * 0.5 * (1 + (1 - af) + 2 / 3 * af) - vop * r.to - vop * drb * (r.fga - r.fg) - vop * 0.44 * (0.44 + 0.56 * drb) * (r.fta - r.ft)
            + vop * (1 - drb) * (r.trb - r.orb) + vop * drb * r.orb + vop * r.stl + vop * drb * r.blk - r.pf * (lg.ft / lg.pf - 0.44 * lg.fta / lg.pf * vop)) / r.min;
        return { id: r.id, min: r.min, v: u * pace(lg) / pace(t) };
    });
    const avg = a.reduce((s, r) => s + r.v * r.min, 0) / a.reduce((s, r) => s + r.min, 0);
    return new Map(a.map(r => [r.id, +(r.v * 15 / avg).toFixed(1)]));
}
async function fillMissingStats(sport) {
    const list = (PLAYERS[sport] || []).filter(p => p.liveCurrent);
    if (sport === 'nba') {
        const missing = list.filter(p => p.per === undefined && p.mpg);
        if (missing.length < 20) return;
        const per = computePER((await getFantasyProj('nba')).players);
        missing.forEach(p => { if (per.has(p.espnId)) p.per = per.get(p.espnId); });
    } else if (sport === 'mlb') {
        const arm = p => /^(SP|RP|P|CP)$/.test(p.pos), num = v => v === undefined ? undefined : parseFloat(v);
        if (list.filter(p => !arm(p) && p.ops === undefined).length < 20) return;
        const byId = new Map(list.map(p => [p.espnId, p]));
        for (const sort of ['batting.atBats:desc', 'pitching.innings:desc']) {
            const get = page => liveGet('mlb', 'league-stats', `&all=1&limit=50&sort=${sort}&page=${page}`);
            const use = d => d.players.forEach(({ id, stats: s }) => {
                const p = byId.get(id); if (!p) return;
                if (arm(p)) { if (p.war === undefined && s['pitching.WARBR'] !== undefined) p.war = +num(s['pitching.WARBR']).toFixed(1); return; }
                if (s['batting.OPS'] === undefined) return;
                if (p.sb === undefined) { p.sb = num(s['batting.stolenBases']); if (p.gp) p.fantasyPts = +(p.fantasyPts + 2 * p.sb / p.gp).toFixed(1); }
                p.obp ??= num(s['batting.onBasePct']); p.slg ??= num(s['batting.slugAvg']); p.ops ??= num(s['batting.OPS']); p.war ??= +num(s['batting.WARBR']).toFixed(1);
            });
            const first = await get(1); use(first);
            await pool(Array.from({ length: Math.min(first.pages, 20) - 1 }, (_, i) => i + 2), 4, async n => { try { use(await get(n)); } catch {} });
        }
    }
}
