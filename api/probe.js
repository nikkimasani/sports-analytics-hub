// Temporary: fixed list of ESPN URLs, preview branch only.
const H={Accept:'application/json','User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',Referer:'https://www.espn.com/',Origin:'https://www.espn.com'};
const W='https://site.web.api.espn.com/apis/common/v3/sports/',C='https://sports.core.api.espn.com/v2/sports/',F='https://lm-api-reads.fantasy.espn.com/apis/v3/games/';
const ff=JSON.stringify({players:{limit:5,sortDraftRanks:{sortPriority:1,sortAsc:true,value:'STANDARD'}}});
const U={
 nbalog:[W+'basketball/nba/athletes/3032977/gamelog'],
 nfllog:[W+'football/nfl/athletes/3918298/gamelog'],
 mlblog:[W+'baseball/mlb/athletes/33192/gamelog'],
 nbaby:[W+'basketball/nba/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=false&page=1&limit=3&sort=offensive.avgPoints:desc&season=2027&seasontype=2'],
 cfbpass:[W+'football/college-football/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=false&page=1&limit=3&category=passing&sort=passing.passingYards:desc&season=2026&seasontype=2'],
 cfblead:[C+'football/leagues/college-football/seasons/2026/types/2/leaders?limit=3'],
 fba:[F+'fba/seasons/2027/segments/0/leaguedefaults/1?view=kona_player_info',{'X-Fantasy-Filter':ff}],
 ffl:[F+'ffl/seasons/2026/segments/0/leaguedefaults/3?view=kona_player_info',{'X-Fantasy-Filter':ff}],
 flb:[F+'flb/seasons/2026/segments/0/leaguedefaults/1?view=kona_player_info',{'X-Fantasy-Filter':ff}],
};
module.exports=async(q,r)=>{const out={};await Promise.all(Object.entries(U).map(async([k,[u,h]])=>{try{const x=await fetch(u,{headers:{...H,...h}});const t=await x.text();out[k]={s:x.status,n:t.length,t:t.slice(0,q.url.includes(k)?200000:1500)}}catch(e){out[k]={e:e.message}}}));r.setHeader('Cache-Control','no-store');r.setHeader('Content-Type','application/json');r.end(JSON.stringify(out))};
