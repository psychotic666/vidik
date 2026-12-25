"use strict";

const $ = selector => document.querySelector(selector);
const { videos, channels, groups } = window.catalog;
const byId = Object.fromEntries(videos.map(v => [v.id, v]));
const groupOf = new Map(groups.flatMap(g=>g.episodes.map(id=>[id,g.id])));
const rawIds = videos.filter(v=>!v.formatsOnly).map(v=>v.id);
const ids = [...new Set(rawIds.map(id=>groupOf.get(id)||id))];
const formatIds = window.shows.map(show => show.id);
for (const show of [...window.shows,...groups]) {
  const cover = byId[show.episodes[0]];
  const mostViewed = show.episodes.map(id=>byId[id]).reduce((best,video)=>
    video.views>best.views || (video.views===best.views && video.likes>best.likes) ? video : best);
  const total = field => show.episodes.reduce((sum,id)=>sum+byId[id][field],0);
  byId[show.id] = {...show,mostViewed,channel:cover.channel,cover:cover.id,date:cover.date,
    series:show.id.startsWith('series-'),views:total('views'),likes:total('likes')};
}
const entrants = type => type === 'formats' ? formatIds : ids;
const sizesFor = type => type === 'classic' ? [8,16,32,64,ids.length] : [entrants(type).length];
// Keep previously shared brackets and in-progress games playable.
const knownEntrants = type => type==='formats' ? formatIds : [...ids,...rawIds];
const validPool = (type,pool) => {
  const valid = entrants(type);
  if (new Set(pool).size!==pool.length) return false;
  if (sizesFor(type).includes(pool.length) && pool.every(id=>valid.includes(id))) return true;
  if (type==='formats') return pool.length===16 && pool.every(id=>formatIds.slice(0,16).includes(id));
  return (pool.length===104 || (type==='classic' && [8,16,32,64].includes(pool.length))) &&
    pool.every(id=>rawIds.includes(id));
};
const isBracket = type => type === 'classic' || type === 'formats';
const modes = ['hill','classic','formats'];
const plural = (n,one,few,many) => n%100>=11 && n%100<=14 ? many : n%10===1 ? one : n%10>=2 && n%10<=4 ? few : many;
const episodeLabel = (n,series=false) => n+' '+(series?plural(n,'часть','части','частей'):plural(n,'выпуск','выпуска','выпусков'));
const collectionLabel = v => episodeLabel(v.episodes.length,v.series);
const exact = new Intl.NumberFormat('ru-RU');
const compact = new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1});
function metrics(v,full=false,prefix=v.episodes?'Суммарно · ':'') {
  const f = full?exact:compact;
  const text = escapeHTML(prefix)+exact.format(v.views)+' '+plural(v.views,'просмотр','просмотра','просмотров')+
    ' · '+exact.format(v.likes)+' '+plural(v.likes,'лайк','лайка','лайков')+' · YouTube, '+dateLabel(window.catalog.asOf);
  return `<span class="metrics" title="${text}" role="img" aria-label="${text}"><span>${icon('eye')}${f.format(v.views)}</span><span>${icon('like')}${f.format(v.likes)}</span></span>`;
}
function itemLink(id) {
  return byId[id].episodes ? `href="#episodes-${id}" data-episodes="${id}" aria-haspopup="dialog"` :
    `href="${url(id)}" target="_blank" rel="noopener noreferrer"`;
}
const cards = [$('#card0'), $('#card1')];
const modal = $('dialog');
const key = 'vidik2026:game:v1';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width:760px)');
const icon = name => `<svg aria-hidden="true"><use href="#icon-${name}"/></svg>`;
const escapeHTML = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = id => 'https://www.youtube.com/watch?v=' + (byId[id].cover || id);
const thumb = id => 'assets/previews/' + (byId[id].cover || id) + '.jpg';
const avatar = channel => `<img alt="" src="assets/avatars/${channel}.jpg">`;
const dateLabel = date => new Date(date + 'T12:00:00').toLocaleDateString('ru-RU',{year:'numeric', month:'long',day:'numeric'});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const soundKey = 'vidik2026:sound';
const savedSound = getStored(soundKey);
let busy = false, sound = savedSound !== 'off', audio, output, noticeTimer;
const classicKey = 'vidik2026:classic:v1';
const saveKeys = {hill:key,classic:classicKey,formats:'vidik2026:formats:v1'};
const modeKey = 'vidik2026:mode';
function getStored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
const savedMode = getStored(modeKey);
let mode = modes.includes(savedMode) ? savedMode : 'hill';
const games = Object.fromEntries(modes.map(type=>[type,restore(type)]));
const previous = {hill:null,classic:null,formats:null};
let friend = readSnapshot(location.hash);
if (!friend && new URLSearchParams(location.search).get('mode') === 'formats') mode = 'formats';
if (friend && (friend.mode==='formats' || mode==='formats')) mode = friend.mode;
if (mode === 'classic' && !games.classic) mode = 'hill';
// A normal visit gets a fresh draw, but until a vote is made the last save
// stays intact. A result link should compare against the existing rankings.
if (!friend) {
  for (const type of modes) {
    const saved = games[type];
    if (!saved) continue;
    if (saved.actions.length) previous[type] = saved;
    games[type] = freshGame(type,saved.order.length);
  }
}
games.hill ??= newGame();
if (mode === 'formats') games.formats ??= newFormats();
let game = games[mode];
preferExistingTop();
let viewing = Boolean(friend || game.complete);

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
function drawOrder(type, size) {
  const list = shuffle([...entrants(type)]);
  const lastKey = 'vidik2026:opening:' + type;
  const last = getStored(lastKey);
  const pairKey = () => list.slice(0,2).sort().join('.');
  // Avoid repeating the last opening even with its sides swapped.
  if (pairKey() === last || byId[list[0]].channel === byId[list[1]].channel) {
    const i = list.findIndex((id,i) => i>1 && byId[id].channel !== byId[list[0]].channel &&
      [id,list[0]].sort().join('.') !== last);
    if (i !== -1) [list[1],list[i]] = [list[i],list[1]];
  }
  try { localStorage.setItem(lastKey,pairKey()); } catch {}
  return list.slice(0,size);
}
function newGame() { return new Tournament(drawOrder('hill',ids.length)); }
function newClassic(size) { return new Classic(drawOrder('classic',size)); }
function newFormats() { return new Classic(drawOrder('formats',formatIds.length)); }
function freshGame(type,size) {
  return type==='formats' ? newFormats() : type==='classic' ? newClassic(size) : newGame();
}
function resumePrevious(type = mode) {
  if (!previous[type] || busy) return;
  mode = type;
  game = games[mode];
  const saved = previous[mode];
  previous[mode] = game.actions.length ? game : null;
  selectMode(mode,saved);
}
function previousButton() {
  const saved = previous[mode];
  if (!saved) return '';
  const label = saved.ranking.length ? 'Открыть прошлый топ' : 'Продолжить прошлую игру';
  return `<button data-do="previous">${icon('again')}${label}</button>`;
}
function restore(type) {
  try {
    const classic = isBracket(type);
    const saved = JSON.parse(getStored(saveKeys[type]));
    if (saved && validPool(type,saved.order) &&
        Array.isArray(saved.actions)) {
      if (mode === type && savedSound === null) sound = saved.sound !== false;
      const restored = (classic ? Classic : Tournament).replay(saved.order,saved.actions);
      restored.votes = saved.votes || {};
      return restored;
    }
  } catch { /* Ignore incomplete browser saves. */ }
  return null;
}
function save() {
  games[mode] = game;
  try {
    const {order,actions} = game;
    if (actions.length || !previous[mode]) {
      localStorage.setItem(saveKeys[mode],JSON.stringify({order,actions,sound,votes:game.votes}));
    }
    localStorage.setItem(modeKey,mode);
  } catch { notice('Браузер не разрешил сохранить прогресс. Не закрывай вкладку.'); }
}
function selectMode(type, fresh = null) {
  if (busy) return;
  stopEffect();
  if (modal.open) modal.close();
  if (fresh) previous[type] = null;
  if (friend && (type==='formats') !== (friend.mode==='formats')) {
    friend = null;
    history.replaceState(null,'',location.pathname);
  }
  if (new URLSearchParams(location.search).get('mode')==='formats' && type!=='formats') history.replaceState(null,'',location.pathname+location.hash);
  mode = type;
  game = fresh || games[type] || freshGame(type,ids.length);
  viewing = game.complete;
  render();
  window.scrollTo(0,0);
}
function chooseClassic() {
  const resumeOld = previous.classic && !games.classic?.actions.length;
  const saved = resumeOld ? previous.classic : games.classic;
  openModal('Классика',`
    <p>В каждой паре выбери один ролик. Победители встретятся на следующем этапе. После полуфиналов сыграешь за бронзу и выберешь чемпиона.</p>
    ${saved ? `<button class="yellow" data-do="${resumeOld?'oldClassic':'resume'}">${saved.complete?'Открыть топ':'Продолжить'} · ${saved.order.length} в турнире</button>` : ''}
    <h3>Сколько роликов взять?</h3>
    <div class="sizes">${[8,16,32,64,ids.length].map(n=>`<button data-size="${n}" class="${n===ids.length?'yellow':''}">${n===ids.length?'Все ':''}${n}</button>`).join('')}</div>
    <p><small>Пары определит жеребьёвка. Если роликов нечётное число, один сразу проходит дальше. Прогресс «Царя горы» сохранится.</small></p>`);
}
function startClassic(size) {
  if (![8,16,32,64,ids.length].includes(size)) return;
  if ((games.classic?.actions.length || previous.classic) && !$('#replaceClassic')) {
    openModal('Новый турнир?',`<p>Предыдущая игра в «Классике» будет заменена. Уже отправленные ссылки на топ останутся рабочими.</p>
      <div class="actions"><button data-do="choose">Назад</button><button class="yellow" id="replaceClassic" data-size="${size}">Начать на ${size}</button></div>`);
    return;
  }
  selectMode('classic',newClassic(size));
}
function notice(text) {
  clearTimeout(noticeTimer);
  $('#notice').textContent = text;
  $('#notice').hidden = false;
  noticeTimer = setTimeout(() => $('#notice').hidden = true, 4500);
}
const soundLevel = 0.36;
const effectFiles = {champion:'champion-yay', pick:'stage-faaah'};
const effects = {}, files = {}, activeEffects = new Map();
let effectSequence = 0;
function fetchClip(kind) {
  return files[kind] ??= fetch('assets/'+effectFiles[kind]+'.mp3')
    .then(res => {
      if (!res.ok) throw Error('Audio unavailable');
      return res.arrayBuffer();
    })
    .catch(() => { delete files[kind]; return null; });
}
function loadEffect(kind) {
  return effects[kind] ??= fetchClip(kind)
    .then(bytes => bytes && audio.decodeAudioData(bytes))
    .catch(() => null)
    .then(buffer => {
      delete files[kind];
      if (!buffer) delete effects[kind];
      return buffer;
    });
}
function prepareSound() {
  if (!sound) return false;
  try {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = soundLevel;
      output.connect(audio.destination);
    }
    if (audio.state !== 'running') audio.resume().catch(()=>{});
    return true;
  } catch { return false; }
}
function stopEffect() {
  ++effectSequence;
  for (const [source,level] of activeEffects) {
    // Fade the echo before the next pick, including fast keyboard input.
    const now = audio.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(0,now,0.004);
    source.stop(now+0.02);
  }
  activeEffects.clear();
}
function startClip(buffer, when, beforeCheer=false) {
  const source = audio.createBufferSource(), level = audio.createGain();
  source.buffer = buffer;
  source.connect(level).connect(output);
  if (beforeCheer) {
    level.gain.setValueAtTime(1,when+0.44);
    level.gain.linearRampToValueAtTime(0,when+0.67);
  }
  activeEffects.set(source,level);
  source.onended = () => activeEffects.delete(source);
  source.start(when);
}
async function playChoice(firstPlace) {
  stopEffect();
  if (!prepareSound()) return;
  const seq = effectSequence;
  try {
    const pick = loadEffect('pick');
    const cheer = loadEffect('champion');
    const buffer = await pick;
    if (!sound || seq !== effectSequence) return;
    const when = audio.currentTime;
    if (buffer) startClip(buffer,when,firstPlace);
    else if (!firstPlace) ping();
    if (!firstPlace) return;
    const winner = await cheer;
    if (!sound || seq !== effectSequence) return;
    if (winner) startClip(winner,Math.max(audio.currentTime,when+(buffer ? 0.67 : 0)));
    else if (!buffer) ping(true);
  } catch { /* The game remains playable without audio. */ }
}
function ping(high = false) {
  if (!prepareSound()) return;
  try {
    const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
    osc.frequency.setValueAtTime(high ? 660 : 375,now);
    osc.frequency.exponentialRampToValueAtTime(high ? 980 : 540,now+.08);
    gain.gain.setValueAtTime(.052,now);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.16);
    osc.connect(gain).connect(output);
    osc.start(now);
    osc.stop(now+.18);
  } catch { /* Optional effect. */ }
}
function paintSound() {
  const button = $('#sound');
  button.innerHTML = icon(sound ? 'audio' : 'mute')+'<span>Звук '+(sound?'вкл.':'выкл.')+'</span>';
  button.title = sound ? 'Выключить звук' : 'Включить звук';
  button.setAttribute('aria-pressed',String(sound));
}
function setSound(enabled) {
  sound = enabled;
  if (!sound) stopEffect();
  if (output) output.gain.value = sound ? soundLevel : 0;
  paintSound();
}
window.addEventListener('storage',e=>{
  if (e.key===soundKey) setSound(e.newValue!=='off');
});
function showCatalog() {
  const rows = Object.entries(channels).map(([channel,name])=>{
    const shows=window.shows.filter(s=>byId[s.id].channel===channel);
    return `<section><h3>${avatar(channel)}${escapeHTML(name)}</h3>${shows.map(show=>
      `<button data-episodes="${show.id}">${escapeHTML(show.title)}<span>${collectionLabel(show)}</span>${icon('right')}</button>`).join('')}</section>`;
  }).join('');
  openModal('Все форматы · '+formatIds.length,`<div class="show-list full-list">${rows}</div>`);
}
async function stageTransition(previousSize) {
  const splash=$('#stageSplash');
  const medal = game.phase==='bronze' || game.phase==='final';
  const label = medal ? (game.phase==='bronze' ? 'Матч за бронзу' : 'За 1-е место') : game.stage;
  const headline = medal ? (game.phase==='bronze' ? 'Топ-3' : 'Финал') :
    previousSize+' '+icon('right')+' '+game.size;
  splash.innerHTML=`<div class="splash-ticket"><small>${icon('tree')} ${modeLabel(mode)}</small><b>${headline}</b><strong>${label}</strong></div>`;
  splash.hidden=false;
  await new Promise(resolve=>{
    const timer=setTimeout(resolve,1250);
    splash.onclick=()=>{clearTimeout(timer);stopEffect();resolve();};
  });
  splash.hidden=true;
  splash.onclick=null;
}
function showEpisodes(id,fromCatalog=false) {
  const show = byId[id];
  if (!show?.episodes) return;
  const episodes = [...show.episodes].sort((a,b)=>byId[a].date.localeCompare(byId[b].date));
  const number = episodes.indexOf(show.mostViewed.id)+1;
  const source = show.series ? 'части' : 'выпуска';
  openModal(escapeHTML(show.title),`
    ${fromCatalog?'<button class="back-list" data-do="catalog">'+icon('left')+'Все форматы</button>':''}
    <p>${escapeHTML(channels[show.channel])} · ${collectionLabel(show)} · 2026</p>
    <div class="total-metrics">Всего ${metrics(show,true)}</div>
    <small>Данные YouTube на ${dateLabel(window.catalog.asOf)}${episodes.length>1 ? ` На карточке — статистика ${source} №${number} с наибольшим числом просмотров.` : ''}</small>
    ${episodes.map((video,i)=>entry(video,null,(show.series?'Часть ':'Выпуск ')+(i+1)+' · '+dateLabel(byId[video].date)+' · '+byId[video].duration)).join('')}
    <div class="actions"><button class="yellow" data-do="${fromCatalog?'catalog':'close'}">${fromCatalog?'Все форматы':'Закрыть список'}</button></div>`);
}
function renderShow(card,side,id) {
  const {channel,title,mostViewed} = byId[id];
  const source = 'Больше всего просмотров · '+mostViewed.title+' · ';
  const count = collectionLabel(byId[id]);
  card.innerHTML = `
    <button class="pick" aria-label="Выбрать ${escapeHTML(title)}">
      <span class="cover"><img src="${thumb(id)}" alt="" fetchpriority="high">${metrics(mostViewed,false,source)}</span>
      <span class="info">
        <span class="byline">${avatar(channel)}${escapeHTML(channels[channel])}</span>
        <span class="title">${escapeHTML(title)}</span>
      </span>
    </button>
    <button class="watch episodes" aria-label="${count} · ${escapeHTML(title)}">${icon('stack')}${count}</button>`;
  card.querySelector('.pick').onclick = () => play(side);
  card.querySelector('.episodes').onclick = () => showEpisodes(id);
}
function renderCard(side) {
  const card = cards[side];
  const id = game.pair[side];
  if (id === card.dataset.id) return;
  if (byId[id].episodes) {
    card.dataset.id = id;
    return renderShow(card,side,id);
  }
  const {title,channel,duration,date} = byId[id];
  const name = escapeHTML(channels[channel]);
  const displayTitle = title.replace(/ +([!?,.])/g, '$1');
  card.dataset.id = id;
  card.innerHTML = `
    <button class="pick" aria-label="Выбрать: ${name} — ${escapeHTML(title)}">
      <span class="cover"><img src="${thumb(id)}" alt="" fetchpriority="high">${metrics(byId[id])}<span class="duration">${duration}</span></span>
      <span class="info">
        <span class="byline" title="${dateLabel(date)}">${avatar(channel)}${name}</span>
        <span class="title">${escapeHTML(displayTitle)}</span>
      </span>
    </button>
    <a class="watch" href="${url(id)}" target="_blank" rel="noopener noreferrer" aria-label="Смотреть на YouTube: ${escapeHTML(title)}">${icon('youtube')}Смотреть</a>`;
  card.querySelector('.pick').onclick = () => play(side);
}
function positionVS() {
  $('.versus').style.top = mobile.matches ? (cards[0].offsetHeight + cards[1].offsetTop) / 2 + 'px' : '';
}
new ResizeObserver(positionVS).observe(cards[0]);
mobile.addEventListener('change',positionVS);

