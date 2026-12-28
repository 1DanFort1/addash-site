(() => {
  'use strict';
  const tables = {
    users: ['Сотрудники', 'Администратор добавляет менеджеров и управляет их доступом в разделе «Сотрудники». Пароли скрыты.'],
    clients: ['Клиенты', 'Запись появляется при регистрации. Контакты клиент меняет в своём профиле.'],
    services: ['Услуги', 'Добавляйте услуги и меняйте цены в разделе управления услугами панели менеджера.'],
    leads: ['Заявки', 'Заявки на обратную связь поступают через API заявок. Здесь видны их текущие статусы.'],
    orders: ['Заказы', 'Клиенты оформляют заказы в корзине. Меняйте статус в разделе «Заказы» панели менеджера.'],
    order_items: ['Состав заказов', 'Позиции сохраняются при оформлении заказа вместе с названием услуги и ценой на тот момент.'],
    messages: ['Сообщения', 'Клиенты пишут из личного кабинета. Ответить можно в карточке клиента в панели менеджера.'],
    faq_items: ['Вопросы и ответы', 'Добавляйте и публикуйте вопросы во вкладке «Сайт» панели менеджера в версии с редизайном.'],
    site_reviews: ['Отзывы', 'Добавляйте и публикуйте отзывы во вкладке «Сайт» панели менеджера в версии с редизайном.'],
    order_status_history: ['История статусов', 'Записи появляются при оформлении заказа, учебной оплате и смене статуса менеджером.']
  };

  // Положительный список полей. Даже при расширении API служебные поля остаются за пределами экрана.
  const columns = {
    id: 'Номер', username: 'Логин', role: 'Роль', active: 'Доступ включён', name: 'Название', email: 'Электронная почта',
    phone: 'Телефон', created_at: 'Дата создания', description: 'Описание', features: 'Состав услуги',
    price: 'Цена, ₽', icon: 'Значок', target_audience: 'Аудитория', result: 'Результат', process: 'Процесс',
    client_id: 'Клиент', status: 'Статус', customer_name: 'Заказчик', customer_phone: 'Телефон',
    customer_email: 'Электронная почта', comment: 'Комментарий', total_price: 'Сумма, ₽',
    order_id: 'Заказ', service_id: 'Услуга', service_name: 'Название услуги', quantity: 'Количество',
    manager_id: 'Менеджер', sender: 'Отправитель', message: 'Сообщение', is_read: 'Прочитано',
    question: 'Вопрос', answer: 'Ответ', sort_order: 'Порядок', published: 'Опубликовано',
    author: 'Автор', body: 'Текст', source: 'Источник'
  };

  const byId = id => document.getElementById(id);
  const grid = byId('grid');
  const search = byId('search');
  const selector = byId('table-select');
  const detail = byId('detail');
  const requested = new URLSearchParams(location.search).get('table');
  let table = Object.hasOwn(tables, requested) ? requested : 'orders';
  let page = 1;
  let filter = '';
  const clock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let request;
  let polling;
  let tableList;
  let view;
  let selected;

  function setText(node, value) {
    if (node.textContent !== String(value)) node.textContent = value;
  }

  function showConnection(data) {
    const back = byId('back');
    const admin = data.role === 'admin';
    const target = admin ? 'classic-admin.html' : 'classic-manager.html';
    if (back.getAttribute('href') !== target) back.setAttribute('href', target);
    setText(back, admin ? '← К администратору' : '← Вернуться в панель');
    const source = [data.engine, data.project].filter(Boolean).join(' · ');
    setText(byId('source'), source);
    byId('source').hidden = !source;
    setText(byId('updated'), clock.format(new Date()));
    byId('connection').hidden = false;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function columnTitle(tag, key) {
    const label = key === 'name' && table !== 'services' ? 'Имя' : columns[key];
    const node = element(tag, label);
    node.append(element('code', key));
    return node;
  }

  function showTables(items) {
    const available = items.filter(item => Object.hasOwn(tables, item.name));
    const signature = JSON.stringify([table, available]);
    if (signature === tableList) return;
    tableList = signature;
    setText(byId('table-count'), available.length);
    const nav = byId('tables');
    const focused = nav.contains(document.activeElement);
    nav.replaceChildren();
    selector.replaceChildren();
    for (const { name, count } of available) {
      const title = tables[name][0];
      const button = element('button');
      const caption = element('span', title);
      caption.append(element('code', name));
      button.append(caption, element('span', count));
      if (table === name) button.setAttribute('aria-current', 'page');
      button.onclick = () => selectTable(name);
      nav.append(button);
      selector.add(new Option(`${title} · ${name} (${count})`, name));
    }
    selector.value = table;
    if (focused) nav.querySelector('[aria-current]')?.focus({ preventScroll: true });
  }

  function showRecord(row, keys) {
    selected = row.id;
    byId('detail-title').textContent = `${tables[table][0]} · № ${row.id}`;
    const values = byId('record');
    values.replaceChildren();
    for (const key of keys) {
      const pair = element('div');
      pair.append(columnTitle('dt', key), element('dd', row[key] ?? '—'));
      values.append(pair);
    }
    detail.showModal();
    detail.scrollTop = 0;
  }

  function highlight(node, name = 'db-changed') {
    node.classList.add(name);
    setTimeout(() => node.classList.remove(name), 3600);
  }

  function createRow(row, keys) {
    const tr = element('tr');
    const entry = { tr, row };
    for (const key of keys) {
      const td = tr.insertCell();
      if (key === 'id') {
        td.className = 'db-id';
        const open = element('button', row.id);
        open.className = 'db-link';
        open.title = 'Открыть запись целиком';
        open.setAttribute('aria-label', `Открыть запись № ${row.id}`);
        open.setAttribute('aria-haspopup', 'dialog');
        open.onclick = () => showRecord(entry.row, keys);
        td.append(open);
      } else {
        td.append(element('span', row[key] ?? '—'));
      }
    }
    return entry;
  }

  function updateRow(entry, row, keys) {
    keys.forEach((key, index) => {
      if (entry.row[key] === row[key]) return;
      const cell = entry.tr.cells[index];
      setText(cell.firstElementChild, row[key] ?? '—');
      highlight(cell);
      if (detail.open && selected === row.id) {
        const value = byId('record').children[index].querySelector('dd');
        setText(value, row[key] ?? '—');
        highlight(value);
      }
    });
    entry.row = row;
  }

  function emptyTable() {
    const empty = element('p', filter ? 'По вашему запросу ничего не найдено. ' : 'В таблице пока нет записей.');
    if (filter) {
      const clear = element('button', 'Сбросить поиск');
      clear.className = 'db-button';
      clear.onclick = () => selectTable(table);
      empty.append(clear);
    }
    grid.replaceChildren(empty);
  }

  function showRows(data) {
    const keys = data.columns.filter(key => Object.hasOwn(columns, key));
    const signature = JSON.stringify([table, page, filter, keys]);
    const samePage = view?.signature === signature;
    const left = samePage ? grid.scrollLeft : 0;
    const top = samePage ? grid.scrollTop : 0;
    if (!samePage) {
      view = { signature, rows: new Map() };
      if (detail.open) detail.close();
      grid.replaceChildren();
    }
    const ids = new Set(data.rows.map(row => row.id));
    if (detail.open && !ids.has(selected)) detail.close();
    if (!data.rows.length) {
      if (!samePage || view.body) emptyTable();
      view.rows.clear();
      view.body = null;
      return;
    }
    if (!view.body) {
      const result = element('table');
      result.setAttribute('aria-label', tables[table][0]);
      const header = result.createTHead().insertRow();
      for (const key of keys) {
        const th = columnTitle('th', key);
        th.scope = 'col';
        if (key === 'id') th.className = 'db-id';
        header.append(th);
      }
      view.body = result.createTBody();
      grid.replaceChildren(result);
    }
    // Сохраняем существующие строки и фокус, даже если сверху добавился новый заказ.
    for (const [id, entry] of view.rows) {
      if (!ids.has(id)) {
        entry.tr.remove();
        view.rows.delete(id);
      }
    }
    data.rows.forEach((row, index) => {
      let entry = view.rows.get(row.id);
      if (entry) {
        updateRow(entry, row, keys);
      } else {
        entry = createRow(row, keys);
        view.rows.set(row.id, entry);
        if (samePage) highlight(entry.tr, 'db-new');
      }
      const current = view.body.rows[index];
      if (entry.tr !== current) view.body.insertBefore(entry.tr, current || null);
    });
    if (grid.scrollLeft !== left || grid.scrollTop !== top) grid.scrollTo(left, top);
  }

  function render(data) {
    table = data.table;
    page = Number(data.page);
    const total = Number(data.total);
    const size = Number(data.per_page);
    const pages = Math.max(1, Math.ceil(total / size));
    const first = (page - 1) * size + 1;
    showConnection(data);
    byId('workspace').hidden = false;
    byId('refresh').hidden = false;
    byId('notice').hidden = true;
    setText(byId('table-heading'), tables[table][0]);
    setText(byId('table-code'), table);
    setText(byId('hint'), tables[table][1]);
    showTables(data.tables);
    showRows(data);
    setText(byId('range'), total ? `Записи ${first}–${Math.min(page * size, total)} из ${total}` : 'Записей нет');
    setText(byId('page'), `Страница ${page} из ${pages}`);
    byId('previous').disabled = page <= 1;
    byId('next').disabled = page >= pages;
    if (location.search !== '?table=' + table) history.replaceState(null, '', '?table=' + table);
  }

  function clearData(denied) {
    if (detail.open) detail.close();
    byId('workspace').hidden = byId('refresh').hidden = byId('connection').hidden = true;
    for (const id of ['record', 'detail-title', 'grid', 'tables', 'table-select', 'range', 'page', 'table-count', 'source', 'updated']) {
      byId(id).replaceChildren();
    }
    view = tableList = selected = null;
    if (denied) {
      filter = search.value = '';
      clearInterval(polling);
      polling = null;
    }
    byId('notice').hidden = false;
    byId('notice-text').textContent = denied
      ? 'Доступ к базе закрыт. Войдите как администратор или менеджер.'
      : 'Нет связи с базой. Повторяем подключение…';
    byId('login').hidden = !denied;
    byId('retry').hidden = denied;
  }

  function poll() {
    if (!document.hidden && !request && polling) load(true);
  }

  async function load(background = false) {
    request?.abort();
    const current = request = new AbortController();
    const query = new URLSearchParams({ table, page, search: filter });
    if (!background) {
      grid.inert = true;
      byId('workspace').setAttribute('aria-busy', 'true');
      byId('previous').disabled = byId('next').disabled = byId('refresh').disabled = true;
      byId('retry').disabled = true;
    }
    let denied = false;
    try {
      const response = await fetch('/api/manager/database.php?' + query, {
        signal: current.signal, cache: 'no-store'
      });
      denied = response.status === 401 || response.status === 403;
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (current.signal.aborted) return;
      denied = !!data.role && !['manager', 'admin'].includes(data.role);
      if (denied || data.table !== table || !Array.isArray(data.rows)) throw new Error();
      render(data);
    } catch {
      if (current.signal.aborted) return;
      clearData(denied);
    } finally {
      if (current === request) {
        request = null;
        if (!background) {
          grid.inert = false;
          byId('workspace').removeAttribute('aria-busy');
          byId('retry').disabled = byId('refresh').disabled = false;
        }
        if (!denied && !polling) polling = setInterval(poll, 4000);
      }
    }
  }

  function selectTable(name) {
    table = name;
    filter = search.value = '';
    page = 1;
    load();
  }

  selector.onchange = () => selectTable(selector.value);
  byId('filters').onsubmit = event => {
    event.preventDefault();
    filter = search.value.trim();
    page = 1;
    load();
  };
  search.oninput = () => { if (!search.value && filter) selectTable(table); };
  byId('previous').onclick = () => { page--; load(); };
  byId('next').onclick = () => { page++; load(); };
  byId('refresh').onclick = byId('retry').onclick = () => load();
  document.addEventListener('visibilitychange', poll);
  detail.onclose = () => {
    selected = null;
    byId('record').replaceChildren();
  };
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  load();
})();
