/* Accounts: sign in, create, recovery code, password. An account lives on the host's PC and keeps your friends. */
(() => {
  'use strict';
  const KEY = 'ww_session';
  let session = '';
  try { session = localStorage.getItem(KEY) || ''; } catch { /* only for this visit */ }
  let ctx = null;
  let me = null; // { username, name } while signed in
  let known = false; // the server has answered who we are
  let win = null; // the open window: { modal, body, view }
  let unsaved = ''; // a recovery code the player has not confirmed yet
  const listeners = [];

  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  function button(text, className, onClick) {
    const b = el('button', { type: 'button', textContent: text, className });
    b.addEventListener('click', onClick);
    return b;
  }

  function keep(token) {
    session = token || '';
    try { if (session) localStorage.setItem(KEY, session); else localStorage.removeItem(KEY); } catch { /* only for this visit */ }
  }
  /** Take over what the server says about who we are. `data` also has the lists of friends. */
  function apply(data) {
    known = true;
    me = data.account || null;
    listeners.forEach((cb) => cb(me, data));
    if (win && !unsaved && !me && ['account', 'password', 'delete'].includes(win.view)) show('signin');
    else if (win && win.view === 'account') show('account');
  }
  /** On connecting: say our name and carry on with the saved sign-in. */
  function hello() {
    const used = session;
    ctx.socket.emit('hello', { name: ctx.getName(), session: used }, (res) => {
      if (!res || used !== session) return;
      if (res.error) return ctx.toast(res.error);
      if (res.ended) { keep(''); ctx.toast('You were signed out. Sign in again to see your friends.'); }
      apply(res);
    });
  }
  const sayName = () => { if (ctx.socket.connected) ctx.socket.emit('hello', { name: ctx.getName() }); };

  /* ---------- window ---------- */
  const TITLES = { signin: 'Sign in', signup: 'Create account', recovery: 'Your recovery code', forgot: 'Forgot password', account: 'Your account', password: 'Change password', delete: 'Delete account' };
  let fields = 0;

  function input(name, label, props = {}, hint = '') {
    const id = `wa-${name}-${++fields}`;
    const box = el('input', { type: 'text', id, name, required: true, spellcheck: false, ...props });
    box.setAttribute('autocapitalize', 'none');
    box.setAttribute('autocorrect', 'off');
    const wrap = el('div', { className: 'wa-field' }, el('label', { htmlFor: id, textContent: label }), box);
    if (hint) {
      wrap.append(el('p', { id: `${id}-hint`, className: 'muted small', textContent: hint }));
      box.setAttribute('aria-describedby', `${id}-hint`);
    }
    return wrap;
  }
  const username = (hint) => input('username', 'Username', { autocomplete: 'username', maxLength: 16, minLength: 3, pattern: '[A-Za-z0-9_]{3,16}', title: '3 to 16 letters, numbers or _', value: '' }, hint);
  const oldPassword = (label = 'Password') => input('password', label, { type: 'password', autocomplete: 'current-password', maxLength: 100 });
  const newPassword = (name = 'password', label = 'Password') => input(name, label, { type: 'password', autocomplete: 'new-password', minLength: 8, maxLength: 100 },
    "At least 8 characters. It is stored (scrambled) on the host's PC, so do not reuse an important password.");
  /** Tells a password manager whose password this is. */
  const hiddenName = () => el('input', { type: 'text', name: 'username', autocomplete: 'username', value: me.username, readOnly: true, tabIndex: -1, className: 'wa-hidden', ariaHidden: 'true' });

  /** A form that sends its fields as one event. */
  function form({ parts, yes, kind = 'ok', event, done }) {
    const error = el('p', { className: 'wa-error', hidden: true });
    error.setAttribute('role', 'alert');
    const go = el('button', { type: 'submit', className: `primary k-${kind}`, textContent: yes });
    const see = el('input', { type: 'checkbox' });
    const f = el('form', { className: 'wa-form', method: 'post', action: '#' }, ...parts,
      el('label', { className: 'ww-check' }, see, 'Show password'), error, go);
    const secrets = [...f.querySelectorAll('input[type=password]')];
    see.addEventListener('change', () => secrets.forEach((s) => { s.type = see.checked ? 'text' : 'password'; }));
    const fail = (text) => { error.textContent = text; error.hidden = !text; };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (go.disabled) return;
      if (!ctx.socket.connected) return fail('No connection to the game. Try again in a moment.');
      fail('');
      const data = Object.fromEntries([...new FormData(f)]);
      const text = go.textContent;
      go.disabled = true;
      go.textContent = 'One moment…';
      ctx.socket.timeout(20000).emit(event, data, (late, res) => {
        go.disabled = false;
        go.textContent = text;
        if (late || !res || res.error) return fail(late ? 'The game did not answer. Try again.' : res?.error || 'Something went wrong.');
        see.checked = false;
        secrets.forEach((s) => { s.type = 'password'; });
        done(res);
      });
    });
    return f;
  }

  function entered(res, text) {
    keep(res.session);
    if (res.recovery) unsaved = res.recovery;
    apply(res);
    if (res.recovery) show('recovery'); else win?.modal.close();
    if (text) ctx.toast(text);
  }

  const where = () => el('p', { className: 'muted small', textContent: "Your account is on this host's PC. It works in this host's game, also when the link changes. A game from another host needs its own account." });

  const VIEWS = {
    signin: () => [
      form({ parts: [username(), oldPassword()], yes: 'Sign in', event: 'signIn', done: (r) => entered(r, `Welcome back, ${r.account?.username}.`) }),
      el('div', { className: 'wa-more' }, button('Create account', 'k-addfriend', () => show('signup')), button('Forgot password', 'k-back', () => show('forgot'))),
      where(),
    ],
    signup: () => [
      el('p', { textContent: 'An account keeps your friends and messages. No email needed.' }),
      form({ parts: [username('3 to 16 letters, numbers or _. Friends use it to add you.'), newPassword()], yes: 'Create account', event: 'signUp', done: (r) => entered(r) }),
      el('div', { className: 'wa-more' }, button('I have an account', 'k-back', () => show('signin'))),
      where(),
    ],
    recovery: () => {
      const code = el('code', { className: 'ww-code', textContent: unsaved });
      return [
        el('p', { textContent: 'Save this code. It is the only way back in if you forget your password. It is shown only once.' }),
        el('div', { className: 'ww-inline' }, code, button('Copy', 'k-invite', () => {
          const fail = () => ctx.toast('Could not copy. Select the code and copy it by hand.');
          if (!navigator.clipboard) return fail();
          navigator.clipboard.writeText(code.textContent).then(() => ctx.toast('Code copied. Paste it somewhere safe.'), fail);
        })),
        el('div', { className: 'wa-more' }, button('I saved it', 'primary k-ok', () => { unsaved = ''; win.modal.close(); })),
      ];
    },
    forgot: () => [
      el('p', { textContent: 'Enter the recovery code you got when you made the account. You get a new code afterwards.' }),
      form({
        parts: [username(), input('code', 'Recovery code', { autocomplete: 'off', maxLength: 40, placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX' }), newPassword('password', 'New password')],
        yes: 'Set new password', event: 'resetPassword', done: (r) => entered(r, 'Password changed. Other devices are signed out.'),
      }),
      el('p', { className: 'muted small', textContent: 'No code? Then this account cannot be opened anymore. You can create a new one.' }),
      el('div', { className: 'wa-more' }, button('Back', 'k-back', () => show('signin'))),
    ],
    account: () => [
      el('p', {}, 'Signed in as ', el('strong', { textContent: `@${me.username}` }), '. Friends can add you with this username.'),
      el('div', { className: 'wa-more' },
        button('Sign out', 'k-leave', signOut),
        button('Change password', 'k-settings', () => show('password')),
        button('Delete account', 'k-danger', () => show('delete'))),
      where(),
    ],
    password: () => [
      form({
        parts: [hiddenName(), oldPassword('Current password'), newPassword('next', 'New password')], yes: 'Change password', event: 'changePassword',
        done: () => { ctx.toast('Password changed. Other devices are signed out.'); show('account'); },
      }),
      el('div', { className: 'wa-more' }, button('Back', 'k-back', () => show('account'))),
    ],
    delete: () => [
      el('p', { textContent: 'This deletes your account, your friends list and your messages. It cannot be undone.' }),
      form({ parts: [hiddenName(), oldPassword()], yes: 'Delete account', kind: 'danger', event: 'deleteAccount', done: () => { keep(''); apply({}); win?.modal.close(); ctx.toast('Your account is deleted.'); } }),
      el('div', { className: 'wa-more' }, button('Keep my account', 'k-back', () => show('account'))),
    ],
  };

  function signOut() {
    ctx.socket.emit('signOut', {}, (res) => {
      if (res?.error && me) return ctx.toast(res.error);
      keep('');
      apply({});
      win?.modal.close();
      ctx.toast('Signed out.');
    });
  }

  function show(view) {
    if (!win) return;
    win.view = view;
    win.modal.el.setAttribute('aria-label', TITLES[view]);
    win.modal.el.querySelector('h2').textContent = TITLES[view];
    win.body.replaceChildren(...VIEWS[view]());
    const first = win.body.querySelector('input:not(.wa-hidden)');
    (first || win.modal.el).focus();
  }

  function open(view) {
    if (!ctx) return;
    if (unsaved) view = 'recovery';
    else if (me) view = 'account';
    else if (!['signin', 'signup'].includes(view)) view = 'signin';
    if (win) return show(view);
    const body = el('div', { className: 'ww-account' });
    const modal = window.WWModal.open({ title: TITLES[view], body, onClose: closed });
    win = { modal, body, view };
    show(view);
  }
  /** Closing the window by accident must not lose the recovery code. */
  async function closed() {
    win = null;
    if (!unsaved) return;
    const sure = await window.WWModal.ask({ title: 'Did you save your code?', text: 'You will not see it again.', yes: 'I saved it', no: 'Show it again', kind: 'ok' });
    if (sure) unsaved = ''; else open('recovery');
  }

  function init(context) {
    ctx = context;
    ctx.socket.on('signedOut', (d) => {
      keep('');
      apply({});
      if (d && typeof d.why === 'string') ctx.toast(d.why);
    });
    // Signed in or out in another tab: follow it.
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY && e.key !== null) return;
      const now = localStorage.getItem(KEY) || '';
      if (now === session) return;
      session = now;
      if (ctx.socket.connected) hello();
    });
  }

  window.WWAccount = { init, hello, sayName, open, me: () => me, ready: () => known, onChange: (cb) => { listeners.push(cb); } };
})();