function render() {
  $('#notice').hidden = true;
  const classic = isBracket(mode);
  const results = viewing || game.complete;
  document.body.classList.toggle('show-results',results);
  document.body.classList.toggle('show-formats',mode==='formats');
  $('#catalogBar').hidden = results || mode!=='formats';
  $('#catalogBar button').innerHTML = icon('stack')+'Все форматы · '+formatIds.length+icon('right');
  $('#subject').textContent = mode==='formats' ? 'формат' : 'видик';
  document.title = 'Лучший '+$('#subject').textContent+' ХАЗЯЕВОВ · 2026';
  $('#arena').setAttribute('aria-label',mode==='formats'?'Выбор формата':'Выбор ролика');
  for (const selector of ['.headline','#arena','#controls','.hint']) $(selector).hidden = results;
  $('#results').hidden = !results;
  const extra = friend ? `<button data-do="top">${icon('cup')} ${game.ranking.length?'Сравнить топы':'Топ друга'}</button>` :
    !game.actions.length ? previousButton() : '';
  $('#rival').hidden = results || !extra;
  $('#rival').innerHTML = extra;
  for (const type of modes) $('#'+type).setAttribute('aria-pressed',mode===type);
  if (results) {
    renderResults();
  } else {
    cards.forEach((card, side) => renderCard(side));
    positionVS();
    const label = classic ? game.stage : game.place === 1 ? 'Раунд' : game.place+'-е место';
    $('#counter').innerHTML = classic && game.total === 1 ? label :
      classic ? `${label}<i class="pair-count">${game.round} <span>из ${game.total}</span></i>` :
        `${label} ${label==='Раунд'?'':'· '}${game.round} <span>из ${game.total}</span>`;
    $('#bar i').style.width = 100 * game.round/game.total + '%';
    $('#bar').setAttribute('aria-valuemax',game.total);
    $('#bar').setAttribute('aria-valuenow',game.round);
    $('#undo').disabled = !game.actions.length;
    $('#skip').disabled = !game.queue.length;
    $('#skip').title = !game.queue.length ? 'Последняя пара' : classic ? 'Отложить пару до конца этапа' : 'Отложить соперника до конца очереди';
    $('#announce').textContent = $('#counter').textContent + '. ' + game.pair.map(id => byId[id].title).join(' или ');
    game.queue.slice(0,2).forEach(id => { new Image().src = thumb(id); });
  }
  save();
}
async function play(action) {
  if (busy || modal.open || $('#leaderboard').open || viewing || game.complete || (action === 'skip' && !game.queue.length)) return;
  busy = true;
  const classic = isBracket(mode);
  const place = game.ranking.length;
  const stage = game.stage, previousSize = game.size;
  const loser = action === 'skip' ? (game.champion === 1 ? 0 : 1) : 1 - action;
  const focus = cards.findIndex(c => c.contains(document.activeElement));
  const pair = game.pair.slice();
  game.act(action);
  const firstPlace = place === 0 && game.ranking.length > 0;
  const changedStage = classic && game.stage !== stage;
  if (action === 'skip') {
    stopEffect();
    ping();
  } else {
    playChoice(firstPlace);
    countVote(pair[action],pair[1-action],firstPlace);
  }
  save();
  const animate = !reduceMotion.matches;
  if (animate) {
    cards.forEach(c => c.classList.add('changing'));
    cards[loser].classList.add('out');
    if (action !== 'skip') cards[1-loser].classList.add(classic?'advance':'winner');
    else if (classic) cards[1-loser].classList.add('out');
    await wait(250);
  }
  cards.forEach(c => c.classList.remove('out','winner','advance'));
  const awarded = game.ranking.length > place;
  if (awarded) viewing = true;
  render();
  if (awarded) {
    window.scrollTo(0,0);
    celebrate();
  } else if (!viewing) {
    if (animate) {
      cards[loser].classList.add('in');
      if (classic) cards[1-loser].classList.add('in');
    }
    if (changedStage && animate) await stageTransition(previousSize);
    if (focus !== -1 && (classic || focus === loser)) cards[focus].querySelector('.pick').focus({preventScroll:true});
  }
  if (animate && !awarded && !changedStage) await wait(275);
  cards.forEach(c => c.classList.remove('changing','in'));
  busy = false;
}
function undo() {
  if (!game.actions.length || busy) return;
  if (modal.open) modal.close();
  stopEffect();
  cancelVote();
  const votes = game.votes;
  game = (isBracket(mode)?Classic:Tournament).replay(game.order, game.actions.slice(0,-1));
  game.votes = votes;
  viewing = false;
  render();
  window.scrollTo(0,0);
}

