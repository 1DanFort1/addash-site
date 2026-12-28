(() => {
  const { money, escape, api, auth, icon } = Site;
  const items = document.getElementById('items');
  const body = document.querySelector('.basket-body');
  const buyer = document.getElementById('buyer');
  const empty = document.getElementById('empty');
  const result = document.getElementById('result');
  const error = document.getElementById('problem');
  const dialog = document.querySelector('dialog');
  const pay = document.getElementById('pay');
  let orderId;
  let submitting = false;
  const send = (path, data) => api(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });

  function render() {
    const cart = Cart.getCart();
    Cart.updateCartCount();
    empty.hidden = !!cart.length;
    body.hidden = !cart.length;
    result.hidden = true;
    items.innerHTML = cart.map(({ id, name, price, quantity }) => `
      <li class="line" data-id="${Number(id)}">
        <div>
          <a class="item-title" href="new-service.html?id=${Number(id)}">${escape(name)}</a>
          <p class="muted">${money(price)} / мес.</p>
        </div>
        <div class="qty" role="group" aria-label="Количество месяцев">
          <button type="button" aria-label="Уменьшить количество" data-action="minus" ${quantity <= 1 ? 'disabled' : ''}>−</button>
          <span>${Number(quantity)}</span>
          <button type="button" aria-label="Увеличить количество" data-action="plus" ${quantity >= 999 ? 'disabled' : ''}>+</button>
        </div>
        <strong class="cost">${money(price * quantity)}</strong>
        <button class="remove" aria-label="Удалить ${escape(name)}" data-action="remove">${icon('close', 20)}</button>
      </li>`).join('');
    document.getElementById('sum').textContent = money(Cart.getCartTotal());
  }
  items.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || submitting) return;
    const id = Number(button.closest('.line').dataset.id);
    const item = Cart.getCart().find(entry => entry.id === id);
    if (!item) return render();
    const action = button.dataset.action;
    if (action === 'remove') Cart.removeFromCart(id);
    else Cart.updateQuantity(id, item.quantity + (action === 'plus' ? 1 : -1));
    error.textContent = '';
    render();
    items.querySelector(`[data-id="${id}"] [data-action="${action}"]`)?.focus({ preventScroll: true });
  });
  document.getElementById('clear').onclick = () => {
    dialog.returnValue = '';
    dialog.showModal();
  };
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'clear') return;
    Cart.clearCart();
    render();
  });

  async function loadBuyer() {
    const session = await auth;
    if (!session.authenticated) {
      buyer.innerHTML = `<p>Войдите, чтобы оформить заказ. Выбранные услуги останутся в корзине.</p>
        <a class="btn" href="new-login.html?redirect=new-cart.html">Войти ${icon('right')}</a>
        <a class="link" href="new-register.html?redirect=new-cart.html">Зарегистрироваться</a>`;
      return;
    }
    if (session.role !== 'client') {
      buyer.innerHTML = '<p>Для заказа нужен аккаунт клиента.</p><a class="btn" href="new-login.html?redirect=new-cart.html">Войти как клиент</a>';
      return;
    }
    try {
      const client = await api('/api/client/get-profile.php');
      buyer.innerHTML = `<div>
          <p>${escape(client.name)}</p><p class="muted">${escape(client.email)}</p>
          <p class="muted">${escape(client.phone)}</p>
          <a class="link" href="new-cabinet.html#profile">Изменить контакты</a>
        </div>
        <label class="field">Комментарий к заказу
          <textarea class="input" rows="3" maxlength="2000" placeholder="Например, ссылка на ваш сайт"></textarea>
        </label>
        <button class="btn" type="button" id="checkout" ${client.phone ? '' : 'disabled'}>Оформить заказ ${icon('right')}</button>`;
      if (!client.phone) error.textContent = 'Укажите телефон в профиле.';
      buyer.querySelector('button').onclick = () => checkout(client);
    } catch (reason) {
      buyer.innerHTML = '<a class="link" href="new-cart.html">Попробовать ещё раз</a>';
      error.textContent = reason.message;
    }
  }

  async function checkout(client) {
    if (submitting) return;
    submitting = true;
    body.inert = true;
    error.textContent = '';
    try {
      const data = await send('/api/orders/create.php', {
        name: client.name, email: client.email, phone: client.phone,
        comment: buyer.querySelector('textarea').value.trim(), items: Cart.getCart()
      });
      orderId = data.order_id;
      pay.textContent = 'Оплатить ' + money(Cart.getCartTotal());
      Cart.clearCart();
      body.hidden = true;
      result.hidden = false;
      const title = result.querySelector('h2');
      title.textContent = 'Заказ №' + orderId + ' оформлен';
      title.focus();
    } catch (reason) {
      error.textContent = reason.message;
    } finally {
      submitting = false;
      body.inert = false;
    }
  }

  pay.onclick = async () => {
    pay.disabled = true;
    try {
      await send('/api/orders/pay-order.php', { order_id: orderId });
      location.replace('new-cabinet.html#orders');
    } catch (reason) {
      result.querySelector('.error').textContent = reason.message;
      pay.disabled = false;
    }
  };
  window.addEventListener('storage', event => {
    if (event.key === 'user_cart' && !submitting) render();
  });
  render();
  loadBuyer();
})();
