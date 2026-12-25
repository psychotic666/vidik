"use strict";

// Keep unsent actions across network failures. Duplicate deliveries use the same
// event key; no shared browser identifier, nickname or personal ranking is sent.
const statsHost = 'https://vidik-hazyaev-2026.psssychoticcc.chatgpt.site';
const remoteOptions = {credentials:'omit',referrerPolicy:'no-referrer'};
const voteQueue = new Map();
const votePrefix = 'vidik2026:pending:';
let sending, retryTimer, retryDelay=8000;
function queueVote(event) {
  const value = JSON.stringify(event);
  voteQueue.set(event.id,value);
  try { localStorage.setItem(votePrefix+event.id,value); } catch {}
  flushVotes();
}
function flushVotes() {
  if (sending) return sending;
  if (!voteQueue.size) return Promise.resolve();
  clearTimeout(retryTimer);
  sending = (async () => {
    while (voteQueue.size) {
      const [id,value] = voteQueue.entries().next().value;
      try {
        const endpoint = JSON.parse(value).mode === 'formats' ? '/api/formats' : '/api/stats';
        const res = await fetch(statsHost+endpoint,{...remoteOptions,method:'POST',headers:{'Content-Type':'application/json'},
          body:value,keepalive:true,signal:AbortSignal.timeout(9000)});
        if (res.status!==400 && (!res.ok || !(await res.json()).ok)) break;
        if (voteQueue.get(id) === value) voteQueue.delete(id);
        try {
          if (localStorage.getItem(votePrefix+id) === value) localStorage.removeItem(votePrefix+id);
        } catch {}
      } catch { break; }
    }
  })().finally(() => {
    sending = null;
    if (voteQueue.size) {
      retryTimer = setTimeout(flushVotes,retryDelay);
      retryDelay = Math.min(120000, retryDelay*2);
    } else retryDelay = 8000;
  });
  return sending;
}
function startVotes() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(votePrefix)) continue;
      const value = localStorage.getItem(k);
      if (value) voteQueue.set(k.slice(votePrefix.length),value);
    }
  } catch {}
  window.addEventListener('online',flushVotes);
  flushVotes();
}
function countVote(winner,loser,champion) {
  const id = crypto.randomUUID();
  game.votes ??= {};
  game.votes[game.actions.length] = id;
  queueVote({id,mode,winner,loser,champion});
}
function cancelVote() {
  const id = game.votes?.[game.actions.length];
  if (!id) return;
  delete game.votes[game.actions.length];
  queueVote({id,mode,cancel:true});
}

