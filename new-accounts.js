// Shared interactions for the customer and manager workspaces.
const { api, escape: esc, money, toast } = window.Site;
const statuses = new Map([
  ['new', 'Новый'], ['paid', 'Оплачен'], ['processing', 'В обработке'],
  ['completed', 'Выполнен'], ['cancelled', 'Отменён']
]);

export function dateLabel(value, withTime = false) {
  const date = new Date(String(value).replace(' ', 'T'));
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: withTime ? 'short' : undefined });
}

export async function authorize(role) {
  const state = document.querySelector('#access');
  try {
    const user = await Site.auth;
    if (user.unavailable) throw new Error();
    if (!user.authenticated) {
      if (role === 'client') location.replace('new-login.html?redirect=new-cabinet.html');
      else state.innerHTML = 'Доступ только для менеджеров. <a class="link" href="new-login.html">Войти</a>';
      return;
    }
    if (user.role !== role && !(user.role === 'admin' && role === 'manager')) {
      const isClient = user.role === 'client';
      state.innerHTML = isClient
        ? 'Доступ только для менеджеров. <a class="link" href="new-cabinet.html">Личный кабинет</a>'
        : user.role === 'admin' ? 'Вы вошли как администратор. <a class="link" href="new-admin.html">Управление</a>'
        : 'Вы вошли как менеджер. <a class="link" href="new-manager.html">Панель менеджера</a>';
      return;
    }
    state.hidden = true;
    document.querySelector('#workspace').hidden = false;
    const identity = document.querySelector('#identity');
    if (identity) identity.textContent = user.name || user.user || '';
    return user;
  } catch {
    state.innerHTML = 'Не удалось проверить доступ. <a class="link" href="">Обновить страницу</a>';
  }
}

