"use strict";

const $ = selector => document.querySelector(selector);
const { videos, channels } = window.catalog;
const byId = Object.fromEntries(videos.map(v => [v.id, v]));
const ids = videos.map(v => v.id);
const formatIds = window.shows.map(show => show.id);
for (const show of window.shows) {
  const cover = byId[show.episodes[0]];
  byId[show.id] = {...show,channel:cover.channel,cover:cover.id,date:cover.date};
}
const entrants = type => type === 'formats' ? formatIds : ids;
const sizesFor = type => type === 'classic' ? [8,16,32,64,ids.length] : [entrants(type).length];
const isBracket = type => type === 'classic' || type === 'formats';
const modes = ['hill','classic','formats'];
const episodeLabel = n => n+' '+(n===1?'выпуск':n<5?'выпуска':'выпусков');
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
let busy = false, sound = true, audio, noticeTimer;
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
    if (saved && sizesFor(type).includes(saved.order.length) &&
        new Set(saved.order).size === saved.order.length && saved.order.every(id => entrants(type).includes(id)) &&
        Array.isArray(saved.actions)) {
      if (mode === type) sound = saved.sound !== false;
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
  if (modal.open) modal.close();
  if (fresh) previous[type] = null;
  if (friend && (type==='formats') !== (friend.mode==='formats')) {
    friend = null;
    history.replaceState(null,'',location.pathname);
  }
  if (location.search === '?mode=formats' && type!=='formats') history.replaceState(null,'',location.pathname+location.hash);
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
function ping(high = false) {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
    osc.frequency.setValueAtTime(high ? 660 : 375,now);
    osc.frequency.exponentialRampToValueAtTime(high ? 980 : 540,now+.08);
    gain.gain.setValueAtTime(.052,now);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.16);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now+.18);
  } catch { /* Optional effect. */ }
}
function paintSound() {
  $('#sound').innerHTML = icon(sound ? 'audio' : 'mute');
  $('#sound').ariaLabel = $('#sound').title = sound ? 'Выключить звук' : 'Включить звук';
}
function showEpisodes(id) {
  const show = byId[id];
  if (!show?.episodes) return;
  const episodes = [...show.episodes].sort((a,b)=>byId[a].date.localeCompare(byId[b].date));
  openModal(escapeHTML(show.title),`<p>${escapeHTML(channels[show.channel])} · ${episodeLabel(episodes.length)} за 2026 год</p>
    ${episodes.map(video=>entry(video,null)).join('')}
    <div class="actions"><button class="yellow" data-do="close">Вернуться к выбору</button></div>`);
}
function renderShow(card,side,id) {
  const {channel,title,episodes} = byId[id];
  const count = episodeLabel(episodes.length);
  card.innerHTML = `
    <button class="pick" aria-label="Выбрать формат ${escapeHTML(title)}">
      <span class="cover"><img src="${thumb(id)}" alt="" fetchpriority="high"></span>
      <span class="info">
        <span class="byline">${avatar(channel)}${escapeHTML(channels[channel])}</span>
        <span class="title">${escapeHTML(title)}</span>
      </span>
    </button>
    <button class="watch episodes" aria-label="Открыть выпуски шоу ${escapeHTML(title)}">${icon('stack')}${count}</button>`;
  card.querySelector('.pick').onclick = () => play(side);
  card.querySelector('.episodes').onclick = () => showEpisodes(id);
}
function renderCard(side) {
  const card = cards[side];
  const id = game.pair[side];
  if (id === card.dataset.id) return;
  if (mode === 'formats') {
    card.dataset.id = id;
    return renderShow(card,side,id);
  }
  const {title,channel,duration,date} = byId[id];
  const name = escapeHTML(channels[channel]);
  const displayTitle = title.replace(/ +([!?,.])/g, '$1');
  card.dataset.id = id;
  card.innerHTML = `
    <button class="pick" aria-label="Выбрать: ${name} — ${escapeHTML(title)}">
      <span class="cover"><img src="${thumb(id)}" alt="" fetchpriority="high"><span class="duration">${duration}</span></span>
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
    const label = mode==='formats' && game.size===16 ? '1/8 финала' : classic ? game.stage : game.place === 1 ? 'Раунд' : game.place+'-е место';
    $('#counter').innerHTML = classic && game.total === 1 ? label :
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
  const stage = game.stage;
  const loser = action === 'skip' ? (game.champion === 1 ? 0 : 1) : 1 - action;
  const focus = cards.findIndex(c => c.contains(document.activeElement));
  ping(!game.queue.length);
  const pair = game.pair.slice();
  game.act(action);
  if (action !== 'skip') countVote(pair[action],pair[1-action],place === 0 && game.ranking.length > 0);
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
    if (classic && game.stage !== stage && game.advanced) {
      notice('Без пары проходит ' + channels[byId[game.advanced].channel]);
    }
    if (focus !== -1 && (classic || focus === loser)) cards[focus].querySelector('.pick').focus({preventScroll:true});
  }
  if (animate && !awarded) await wait(275);
  cards.forEach(c => c.classList.remove('changing','in'));
  busy = false;
}
function undo() {
  if (!game.actions.length || busy) return;
  if (modal.open) modal.close();
  cancelVote();
  const votes = game.votes;
  game = (isBracket(mode)?Classic:Tournament).replay(game.order, game.actions.slice(0,-1));
  game.votes = votes;
  viewing = false;
  render();
  window.scrollTo(0,0);
}

function entry(id,rank,extra = '') {
  const v = byId[id];
  return `<a class="entry" href="${url(id)}" target="_blank" rel="noopener noreferrer">
    ${rank ? '<b>'+rank+'</b>' : ''}<img loading="lazy" src="${thumb(id)}" alt="">
    <span>${escapeHTML(v.title)}<small>${escapeHTML(channels[v.channel])} · ${extra || (v.episodes ? episodeLabel(v.episodes.length) : dateLabel(v.date))}</small></span></a>`;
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
    <p><b>Царь горы.</b> Победитель остаётся. За 103 сравнения выберешь первое место. Дальше за каждое место спорят проигравшие предыдущему победителю. Единственный претендент занимает место сразу. Пропуск откладывает соперника до конца очереди.</p>
    <p><b>Классика.</b> Победители пар переходят в следующий этап. При нечётном числе участников один проходит без пары. Пропуск откладывает всю пару. После полуфиналов выбираешь третье место, потом победителя финала. В итоге получишь топ-4.</p>
    <p><b>Форматы.</b> Выбирай шоу целиком. В сетке 16 форматов, у каждого одна карточка. Кнопка с числом выпусков откроет их список без голоса. Полуфиналы, матч за бронзу и финал определят топ-4. Результаты форматов в общем топе считаются отдельно.</p>
    <details class="show-list"><summary>Все форматы (${formatIds.length})</summary>
      ${window.shows.map(show=>`<button data-episodes="${show.id}">${avatar(byId[show.id].channel)}${escapeHTML(show.title)}<span>${show.episodes.length}</span></button>`).join('')}
    </details>
    <p>При новом заходе ролики перемешиваются. Чтобы вернуться к сохранённой игре, нажми «Продолжить прошлую игру» до первого голоса. Все режимы сохраняются отдельно в этом браузере. В «Моём топе» нажми «Поделиться» и отправь ссылку другу. Ссылка содержит выбранные места и ник, если ты его указал. В «Классике» и «Форматах» друг также получит твою стартовую сетку.</p>
    <p><b>Общий топ.</b> Каждый выбор добавляет ролику победу в паре. Отдельно считаются первые места в играх. Пропуски не идут в зачёт. Отмена убирает голос. Для статистики на сервер отправляются режим и результат пары без ника.</p>
    <h3>${ids.length} ролика · ${Object.keys(channels).length} каналов</h3>${list}
    <small>Публичные ролики из вкладки «Видео» с 1 января по ${dateLabel(window.catalog.asOf)} Без Shorts и трансляций. Превью и аватарки взяты с каналов YouTube.</small>`);
}
function exportRanking() {
  const rows = game.ranking.map((id,i) => `${i+1}. ${byId[id].title}\n${channels[byId[id].channel]} · ${url(id)}`);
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
$('#sound').onclick = () => { sound = !sound; paintSound(); save(); ping(); };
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
  if (show) return showEpisodes(show);
  const size = event.target.closest('[data-size]')?.dataset.size;
  if (size) return startClassic(Number(size));
  const action = event.target.closest('[data-do]')?.dataset.do;
  switch (action) {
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
    case 'play': viewing = false; render(); window.scrollTo(0,0); break;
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
initLeaderboard();
startVotes();
paintSound();
render();
if (viewing) celebrate();
else if (location.hash) notice('Не удалось прочитать топ. Проверь, целиком ли скопирована ссылка.');

if ('serviceWorker' in navigator && location.protocol==='https:') {
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
