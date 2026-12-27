/* My Team: one team per league, following the league buttons. Defaults are Houston and Texas; "Change team" is remembered on this device. */
const MY_TEAM_DEFAULT = { nba: '10', nfl: '34', mlb: '18', ncaa: '251' }; // ESPN ids: Rockets, Texans, Astros, Texas
const MY_TEAM_KEY = 'sv_my_teams';
function myTeamId(sport) { try { return JSON.parse(localStorage.getItem(MY_TEAM_KEY) || '{}')[sport] || MY_TEAM_DEFAULT[sport]; } catch { return MY_TEAM_DEFAULT[sport]; } }
function setMyTeam(id) {
    const sport = State.currentSport;
    try { localStorage.setItem(MY_TEAM_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(MY_TEAM_KEY) || '{}'), [sport]: id })); } catch { }
    renderMyTeam();
}
// College schools keep one ESPN id across sports, so NCAA shows football and men's basketball
const MY_TEAM_SCHEDULES = {
    nba: [['Schedule', 'basketball', 'nba']], nfl: [['Schedule', 'football', 'nfl']], mlb: [['Schedule', 'baseball', 'mlb']],
    ncaa: [['Football', 'football', 'college-football'], ['Men’s basketball', 'basketball', 'mens-college-basketball']],
};
async function myTeamSchedule(sport, league, id) {
    const get = async season => { const r = await fetch(`/api/espn?sport=${sport}&league=${league}&endpoint=team-schedule&rev=2&team=${id}${season ? `&season=${season}` : ''}`); if (!r.ok) throw new Error(r.status); return r.json(); };
    const now = await get();
    if (now.games.some(g => g.done)) return now;
    // Between seasons ESPN lists only next year's games: add last season's results
    const year = currentSeasonYearClient(State.currentSport), last = await get(year).catch(() => null);
    return last?.games?.some(g => g.done) ? { ...now, games: [...last.games.filter(g => g.done), ...now.games], resultsFrom: year } : now;
}
function myTeamCard(label, data, now) {
    if (!data) return `<div class="card"><h3>${label}</h3><p class="mt-dim">Couldn’t reach ESPN. Try again in a minute.</p></div>`;
    const when = g => new Date(g.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(g.tbd ? {} : { hour: 'numeric', minute: '2-digit' }) }) + (g.tbd ? ', time to be announced' : '') + (g.tv ? ` on ${svEsc(g.tv)}` : '');
    const day = g => new Date(g.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const games = (data.games || []).filter(g => g.date).sort((a, b) => new Date(a.date) - new Date(b.date));
    const done = games.filter(g => g.done && g.us != null), next = games.find(g => !g.done && new Date(g.date) > now - 144e5), on = next && !next.tbd && new Date(next.date) < now;
    const vs = g => `${g.home || g.neutral ? 'vs.' : 'at'} ${svEsc(g.oppName || g.opp)}`;
    return `<div class="card"><div class="mt-head"><h3>${label}</h3>${data.record ? `<strong>${svEsc(data.record)}${data.resultsFrom ? ` in ${data.resultsFrom}` : ''}</strong>` : ''}</div>
        <p class="mt-label">${on ? 'Playing now' : 'Next game'}</p><p class="mt-next">${next ? `${vs(next)}<span>${when(next)}</span>` : 'Nothing scheduled yet'}</p>
        <p class="mt-label">Last results${data.resultsFrom ? `, ${data.resultsFrom}` : ''}</p>${done.slice(-5).reverse().map(g => `<div class="mt-row"><span>${vs(g)} <small>${day(g)}</small></span><strong>${g.us > g.them ? 'W' : g.us < g.them ? 'L' : 'T'} ${g.us}–${g.them}</strong></div>`).join('') || '<p>No results yet.</p>'}</div>`;
}
function myTeamLine(sport, p) {
    const n = v => Number(v).toLocaleString('en-US'), pick = list => list.filter(([v]) => v !== undefined && v !== 0).slice(0, 3).map(([v, l]) => `${v} ${l}`).join(', ');
    if (sport === 'nba') return pick([[p.ppg, 'pts'], [p.rpg, 'reb'], [p.apg, 'ast']]);
    if (sport === 'mlb') return /^(SP|RP|P|CP)$/.test(p.pos) ? pick([[p.era?.toFixed(2), 'ERA'], [p.wins, 'W'], [p.so, 'K']]) : pick([[p.avg?.toFixed(3).replace(/^0/, ''), 'AVG'], [p.hr, 'HR'], [p.rbi, 'RBI']]);
    if (p.pos === 'QB') return pick([[p.passYds && n(p.passYds), 'pass yds'], [p.passTd, 'TD'], [p.ints, 'INT']]);
    if (p.pos === 'RB') return pick([[p.rushYds && n(p.rushYds), 'rush yds'], [p.rushTd, 'TD'], [p.rec, 'rec']]);
    if (/^(WR|TE)$/.test(p.pos)) return pick([[p.rec, 'rec'], [p.recYds && n(p.recYds), 'yds'], [p.recTd, 'TD']]);
    return '';
}
function myTeamPlayers(sport, t) {
    const mine = (PLAYERS[sport] || []).filter(p => (p.team === t.ab || p.team === t.short) && p.fantasyPts > 0 && p.pos !== 'K');
    // Total production, so one good night by a bench player doesn't lead the list
    const top = mine.sort((a, b) => b.fantasyPts * (b.gp || 1) - a.fantasyPts * (a.gp || 1)).map(p => [p, myTeamLine(sport, p)]).filter(x => x[1]).slice(0, 5);
    if (!top.length) return '';
    return `<div class="card"><div class="mt-head"><h3>Top players</h3></div>${top.map(([p, line]) => `<button type="button" class="mt-player" onclick="showPlayerProfile(${p.id})">${playerAvatarHtml(p, 40)}<span><b>${svEsc(p.name)}</b><small>${svEsc(p.pos)}${p.injury ? ` · ${svEsc(p.injury)}` : ''}</small></span><em>${line}</em></button>`).join('')}</div>`;
}
let MY_TEAM_TOKEN = 0;
async function renderMyTeam() {
    const box = document.getElementById('myTeamBody'), head = document.getElementById('myTeamHead'), sport = State.currentSport, id = myTeamId(sport), token = ++MY_TEAM_TOKEN;
    if (!box) return;
    if (box.dataset.for !== sport + id) { head.innerHTML = '<h2>My Team</h2>'; box.innerHTML = '<div class="empty-state"><div class="subtitle">Loading from ESPN…</div></div>'; }
    const [teams, ...got] = await Promise.all([getRatings(sport).catch(() => []), ...MY_TEAM_SCHEDULES[sport].map(([, s, l]) => myTeamSchedule(s, l, id).catch(() => null))]);
    if (token !== MY_TEAM_TOKEN || State.currentSport !== sport) return; // the league changed while this was loading
    const t = teams.find(x => x.id === id) || { id, name: 'My Team', ab: '', short: '' };
    box.dataset.for = sport + id;
    head.innerHTML = `<div class="mt-title">${fcLogo(t, 44)}<h2>${svEsc(t.name)}</h2></div>${teams.length ? `<label class="mt-pick"><span>Change team</span><select onchange="setMyTeam(this.value)">${[...teams].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${svEsc(x.id)}"${x.id === id ? ' selected' : ''}>${svEsc(x.name)}</option>`).join('')}</select></label>` : ''}`;
    box.innerHTML = `<div class="card-grid card-grid-2">${MY_TEAM_SCHEDULES[sport].map(([label], i) => myTeamCard(label, got[i], Date.now())).join('')}${myTeamPlayers(sport, t)}</div>`;
}
