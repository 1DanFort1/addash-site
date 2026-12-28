(() => {
  const form = document.getElementById('auth');
  const create = form.elements.namedItem('name') !== null;
  const password = document.getElementById('password');
  const reveal = document.getElementById('reveal');
  const submit = form.querySelector('[type=submit]');
  const error = form.querySelector('[role=alert]');
  const alternate = document.getElementById('alternate');
  const requested = new URLSearchParams(location.search).get('redirect');
  const next = ['new-cart.html', 'new-cabinet.html', 'new-services.html', 'new-index.html'].includes(requested)
    ? requested : 'new-cabinet.html';
  alternate.search = '?redirect=' + next;
  submit.insertAdjacentHTML('beforeend', Site.icon('right'));
  reveal.addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    document.getElementById('slash').setAttribute('visibility', visible ? 'visible' : 'hidden');
    reveal.setAttribute('aria-label', visible ? 'Скрыть пароль' : 'Показать пароль');
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const fields = Object.fromEntries(new FormData(form));
    for (const key of Object.keys(fields)) {
      if (key !== 'password') fields[key] = fields[key].trim();
    }
    if (!Object.values(fields).every(value => value.trim())) {
      error.textContent = 'Заполните все поля.';
      return;
    }
    error.textContent = '';
    submit.disabled = true;
    const post = (url, body) => Site.api(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    let registered = false;
    try {
      if (create) {
        await post('/api/auth/register.php', fields);
        registered = true;
      }
      const user = await post('/api/auth/login.php', { email: fields.email, password: fields.password });
      location.replace(user.user.role === 'admin' ? 'new-admin.html' : user.user.role === 'manager' ? 'new-manager.html' : next);
    } catch (reason) {
      if (registered) {
        error.textContent = 'Аккаунт создан. Войдите с указанной почтой и паролем.';
        alternate.focus();
      } else {
        error.textContent = reason.message;
        submit.disabled = false;
      }
    }
  });
})();