function initLeaderboard() {
  const board = $('#leaderboard'), list = $('#rankingList'), status = $('#rankStatus');
  const search = $('#rankSearch'), refresh = $('#rankRefresh');
  const formats = new Intl.NumberFormat('ru-RU');
  const number = n => formats.format(n);
  let lastHtml = null, rows = null, filter = 'all', sort = 'wins', timer, loading = false;
  function paint() {
    const shows = filter === 'formats';
    $('#rankSubject').textContent = shows ? 'Формат':'Видик';
    search.placeholder = shows ? 'Формат или канал':'Ролик или канал';
    search.setAttribute('aria-label',search.placeholder);
    if (!rows) return;
    const scores = new Map(entrants(filter).map(id=>[id,{id,wins:0,matches:0,firsts:0}]));
    let matches=0, champions=0;
    for (const row of rows) {
      if (filter!=='all' && row.mode!==filter) continue;
      const record=scores.get(groupOf.get(row.id) || row.id);
      if (!record) continue;
      matches+=row.wins;
      champions+=row.firsts;
      for (const stat of ['wins','firsts','matches']) record[stat]+=row[stat];
    }
    const normalized = value => value.toLocaleLowerCase('ru').replace(/ё/g,'е');
    const words = normalized(search.value.trim()).split(/\s+/);
    const sorted = [...scores.values()];
    for (const row of sorted) row.rate=row.matches ? row.wins/row.matches : -1;
    sorted.sort((a,b)=>b[sort]-a[sort] || b.wins-a.wins || b.firsts-a.firsts || b.rate-a.rate ||
      byId[a.id].title.localeCompare(byId[b.id].title,'ru'));
    let rank = 0;
    const html = sorted.map((row,i)=>{
      const {id,wins,matches,firsts,rate}=row, video=byId[id];
      if (!i || row[sort] !== sorted[i-1][sort]) rank=i+1;
      const place = row[sort]>0 ? rank : 0;
      const name = channels[video.channel];
      if (!words.every(word=>normalized(video.title+' '+name).includes(word))) return '';
      const pct = matches ? Math.round(rate*1000)/10 : null;
      const value = pct===null ? '—' : number(pct)+'%';
      return `<li class="standing ${place>0 && place<=3?'medal medal-'+place:''}">
        <span class="position">${place?number(place):'—'}</span>
        <a class="rank-video" ${itemLink(id)}>
          <img loading="lazy" src="${thumb(id)}" alt="">
          <div><b>${escapeHTML(video.title.replace(/ +([!?,.])/g,'$1'))}</b>
          <span>${avatar(video.channel)}${escapeHTML(name)}${video.episodes?' · '+collectionLabel(video):''}</span></div>
        </a>
        <div class="stat wins"><b>${number(wins)}</b><small>из ${number(matches)}</small></div>
        <div class="stat firsts"><b>${number(firsts)}</b><small>1-е место</small></div>
        <div class="stat rate"><b>${value}</b><i><u style="width:${pct || 0}%"></u></i></div>
      </li>`;
    }).join('');
    if (lastHtml !== html) {
      list.innerHTML = html || '<li class="no-match">Ничего не найдено. Попробуй другое название или канал.</li>';
      lastHtml = html;
    }
    $('#rankTotals').innerHTML = `Сыграно пар <b>${number(matches)}</b> <span>·</span> Выбрано чемпионов <b>${number(champions)}</b>`;
    $('#rankEmpty').hidden = matches>0;
    board.dataset.sort = sort;
  }
  let generation=0, controller;
  const last = {};
  async function load() {
    if (loading) return;
    const source = filter==='formats' ? 'formats' : 'videos';
    const key='vidik2026:totals:'+source;
    const id=++generation;
    loading=true;
    refresh.disabled=true;
    let live=false;
    const showBackup = data => {
      if (id!==generation || live || !data || !Array.isArray(data.rows)) return;
      if (!last[source] || last[source].at<data.at) last[source]=data;
      rows=last[source].rows;
      paint();
      const when = new Date(last[source].at).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
      status.textContent='Копия от '+when+(voteQueue.size ? ' · Голоса отправятся при подключении' : '');
    };
    status.textContent='Обновляем…';
    try { showBackup(JSON.parse(localStorage.getItem(key))); } catch {}
    showBackup(last[source]);
    const backup = fetch('ranking.json',{cache:'no-cache',signal:AbortSignal.timeout(6000)})
      .then(res=>res.json()).then(data=>showBackup({at:data.at,rows:data[source]})).catch(()=>{});
    controller = new AbortController();
    const ctrl=controller;
    const timeout=setTimeout(()=>ctrl.abort(),6500);
    try {
      await Promise.race([flushVotes(),new Promise(resolve=>setTimeout(resolve,1200))]);
      if (id!==generation) return;
      const res = await fetch(statsHost+(source==='formats'?'/api/formats':'/api/stats'),
        {...remoteOptions,cache:'no-store',signal:ctrl.signal});
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!Array.isArray(data.rows)) throw Error();
      if (id!==generation) return;
      live=true;
      rows=data.rows;
      last[source]={at:new Date().toISOString(),rows};
      try { localStorage.setItem(key,JSON.stringify(last[source])); } catch {}
      paint();
      status.textContent=voteQueue.size ? 'Некоторые голоса ещё отправляются.' :
        'Обновлено в '+new Date().toLocaleTimeString('ru-RU');
    } catch {
      await backup;
      if (id===generation && !rows) status.textContent='Нет связи с рейтингом. Попробуй обновить позже.';
    } finally {
      clearTimeout(timeout);
      if (id===generation) {loading=false; refresh.disabled=false;}
    }
  }
  function setFilter(next) {
    const changed = (filter==='formats') !== (next==='formats');
    filter=next;
    board.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter));
    $('#rankScroll').scrollTop=0;
    if (changed) {
      controller?.abort();
      loading=false;
      rows = lastHtml = null;
      list.replaceChildren();
      search.value = '';
      $('#rankTotals').replaceChildren();
      $('#rankEmpty').hidden=true;
      load();
    }
    paint();
  }
  $('#globalTop').onclick = () => {
    setFilter(mode==='formats'?'formats':filter==='formats'?'all':filter);
    board.showModal();
    $('#rankScroll').scrollTop=0;
    load();
    clearInterval(timer);
    timer=setInterval(()=>{if(!document.hidden)load();},30000);
  };
  $('#rankClose').onclick = () => board.close();
  board.addEventListener('close',()=>clearInterval(timer));
  board.onclick = e=>{
    if (e.target===board) {
      const r=board.getBoundingClientRect();
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) board.close();
    }
    const button=e.target.closest('[data-filter]');
    if (!button) return;
    setFilter(button.dataset.filter);
  };
  search.oninput=()=>{ $('#rankScroll').scrollTop=0; paint(); };
  $('#rankSort').onchange=e=>{ sort=e.target.value; $('#rankScroll').scrollTop=0; paint(); };
  refresh.onclick=load;
}
