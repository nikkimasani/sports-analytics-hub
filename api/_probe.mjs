const A='https://site.api.espn.com',W='https://site.web.api.espn.com',F='https://lm-api-reads.fantasy.espn.com/apis/v3/games';
const kona=(v)=>JSON.stringify({players:{limit:3,sortDraftRanks:{sortPriority:1,sortAsc:true,value:v}}});
const T={
nbaPI:[W+'/apis/fitt/v3/sports/basketball/nba/powerindex?region=us&lang=en&limit=50'],
nbaPIa:[A+'/apis/fitt/v3/sports/basketball/nba/powerindex?region=us&lang=en&limit=50'],
nflPI:[W+'/apis/fitt/v3/sports/football/nfl/powerindex?region=us&lang=en&limit=50'],
nflPIa:[A+'/apis/fitt/v3/sports/football/nfl/powerindex?region=us&lang=en&limit=50'],
mlbPI:[A+'/apis/fitt/v3/sports/baseball/mlb/powerindex?region=us&lang=en&limit=50'],
nbaBy:[A+'/apis/common/v3/sports/basketball/nba/statistics/byathlete?region=us&lang=en&limit=3&page=1&season=2027&seasontype=2'],
nbaByW:[W+'/apis/common/v3/sports/basketball/nba/statistics/byathlete?region=us&lang=en&limit=3&page=1&season=2027&seasontype=2'],
mlbBy:[A+'/apis/common/v3/sports/baseball/mlb/statistics/byathlete?region=us&lang=en&limit=3&page=1&season=2026&seasontype=2&category=batting'],
cfbBy:[A+'/apis/common/v3/sports/football/college-football/statistics/byathlete?region=us&lang=en&limit=3&page=1&season=2026&seasontype=2&category=passing'],
mlbApi:['https://statsapi.mlb.com/api/v1/stats?stats=season&group=hitting&season=2026&sportId=1&playerPool=ALL&limit=3'],
dkNba:['https://www.draftkings.com/lobby/getcontests?sport=NBA'],
dkNfl:['https://www.draftkings.com/lobby/getcontests?sport=NFL'],
fNba:[F+'/fba/seasons/2027/segments/0/leaguedefaults/1?view=kona_player_info',{'X-Fantasy-Filter':kona('STANDARD')}],
fNfl:[F+'/ffl/seasons/2026/segments/0/leaguedefaults/3?view=kona_player_info',{'X-Fantasy-Filter':kona('PPR')}],
fMlb:[F+'/flb/seasons/2027/segments/0/leaguedefaults/1?view=kona_player_info',{'X-Fantasy-Filter':kona('STANDARD')}],
sbNba:[A+'/apis/site/v2/sports/basketball/nba/scoreboard?limit=1000&dates=20261020-20270415'],
sbNfl:[A+'/apis/site/v2/sports/football/nfl/scoreboard?limit=1000&dates=20260901-20270115'],
stNba:[A+'/apis/v2/sports/basketball/nba/standings?level=3'],
};
export async function onRequestGet({request}){const u=new URL(request.url),k=u.searchParams.get('k'),o=+(u.searchParams.get('o')||0),n=Math.min(+(u.searchParams.get('n')||400),40000);
const one=async k=>{try{const[x,h]=T[k];const r=await fetch(x,{headers:{Accept:'application/json','User-Agent':'Mozilla/5.0',...h}});const t=await r.text();return{status:r.status,len:t.length,body:t.slice(o,o+n)}}catch(e){return{err:e.message}}};
if(k){if(!T[k])return new Response('no',{status:400});return Response.json(await one(k))}
const out={};for(const k of Object.keys(T)){out[k]=await one(k);out[k].body=(out[k].body||'').slice(0,90)}return Response.json(out)}
