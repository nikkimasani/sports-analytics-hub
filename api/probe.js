// Temporary: fixed list of ESPN URLs, preview branch only.
const H={Accept:'application/json','User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',Referer:'https://www.espn.com/',Origin:'https://www.espn.com'};
const W='https://site.web.api.espn.com/apis/common/v3/sports/',C='https://sports.core.api.espn.com/v2/sports/',F='https://lm-api-reads.fantasy.espn.com/apis/v3/games/';
const ff=JSON.stringify({players:{limit:5,sortDraftRanks:{sortPriority:1,sortAsc:true,value:'STANDARD'}}});
const fx=(n)=>JSON.stringify({players:{limit:n,sortDraftRanks:{sortPriority:1,sortAsc:true,value:'STANDARD'}},});
const fy=(n)=>JSON.stringify({players:{limit:n,filterStatsForTopScoringPeriodIds:{value:0,additionalValue:[]},sortDraftRanks:{sortPriority:1,sortAsc:true,value:'STANDARD'}}});
const A='fba/seasons/2027/';
const U={
 v1:[F+A+'players?view=players_wl',{'X-Fantasy-Filter':JSON.stringify({filterActive:{value:true}})}],
 v2:[F+A+'players?view=kona_player_info&scoringPeriodId=0',{'X-Fantasy-Filter':JSON.stringify({players:{limit:5}})}],
 v3:[F+A+'segments/0/leaguedefaults/1?view=kona_player_info',{'X-Fantasy-Filter':fy(20)}],
 v4:[F+A+'segments/0/leaguedefaults/1?view=mDraftDetail&view=players_wl',{'X-Fantasy-Filter':fx(20)}],
 v5:[F+A+'segments/0/leaguedefaults/1?view=kona_player_rankings',{'X-Fantasy-Filter':fy(20)}],
 cath:[C+'football/leagues/college-football/seasons/2026/athletes/5121169?lang=en&region=us'],
 clead:[C+'football/leagues/college-football/seasons/2026/types/2/leaders?limit=25'],
 cteams:['https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams?limit=1000'],
 cstat:[C+'football/leagues/college-football/seasons/2026/types/2/athletes/5121169/statistics?lang=en&region=us'],
 nbalog:[W+'basketball/nba/athletes/3032977/gamelog?season=2027'],
 nfllog:[W+'football/nfl/athletes/3918298/gamelog?season=2026'],
 mlbp:[W+'baseball/mlb/athletes/4297835/gamelog?season=2026'],
};
module.exports=async(q,r)=>{const out={};await Promise.all(Object.entries(U).map(async([k,[u,h]])=>{try{const x=await fetch(u,{headers:{...H,...h}});const t=await x.text();out[k]={s:x.status,n:t.length,t:k.endsWith('log')||k==='mlbp'?JSON.stringify((JSON.parse(t).seasonTypes||[]).map(y=>({d:y.displayName,c:(y.categories||[]).map(z=>({n:z.displayName,t:z.type,e:(z.events||[]).slice(0,2),len:z.events?.length}))})))+JSON.stringify(JSON.parse(t).names)+JSON.stringify(Object.values(JSON.parse(t).events||{})[0]).slice(-900):t.slice(0,1800)+' ..... '+t.slice(-700)}}catch(e){out[k]={e:e.message}}}));r.setHeader('Cache-Control','no-store');r.setHeader('Content-Type','application/json');r.end(JSON.stringify(out))};
