// Login / registration screen logic.
import { AVATARS, LIMITS } from '/shared/config.js';
import { api, session } from './api.js';
import { $, el, avatarEl, clear } from './ui.js';
import { audio } from './audio.js';

export function initAuth({ onSuccess }) {
  const form = $('#authForm');
  const tabLogin = $('#tabLogin');
  const tabRegister = $('#tabRegister');
  const submit = $('#authSubmit');
  const errBox = $('#authError');
  const user = $('#username');
  const pass = $('#password');
  const pass2 = $('#password2');
  const remember = $('#remember');
  const regOnly = form.querySelectorAll('.reg-only');
  const pick = $('#avatarPick');
  let mode = 'login';
  let avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)].id;
  let busy = false;

  function drawAvatars() {
    clear(pick);
    for (const a of AVATARS) {
      pick.append(el('button', {
        type: 'button',
        class: `avatar-opt ${avatar === a.id ? 'sel' : ''}`,
        'aria-label': a.name,
        'aria-pressed': String(avatar === a.id),
        onclick: () => { avatar = a.id; audio.play('click'); drawAvatars(); },
      }, avatarEl(a.id, 46)));
    }
  }
  drawAvatars();

  function setMode(next) {
    mode = next;
    tabLogin.classList.toggle('on', mode === 'login');
    tabRegister.classList.toggle('on', mode === 'register');
    regOnly.forEach((n) => n.classList.toggle('hidden', mode !== 'register'));
    submit.textContent = mode === 'login' ? 'LOGIN' : 'CREATE ACCOUNT';
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    errBox.textContent = '';
    audio.play('click');
  }
  tabLogin.addEventListener('click', () => setMode('login'));
  tabRegister.addEventListener('click', () => setMode('register'));

  $('#pwToggle').addEventListener('click', (e) => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    pass2.type = pass.type;
    e.currentTarget.textContent = show ? 'HIDE' : 'SHOW';
  });

  function validate() {
    const u = user.value.trim();
    const p = pass.value;
    if (u.length < LIMITS.USERNAME_MIN || u.length > LIMITS.USERNAME_MAX) return `Username must be ${LIMITS.USERNAME_MIN}-${LIMITS.USERNAME_MAX} characters.`;
    if (!/^[A-Za-z0-9_]+$/.test(u)) return 'Username may only contain letters, numbers and underscore.';
    if (p.length < LIMITS.PASSWORD_MIN) return `Password must be at least ${LIMITS.PASSWORD_MIN} characters.`;
    if (mode === 'register' && p !== pass2.value) return 'Passwords do not match.';
    return '';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    audio.unlock();
    const problem = validate();
    if (problem) { errBox.textContent = problem; audio.play('error'); return; }
    busy = true;
    submit.disabled = true;
    errBox.textContent = '';
    const label = submit.textContent;
    submit.textContent = 'PLEASE WAIT…';

    const username = user.value.trim();
    const res = mode === 'login'
      ? await api.login(username, pass.value, remember.checked)
      : await api.register(username, pass.value, avatar, remember.checked);

    busy = false;
    submit.disabled = false;
    submit.textContent = label;

    if (!res.ok) { errBox.textContent = res.error || 'Something went wrong.'; audio.play('error'); return; }
    session.save(res.token, remember.checked);
    pass.value = '';
    pass2.value = '';
    audio.play('confirm');
    onSuccess({ token: res.token, profile: res.profile });
  });

  return {
    reset() {
      pass.value = '';
      pass2.value = '';
      errBox.textContent = '';
      setMode('login');
    },
    notify(message) { errBox.textContent = message; },
  };
}
