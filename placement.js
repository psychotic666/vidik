'use strict';
// The block ID is compiled into the page from a repository variable.
// No ID or no consent means no requests to the ad network.
(() => {
  const blockId = document.currentScript.dataset.block;
  if (!/^R-A-\d+-\d+$/.test(blockId) || location.hash.startsWith('#top=')) return;
  const panel = document.querySelector('#ad-choice');
  const controls = document.querySelector('#ad-options');
  const slot = document.querySelector('#placement');
  const key = 'vidik2026:yan-consent:1';
  let choice;
  try { choice = localStorage.getItem(key); } catch {}
  let requested = false;
  function showBanner() {
    if (requested || choice !== 'yes') return;
    requested = true;
    const container = document.createElement('div');
    container.id = 'yandex_rtb_'+blockId;
    slot.append(container);
    slot.hidden = false;
    const loader = document.createElement('script');
    const discard = () => {
      if (!slot.classList.contains('filled')) slot.hidden = true;
    };
    loader.async = true;
    loader.referrerPolicy = 'strict-origin-when-cross-origin';
    loader.src = 'https://yandex.ru/ads/system/context.js';
    loader.onerror = discard;
    window.yaContextCb = window.yaContextCb || [];
    window.yaContextCb.push(() => {
      if (choice !== 'yes' || slot.hidden) return;
      try {
        Ya.Context.AdvManager.render({
          blockId, renderTo:container.id,
          onError: data => { if (data.type === 'error') discard(); },
          onRender: () => slot.classList.add('filled')
        });
      } catch { discard(); }
    });
    document.head.append(loader);
  }
  function update() {
    panel.hidden = choice === 'yes' || choice === 'no';
    controls.hidden = !panel.hidden;
    if (choice === 'yes') showBanner();
  }
  controls.onclick = () => {
    panel.hidden = false;
    controls.hidden = true;
    panel.querySelector('button').focus();
  };
  panel.querySelectorAll('button').forEach(button => {
    button.onclick = () => {
      choice = button.value;
      try { localStorage.setItem(key,choice); } catch {}
      if (choice === 'no' && requested) {
        location.reload();
        return;
      }
      update();
    };
  });
  update();
})();
