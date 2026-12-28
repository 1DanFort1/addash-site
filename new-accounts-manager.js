import { authorize, tabs, load, post, orders, confirmAction, dateLabel } from './new-accounts.js';

const { escape: esc, money, toast } = Site;
const filters = document.querySelector('#filters');

function metrics() {
  const region = document.querySelector('#metrics');
  load(region, '/api/manager/stats.php', data => {
    region.innerHTML = `<dl class="account-metrics">
      <div><dt>Сумма оплаченных заказов</dt><dd>${money(data.revenue)}</dd></div>
      <div><dt>Всего заказов</dt><dd>${Number(data.total_orders)}</dd></div>
      <div><dt>В работе</dt><dd>${Number(data.active_orders)}</dd></div>
      <div><dt>Заказов сегодня</dt><dd>${Number(data.today_orders)}</dd></div>
      <div><dt>Клиентов</dt><dd>${Number(data.total_clients)}</dd></div>
    </dl>`;
  });
}

function summary() {
  metrics();
  const recent = document.querySelector('#recent-orders');
  load(recent, '/api/manager/orders.php', rows => {
    orders(recent, rows.slice(0, 5), { manager: true, customers: true, refresh: metrics });
  });
}

function showOrders() {
  const region = document.querySelector('#all-orders');
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(filters)) {
    if (value.trim()) params.set(key, value.trim());
  }
  load(region, '/api/manager/orders.php?' + params, rows => {
    orders(region, rows, {
      manager: true, customers: true, filtered: !!params.size,
      refresh: params.has('status') ? showOrders : null
    });
  });
}

filters.onsubmit = event => {
  event.preventDefault();
  showOrders();
};
// The reset event fires before the browser restores the default field values.
filters.onreset = () => requestAnimationFrame(showOrders);

function clients(panel) {
  load(panel, '/api/manager/clients.php', data => {
    panel.innerHTML = data.length ? `
      <table class="account-table" aria-label="Клиенты">
        <thead><tr><th>Клиент</th><th>Электронная почта</th><th>Телефон</th><th>Заказов</th><th>Сумма заказов</th></tr></thead>
        <tbody>
          ${data.map(client => `<tr>
            <td><a class="link" href="new-client.html?id=${encodeURIComponent(client.id)}">${esc(client.name)}</a>
              <span class="account-date muted">№ ${esc(client.id)}</span></td>
            <td data-label="Почта">${esc(client.email)}</td>
            <td data-label="Телефон">${esc(client.phone || '—')}</td>
            <td data-label="Заказов">${Number(client.orders_count)}</td>
            <td data-label="Сумма" class="account-sum">${money(client.total_spent || 0)}</td>
          </tr>`).join('')}
        </tbody>
      </table>` : '<p class="account-note muted">Пока никто не зарегистрировался.</p>';
  });
}

function chats(panel) {
  load(panel, '/api/chat/get-chats.php', data => {
    panel.innerHTML = data.length ? `<ul class="account-inbox">${data.map(client => `
      <li><a href="new-client.html?id=${encodeURIComponent(client.id)}#chat">
        <strong>${esc(client.name)}</strong>
        <span class="account-preview">${esc(client.last_message)}</span>
        <span class="account-unread">${Number(client.unread_count) ? 'Непрочитанных ' + Number(client.unread_count) : ''}</span>
        <span class="muted">${dateLabel(client.last_message_time, true)}</span>
      </a></li>`).join('')}</ul>`
      : `<div class="account-empty"><h2>Пока нет переписки</h2>
          <a class="link" href="#clients">Выбрать клиента для разговора</a></div>`;
  });
}

function services() {
  const list = document.querySelector('#service-list');
  load(list, '/api/manager/get-all-services.php', data => {
    if (!data.length) {
      list.innerHTML = '<p class="account-note muted">В каталоге пока нет услуг.</p>';
      return;
    }
    list.innerHTML = `<table class="account-table" aria-label="Услуги">
      <thead><tr><th>Услуга</th><th>Описание</th><th>Цена в месяц</th><th>Действия</th></tr></thead>
      <tbody></tbody></table>`;
    const table = list.querySelector('tbody');
    for (const item of data) {
      const row = table.insertRow();
      const id = Number(item.id);
      row.innerHTML = `
        <td><a class="link" href="new-service.html?id=${id}">${esc(item.name)}</a>
          <span class="account-date muted">№ ${id}</span></td>
        <td data-label="Описание" class="account-description">${esc(item.description)}</td>
        <td data-label="Цена" class="account-sum">${money(item.price)}</td>
        <td><div class="account-actions">
          <button type="button" class="btn btn-sm btn-outline" data-edit>Изменить</button>
          <button type="button" class="link" data-delete>Удалить</button>
        </div></td>`;
      row.querySelector('[data-edit]').onclick = () => editService(item);
      row.querySelector('[data-delete]').onclick = () => confirmAction(
        'Удалить услугу?', `«${item.name}» исчезнет из каталога.`, 'Удалить',
        async () => {
          await post('/api/manager/service-delete.php', { id });
          toast('Услуга удалена');
          services();
        });
    }
  });
}