function episodeChip(v) {
  return `<span class="episode-chip">${icon('stack')}${collectionLabel(v)}${icon('right')}</span>`;
}
function entry(id,rank,extra = '') {
  const v = byId[id];
  return `<a class="entry" ${itemLink(id)}>
    ${rank ? '<b>'+rank+'</b>' : ''}<img loading="lazy" src="${thumb(id)}" alt="">
    <span>${escapeHTML(v.title)}<small>${escapeHTML(channels[v.channel])} · ${extra || (v.episodes?'2026':dateLabel(v.date))}</small>
    ${v.episodes?episodeChip(v):metrics(v,true)}</span>${icon(v.episodes?'right':'youtube')}</a>`;
}
function openModal(title,content) {
  $('#modalBody').innerHTML = `<h2 id="modalHeading">${title}</h2>` + content;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  $('#closeModal').focus({preventScroll:true});
}
function showTop() {
  if (busy) return;
  if (game.ranking.length || friend) {
    modal.close();
    viewing = true;
    render();
    window.scrollTo(0,0);
    return;
  }
  const leader = game.pair[game.champion];
  openModal('Мой топ',`<p>${isBracket(mode)? modeLabel(mode)+' · '+game.stage:'Царь горы'} · Раунд ${game.round} из ${game.total}</p>
    ${leader ? '<h3>Сейчас лидирует</h3>' + entry(leader,null,'Побед: ' + game.wins[leader]) : ''}
    <p>После финала здесь появится твой результат. Им можно будет поделиться по ссылке.</p>
    <div class="actions"><button data-do="close" class="yellow">Продолжить</button>
    ${previousButton()}<button data-do="restart">${icon('again')}Начать заново</button></div>`);
}
function rules() {
  const list = Object.entries(channels).map(([id,name]) =>
    `<a class="channel" href="https://www.youtube.com/channel/${id}/videos" target="_blank" rel="noopener noreferrer">${avatar(id)}${escapeHTML(name)}<span>${videos.filter(v=>v.channel===id).length}</span></a>`).join('');
  openModal('Как играть',`
    <p>Выбери ролик касанием или стрелками ← и →. «Смотреть» открывает YouTube без голоса. «Отменить» возвращает предыдущую пару.</p>
    <p><b>Царь горы.</b> Победитель остаётся. Для первого места нужно сделать ${ids.length-1} выборов. Части одной истории собраны в карточку. Дальше за каждое место спорят проигравшие предыдущему победителю. Единственный претендент занимает место сразу. Пропуск откладывает соперника до конца очереди.</p>
    <p><b>Классика.</b> Победители пар переходят в следующий этап. Если пары делятся неровно, часть участников проходит дальше автоматически. Пропуск откладывает всю пару. После полуфиналов выбираешь третье место, потом победителя финала. В итоге получишь топ-4.</p>
    <p><b>Форматы.</b> Выбирай шоу целиком. В сетке ${formatIds.length} формата, у каждого одна карточка. Кнопка с числом выпусков откроет их список без голоса. Полуфиналы, матч за бронзу и финал определят топ-4. Результаты форматов в общем топе считаются отдельно.</p>
    <button data-do="catalog">${icon('stack')}Все форматы · ${formatIds.length}</button>
    <p>На превью показаны просмотры и лайки на ${dateLabel(window.catalog.asOf)} Если в карточке несколько роликов, обе цифры относятся к самому просматриваемому из них. Нажми на число частей или выпусков, чтобы увидеть сумму, статистику каждого ролика и ссылки на YouTube.</p>
    <p>При новом заходе ролики перемешиваются. Чтобы вернуться к сохранённой игре, нажми «Продолжить прошлую игру» до первого голоса. Все режимы сохраняются отдельно в этом браузере. В «Моём топе» нажми «Поделиться» и отправь ссылку другу. Ссылка содержит выбранные места и ник, если ты его указал. В «Классике» и «Форматах» друг также получит твою стартовую сетку.</p>
    <p><b>Общий топ.</b> Каждый выбор добавляет ролику победу в паре. Отдельно считаются первые места в играх. Пропуски не идут в зачёт. Отмена убирает голос. Для статистики на сервер отправляются режим и результат пары без ника.</p>
    <h3>${videos.length} видео · ${Object.keys(channels).length} каналов</h3>${list}
    <small>Публичные ролики из вкладки «Видео» с 1 января по ${dateLabel(window.catalog.asOf)} Без Shorts и трансляций. Выпуски Коваля участвуют только в «Форматах». Превью и аватарки взяты с каналов YouTube.</small>`);
}
function exportRanking() {
  const rows = game.ranking.map((id,i) => `${i+1}. ${byId[id].title}\n${channels[byId[id].channel]}
${(byId[id].episodes || [id]).map(vid=>byId[vid].title+' · '+url(vid)).join('\n')}`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['Лучший видик ХАЗЯЕВОВ · 2026\n\n'+rows.join('\n\n')],{type:'text/plain;charset=utf-8'}));
  a.download = 'Мой топ — ХАЗЯЕВА 2026.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}
