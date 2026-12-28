// Маршруты каталога, менеджера, заявок и чата для Firebase Realtime Database.
(() => {
  'use strict';

  const reads = new Set([
    'content/home.php', 'services/get.php', 'services/get-one.php',
    'manager/content.php', 'manager/get-all-services.php', 'manager/clients.php',
    'manager/client-details.php', 'manager/orders.php', 'manager/stats.php',
    'leads/get.php', 'leads/get-client-leads.php',
    'chat/get-chats.php', 'chat/get-manager.php', 'chat/get-client.php'
  ]);
  const writes = new Set([
    'manager/content.php', 'manager/service-add.php', 'manager/service-edit.php',
    'manager/service-delete.php', 'leads/add.php', 'leads/update_status.php', 'chat/send.php'
  ]);
  const managerOnly = new Set([
    'leads/get.php', 'leads/update_status.php', 'chat/get-chats.php', 'chat/get-manager.php'
  ]);
  const content = new Map([
    ['faq', ['faq_items', 'question', 'answer', 500]],
    ['reviews', ['site_reviews', 'author', 'body', 255]]
  ]);
  const byId = (a, b) => a.id - b.id;
  const byTime = (a, b) => a.created_at.localeCompare(b.created_at) || byId(a, b);
  const profile = ({ id, name, email, phone, created_at }) => ({ id, name, email, phone, created_at });

  window.managementRoutes = async ctx => {
    const { path, method, query = {}, data = {}, auth, db, fail, rows, orderRows, now } = ctx;
    if (!reads.has(path) && !writes.has(path)) return undefined;
    const manager = ['manager', 'admin'].includes(auth?.role) && !!auth.uid;
    const sender = manager ? 'manager' : 'client';
    const client = auth?.role === 'client' && !!auth.uid;
    if ((path.startsWith('manager/') || managerOnly.has(path)) && !manager) {
      fail(403, 'Доступ запрещён');
    }
    if (['leads/get-client-leads.php', 'chat/get-client.php'].includes(path) && !client) {
      fail(401, 'Не авторизован');
    }
    if (!(method === 'GET' && reads.has(path) || method === 'POST' && writes.has(path))) {
      fail(405, 'Метод не поддерживается');
    }

    function field(key, limit = 5000, required = true) {
      const value = data[key] ?? '';
      if (typeof value !== 'string' || value.length > limit) {
        fail(400, 'Проверьте поле «' + key + '». Максимум ' + limit + ' символов');
      }
      if (required && !value.trim()) fail(400, 'Заполните обязательные поля');
      return value.trim();
    }

    function integer(value, min = 1, max = Number.MAX_SAFE_INTEGER) {
      if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value);
      if (!Number.isSafeInteger(value) || value < min || value > max) {
        fail(400, 'Проверьте числовое значение');
      }
      return value;
    }

    async function existing(table, id, message = 'Запись не найдена') {
      const record = await db.get(table + '/' + id);
      if (!record) fail(404, message);
      return record;
    }

    async function selectedClient(uid) {
      if (typeof uid !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        fail(400, 'Проверьте идентификатор клиента');
      }
      return profile(await existing('clients', uid, 'Клиент не найден'));
    }

    const all = async table => rows(await db.get(table));
    const forClient = async (table, uid) => rows(await db.where(table, 'client_id', uid));

    if (path === 'content/home.php' || path === 'manager/content.php') {
      if (method === 'POST') {
        const fields = content.get(field('kind', 10));
        if (!fields) fail(400, 'Неизвестный тип записи');
        const [table, title, body, limit] = fields;
        const edit = Object.hasOwn(data, 'id');
        const id = integer(edit ? data.id : db.next());
        const record = {
          id, [title]: field(title, limit), [body]: field(body),
          published: integer(data.published, 0, 1), sort_order: integer(data.sort_order, 0, 999999)
        };
        if (edit) await existing(table, id);
        await db.put(table + '/' + id, record);
        return { success: true, id };
      }
      const home = path === 'content/home.php';
      const entries = await Promise.all(Array.from(content, async ([kind, [table, title, body]]) => {
        const list = home ? rows(await db.where(table, 'published', 1)) : await all(table);
        list.sort((a, b) => a.sort_order - b.sort_order || byId(a, b));
        return [kind, home ? list.map(row => ({ [title]: row[title], [body]: row[body] })) : list];
      }));
      return Object.fromEntries(entries);
    }

    if (path === 'services/get.php' || path === 'manager/get-all-services.php') {
      return (await all('services')).sort(byId);
    }
    if (path === 'services/get-one.php') {
      return existing('services', integer(query.id), 'Услуга не найдена');
    }
    if (path === 'manager/service-add.php' || path === 'manager/service-edit.php') {
      const edit = path === 'manager/service-edit.php';
      const id = integer(edit ? data.id : db.next());
      const service = {
        id, name: field('name', 255), description: field('description'),
        features: field('features', 5000, false), price: integer(data.price, 1, 2147483647),
        icon: field('icon', 64, false), target_audience: field('targetAudience', 5000, false),
        result: field('result', 5000, false), process: field('process', 5000, false)
      };
      const previous = edit ? await existing('services', id) : null;
      service.created_at = previous?.created_at || now();
      await db.put('services/' + id, service);
      return { success: true, id };
    }
    if (path === 'manager/service-delete.php') {
      const id = integer(data.id);
      await existing('services', id);
      await db.remove('services/' + id);
      return { success: true };
    }

    if (path === 'manager/clients.php' || path === 'manager/stats.php') {
      const [clients, orders] = await Promise.all([all('clients'), all('orders')]);
      if (path === 'manager/stats.php') {
        const today = now().slice(0, 10);
        const stats = {
          total_clients: clients.length, total_orders: orders.length,
          revenue: 0, active_orders: 0, today_orders: 0
        };
        for (const order of orders) {
          if (order.status === 'paid') stats.revenue += Number(order.total_price);
          if (['new', 'processing', 'paid'].includes(order.status)) stats.active_orders++;
          if (order.created_at.slice(0, 10) === today) stats.today_orders++;
        }
        return stats;
      }
      const totals = new Map(clients.map(row => [
        row.id, { ...profile(row), orders_count: 0, total_spent: 0 }
      ]));
      for (const order of orders) {
        const owner = totals.get(order.client_id);
        if (!owner) continue;
        owner.orders_count++;
        owner.total_spent += Number(order.total_price);
      }
      return Array.from(totals.values()).sort((a, b) =>
        b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    }
    if (path === 'manager/client-details.php') {
      const client = await selectedClient(query.id);
      return { client, orders: (await orderRows()).filter(order => order.client_id === client.id) };
    }
    if (path === 'manager/orders.php') {
      const search = (query.search || '').trim().toLowerCase();
      return (await orderRows()).filter(order => {
        if (query.status && query.status !== 'all' && order.status !== query.status) return false;
        return !search || ['client_name', 'customer_name', 'customer_phone'].some(key =>
          String(order[key] || '').toLowerCase().includes(search));
      });
    }

    if (path === 'leads/add.php') {
      const id = integer(db.next());
      await db.put('leads/' + id, {
        id, name: field('name', 255), phone: field('phone', 50),
        client_id: client ? auth.uid : null, status: 'new', created_at: now()
      });
      return { success: true, lead_id: id };
    }
    if (path === 'leads/get.php' || path === 'leads/get-client-leads.php') {
      const list = manager ? await all('leads') : await forClient('leads', auth.uid);
      return list.sort((a, b) => byTime(b, a));
    }
    if (path === 'leads/update_status.php') {
      const id = integer(data.id);
      const status = field('status', 32);
      await existing('leads', id);
      await db.patch({ ['leads/' + id + '/status']: status });
      return { success: true };
    }

    if (path === 'chat/get-chats.php') {
      const [clients, messages] = await Promise.all([all('clients'), all('messages')]);
      const contacts = new Map(clients.map(row => [row.id, row]));
      const chats = new Map();
      // Первый элемент каждой группы в обратном порядке — последнее сообщение.
      for (const message of messages.sort((a, b) => byTime(b, a))) {
        const contact = contacts.get(message.client_id);
        if (!contact) continue;
        const { id, name, email, phone } = contact;
        if (!chats.has(id)) {
          chats.set(id, {
            id, name, email, phone, unread_count: 0,
            last_message: message.message, last_message_time: message.created_at
          });
        }
        if (message.sender === 'client' && !message.is_read) chats.get(id).unread_count++;
      }
      return Array.from(chats.values());
    }

    if (!client && !manager) fail(401, 'Не авторизован');
    const contact = manager ? await selectedClient((method === 'POST' ? data : query).client_id) : auth;
    const uid = manager ? contact.id : auth.uid;
    if (path === 'chat/send.php') {
      const id = integer(db.next());
      await db.put('messages/' + id, {
        id, client_id: uid, manager_id: manager ? auth.uid : null, sender,
        message: field('message'), is_read: 0, created_at: now()
      });
      return { success: true, message_id: id };
    }
    const messages = (await forClient('messages', uid)).sort(byTime);
    // В один запрос включаем только сообщения, уже показанные получателю.
    const changes = {};
    for (const message of messages) {
      if (message.sender !== sender && !message.is_read) {
        changes['messages/' + integer(message.id) + '/is_read'] = 1;
      }
    }
    if (Object.keys(changes).length) await db.patch(changes);
    return messages.map(message => manager
      ? { ...message, client_name: contact.name }
      : { ...message, sender_name: message.sender === 'client' ? contact.name : 'Менеджер' });
  };
})();
