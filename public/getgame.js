/* The "Download the game" window: the ZIP for whoever wants to host on their own Windows PC. */
(() => {
  'use strict';
  function open() {
    const phone = window.matchMedia('(pointer: coarse)').matches;
    const body = document.createElement('div');
    body.innerHTML = `
      <p>For Windows PCs. You only need this if you want to host. To play, you just need the link.</p>
      ${phone ? '<p class="ww-dl-note"><b>This needs a PC.</b> Open the game on a Windows PC to download it.</p>'
    : '<a class="ww-dl" href="/download" download>Download</a>'}
      <p class="small muted ww-dl-size" role="status">Getting the size…</p>
      <ol>
        <li>Right-click the ZIP and choose <b>Extract All</b>.</li>
        <li>Double-click <b>Start Werewolf</b>.</li>
        <li>Send your friends the link it shows.</li>
      </ol>
      <p class="small muted">Windows may ask if you trust the file because it came from the internet. Only run it if you trust whoever runs this game.</p>`;
    window.WWModal.open({ title: 'Download the game', body, className: 'ww-download' });
    const size = body.querySelector('.ww-dl-size');
    fetch('/download/info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((info) => { size.textContent = `Version ${info.version}, ${(info.size / 1048576).toFixed(1)} MB`; })
      .catch(() => { size.textContent = 'The download is not ready. The host may need to restart the game.'; });
  }
  window.WWGet = { open };
})();
