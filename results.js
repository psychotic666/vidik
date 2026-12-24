"use strict";

// Keep the snapshot in the URL fragment. YouTube IDs survive catalog reordering.
function cleanName(value) {
  return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0,22).join('');
}
function readSnapshot(hash) {
  if (!hash.startsWith('#top=') || hash.length > 2000) return null;
  const params = new URLSearchParams(hash.slice(1));
  const ranking = params.get('top').split('.');
  const type = params.get('mode');
  if (!modes.includes(type)) return null;
  const valid = entrants(type);
  if (!ranking.length || ranking.length > valid.length ||
      new Set(ranking).size !== ranking.length || ranking.some(id => !valid.includes(id)) ||
      (isBracket(type) && ranking.length !== 4)) return null;
  const pool = params.get('pool')?.split('.');
  if (pool && (!isBracket(type) || !sizesFor(type).includes(pool.length) ||
      new Set(pool).size !== pool.length || pool.some(id => !valid.includes(id)) ||
      ranking.some(id => !pool.includes(id)))) return null;
  return {ranking, pool, mode:type, name:cleanName(params.get('name') || '')};
}
function snapshotLink() {
  const params = new URLSearchParams({top:game.ranking.join('.'),mode});
  if (isBracket(mode)) params.set('pool',game.order.join('.'));
  const name = cleanName($('#nickname').value);
  if (name) params.set('name',name);
  return location.href.split(/[?#]/)[0] + '#' + params.toString();
}
function shareTop() {
  if (!game.ranking.length) return;
  openModal('Поделиться топом',`
    <p>Друг увидит выбранные места и сможет сравнить их со своими. Если поменяешь топ, отправь новую ссылку.</p>
    <label class="field">Ник <small>по желанию</small>
      <input id="nickname" maxlength="22" autocomplete="off" placeholder="Например, Саша">
    </label>
    <label class="field">Ссылка на твой топ
      <input id="snapshot" readonly>
    </label>
    <div class="actions"><button class="yellow" data-do="copy">${icon('link')}Скопировать ссылку</button>
    ${navigator.share ? '<button data-do="native">'+icon('share')+'Отправить</button>' : ''}</div>
    <p id="copyStatus" role="status"></p>`);
  const updateLink = () => {
    $('#snapshot').value = snapshotLink();
    $('#copyStatus').textContent = '';
  };
  $('#nickname').oninput = updateLink;
  $('#snapshot').onclick = () => $('#snapshot').select();
  updateLink();
}
async function copyLink() {
  const input = $('#snapshot'), status = $('#copyStatus');
  let copied = false;
  try {
    await navigator.clipboard.writeText(input.value);
    copied = true;
  } catch {
    input.focus();
    input.select();
    try { copied = document.execCommand('copy'); } catch { /* Leave selected for manual copy. */ }
  }
  status.textContent = copied ? 'Ссылка скопирована!' : 'Выделенную ссылку можно скопировать вручную.';
}
async function sendLink() {
  try {
    await navigator.share({title:document.title,text:'Вот мой топ ХАЗЯЕВ! Сравним?',url:snapshotLink()});
  } catch (e) { if (e.name !== 'AbortError') await copyLink(); }
}
function preferExistingTop() {
  if (!friend) return;
  if ((mode==='formats') !== (friend.mode==='formats')) {
    mode = friend.mode;
    game = games[mode] ??= freshGame(mode,friend.pool?.length || ids.length);
  }
  if (game.ranking.length) return;
  const other = mode === 'hill' ? 'classic' : 'hill';
  for (const type of mode==='formats' ? ['formats'] : [mode,other]) {
    if (games[type]?.ranking.length || previous[type]?.ranking.length) {
      mode = type;
      if (!games[type]?.ranking.length) [games[type],previous[type]] = [previous[type],games[type]];
      game = games[type];
      return;
    }
  }
}
function sameBracket() {
  return friend?.pool && games[friend.mode]?.order.join('.') === friend.pool.join('.');
}
function playFriend(confirmed = false) {
  if (!friend?.pool) return;
  if (sameBracket() && !games[friend.mode].complete) return selectMode(friend.mode);
  if ((games[friend.mode]?.actions.length || previous[friend.mode]) && !confirmed) {
    openModal('Турнир друга',`<p>Заменить игру в режиме «${modeLabel(friend.mode)}» турниром друга? Остальные режимы сохранятся.</p>
      <div class="actions"><button data-do="close">Отмена</button><button class="yellow" data-do="accept">Начать</button></div>`);
    return;
  }
  selectMode(friend.mode,new Classic(friend.pool.slice()));
}
function leaveComparison() {
  history.replaceState(null,'',location.pathname+location.search);
  friend = null;
  viewing = !!game.ranking.length;
  render();
  window.scrollTo(0,0);
}
window.addEventListener('hashchange', () => {
  modal.close();
  friend = readSnapshot(location.hash);
  preferExistingTop();
  viewing = !!friend || game.complete;
  render();
  if (friend) celebrate();
  else if (location.hash) notice('Ссылка на топ повреждена.');
  window.scrollTo(0,0);
});
function modeLabel(type) { return {formats:'Форматы',classic:'Классика',hill:'Царь горы'}[type]; }
function poster(id, rank, compact = false, match = false) {
  if (!id) return '<div class="missing">Место ещё не выбрано</div>';
  const v = byId[id];
  const heading = escapeHTML(v.title.replace(/ +([!?,.])/g,'$1'));
  return `<a class="poster rank-${rank}${compact?' compact':''}${match?' same':''}" href="${url(id)}"
    target="_blank" rel="noopener noreferrer" style="--delay:${[0,180,90,0][rank] || 0}ms">
    <div class="picture">
      <img alt="" src="${thumb(id)}" loading="${rank <= 3 ? 'eager':'lazy'}">
      <span class="rank-tag">${rank === 1 ? icon('cup'):''}${rank}<span>-е место</span></span>
      ${match ? '<span class="match">Совпало!</span>' : ''}
    </div>
    <div class="caption"><div>${avatar(v.channel)}${escapeHTML(channels[v.channel])}${icon('youtube')}</div>
    <b>${heading}</b>${v.episodes?'<small>'+episodeLabel(v.episodes.length)+'</small>':''}</div></a>`;
}
function titleArt(first,second) {
  return `<h1 class="result-title"><span>${first}</span> <em>${second}<svg viewBox="0 0 310 18" preserveAspectRatio="none" aria-hidden="true"><path d="M1 12Q135-6 304 6L309 10Q170 3 2 17ZM39 17Q155 7 267 12L270 16Q180 12 39 18"/></svg></em></h1>`;
}
function soloTop(ranking,guest) {
  const title = guest ? titleArt('Топ','друга') : titleArt('Мой','топ');
  const label = guest && friend.name ? escapeHTML(friend.name) + ' · ' : '';
  const count = Math.min(3,ranking.length);
  return `${title}<p class="subtitle">${label}${modeLabel(guest?friend.mode:mode)} · ХАЗЯЕВА 2026</p>
    <div class="podium count-${count}">${ranking.slice(0,3).map((id,i)=>poster(id,i+1)).join('')}</div>
    ${ranking.length>3 ? '<div class="more-ranks">'+ranking.slice(3).map((id,i)=>entry(id,i+4)).join('')+'</div>':''}`;
}
function compareTops() {
  const a = game.ranking, b = friend.ranking;
  const n = Math.min(3,a.length,b.length);
  const hits = a.slice(0,n).filter(id=>b.slice(0,n).includes(id)).length;
  const summary = n===1 ? (hits ? 'Один победитель на двоих!' : 'Победители разные') :
    `Общих ${mode==='formats'?'форматов':'роликов'} в топ-${n} <strong>${hits} из ${n}</strong>`;
  const label = friend.name ? escapeHTML(friend.name) : 'Друг';
  const columns = `<div class="names"><div><b>Ты</b><small>${modeLabel(mode)}</small></div>
    <div><b>${label}</b><small>${modeLabel(friend.mode)}</small></div></div>`;
  const rows = Array.from({length:Math.max(a.length,b.length)},(_,i)=>{
    const same = a[i] === b[i];
    return `<div class="match-row">${poster(a[i],i+1,i>0,same)}${poster(b[i],i+1,i>0,same)}</div>`;
  });
  const sharedCount = Math.max(Math.min(a.length,b.length),Math.min(3,rows.length));
  return titleArt('Сравнение','топов') + `<p class="subtitle">${summary}</p>` + columns +
    rows.slice(0,sharedCount).join('') + (rows.length>sharedCount ?
    `<details><summary>Остальные места (${rows.length-sharedCount})</summary>${rows.slice(sharedCount).join('')}</details>` : '');
}
function renderResults() {
  const own = game.ranking.length > 0;
  const comparing = friend && own;
  const share = `<button data-do="share" class="yellow">${icon('share')}Поделиться</button>`;
  const playButton = !game.complete ? `<button data-do="play" class="${own?'':'yellow'}">${own ? 'Выбрать '+game.place+'-е место' : game.actions.length ? 'Продолжить игру':'Собрать свой топ'}</button>` : '';
  const other = mode === 'hill' ? '<button data-do="choose">'+icon('tree')+'Классика</button>' :
    '<button data-do="hill">'+icon('crown')+'Царь горы</button>';
  const join = !own && friend?.pool ?
    `<button data-do="join" class="yellow">${sameBracket() ? 'Продолжить турнир' : friend.mode==='formats'?'Сыграть на тех же форматах':'Сыграть на тех же '+friend.pool.length+' роликах'}</button>` : '';
  const section = $('#results');
  section.innerHTML = `<div class="result-actions">
    ${own ? share : ''}${join || playButton}${friend?'<button data-do="solo">'+(own?'Мой топ':'К игре')+'</button>':other}
    ${own?'<button class="round" data-do="tools" aria-label="Действия с топом" title="Действия с топом">•••</button>':''}
    </div><div class="scores ${comparing?'compare':''}">${comparing ? compareTops() : soloTop(own?game.ranking:friend.ranking,!own)}</div>
    ${!own ? '<p class="guest-tip">Когда выберешь победителя, здесь появятся оба топа.</p><div class="actions">'+other+'</div>' : ''}`;
  $('#announce').textContent = comparing ? 'Сравнение топов' : own ? 'Твой топ готов' : 'Топ друга';
}
function topTools() {
  openModal('Мой топ',`<div class="actions">
    ${friend?.pool && !sameBracket() ? '<button data-do="join">Сыграть турнир друга</button>' : ''}
    ${!friend && mode!=='formats' ? '<button data-do="formats">'+icon('shows')+'Форматы</button>' : ''}
    <button data-do="export">${icon('down')}Скачать топ</button>
    <button data-do="undo">${icon('undo')}Отменить выбор</button>
    <button data-do="restart">${icon('again')}Начать заново</button>
    <button data-do="${mode==='classic'?'hill':'choose'}">Сменить режим</button>
  </div>`);
}
function celebrate() {
  if (reduceMotion.matches || !Element.prototype.animate) return;
  document.querySelectorAll('.confetti').forEach(el => el.remove());
  const root = document.createElement('div');
  root.className = 'confetti';
  root.setAttribute('aria-hidden','true');
  document.body.append(root);
  for (let i=0;i<78;i++) {
    const paper = document.createElement('i');
    const side = i%2 ? 1 : -1;
    const dx = -side * (4+Math.random()*36);
    const height = 37+Math.random()*52;
    const rotation = (Math.random()-.5)*1400;
    paper.style.left = side === 1 ? '101%' : '-1%';
    paper.style.background = ['#ffda32','#f74a35','#6fa1ff','#151513','#9f80fa'][i%5];
    if (i%4===0) paper.style.borderRadius = '50%';
    root.append(paper);
    const frames = Array.from({length:31},(_,k)=>{
      const t=k/30;
      const x=dx*t + Math.sin(t*7)*1.3;
      const y= -4*height*t*(1-t) + 52*t*t;
      return {transform:`translate(${x}vw,${y}vh) rotate(${rotation*t}deg) rotateY(${620*t}deg)`,opacity:t<.78?1:(1-t)/.22};
    });
    paper.animate(frames,{duration:1450+Math.random()*950,delay:Math.random()*220,fill:'both'});
  }
  setTimeout(()=>root.remove(),2800);
}
