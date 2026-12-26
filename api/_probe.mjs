const A='https://site.api.espn.com';
const S={nba:['basketball/nba',[['offensive.points',50],['general.rebounds',15],['offensive.assists',15],['defensive.blocks',10],['defensive.steals',10]],''],
nfl:['football/nfl',[['passing.passingYards',25],['rushing.rushingYards',25],['receiving.receivingYards',30],['defensive.sacks',10],['defensiveinterceptions.interceptions',6]],''],
mlb:['baseball/mlb',[['batting.homeRuns',25],['batting.hits',25],['batting.stolenBases',8]],'&category=batting'],
mlbp:['baseball/mlb',[['pitching.strikeouts',25],['pitching.wins',12],['pitching.saves',10]],'&category=pitching']};
export async function onRequestGet({request}){const u=new URL(request.url),k=u.searchParams.get('k'),a=+u.searchParams.get('a'),b=+u.searchParams.get('b');const[path,sorts,x]=S[k];const out={},years={};const jobs=[];for(let y=a;y<=b;y++)for(const s of sorts)jobs.push([y,s]);
await Promise.all(Array.from({length:12},async()=>{while(jobs.length){const[y,[s,n]]=jobs.shift();try{const r=await fetch(`${A}/apis/common/v3/sports/${path}/statistics/byathlete?region=us&lang=en&page=1&limit=${n}&seasontype=2&season=${y}&sort=${s}:desc${x}&isqualified=false`,{headers:{'User-Agent':'Mozilla/5.0'}});if(!r.ok){years[y+s]=r.status;continue}const j=await r.json();years[y]=(years[y]||0)+(j.athletes?.length||0);(j.athletes||[]).forEach((p,i)=>{const o=out[p.athlete.id]??=[p.athlete.displayName,y,y,0,p.athlete.position?.abbreviation||''];o[1]=Math.min(o[1],y);o[2]=Math.max(o[2],y);o[3]+=n-i})}catch(e){years[y+s]=e.message}}}));
return Response.json({years,n:Object.keys(out).length,out})}
