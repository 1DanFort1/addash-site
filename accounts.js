// Маршруты профиля и заказов. Для обеих тем сохраняем формат ответов исходного API.
(() => {
  'use strict';

  const methods = {
    'auth/check.php': 'GET',
    'auth/check-client.php': 'GET',
    'auth/login.php': 'POST',
    'auth/register.php': 'POST',
    'auth/logout.php': 'POST',
    'client/get-profile.php': 'GET',
    'client/update-profile.php': 'POST',
    'orders/create.php': 'POST',
    'orders/get-client-orders.php': 'GET',
    'orders/get-all-orders.php': 'GET',
    'orders/pay-order.php': 'POST',
    'orders/update-status.php': 'POST',
    'manager/update-order-status.php': 'POST',
    'orders/history.php': 'GET'
  };
  const statuses = ['new', 'paid', 'processing', 'completed', 'cancelled'];
  const staff = user => user?.role === 'admin' || user?.role === 'manager';

  function field(ctx, key, limit, required = true) {
    const raw = ctx.data[key] ?? '';
    if (typeof raw !== 'string' || raw.length > limit || (required && !raw.trim())) {
      ctx.fail(400, 'Проверьте обязательные поля и длину текста.');
    }
    return key === 'password' ? raw : raw.trim();
  }

  function password(ctx) {
    const value = field(ctx, 'password', 1024);
    if (value.length < 6) ctx.fail(400, 'Пароль должен содержать не менее 6 символов.');
    return value;
  }

  function integer(ctx, value, max = Number.MAX_SAFE_INTEGER) {
    if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
    if (!Number.isSafeInteger(value) || value < 1 || value > max) {
      ctx.fail(400, 'Проверьте номер записи или количество.');
    }
    return value;
  }

  async function register(ctx) {
    const name = field(ctx, 'name', 255);
    const phone = field(ctx, 'phone', 50);
    const email = field(ctx, 'email', 254);
    if (!email.includes('@')) ctx.fail(400, 'Введите электронную почту.');
    const identity = await ctx.signup(email, password(ctx));
    const client = {
      id: identity.uid, name, phone, email: identity.email || email, created_at: ctx.now()
    };
    // Используем временный токен регистрации. Секреты в профиль не попадают.
    await ctx.db.put('clients/' + identity.uid, client, identity);
    return { success: true, client_id: identity.uid };
  }

  async function login(ctx) {
    const { uid } = await ctx.signin(field(ctx, 'email', 254), password(ctx));
    try {
      const user = await ctx.db.get('users/' + uid);
      if (staff(user) && user.active !== 0) {
        return { success: true, user: { role: user.role, name: user.username } };
      }
      const client = await ctx.db.get('clients/' + uid);
      if (!client) ctx.fail(403, 'Профиль клиента не найден. Обратитесь к администратору.');
      return { success: true, user: { role: 'client', name: client.name } };
    } catch (error) {
      await ctx.logout();
      throw error;
    }
  }

  async function profile(ctx) {
    const client = await ctx.db.get('clients/' + ctx.auth.uid);
    if (!client) ctx.fail(401, 'Войдите в аккаунт клиента.');
    return { name: client.name, email: client.email, phone: client.phone };
  }

  async function updateProfile(ctx) {
    const { data, auth, db } = ctx;
    const prefix = 'clients/' + auth.uid + '/';
    const patch = {};
    const credentials = {};
    if ('name' in data) patch[prefix + 'name'] = field(ctx, 'name', 255);
    if ('phone' in data) patch[prefix + 'phone'] = field(ctx, 'phone', 50);
    if ('email' in data) {
      const email = field(ctx, 'email', 254);
      if (!email.includes('@')) ctx.fail(400, 'Введите электронную почту.');
      if (email !== auth.email) credentials.email = email;
      patch[prefix + 'email'] = email;
    }
    if (data.password) credentials.password = password(ctx);
    if (Object.keys(credentials).length) {
      const updated = await ctx.updateAuth(credentials);
      if (credentials.email) patch[prefix + 'email'] = updated.email || credentials.email;
    } else if (!Object.keys(patch).length) {
      ctx.fail(400, 'Нет данных для обновления.');
    }
    if (Object.keys(patch).length) await db.patch(patch);
    return { success: true };
  }

  // Все вычисления в копейках, в базе и ответах цены указаны в рублях.
  function cents(ctx, price) {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(price));
    if (!match) ctx.fail(400, 'Неверная цена услуги.');
    const amount = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(amount) || amount <= 0) ctx.fail(400, 'Неверная цена услуги.');
    return amount;
  }

  function appendStatus(ctx, patch, order, status, source) {
    const id = integer(ctx, ctx.db.next());
    patch['order_status_history/' + id] = {
      id, order_id: order.id, client_id: order.client_id, status, source,
      created_at: source === 'checkout' ? order.created_at : ctx.now()
    };
  }

  async function createOrder(ctx) {
    const { db, data, auth } = ctx;
    if (!Array.isArray(data.items) || !data.items.length) ctx.fail(400, 'Проверьте корзину.');
    const comment = field(ctx, 'comment', 2000, false);
    const items = data.items.map(item => ({
      service_id: integer(ctx, item?.id),
      quantity: integer(ctx, item?.quantity, 999),
      price: item.price
    }));
    const ids = [...new Set(items.map(item => item.service_id))];
    const [contact, services] = await Promise.all([
      profile(ctx), Promise.all(ids.map(async id => [id, await db.get('services/' + id)]))
    ]);
    const catalog = new Map(services);
    const orderId = integer(ctx, db.next());
    const patch = {};
    let total = 0;
    for (const { service_id, quantity, price } of items) {
      const service = catalog.get(service_id);
      if (!service) ctx.fail(400, 'Услуга больше недоступна. Удалите её из корзины.');
      const cost = cents(ctx, service.price);
      if (price !== undefined && cents(ctx, price) !== cost) {
        ctx.fail(409, 'Цена изменилась. Добавьте услугу из каталога заново.');
      }
      total += cost * quantity;
      if (!Number.isSafeInteger(total)) ctx.fail(400, 'Слишком большая сумма заказа.');
      let id = integer(ctx, db.next());
      while (Object.hasOwn(patch, 'order_items/' + id)) id++;
      patch['order_items/' + id] = {
        id, order_id: orderId, client_id: auth.uid, service_id, service_name: service.name,
        quantity, price: cost / 100
      };
    }
    const order = {
      id: orderId, client_id: auth.uid, customer_name: contact.name,
      customer_email: contact.email, customer_phone: contact.phone, comment,
      total_price: total / 100, status: 'new', created_at: ctx.now()
    };
    patch['orders/' + orderId] = order;
    appendStatus(ctx, patch, order, 'new', 'checkout');
    await db.patch(patch);
    return { success: true, order_id: orderId };
  }

  async function getOrder(ctx, value) {
    const id = integer(ctx, value);
    const order = await ctx.db.get('orders/' + id);
    if (!order || order.id !== id || (!staff(ctx.auth) && order.client_id !== ctx.auth.uid)) {
      ctx.fail(404, 'Заказ не найден.');
    }
    return order;
  }

  async function changeStatus(ctx, payment) {
    const order = await getOrder(ctx, ctx.data.order_id);
    const status = payment ? 'paid' : ctx.data.status;
    if (!statuses.includes(status)) ctx.fail(400, 'Неверный статус заказа.');
    if (payment && order.status !== 'new') ctx.fail(409, 'Этот заказ уже оплачен или обработан.');
    if (order.status !== status) {
      const patch = { ['orders/' + order.id + '/status']: status };
      appendStatus(ctx, patch, order, status, payment ? 'client' : 'manager');
      await ctx.db.patch(patch);
    }
    return { success: true, new_status: status };
  }

  async function history(ctx) {
    const order = await getOrder(ctx, ctx.query.id);
    const records = staff(ctx.auth)
      ? await ctx.db.where('order_status_history', 'order_id', order.id)
      : await ctx.db.where('order_status_history', 'client_id', ctx.auth.uid);
    const entries = ctx.rows(records)
      .filter(item => item.order_id === order.id && item.client_id === order.client_id)
      .sort((a, b) => a.id - b.id)
      .map(({ status, created_at, source }) => ({ status, created_at, source }));
    if (!entries.length) ctx.fail(404, 'История не найдена.');
    return { success: true, history: entries };
  }

  window.accountRoutes = async ctx => {
    const { path, method, auth, fail } = ctx;
    if (!Object.hasOwn(methods, path)) return undefined;
    if (method !== methods[path]) fail(405, 'Метод не поддерживается.');
    const manager = staff(auth) && !!auth.uid;
    const client = auth?.role === 'client' && !!auth.uid;
    switch (path) {
      case 'auth/check.php': {
        if (!manager) return { authenticated: false, user: null };
        const account = await ctx.db.get('users/' + auth.uid);
        if (!staff(account) || account.active === 0 || account.role !== auth.role) {
          ctx.logout();
          return { authenticated: false, user: null };
        }
        return { authenticated: true, user: account.username, role: account.role };
      }
      case 'auth/check-client.php': {
        if (!client) return { authenticated: false };
        const { name, email } = await profile(ctx);
        return { authenticated: true, id: auth.uid, role: 'client', name, email };
      }
      case 'auth/register.php': return register(ctx);
      case 'auth/login.php': return login(ctx);
      case 'auth/logout.php':
        await ctx.logout();
        return { success: true };
      case 'orders/get-all-orders.php':
      case 'orders/update-status.php':
      case 'manager/update-order-status.php':
        if (!manager) fail(403, 'Войдите как менеджер.');
        return method === 'GET' ? ctx.orderRows() : changeStatus(ctx, false);
      case 'orders/history.php':
        if (!manager && !client) fail(401, 'Войдите в аккаунт.');
        return history(ctx);
    }
    if (!client) fail(401, 'Войдите в аккаунт клиента.');
    switch (path) {
      case 'client/get-profile.php': return profile(ctx);
      case 'client/update-profile.php': return updateProfile(ctx);
      case 'orders/get-client-orders.php': return ctx.orderRows();
      case 'orders/create.php': return createOrder(ctx);
      case 'orders/pay-order.php': return changeStatus(ctx, true);
    }
  };
})();
