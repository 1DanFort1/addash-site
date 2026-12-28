(() => {
  'use strict';
  const tables = {
    users: ['Менеджеры', 'Учётные записи сотрудников создаёт администратор. Пароли здесь не отображаются.'],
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
    id: 'Номер', username: 'Логин', role: 'Роль', name: 'Название', email: 'Электронная почта',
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
  let request;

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
    byId('table-count').textContent = available.length;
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

  function showRows(data) {
    const keys = data.columns.filter(key => Object.hasOwn(columns, key));
    grid.replaceChildren();
    if (!data.rows.length) {
      const empty = element('p', filter ? 'По вашему запросу ничего не найдено. ' : 'В таблице пока нет записей.');
      if (filter) {
        const clear = element('button', 'Сбросить поиск');
        clear.className = 'db-button';
        clear.onclick = () => selectTable(table);
        empty.append(clear);
      }
      grid.append(empty);
      return;
    }
    const result = element('table');
    result.setAttribute('aria-label', tables[table][0]);
    const header = result.createTHead().insertRow();
    for (const key of keys) {
      const th = columnTitle('th', key);
      th.scope = 'col';
      if (key === 'id') th.className = 'db-id';
      header.append(th);
    }
    const body = result.createTBody();
    for (const row of data.rows) {
      const tr = body.insertRow();
      for (const key of keys) {
        const td = tr.insertCell();
        if (key === 'id') {
          td.className = 'db-id';
          const open = element('button', row.id);
          open.className = 'db-link';
          open.title = 'Открыть запись целиком';
          open.setAttribute('aria-label', `Открыть запись № ${row.id}`);
          open.setAttribute('aria-haspopup', 'dialog');
          open.onclick = () => showRecord(row, keys);
          td.append(open);
        } else {
          td.append(element('span', row[key] ?? '—'));
        }
      }
    }
    grid.append(result);
    grid.scrollTo(0, 0);
  }

  function render(data) {
    table = data.table;
    page = Number(data.page);
    const total = Number(data.total);
    const size = Number(data.per_page);
    const pages = Math.max(1, Math.ceil(total / size));
    const first = (page - 1) * size + 1;
    byId('workspace').hidden = false;
    byId('refresh').hidden = false;
    byId('notice').hidden = true;
    byId('table-heading').textContent = tables[table][0];
    byId('table-code').textContent = table;
    byId('hint').textContent = tables[table][1];
    showTables(data.tables);
    showRows(data);
    byId('range').textContent = total ? `Записи ${first}–${Math.min(page * size, total)} из ${total}` : 'Записей нет';
    byId('page').textContent = `Страница ${page} из ${pages}`;
    byId('previous').disabled = page <= 1;
    byId('next').disabled = page >= pages;
    history.replaceState(null, '', '?table=' + table);
  }

  async function load() {
    request?.abort();
    const current = request = new AbortController();
    const query = new URLSearchParams({ table, page, search: filter });
    grid.inert = true;
    byId('workspace').setAttribute('aria-busy', 'true');
    byId('range').textContent = 'Загружаем записи…';
    byId('previous').disabled = byId('next').disabled = byId('refresh').disabled = true;
    byId('retry').disabled = true;
    let denied = false;
    try {
      const response = await fetch('/api/manager/database.php?' + query, {
        signal: current.signal, cache: 'no-store'
      });
      denied = response.status === 401 || response.status === 403;
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (current.signal.aborted) return;
      if (data.table !== table || !Array.isArray(data.rows)) throw new Error();
      render(data);
    } catch {
      if (current.signal.aborted) return;
      byId('workspace').hidden = byId('refresh').hidden = true;
      grid.replaceChildren();
      byId('notice').hidden = false;
      byId('notice-text').textContent = denied ? 'Просмотр доступен только менеджерам.' : 'Не удалось загрузить таблицу.';
      byId('login').hidden = !denied;
      byId('retry').hidden = denied;
    } finally {
      if (current === request) {
        grid.inert = false;
        byId('workspace').removeAttribute('aria-busy');
        byId('retry').disabled = byId('refresh').disabled = false;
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
  byId('refresh').onclick = byId('retry').onclick = load;
  detail.onclose = () => byId('record').replaceChildren();
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  load();
})();
