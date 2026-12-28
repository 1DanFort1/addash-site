import { authorize, tabs, load, orders, chat, dateLabel } from './new-accounts.js';

const { escape: esc, toast } = Site;
const region = document.querySelector('#client-data');
const id = new URLSearchParams(location.search).get('id');

function contact(label, value, action) {
  return `<div><dt>${label}</dt>
    <dd>${esc(value || '—')}${value ? `
      <button type="button" class="account-copy" aria-label="${action}">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <rect x="7" y="7" width="11" height="11" rx="1.5"></rect><path d="M13 5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h2"></path>
        </svg>
      </button>` : ''}</dd></div>`;
}

function renderClient({ client, orders: rows }) {
  region.innerHTML = `
    <div class="account-head">
      <h1 class="title">${esc(client.name)}</h1>
      <span class="account-name muted">Клиент № ${id}</span>
    </div>
    <dl class="account-contacts">
      ${contact('Электронная почта', client.email, 'Скопировать адрес')}
      ${contact('Телефон', client.phone, 'Скопировать номер телефона')}
      <div><dt>Дата регистрации</dt><dd>${dateLabel(client.created_at)}</dd></div>
    </dl>`;
  for (const button of region.querySelectorAll('.account-copy')) {
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(button.parentElement.textContent.trim());
        toast('Скопировано');
      } catch {
        toast('Не удалось скопировать. Выделите текст вручную.');
      }
    };
  }
  document.querySelector('#client-work').hidden = false;
  document.querySelector('.account-nav a').textContent = `Заказы клиента (${rows.length})`;
  tabs({
    orders: panel => orders(panel, rows, { manager: true }),
    chat: panel => chat(panel, id)
  });
}

if (await authorize('manager')) {
  if (/^[A-Za-z0-9_-]+$/.test(id || '')) load(region, '/api/manager/client-details.php?id=' + id, renderClient);
  else region.textContent = 'Клиент не указан. Выберите его в списке клиентов.';
}