$('#hill').onclick = () => selectMode('hill');
$('#classic').onclick = chooseClassic;
$('#formats').onclick = () => selectMode('formats');
$('#top').onclick = showTop;
$('#sound').onclick = () => {
  setSound(!sound);
  try { localStorage.setItem(soundKey,sound?'on':'off'); } catch {}
  if (sound) { ping(); if (audio) loadEffect('pick'); }
};
$('#rules').onclick = rules;
$('#undo').onclick = undo;
$('#skip').onclick = () => play('skip');
$('#closeModal').onclick = () => modal.close();
modal.addEventListener('click',event => {
  const box = modal.getBoundingClientRect();
  if (event.target === modal && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) modal.close();
});
document.addEventListener('click',event => {
  const show = event.target.closest('[data-episodes]')?.dataset.episodes;
  if (show) {
    event.preventDefault();
    return showEpisodes(show,!!event.target.closest('.full-list'));
  }
  const size = event.target.closest('[data-size]')?.dataset.size;
  if (size) return startClassic(Number(size));
  const action = event.target.closest('[data-do]')?.dataset.do;
  switch (action) {
    case 'catalog': showCatalog(); break;
    case 'choose': chooseClassic(); break;
    case 'previous': resumePrevious(); break;
    case 'oldClassic': resumePrevious('classic'); break;
    case 'resume': selectMode('classic'); break;
    case 'hill': selectMode('hill'); break;
    case 'formats': selectMode('formats'); break;
    case 'top': showTop(); break;
    case 'tools': topTools(); break;
    case 'join': playFriend(); break;
    case 'accept': playFriend(true); break;
    case 'play': stopEffect(); viewing = false; render(); window.scrollTo(0,0); break;
    case 'share': shareTop(); break;
    case 'copy': copyLink(); break;
    case 'native': sendLink(); break;
    case 'solo': leaveComparison(); break;
    case 'close': modal.close(); break;
    case 'undo': undo(); break;
    case 'export': exportRanking(); break;
    case 'restart':
      if (mode === 'classic') return chooseClassic();
      openModal('Начать заново?',`<p>Текущий топ этого режима сбросится. Пары перемешаются.</p>
        <div class="actions"><button data-do="close">Отмена</button><button class="yellow" data-do="confirm">Начать заново</button></div>`);
      break;
    case 'confirm':
      modal.close();
      selectMode(mode,freshGame(mode,game.order.length));
  }
});
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || viewing || modal.open || $('#leaderboard').open || event.repeat || game.complete) return;
  if (['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();
    play(event.key === 'ArrowLeft' ? 0 : 1);
  }
});
if (sound) fetchClip('pick');
initLeaderboard();
startVotes();
paintSound();
render();
if (!viewing && new URLSearchParams(location.search).get('list')==='1') {
  showCatalog();
  history.replaceState(null,'',location.pathname+'?mode=formats');
}
if (viewing) celebrate();
else if (location.hash) notice('Не удалось прочитать топ. Проверь, целиком ли скопирована ссылка.');

if ('serviceWorker' in navigator && location.protocol==='https:') {
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
