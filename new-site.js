(function () {
  'use strict';

  const header = document.querySelector('[data-header]');
  const footer = document.querySelector('[data-footer]');
  const currentPage = location.pathname.split('/').pop() || 'new-index.html';
  const accountPage = ['new-manager.html', 'new-cabinet.html', 'new-client.html'].includes(currentPage);
  const themeKey = 'addash-redesign-theme';
  const moneyFormat = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
  const specialChars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  async function api(path, options = {}) {
    let response, data;
    try {
      response = await fetch(path, options);
      data = await response.json();
    } catch {
      throw new Error('Сервер не отвечает. Попробуйте ещё раз.');
    }
    if (!response.ok || data?.error || data?.success === false) {
      const error = new Error(data?.error || 'Не удалось выполнить запрос.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function session() {
    const client = await api('/api/auth/check-client.php');
    if (client.authenticated) return { ...client, role: 'client' };
    const manager = await api('/api/auth/check.php');
    if (manager.authenticated) return { ...manager, name: manager.user, role: manager.role || 'manager' };
    return { authenticated: false, role: null };
  }

  const paths = {
    up: 'M12 21V3m-8 8 8-8 8 8',
    diagonal: 'M4 20 20 4M5 4h15v15',
    right: 'M2 12h20m-8-8 8 8-8 8',
    left: 'M22 12H2m8 8-8-8 8-8',
    bag: 'M4 8h16l1 13H3L4 8Zm4 1V6a4 4 0 0 1 8 0v3',
    moon: 'M20.7 14.5A9 9 0 0 1 9.5 3.3a9 9 0 1 0 11.2 11.2Z',
    sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
    user: 'M16.5 7.5a4.5 4.5 0 1 0-9 0 4.5 4.5 0 0 0 9 0ZM3.5 21c0-4 3.5-6 8.5-6s8.5 2 8.5 6',
    exit: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
    menu: 'M2 8h20M2 16h20',
    close: 'M4 4l16 16M20 4 4 20',
    plus: 'M12 3v18M3 12h18'
  };
  function icon(name, size = 22) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  }

  function toast(text) {
    // cart.js отрисовывает уведомления через textContent.
    window.showToast(String(text));
  }

  const auth = session().catch(() => ({ authenticated: false, role: null, unavailable: true }));
  window.Site = {
    api, auth, toast, icon,
    money: amount => moneyFormat.format(amount),
    escape: text => String(text ?? '').replace(/[&<>"']/g, char => specialChars[char])
  };

  const logo = '<a class="site-logo" aria-label="AdDash, на главную" href="new-index.html"><img src="new-mark.svg" alt="" width="36" height="28">AdDash</a>';
  header.id = 'top';
  header.innerHTML = `
    <div class="wrap site-bar">
      ${logo}
      <nav class="site-nav" id="site-nav" aria-label="Основное меню">
        <a href="new-services.html"${['new-services.html', 'new-service.html'].includes(currentPage) ? ' aria-current="page"' : ''}>Услуги</a>
        <a href="new-index.html#why-us">Агентство</a>
        <a href="new-index.html#reviews">Отзывы</a>
        <a href="new-index.html#faq">Вопросы</a>
      </nav>
      <div class="site-tools">
        <button class="site-icon site-theme" type="button" aria-label="Сменить тему"></button>
        <a class="site-icon site-bag" href="new-cart.html" aria-label="Корзина">
          ${icon('bag')}<span id="cartCount" class="is-hidden">0</span>
        </a>
        <a class="site-account" href="new-login.html" aria-label="Войти">${icon('user', 19)}<span>Войти</span></a>
        <button class="site-icon site-toggle" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Открыть меню">${icon('menu')}</button>
      </div>
    </div>`;
  footer.innerHTML = `
    <div class="wrap site-foot">
      ${logo}
      <small>© ${new Date().getFullYear()} AdDash by 1kside</small>
      <a class="site-up" href="#top">Наверх ${icon('up', 17)}</a>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', '<div id="toast" role="status" aria-atomic="true"><span class="toast__text"></span></div>');

  auth.then(user => {
    if (!user.authenticated) return;
    const link = header.querySelector('.site-account');
    if (accountPage) {
      link.outerHTML = `<button class="site-account" type="button" data-logout aria-label="Выйти"><span>Выйти</span>${icon('exit', 20)}</button>`;
      return;
    }
    link.href = user.role === 'admin' ? 'new-admin.html' : user.role === 'manager' ? 'new-manager.html' : 'new-cabinet.html';
    const title = user.role === 'admin' ? 'Управление' : 'Кабинет';
    link.setAttribute('aria-label', title);
    link.querySelector('span').textContent = title;
  });

  const theme = header.querySelector('.site-theme');
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    theme.innerHTML = icon(dark ? 'sun' : 'moon');
    theme.title = dark ? 'Светлая тема' : 'Тёмная тема';
    theme.setAttribute('aria-label', theme.title);
  }
  setTheme(localStorage.getItem(themeKey) === 'dark');
  theme.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme !== 'dark');
    localStorage.setItem(themeKey, document.documentElement.dataset.theme);
  });

  const menu = header.querySelector('.site-nav');
  const toggle = header.querySelector('.site-toggle');
  function openMenu(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    toggle.innerHTML = icon(open ? 'close' : 'menu');
    menu.classList.toggle('is-open', open);
  }
  toggle.addEventListener('click', () => {
    const open = !menu.classList.contains('is-open');
    openMenu(open);
    if (open) menu.querySelector('a').focus({ preventScroll: true });
  });
  document.addEventListener('click', event => {
    if (!event.composedPath().includes(toggle) && menu.classList.contains('is-open')) openMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      openMenu(false);
      toggle.focus();
    }
  });
  document.addEventListener('focusin', event => {
    if (!header.contains(event.target) && menu.classList.contains('is-open')) openMenu(false);
  });

  if (accountPage) {
    document.body.insertAdjacentHTML('beforeend', `
      <dialog class="site-confirm" aria-labelledby="logout-question">
        <h2 id="logout-question">Выйти из аккаунта?</h2>
        <form method="dialog">
          <button class="btn btn-outline" value="cancel" autofocus>Отмена</button>
          <button class="btn" value="logout">Выйти</button>
        </form>
      </dialog>`);
    const confirmLogout = document.querySelector('.site-confirm');
    document.addEventListener('click', event => {
      if (event.target.closest('[data-logout]')) {
        confirmLogout.returnValue = '';
        confirmLogout.showModal();
      }
    });
    confirmLogout.addEventListener('close', async () => {
      if (confirmLogout.returnValue !== 'logout') return;
      try {
        await api('/api/auth/logout.php', { method: 'POST' });
        location.replace('new-index.html');
      } catch (error) {
        toast(error.message);
      }
    });
  }

  Cart.updateCartCount();
  window.addEventListener('storage', Cart.updateCartCount);
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
})();
