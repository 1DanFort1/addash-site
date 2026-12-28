(() => {
  'use strict';

  // Меняем только префикс файла. Сайт может находиться в /AdDash/ или в корне.
  const path = location.pathname.split('/');
  const design = path.at(-1).split('-', 1)[0];
  const page = path.at(-1);
  if (!['classic', 'new'].includes(design)) return;

  const root = document.documentElement;
  const modeButton = document.querySelector('.site-theme, #themeToggle');
  const dbSlot = document.querySelector('[data-db-theme]');
  if (!modeButton && !dbSlot) return;
  root.dataset.designLayout = design;

  const modeKeys = { classic: 'prodv-theme', new: 'addash-redesign-theme' };
  if (!modeButton) root.dataset.theme = localStorage.getItem(modeKeys[design]) === 'dark' ? 'dark' : 'light';
  else if (!modeButton.hasAttribute('aria-label')) modeButton.setAttribute('aria-label', 'Сменить цветовую тему');

  // В исходном интерфейсе вкладки сами по себе не читают адресную строку.
  // Дожидаемся ответа сервера, иначе исходная сводка перезапишет выбранный раздел.
  function whenRendered(container, selector, action) {
    if (!container) return;
    if (container.querySelector(selector)) return action();
    const observer = new MutationObserver(() => {
      observer.disconnect();
      if (container.querySelector(selector)) action();
    });
    observer.observe(container, { childList: true });
  }
  if (design === 'classic' && location.hash) {
    const section = location.hash.slice(1);
    if (page === 'classic-cabinet.html' && ['chat', 'profile'].includes(section)) {
      document.querySelector(`.cabinet-tab[data-tab="${section}"]`)?.click();
    }
    if (page === 'classic-manager.html' && ['clients', 'orders', 'services'].includes(section)) {
      whenRendered(document.getElementById('panelContent'), '.stats-grid', () => {
        document.querySelector(`.mgr-nav__link[data-section="${section}"]`)?.click();
      });
    }
    if (page === 'classic-client.html' && section === 'chat') {
      whenRendered(document.getElementById('content'), '#openChatBtn', () => {
        document.getElementById('openChatBtn').click();
      });
    }
  }

  function destination(next) {
    const url = new URL(location.href);
    const parts = path.slice();
    parts[parts.length - 1] = page.replace(/^(classic|new)-/, next + '-');
    const redirect = url.searchParams.get('redirect');
    if (redirect && /^(classic|new)-/.test(redirect)) {
      url.searchParams.set('redirect', redirect.replace(/^(classic|new)-/, next + '-'));
    }
    url.pathname = parts.join('/');
    if (next === 'classic' && page === 'classic-manager.html') {
      if (url.hash === '#chats') url.hash = 'clients';
      else if (['#content', '#database'].includes(url.hash)) url.hash = 'stats';
    }
    if (next === 'new') {
      const active = document.querySelector('.mgr-nav__link.is-active[data-section], .cabinet-tab.active[data-tab]');
      const section = active?.dataset.section || active?.dataset.tab;
      const defaultTab = page === 'classic-manager.html' ? 'stats' : 'orders';
      if (section && (url.hash || section !== defaultTab)) url.hash = section;
    }
    return url.href;
  }

  const trigger = document.createElement('button');
  trigger.className = 'design-open';
  trigger.type = 'button';
  trigger.title = 'Настройки внешнего вида';
  trigger.setAttribute('aria-label', trigger.title);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.innerHTML = `
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>
    </svg>`;
  if (dbSlot) dbSlot.append(trigger);
  else modeButton.after(trigger);

  const dialog = document.createElement('dialog');
  dialog.className = 'design-dialog';
  dialog.setAttribute('aria-labelledby', 'design-title');
  dialog.innerHTML = `
    <div class="design-head">
      <h2 id="design-title">Внешний вид</h2>
      <button type="button" class="design-close" aria-label="Закрыть настройки">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 4l12 12M4 16 16 4"/>
        </svg>
      </button>
    </div>
    <button type="button" class="design-option" data-choice="classic">Исходный дизайн</button>
    <button type="button" class="design-option" data-choice="new">Новый дизайн</button>
    <label class="design-mode">Тёмная тема<input type="checkbox" role="switch"></label>`;
  document.body.append(dialog);

  const mode = dialog.querySelector('input');
  mode.addEventListener('change', () => {
    if (modeButton) modeButton.click();
    else root.dataset.theme = mode.checked ? 'dark' : 'light';
    localStorage.setItem(modeKeys[design], root.dataset.theme);
  });
  trigger.addEventListener('click', () => {
    mode.checked = root.dataset.theme === 'dark';
    dialog.showModal();
  });
  dialog.querySelector('.design-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
      dialog.close();
    }
  });
  for (const button of dialog.querySelectorAll('[data-choice]')) {
    const next = button.dataset.choice;
    button.setAttribute('aria-pressed', String(next === design));
    button.addEventListener('click', () => {
      localStorage.setItem('addash-design', next);
      localStorage.setItem(modeKeys[next], root.dataset.theme === 'dark' ? 'dark' : 'light');
      dialog.close();
      if (next !== design) location.assign(destination(next));
    });
  }
})();
