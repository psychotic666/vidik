import { readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';

const output=resolve(process.argv[2] || 'public');
const block=(process.env.YANDEX_RTB_BLOCK_ID || '').trim();
if(block && !/^R-A-\d+-\d+$/.test(block)) throw Error('Invalid YANDEX_RTB_BLOCK_ID');
const read=name=>readFileSync(name,'utf8');
const readData=name=>runInNewContext(read(name+'.js'),{window:{}});
const {videos,channels,groups}=readData('catalog');
const formats=readData('formats');
const data=JSON.parse(read('ranking.json'));
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const number=n=>n.toLocaleString('ru-RU');
const day=s=>s.slice(0,10).split('-').reverse().join('.');
const byId=new Map(videos.map(v=>[v.id,v]));
for(const group of [...formats,...groups]){
  const cover=byId.get(group.episodes[0]);
  byId.set(group.id,{...group,channel:cover.channel,cover:cover.id});
}
const groupOf=new Map(groups.flatMap(g=>g.episodes.map(id=>[id,g.id])));
const watch=id=>'https://www.youtube.com/watch?v='+id;
const image=v=>`<img loading="lazy" src="assets/previews/${v.cover || v.id}.jpg" alt="">`;
const consent=`<aside id="ad-choice" class="consent-panel" aria-label="Настройки рекламы" hidden>
<p>Разрешить рекламу Яндекса? Для подбора и оценки объявлений Яндекс может использовать cookie и данные браузера. Играть можно при любом выборе. <a href="privacy.html">Подробнее</a></p>
<button value="yes">Разрешить</button><button value="no">Отказаться</button></aside>
<aside id="placement" aria-label="Реклама" hidden></aside>`;
const footer=(ads=true)=>`${ads && block?consent:''}
<footer class="site-links"><a href="./">К игре</a><a href="shows.html">Все форматы</a><a href="top.html">Топ-10 по голосам</a>
<a href="privacy.html">Данные и настройки</a>
${ads && block?'<button id="ad-options" hidden>Настройки рекламы</button>':''}</footer>`;
const scripts=block ? `<script defer src="placement.js" data-block="${block}"></script>` : '';
const save=(name,body)=>writeFileSync(resolve(output,name),body);
mkdirSync(output,{recursive:true});
for(const f of ['assets','catalog.js','formats.js','classic.js','tournament.js','app.js','results.js','stats.js','sw.js','style.css','formats.css','stats.css','results.css','sections.css','ranking.json','.nojekyll']) cpSync(f,resolve(output,f),{recursive:true});
if(block) cpSync('placement.js',resolve(output,'placement.js'));
save('index.html',read('index.html').replace('</head>',`<link rel="stylesheet" href="sections.css">${scripts}</head>`)
  .replace('</main>',()=>'</main>'+footer().replace('<a href="./">К игре</a>','')));
function page(path,title,desc,body,ads=true){
  save(path,`<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ВИДИК 2026</title><meta name="description" content="${esc(desc)}">
<link rel="icon" href="assets/tv.svg"><link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="sections.css">${ads?scripts:''}</head><body class="library">
<header><a href="./" class="brand" aria-label="Видик"><img src="assets/tv.svg" alt="" width="56" height="51"><b>ВИДИК</b></a>
<nav><a href="shows.html">Форматы</a><a href="top.html">Общий топ</a><a class="go" href="./">Играть</a></nav></header>
<main>${body}</main>${footer(ads)}</body></html>`);
}

const count=formats.reduce((n,f)=>n+f.episodes.length,0);
const sorted=formats.map(f=>byId.get(f.id)).sort((a,b)=>b.episodes.length-a.episodes.length || a.title.localeCompare(b.title,'ru'));
const shows=sorted.map(v=>{
  const list=v.episodes.map(id=>byId.get(id)).sort((a,b)=>a.date.localeCompare(b.date));
  return `<details id="${v.id}" data-channel="${v.channel}">
  <summary>${image(v)}<strong>${esc(v.title)}</strong><small>${esc(channels[v.channel])} · Выпусков ${list.length}</small></summary>
  <div class="episodes-list">${list.map(ep=>`<a href="${watch(ep.id)}" rel="noopener noreferrer" target="_blank"><time datetime="${ep.date}">${day(ep.date)} · ${ep.duration} · YouTube ↗</time>${esc(ep.title)}</a>`).join('')}</div>
  </details>`;
}).join('');
page('shows.html','Все форматы ХАЗЯЕВ','Найди выпуски любимого шоу по каналу, названию формата или имени гостя.',`
<div class="intro"><h1>Все <em>форматы</em></h1>
<p>В каталоге ${formats.length} формата и ${count} выпуска за 2026 год. Открой карточку, чтобы посмотреть серии по порядку. В турнире каждый формат занимает одно место независимо от числа выпусков.</p>
<a class="go" href="./?mode=formats">Сыграть в «Форматы» →</a></div>
<div class="tools"><input type="search" id="query" placeholder="Найти шоу или гостя" aria-label="Поиск по выпускам">
<select id="channel" aria-label="Канал"><option value="">Все каналы</option>${Object.entries(channels).map(([id,name])=>`<option value="${id}">${esc(name)}</option>`).join('')}</select></div>
<p id="none" hidden role="status">Ничего не найдено. Проверь название или выбери другой канал.</p>
<div class="directory">${shows}</div><script>
const search=document.querySelector('#query'), channel=document.querySelector('#channel');
const items=[...document.querySelectorAll('.directory details')];
const normalize=s=>s.toLowerCase().replaceAll('ё','е');
function filter(){
  const terms=normalize(search.value.trim()).split(/\\s+/);
  for(const item of items) {
    const text=normalize(item.textContent);
    item.hidden=(channel.value && channel.value!==item.dataset.channel) || !terms.every(t=>text.includes(t));
  }
  document.querySelector('#none').hidden=items.some(i=>!i.hidden);
}
search.oninput=channel.onchange=filter;
function jump(){
  const show=items.find(i=>'#'+i.id===location.hash);
  if(!show)return;
  search.value=channel.value='';filter();show.open=true;show.scrollIntoView();
}
addEventListener('hashchange',jump);jump();
</script>`);

function leaderboard(rows) {
  const scores=new Map();
  for(const row of rows) {
    const id=groupOf.get(row.id)||row.id;
    if(!byId.has(id))continue;
    const score=scores.get(id)||{id,wins:0,firsts:0,matches:0};
    for(const key of ['wins','firsts','matches']) score[key]+=row[key];
    scores.set(id,score);
  }
  const sorted=[...scores.values()].filter(r=>r.wins>0).sort((a,b)=>b.wins-a.wins || b.firsts-a.firsts || b.wins/b.matches-a.wins/a.matches || byId.get(a.id).title.localeCompare(byId.get(b.id).title,'ru'));
  let rank=0;
  return sorted.map(({id,wins,matches,firsts},i)=>{
    if(!i || wins!==sorted[i-1].wins) rank=i+1;
    if(rank>10) return '';
    const v=byId.get(id);
    const target=id.startsWith('fmt-') ? `href="shows.html#${id}"` : `href="${watch(v.cover || id)}" rel="noopener noreferrer" target="_blank"`;
    return `<a class="rank-row" ${target}><b>${rank}</b>${image(v)}<span><strong>${esc(v.title)}</strong><small>${esc(channels[v.channel])} · Побед ${number(wins)} из ${number(matches)} · Первых мест ${number(firsts)}</small></span></a>`;
  }).join('') || '<p>Здесь появятся первые победители.</p>';
}
const total=[...data.videos,...data.formats].reduce((n,r)=>n+r.wins,0);
page('top.html','Общий топ ХАЗЯЕВ','Какие ролики и форматы чаще всего выигрывают в голосовании игроков.',`
<div class="intro"><h1>Общий <em>топ</em></h1>
<p>Сыграно пар — ${number(total)}. Каждая победа даёт один балл. Одинаковое число побед даёт одинаковое место. Первые места показывают, сколько раз карточка выиграла весь турнир.</p>
<small>Срез на ${new Date(data.at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'})} МСК · Текущие результаты доступны в игре</small></div>
<div class="leaders"><section><h2>Топ-10 роликов</h2>${leaderboard(data.videos)}</section>
<section><h2>Топ-10 форматов</h2>${leaderboard(data.formats)}</section></div>`);

page('privacy.html','Данные и настройки','Как хранятся голоса и результаты и как управлять настройками.',`
<article class="reader"><h1>Данные и <em>настройки</em></h1>
<h2>Игра и результаты</h2>
<p>Этот фанатский проект работает без регистрации. Браузер сохраняет прогресс, выбранный режим, настройку звука и очередь неотправленных голосов. Если очистить данные сайта, эти записи исчезнут вместе с сохранёнными играми.</p>
<p>Для общего рейтинга сервер получает режим, идентификаторы карточек, случайный номер голоса и признак победы в финале. Номер позволяет отменить выбор и избежать повторного учёта. В открытом рейтинге видны только общие итоги.</p>
<h2>Ссылки на топ</h2>
<p>Любой, кому досталась ссылка на результат, видит места и указанный тобой ник. В турнирах ссылка также содержит стартовую сетку. Не указывай в нике личные данные.</p>
<h2>Сторонние сервисы</h2>
<p>Сайт размещён на <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noreferrer">GitHub Pages</a>. Для загрузки рейтинга игра обращается к серверу на ChatGPT Sites. При соединении сервисы получают технические данные, включая IP-адрес. Превью и аватарки размещены на сайте. Ссылки на выпуски открывают YouTube.</p>
${block?'<h2>Настройки рекламы</h2><p>Если ты разрешишь рекламу, сайт загрузит код Рекламной сети Яндекса. Яндекс может использовать IP-адрес, параметры устройства и cookie для показа и оценки рекламы. <a href="https://yandex.ru/legal/confidential/" rel="noreferrer">Политика Яндекса</a>. Чтобы изменить решение, открой «Настройки рекламы» внизу страницы игры. Выбор сохраняется в этом браузере.</p>':''}
<a class="go" href="./">К игре</a></article>`,false);
console.log('Pages built. Yandex banner '+(block?'configured':'disabled'));