// The URL remembers the selected section on reload and when returning from a client.
export function tabs(views) {
  const links = [...document.querySelectorAll('.account-nav a')];
  const panels = [...document.querySelectorAll('[data-panel]')];
  let cleanup;
  function show() {
    if (location.hash === '#top' && links.some(link => link.hasAttribute('aria-current'))) return;
    cleanup?.();
    const active = links.find(link => link.hash === location.hash) || links[0];
    const section = active.hash.slice(1);
    for (const link of links) {
      if (link === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    for (const panel of panels) panel.hidden = panel.dataset.panel !== section;
    const result = views[section](panels.find(panel => !panel.hidden));
    cleanup = typeof result === 'function' ? result : null;
  }
  window.addEventListener('hashchange', show);
  show();
}

export async function post(url, data) {
  const result = await api(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  if (!result.success) throw new Error(result.error || 'Не удалось сохранить данные.');
  return result;
}

// A new request for the same region supersedes a slower response, e.g. after filtering.
const pending = new WeakMap();
export async function load(region, url, render) {
  const request = new AbortController();
  pending.get(region)?.abort();
  pending.set(region, request);
  region.innerHTML = '<p class="account-note muted" role="status">Загружаем данные…</p>';
  try {
    const data = await api(url, { signal: request.signal });
    if (request.signal.aborted) return;
    region.replaceChildren();
    render(data);
  } catch (error) {
    if (request.signal.aborted) return;
    region.innerHTML = `<p class="account-note" role="alert">${esc(error.message)}
      <button class="link" type="button">Повторить</button></p>`;
    region.querySelector('button').onclick = () => load(region, url, render);
  } finally {
    if (pending.get(region) === request) pending.delete(region);
  }
}

export function confirmAction(title, text, label, action) {
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog';
  dialog.setAttribute('aria-labelledby', 'confirm-heading');
  dialog.innerHTML = `
    <h2 id="confirm-heading">${esc(title)}</h2>
    <p>${esc(text)}</p>
    <p class="error" role="alert"></p>
    <div class="account-choices">
      <button type="button" class="btn btn-outline" autofocus>Отмена</button>
      <button type="button" class="btn">${esc(label)}</button>
    </div>`;
  document.body.append(dialog);
  const [cancel, submit] = dialog.querySelectorAll('button');
  dialog.onclose = () => dialog.remove();
  dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
  cancel.onclick = () => dialog.close();
  submit.onclick = async () => {
    submit.disabled = cancel.disabled = true;
    try {
      await action();
      dialog.close();
    } catch (error) {
      dialog.querySelector('.error').textContent = error.message;
      submit.disabled = cancel.disabled = false;
    }
  };
  dialog.showModal();
}

function timeline(target, orderId) {
  load(target, '/api/orders/history.php?id=' + orderId, ({history}) => {
    target.innerHTML = history.length
      ? `<ol class="account-history">${history.map(item => `<li>
          <strong>${esc(statuses.get(item.status) || item.status)}</strong>
          <span class="muted">${item.source === 'import' ? 'При переносе данных · ' : ''}${dateLabel(item.created_at, true)}</span>
        </li>`).join('')}</ol>`
      : '<p class="muted">История пока недоступна.</p>';
  });
}

function customerLink(order) {
  const name = esc(order.client_name || order.customer_name || 'Гость');
  return order.client_id ? `<a class="link" href="new-client.html?id=${encodeURIComponent(order.client_id)}">${name}</a>` : name;
}

function statusField(order) {
  const options = [...statuses].map(([value, name]) =>
    `<option value="${value}"${value === order.status ? ' selected' : ''}>${name}</option>`
  );
  return `<select class="input account-select" aria-label="Статус заказа № ${Number(order.id)}">${options.join('')}</select>`;
}

export function orders(region, rows, { manager = false, customers = false, refresh, filtered = false } = {}) {
  if (!rows.length) {
    region.innerHTML = manager
      ? `<p class="account-note muted">${filtered ? 'По вашему запросу заказов нет.' : 'Заказов пока нет.'}</p>`
      : `<div class="account-empty"><h2>Пока нет заказов</h2>
          <p class="muted">После оформления здесь появятся состав заказа и история статусов.</p>
          <a class="btn" href="new-services.html">Перейти к услугам</a></div>`;
    return;
  }
  const span = customers ? 6 : 5;
  region.innerHTML = `<table class="account-table" aria-label="Заказы">
    <thead><tr><th>Заказ</th>${customers ? '<th>Клиент</th>' : ''}<th>Состав заказа</th>
    <th>Сумма</th><th>Статус</th><th>Действия</th></tr></thead>
  </table>`;
  const table = region.querySelector('table');
  rows.forEach(order => {
    const id = Number(order.id);
    const group = table.createTBody();
    const detailsId = `${region.id || 'orders'}-details-${id}`;
    group.innerHTML = `
      <tr>
        <td><strong>№ ${id}</strong> <span class="account-date muted">${dateLabel(order.created_at)}</span></td>
        ${customers ? `<td data-label="Клиент">${customerLink(order)}</td>` : ''}
        <td data-label="Состав">${esc(order.items || '—')}</td>
        <td data-label="Сумма" class="account-sum">${money(order.total_price)}</td>
        <td data-label="Статус">${manager ? statusField(order) : esc(statuses.get(order.status) || order.status)}</td>
        <td><div class="account-actions">
          <button type="button" aria-expanded="false" aria-controls="${detailsId}" class="account-toggle">История</button>
          ${!manager && order.status === 'new' ? '<button type="button" class="btn btn-sm" data-pay>Оплатить</button>' : ''}
        </div></td>
      </tr>
      <tr class="account-details" id="${detailsId}" hidden>
        <td colspan="${span}">
          <div class="account-detail-grid">
            <div><h3>История статусов</h3><div data-timeline></div></div>
            <div><h3>Контакты в заказе</h3>
              <p>${esc(order.customer_name || '—')}</p><p>${esc(order.customer_phone || '')}</p>
              <p>${esc(order.customer_email || '')}</p></div>
            ${order.comment ? `<div><h3>Комментарий</h3><p>${esc(order.comment)}</p></div>` : ''}
          </div>
        </td>
      </tr>`;
    const toggle = group.querySelector('.account-toggle');
    const details = group.querySelector('.account-details');
    const history = group.querySelector('[data-timeline]');
    toggle.onclick = () => {
      details.hidden = !details.hidden;
      toggle.setAttribute('aria-expanded', String(!details.hidden));
      if (!details.hidden) timeline(history, id);
    };
    const pay = group.querySelector('[data-pay]');
    if (pay) pay.onclick = () => confirmAction(
      `Оплатить заказ № ${id}?`, `Сумма ${money(order.total_price)}. Это учебная оплата, деньги не спишутся.`,
      'Подтвердить оплату', async () => {
        await post('/api/orders/pay-order.php', { order_id: id });
        toast('Заказ отмечен как оплаченный');
        refresh();
      });
    const select = group.querySelector('select');
    if (select) select.onchange = async () => {
      select.disabled = true;
      try {
        await post('/api/manager/update-order-status.php', { order_id: id, status: select.value });
        order.status = select.value;
        toast(`Статус заказа № ${id} обновлён`);
        if (!details.hidden) timeline(history, id);
        refresh?.();
      } catch (error) {
        select.value = order.status;
        toast(error.message);
      } finally {
        select.disabled = false;
      }
    };
  });
}

// Keep drafts between tabs. Only the visible conversation polls and marks messages read.
export function chat(panel, clientId = null) {
  const ownRole = clientId ? 'manager' : 'client';
  const endpoint = clientId ? '/api/chat/get-manager.php?client_id=' + clientId : '/api/chat/get-client.php';
  if (!panel.children.length) {
    panel.innerHTML = `
      <div class="account-chat">
        <div class="account-log" role="log" tabindex="0" aria-label="Сообщения"></div>
        <p class="error" role="alert" data-receive-error></p>
        <form>
          <textarea class="input" aria-label="Ваше сообщение" placeholder="Напишите сообщение" required rows="2"></textarea>
          <button type="submit" class="btn">Отправить</button>
        </form>
        <p class="error" role="alert" data-send-error></p>
      </div>`;
  }
  const log = panel.querySelector('[role=log]');
  const form = panel.querySelector('form');
  const input = form.querySelector('textarea');
  const send = form.querySelector('button');
  const receiveError = panel.querySelector('[data-receive-error]');
  const sendError = panel.querySelector('[data-send-error]');
  let request;
  let active = true;
  let lastMessage;
  if (!log.children.length) log.textContent = 'Загружаем сообщения…';

  async function receive(force = false) {
    if (!active || document.hidden || (request && !force)) return;
    request?.abort();
    const current = request = new AbortController();
    try {
      const messages = await api(endpoint, { signal: current.signal });
      if (current.signal.aborted) return;
      receiveError.textContent = '';
      const latest = messages.at(-1)?.id ?? messages.length;
      if (latest === lastMessage) return;
      const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 40;
      log.innerHTML = messages.length ? messages.map(msg => {
        const mine = ownRole === msg.sender;
        const name = mine ? 'Вы' : clientId ? msg.client_name || 'Клиент' : 'Менеджер';
        return `<div class="account-message${mine ? ' mine' : ''}">
          <small>${esc(name)} · ${dateLabel(msg.created_at, true)}</small>
          <p>${esc(msg.message)}</p>
        </div>`;
      }).join('') : `<p class="muted">Здесь пока нет сообщений. Напишите ${clientId ? 'клиенту' : 'менеджеру'}.</p>`;
      if (force || atEnd || lastMessage === undefined) log.scrollTop = log.scrollHeight;
      lastMessage = latest;
    } catch (error) {
      if (!current.signal.aborted) {
        if (!log.children.length) log.textContent = '';
        receiveError.textContent = error.message;
      }
    } finally {
      if (request === current) request = null;
    }
  }

  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!send.disabled) form.requestSubmit();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || send.disabled) return;
    send.disabled = input.disabled = true;
    sendError.textContent = '';
    try {
      await post('/api/chat/send.php', clientId ? { message, client_id: clientId } : { message });
      input.value = '';
      if (active) receive(true);
    } catch (error) {
      sendError.textContent = error.message;
    } finally {
      send.disabled = input.disabled = false;
      if (active) input.focus();
    }
  };
  if (panel.getBoundingClientRect().bottom > window.innerHeight) {
    panel.scrollIntoView({ block: 'nearest' });
  }
  receive();
  const timer = setInterval(receive, 5000);
  return () => {
    active = false;
    request?.abort();
    clearInterval(timer);
  };
}