function openEditor(dialog, title, save) {
  const form = dialog.querySelector('form');
  const errorText = form.querySelector('.error');
  errorText.textContent = '';
  form.querySelector('h2').textContent = title;
  form.onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    errorText.textContent = '';
    for (const field of form.elements) field.disabled = true;
    try {
      await save(data);
      dialog.close();
    } catch (error) {
      errorText.textContent = error.message;
    } finally {
      for (const field of form.elements) field.disabled = false;
    }
  };
  dialog.showModal();
  dialog.scrollTop = 0;
}

function editService(item = {}) {
  const editor = document.querySelector('#service-editor');
  for (const field of editor.querySelectorAll('[name]')) {
    field.value = item[field.name === 'targetAudience' ? 'target_audience' : field.name] ?? '';
  }
  openEditor(editor, item.id ? 'Изменить услугу' : 'Добавить услугу', async data => {
    if (!data.name.trim() || !data.description.trim()) throw new Error('Укажите название и описание услуги.');
    data.icon = item.icon || '';
    if (item.id) data.id = item.id;
    await post(item.id ? '/api/manager/service-edit.php' : '/api/manager/service-add.php', data);
    toast(item.id ? 'Изменения сохранены' : 'Услуга добавлена');
    services();
  });
}

const contentUrl = '/api/manager/content.php';
const contentSections = {
  faq: {
    title: 'Вопросы и ответы', subject: 'вопрос', first: 'question', second: 'answer',
    firstLabel: 'Вопрос', secondLabel: 'Ответ', maxLength: 500
  },
  reviews: {
    title: 'Отзывы клиентов', subject: 'отзыв', first: 'author', second: 'body',
    firstLabel: 'Автор', secondLabel: 'Отзыв', maxLength: 255
  }
};

function content() {
  const panel = document.querySelector('[data-panel="content"]');
  load(panel, contentUrl, data => {
    for (const [kind, fields] of Object.entries(contentSections)) {
      const items = data[kind].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
      const section = document.createElement('section');
      section.className = 'account-content';
      section.innerHTML = `<div class="account-bar">
          <h2>${fields.title}</h2>
          <button type="button" class="btn">Добавить ${fields.subject}</button>
        </div>`;
      panel.append(section);
      const next = Math.min(999999, Number(items.at(-1)?.sort_order || 0) + 10);
      section.querySelector('button').onclick = () => editContent(kind, { sort_order: next });
      if (!items.length) {
        section.insertAdjacentHTML('beforeend', '<p class="muted">Записей пока нет.</p>');
        continue;
      }

      section.insertAdjacentHTML('beforeend', `
        <table class="account-table" aria-label="${fields.title}">
          <thead><tr><th>${fields.firstLabel}</th><th>${fields.secondLabel}</th>
          <th>Порядок</th><th>На главной</th><th>Действия</th></tr></thead>
          <tbody></tbody>
        </table>`);
      const table = section.querySelector('tbody');
      for (const item of items) {
        const row = table.insertRow();
        row.innerHTML = `
          <td><p>${esc(item[fields.first])}</p></td>
          <td data-label="${fields.secondLabel}" class="account-description"><p>${esc(item[fields.second])}</p></td>
          <td data-label="Порядок">${Number(item.sort_order)}</td>
          <td data-label="На главной">${Number(item.published) ? 'Опубликовано' : 'Скрыто'}</td>
          <td><button class="btn btn-sm btn-outline" type="button">Изменить</button></td>`;
        row.querySelector('button').onclick = () => editContent(kind, item);
      }
    }
  });
}

function editContent(kind, item) {
  const editor = document.querySelector('#content-editor');
  const fields = contentSections[kind];
  const first = editor.querySelector('[data-first]');
  const second = editor.querySelector('[data-second]');
  first.name = fields.first;
  first.maxLength = fields.maxLength;
  first.value = item[fields.first] || '';
  second.name = fields.second;
  second.value = item[fields.second] || '';
  editor.querySelector('[data-label-first]').textContent = fields.firstLabel;
  editor.querySelector('[data-label-second]').textContent = fields.secondLabel;
  editor.querySelector('[name=sort_order]').value = item.sort_order;
  editor.querySelector('[name=published]').checked = !!Number(item.published ?? 1);
  const title = `${item.id ? 'Изменить' : 'Добавить'} ${fields.subject}`;
  openEditor(editor, title, async data => {
    if (!data[fields.first].trim() || !data[fields.second].trim()) throw new Error('Заполните оба текстовых поля.');
    data.kind = kind;
    data.published = data.published ? 1 : 0;
    data.sort_order = Number(data.sort_order);
    if (item.id) data.id = Number(item.id);
    await post(contentUrl, data);
    toast(data.published ? 'Запись опубликована' : 'Запись сохранена и скрыта');
    content();
  });
}

document.querySelector('#add-service').onclick = () => editService();
for (const editor of document.querySelectorAll('.account-editor')) {
  const submit = editor.querySelector('[type=submit]');
  editor.querySelector('[data-close]').innerHTML = Site.icon('close');
  for (const button of editor.querySelectorAll('[data-close], [data-cancel]')) button.onclick = () => editor.close();
  editor.oncancel = event => { if (submit.disabled) event.preventDefault(); };
}

const employee = await authorize('manager');
if (employee) {
  document.querySelector('#admin-link').hidden = employee.role !== 'admin';
  document.querySelector('#database-link').hidden = false;
  tabs({ stats: summary, orders: showOrders, clients, chats, services, content });
}
