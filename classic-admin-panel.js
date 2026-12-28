(()=> {
  'use strict';

  const byId = id => document.getElementById(id);
  const root = document.documentElement;
  const modeKey = root.dataset.variant === 'new' ? 'addash-redesign-theme' : 'prodv-theme';
  const theme = document.querySelector('.site-theme');
  function setMode(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    theme.title = dark ? 'Светлая тема' : 'Тёмная тема';
    theme.setAttribute('aria-label', theme.title);
  }
  setMode(localStorage.getItem(modeKey) === 'dark');
  theme.addEventListener('click', () => {
    setMode(root.dataset.theme !== 'dark');
    localStorage.setItem(modeKey, root.dataset.theme);
  });

  const tables = {
    users: 'Сотрудники', staff: 'Сотрудники', clients: 'Клиенты', services: 'Услуги',
    leads: 'Заявки', orders: 'Заказы', order_items: 'Состав заказов', messages: 'Сообщения',
    faq_items: 'Вопросы и ответы', site_reviews: 'Отзывы', order_status_history: 'История статусов',
    audit_log: 'Журнал изменений'
  };
  const roles = { admin: 'Администратор', manager: 'Менеджер', client: 'Клиент', system: 'Система' };
  const fields = {
    name: 'Название', price: 'Цена', status: 'Статус', description: 'Описание', features: 'Состав услуги',
    result: 'Результат', process: 'Процесс', target_audience: 'Аудитория', role: 'Роль', username: 'Имя',
    email: 'Почта', active: 'Доступ', total_price: 'Сумма', message: 'Сообщение', body: 'Текст',
    published: 'Публикация', question: 'Вопрос', answer: 'Ответ', sort_order: 'Порядок', author: 'Автор'
  };
  const values = {
    status: { new: 'Новый', paid: 'Оплачен', processing: 'В обработке', completed: 'Выполнен', cancelled: 'Отменён' },
    active: { 0: 'Закрыт', 1: 'Открыт' }, published: { 0: 'Скрыто', 1: 'Опубликовано' }, role: roles
  };
  const actions = { create: 'Добавление', update: 'Изменение', delete: 'Удаление' };
  const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat('ru-RU', { timeStyle: 'medium' });
  const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
  const label = (map, key, fallback) => Object.hasOwn(map, key) ? map[key] : fallback;

  let current;
  let pageSize = 6;
  let timer;
  let expiry;
  let pending;
  let denied = false;
  const dialog = byId('editor');
  const form = dialog.querySelector('form');
  let intent;
  let saving = false;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function displayValue(field, raw) {
    if (raw == null || raw === '') return '—';
    if (['price', 'total_price'].includes(field) && Number.isFinite(Number(raw))) return money.format(raw);
    return label(label(values, field, {}), raw, String(raw));
  }

  function eventRow(event, names) {
    const row = node('li', 'event');
    const when = new Date(Number(event.at));
    const stamp = node('time');
    if (Number.isFinite(when.getTime())) {
      stamp.dateTime = when.toISOString();
      stamp.title = when.toLocaleString('ru-RU');
      stamp.append(node('span', '', time.format(when)), node('span', 'sub', day.format(when)));
    }
    const subject = node('div', 'subject');
    // В SQLite числовые идентификаторы клиента и сотрудника могут совпадать.
    const actor = event.role === 'client'
      ? (String(event.actor) === '0' ? 'Гость' : 'Клиент')
      : names.get(String(event.actor)) || label(roles, event.role, 'Система');
    const table = label(tables, event.entity, event.entity || 'Запись');
    const link = node('a', 'table-link', table);
    link.href = 'classic-database.html?table=' + encodeURIComponent(event.entity);
    link.title = 'Открыть таблицу «' + table + '»';
    const meta = node('div', 'sub');
    meta.append(link, ' · ', actor);
    subject.append(node('strong', '', event.label || `${table} №${event.record_id}`), meta);

    const change = node('div', 'change');
    const action = label(actions, event.action, 'Изменение');
    const field = label(fields, event.field, '');
    const title = field && event.action === 'update' ? field : [action, field].filter(Boolean).join(' · ');
    change.append(node('span', 'sub', title));
    const diff = node('div', 'difference');
    if ([event.before, event.after].every(value => value == null || value === '')) {
      const saved = { create: 'Добавлено', update: 'Сохранено', delete: 'Удалено' };
      diff.append(node('strong', '', label(saved, event.action, 'Сохранено')));
    } else {
      if (event.action !== 'create') {
        diff.append(node('span', event.action === 'delete' ? '' : 'before', displayValue(event.field, event.before)));
      }
      if (event.action === 'update') diff.append(node('span', 'arrow', '→'));
      if (event.action !== 'delete') diff.append(node('strong', '', displayValue(event.field, event.after)));
    }
    change.append(diff);
    row.append(stamp, subject, change);
    return row;
  }

  function renderEvents() {
    const names = new Map(current.staff.map(user => [String(user.id), user.username]));
    const events = [...current.events].sort((a, b) => b.at - a.at);
    byId('events').replaceChildren(...events.slice(0, pageSize).map(event => eventRow(event, names)));
    byId('first-change').hidden = events.length > 0;
    byId('more').hidden = events.length <= pageSize;
  }

  function canManage(user) {
    return user.role === 'manager' && !user.is_self && user.id != null &&
      String(user.id) !== String(current.self_id);
  }

  function renderStaff(user) {
    const row = node('li', 'item');
    const info = node('div');
    const active = Number(user.active) === 1;
    const role = label(roles, user.role, 'Сотрудник');
    const description = node('div', 'sub', role);
    if (user.role === 'manager') {
      description.append(' · ', node('span', active ? '' : 'error', active ? 'Доступ открыт' : 'Доступ закрыт'));
    }
    info.append(node('strong', '', user.username), description);
    if (user.email) info.append(node('div', 'sub', user.email));
    row.append(info);
    if (canManage(user)) {
      const button = node('button', 'small-action', active ? 'Запретить' : 'Разрешить');
      button.setAttribute('aria-label', `${button.textContent} доступ для ${user.username}`);
      button.addEventListener('click', () => openEditor('access', user));
      row.append(button);
    }
    return row;
  }

  function renderService(service) {
    const row = node('li', 'item');
    const info = node('div');
    info.append(node('strong', '', service.name), node('div', 'sub', money.format(service.price)));
    const edit = node('button', 'icon-button');
    edit.title = 'Изменить услугу «' + service.name + '»';
    edit.setAttribute('aria-label', edit.title);
    edit.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 15 11-11a2.8 2.8 0 0 1 4 4L8 19l-5 1 1-5Zm9-9 4 4"/></svg>';
    edit.addEventListener('click', () => openEditor('service', service));
    row.append(info, edit);
    return row;
  }

  function render(snapshot) {
    const previous = current;
    current = snapshot;
    const changed = key => JSON.stringify(previous?.[key]) !== JSON.stringify(current[key]);
    const staffChanged = changed('staff') || changed('self_id');
    if (changed('events') || staffChanged) renderEvents();
    if (changed('services')) {
      const rows = current.services.map(renderService);
      byId('services').replaceChildren(...(rows.length ? rows : [node('li', 'empty', 'Пока нет услуг.')]));
    }
    if (staffChanged) byId('staff').replaceChildren(...current.staff.map(renderStaff));
    byId('table-count').textContent = current.tables.length;
    byId('project').textContent = `${current.engine} · ${current.project}`;
    byId('workspace').hidden = byId('logout').hidden = false;
  }

  function status(text, online = false) {
    clearTimeout(expiry);
    const indicator = byId('status');
    indicator.classList.toggle('online', online);
    indicator.textContent = text;
    if (online) expiry = setTimeout(() => status('Нет свежих данных'), 8000);
  }

  function stop() {
    clearInterval(timer);
    pending?.abort();
    pending = null;
    status('Обновление приостановлено');
  }

  function revoke() {
    stop();
    denied = true;
    current = null;
    dialog.close();
    form.reset();
    byId('workspace').hidden = byId('logout').hidden = byId('refresh').hidden = true;
    for (const id of ['events', 'services', 'staff', 'project', 'notice']) byId(id).replaceChildren();
    byId('access').hidden = false;
    status('Нет доступа');
  }

  async function request(url, options) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    if (options.signal?.aborted) throw new Error();
    if (response.status === 401 || response.status === 403) {
      revoke();
      throw new Error();
    }
    const result = await response.json();
    if (!response.ok || result?.error || result?.success === false) {
      throw new Error(typeof result?.error === 'string' ? result.error : 'Запрос не выполнен.');
    }
    return result;
  }

  async function refresh() {
    if (denied || document.hidden || pending) return;
    const controller = new AbortController();
    pending = controller;
    byId('refresh').disabled = true;
    const timeout = setTimeout(() => {
      if (pending !== controller) return;
      controller.abort();
      pending = null;
      byId('refresh').disabled = false;
      status('Сервер не отвечает');
    }, 12000);
    try {
      const data = await request('/api/admin/snapshot.php', { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!data?.engine || !data.project || !['staff', 'events', 'tables', 'services'].every(k => Array.isArray(data[k]))) {
        throw new Error();
      }
      render(data);
      status('Подключено · ' + time.format(new Date()), true);
    } catch {
      if (!controller.signal.aborted) status('Нет соединения');
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = null;
        byId('refresh').disabled = false;
      }
    }
  }

  function start() {
    stop();
    if (document.hidden || denied) return;
    status('Проверяем подключение…');
    refresh();
    timer = setInterval(refresh, 4000);
  }

  function openEditor(kind, item = {}) {
    intent = { kind, item };
    form.reset();
    byId('form-error').textContent = '';
    for (const key of ['manager', 'service']) {
      const group = byId(key + '-fields');
      group.hidden = group.disabled = key !== kind;
    }
    let title, submit, prompt = '';
    if (kind === 'service') {
      title = item.id == null ? 'Добавить услугу' : 'Изменить услугу';
      submit = item.id == null ? 'Добавить' : 'Сохранить';
      for (const key of ['name', 'description', 'price']) form.elements[key].value = item[key] ?? '';
    } else if (kind === 'manager') {
      title = 'Добавить менеджера';
      submit = 'Добавить менеджера';
      prompt = 'Менеджер сможет войти по электронной почте и паролю.';
    } else if (kind === 'access') {
      const block = Number(item.active) === 1;
      submit = block ? 'Запретить доступ' : 'Разрешить доступ';
      title = submit + '?';
      prompt = `Сотрудник «${item.username}» ${block ? 'потеряет' : 'получит'} доступ к панели заказов и базе данных.`;
    } else {
      title = 'Выйти из аккаунта?';
      submit = 'Выйти';
    }
    byId('editor-title').textContent = title;
    byId('submit').textContent = submit;
    byId('prompt').textContent = prompt;
    dialog.showModal();
    dialog.scrollTop = 0;
    form.querySelector('input:enabled, textarea:enabled')?.focus();
  }

  function post(url, data) {
    return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  }

  async function save({ kind, item }, input) {
    if (kind === 'service') {
      const editing = item.id != null;
      const source = editing ? current.services.find(s => s.id === item.id) : {};
      if (!source) throw new Error('Услуга уже удалена.');
      if (!input.name.trim() || !input.description.trim()) throw new Error('Укажите название и описание.');
      const data = {
        name: input.name.trim(), description: input.description.trim(), price: Number(input.price),
        features: source.features || '', icon: source.icon || '', targetAudience: source.target_audience || '',
        result: source.result || '', process: source.process || ''
      };
      if (editing) data.id = item.id;
      await post(editing ? '/api/manager/service-edit.php' : '/api/manager/service-add.php', data);
      return editing ? 'Изменения сохранены' : 'Услуга добавлена';
    }
    if (kind === 'manager') {
      if (!input.username.trim()) throw new Error('Укажите имя менеджера.');
      await post('/api/admin/create-manager.php', { username: input.username.trim(), email: input.email.trim(), password: input.password });
      return 'Менеджер добавлен';
    }
    if (kind === 'access') {
      const user = current.staff.find(user => user.id === item.id);
      if (!user || !canManage(user)) throw new Error('Изменить доступ этого сотрудника нельзя.');
      const active = Number(item.active) === 1 ? 0 : 1;
      await post('/api/admin/set-active.php', { id: user.id, active });
      return active ? 'Доступ разрешён' : 'Доступ запрещён';
    }
    await post('/api/auth/logout.php', {});
    stop();
    location.replace('classic-login.html');
  }

  let noticeTimer;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || denied) return;
    const input = Object.fromEntries(new FormData(form));
    saving = true;
    byId('form-error').textContent = '';
    const controls = form.querySelectorAll('button, input, textarea');
    for (const control of controls) control.disabled = true;
    try {
      const message = await save(intent, input);
      if (denied || !message) return;
      dialog.close();
      byId('notice').textContent = message;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { byId('notice').textContent = ''; }, 4500);
      start();
      byId('log-title').focus({ preventScroll: true });
      const rect = byId('log').getBoundingClientRect();
      if (rect.top < 0 || rect.top > innerHeight / 2) byId('log').scrollIntoView();
    } catch (error) {
      if (denied) return;
      const msg = error.message && !(error instanceof TypeError || error instanceof SyntaxError) ? error.message : '';
      byId('form-error').textContent = msg && !(input.password && msg.includes(input.password))
        ? msg : 'Не удалось сохранить данные. Проверьте подключение и повторите попытку.';
    } finally {
      form.elements.password.value = '';
      for (const control of controls) control.disabled = false;
      saving = false;
    }
  });

  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => { form.reset(); intent = null; });
  form.querySelectorAll('[data-cancel]').forEach(button => button.addEventListener('click', () => dialog.close()));
  byId('add-service').addEventListener('click', () => openEditor('service'));
  byId('add-manager').addEventListener('click', () => openEditor('manager'));
  byId('logout').addEventListener('click', () => openEditor('logout'));
  byId('refresh').addEventListener('click', refresh);
  byId('more').addEventListener('click', () => { pageSize += 10; renderEvents(); });
  document.addEventListener('visibilitychange', start);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => { if (event.persisted) start(); });
  start();
})();
