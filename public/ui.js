/* Shared pop-up window used by Settings, Friends and chat. */
(() => {
  'use strict';
  const stack = [];

  /** WWModal.open({ title, body, className, onClose }) -> { el, close } */
  function open({ title, body, className = '', onClose }) {
    const opener = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'ww-overlay';
    const box = document.createElement('div');
    box.className = `ww-modal ${className}`;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', title);
    box.tabIndex = -1;
    const head = document.createElement('div');
    head.className = 'ww-modal-head';
    const h = document.createElement('h2');
    h.textContent = title;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'ww-close';
    x.setAttribute('aria-label', 'Close');
    x.textContent = '✕';
    head.append(h, x);
    const content = document.createElement('div');
    content.className = 'ww-modal-body';
    content.append(body);
    box.append(head, content);
    overlay.append(box);
    document.body.append(overlay);

    let closed = false;
    const handle = {
      el: box,
      close() {
        if (closed) return;
        closed = true;
        stack.splice(stack.indexOf(handle), 1);
        overlay.remove();
        if (opener && opener.isConnected) opener.focus();
        if (onClose) onClose();
      },
    };
    x.addEventListener('click', handle.close);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) handle.close(); });
    stack.push(handle);
    box.focus();
    return handle;
  }

  document.addEventListener('keydown', (e) => {
    const top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === 'Escape') { top.close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...top.el.querySelectorAll('button,input,select,textarea,a[href]')].filter((n) => !n.disabled && n.offsetParent);
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === top.el)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  window.WWModal = { open, closeAll: () => [...stack].reverse().forEach((m) => m.close()) };
})();
