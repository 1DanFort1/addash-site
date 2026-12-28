import { authorize, tabs, load, post, orders, chat } from './new-accounts.js';

const profile = document.querySelector('#profile-form');
const fields = profile.elements;
const errorText = profile.querySelector('.error');

function showProfile() {
  if (!profile.hidden) return;
  load(document.querySelector('#profile-state'), '/api/client/get-profile.php', data => {
    for (const key of ['name', 'email', 'phone']) fields.namedItem(key).value = data[key] || '';
    profile.hidden = false;
  });
}

profile.onsubmit = async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(profile));
  for (const key of ['name', 'phone', 'email']) {
    data[key] = data[key].trim();
    if (!data[key]) {
      errorText.textContent = 'Заполните имя, телефон и электронную почту.';
      fields.namedItem(key).focus();
      return;
    }
  }
  errorText.textContent = '';
  for (const field of fields) field.disabled = true;
  try {
    await post('/api/client/update-profile.php', data);
    fields.namedItem('password').value = '';
    document.querySelector('#identity').textContent = data.name;
    Site.toast('Изменения сохранены');
  } catch (error) {
    errorText.textContent = error.message;
  } finally {
    for (const field of fields) field.disabled = false;
  }
};

function showOrders(panel) {
  load(panel, '/api/orders/get-client-orders.php', data => {
    orders(panel, data, { refresh: () => showOrders(panel) });
  });
}

if (await authorize('client')) {
  tabs({ orders: showOrders, profile: showProfile, chat });
}
