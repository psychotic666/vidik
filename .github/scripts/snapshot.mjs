import {readFileSync, writeFileSync, existsSync, appendFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const live = 'https://vidik-hazyaev-2026.psssychoticcc.chatgpt.site';
const file = 'ranking.json';
const read = name => runInNewContext(readFileSync(name+'.js','utf8'),{window:{}});
const data=read('catalog');
const videos = [...data.videos.filter(v=>!v.formatsOnly),...data.groups].map(v=>v.id);
const formats = read('formats').map(v=>v.id);
async function get(url) {
  const res = await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!res.ok) throw Error('HTTP '+res.status);
  return res.json();
}
function totals({rows}, ids, modes) {
  if(!Array.isArray(rows) || rows.length > ids.length*modes.length) throw Error('Invalid totals');
  return rows.map(({id,mode,wins,firsts,matches})=>{
    if(!ids.includes(id) || !modes.includes(mode) || firsts>wins || wins>matches ||
        ![wins,firsts,matches].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error('Invalid count');
    return {id,mode,wins,firsts,matches};
  }).sort((a,b)=>(a.mode+a.id).localeCompare(b.mode+b.id,'en'));
}
function clean({videos:v,formats:f}) {
  return {videos:totals(v,videos,['classic','hill']),formats:totals(f,formats,['formats'])};
}
let previous = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null;
if (process.env.GITHUB_ACTIONS) {
  try {
    const prev = await get('https://psychotic666.github.io/vidik/ranking.json?run='+process.env.GITHUB_RUN_ID);
    const at = new Date(prev.at).toISOString();
    if (!previous || at>=previous.at) previous={at,...clean({videos:{rows:prev.videos},formats:{rows:prev.formats}})};
  } catch { console.warn('Using bundled backup'); }
}
let next = previous;
try {
  const [v,f] = await Promise.all(['stats','formats'].map(name=>get(live+'/api/'+name)));
  const current=clean({videos:v,formats:f});
  if (!previous || JSON.stringify(current)!==JSON.stringify({videos:previous.videos,formats:previous.formats}))
    next={at:new Date().toISOString(),...current};
} catch(error) {
  if (!previous || process.env.GITHUB_EVENT_NAME==='schedule') throw error;
  console.warn('Keeping the most recent available snapshot',error.message);
}
writeFileSync(file, JSON.stringify(next)+'\n');
console.log(next.at, 'votes', [...next.videos,...next.formats].reduce((n,row)=>n+row.wins,0));
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT,'publish='+(next!==previous || process.env.GITHUB_EVENT_NAME!=='schedule')+'\n');
