// Адаптер API сайта для статического хостинга. Права проверяет Firebase на сервере.
(() => {
  'use strict';
  const base = new URL('./', document.currentScript.src);
  const apiFetch = window.fetch.bind(window);
  const storeKey = 'addash-auth:' + base.pathname;
  const config = apiFetch(new URL('firebaseConfig.json', base), { cache: 'no-cache' })
    .then(res => res.ok ? res.json() : null).catch(() => null);
  const fail = (status, msg) => { throw Object.assign(new Error(msg), {status}); };
  const rows = o => Object.values(o || {}).filter(v => v && typeof v === 'object');
  const now = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,19).replace('T',' ');
  const errors = {
    EMAIL_EXISTS: 'Эта почта уже зарегистрирована.',
    INVALID_EMAIL: 'Проверьте почту.',
    INVALID_LOGIN_CREDENTIALS: 'Неверный логин или пароль.',
    EMAIL_NOT_FOUND: 'Неверный логин или пароль.',
    INVALID_PASSWORD: 'Неверный логин или пароль.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Слишком много попыток. Попробуйте позже.',
    WEAK_PASSWORD: 'Пароль должен содержать минимум 6 символов.',
    CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'Войдите заново и повторите изменение.',
    OPERATION_NOT_ALLOWED: 'Проверьте настройки входа в Firebase.'
  };
  async function settings() {
    const s = await config;
    if (!s?.apiKey || !s.databaseURL) fail(503, 'Для работы сайта требуется подключение Firebase.');
    return s;
  }
  async function identity(action, data) {
    const {apiKey} = await settings();
    const res = await apiFetch('https://identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=' + apiKey,
      { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({...data,returnSecureToken:true}) });
    const answer = await res.json();
    if (!res.ok) {
      const code = answer.error?.message?.split(' ')[0];
      fail(400, errors[code] || 'Не удалось изменить учётную запись. Войдите заново и повторите.');
    }
    return {uid:answer.localId,email:answer.email,idToken:answer.idToken,refreshToken:answer.refreshToken,
            expires: Date.now()+Number(answer.expiresIn)*1000 };
  }
  const save = user => { localStorage.setItem(storeKey, JSON.stringify(user)); return user; };
  const logout = () => localStorage.removeItem(storeKey);
  let refreshing = null;
  async function session() {
    let user;
    try { user = JSON.parse(localStorage.getItem(storeKey)); } catch { logout(); }
    if (!user?.refreshToken) return null;
    if (user.expires > Date.now()+90000) return user;
    if (!refreshing) refreshing = renew(user).finally(() => {refreshing = null;});
    return refreshing;
  }
  async function renew(user) {
    const {apiKey} = await settings();
    const res = await apiFetch('https://securetoken.googleapis.com/v1/token?key=' + apiKey,
      {method:'POST', body:new URLSearchParams({grant_type:'refresh_token',refresh_token:user.refreshToken})});
    if (res.status >= 500) fail(503,'Сервис входа временно недоступен.');
    if (!res.ok) { logout(); return null; }
    const a=await res.json();
    if (JSON.parse(localStorage.getItem(storeKey))?.uid !== user.uid) return null;
    return save({...user,idToken:a.id_token,refreshToken:a.refresh_token,expires:Date.now()+Number(a.expires_in)*1000});
  }
  const signup = (email,password) => identity('signUp', {email,password});
  async function signin(email,password) {
    if (email.toLowerCase() === 'manager') email = (await settings()).managerLogin;
    if (email.toLowerCase() === 'admin') email = 'admin@' + (await settings()).projectId + '.example.com';
    if (email.toLowerCase() === 'client') email = 'client@' + (await settings()).projectId + '.example.com';
    const user = await identity('signInWithPassword',{email,password});
    const manager = await request('GET','users/'+user.uid,undefined,user);
    if (manager?.active === 0) fail(403,'Доступ закрыт администратором.');
    const role = ['admin','manager'].includes(manager?.role) ? manager.role : 'client';
    return save({...user,role,name:manager?.username || ''});
  }
  async function updateAuth(changes) {
    const user = await session();
    if (!user) fail(401,'Войдите заново.');
    const next = await identity('update',{idToken:user.idToken,...changes});
    return save({...user,...next,uid:user.uid,email:next.email||user.email});
  }
  async function request(method,path,value,oneTime,filter) {
    const cfg = await settings();
    const user = oneTime || await session();
    const url = new URL('/'+path+'.json',cfg.databaseURL);
    if (user) url.searchParams.set('auth',user.idToken);
    if (filter) for (const [k,v] of Object.entries(filter)) url.searchParams.set(k,JSON.stringify(v));
    const res=await apiFetch(url, {method,cache:'no-store',referrerPolicy:'no-referrer',
      body:value===undefined ? undefined:JSON.stringify(value)});
    if (res.status===401 || res.status===403) fail(403,'Недостаточно прав. Проверьте вход в аккаунт.');
    if (!res.ok) fail(400,'Не удалось выполнить запрос к базе данных.');
    return res.json();
  }
  let previous=0;
  const db={
    get: path=>request('GET',path),
    put: (path,value,user)=>request('PUT',path,value,user),
    patch: changes=>request('PATCH','',changes),
    remove: path=>request('DELETE',path),
    where: (path,orderBy,equalTo)=>request('GET',path,undefined,null,{orderBy,equalTo}),
    next: ()=>String(previous=Math.max(previous+1,Date.now()*1000+crypto.getRandomValues(new Uint16Array(1))[0]%1000))
  };
  // Запись и событие передаём одним PATCH. Firebase сверяет автора, действие,
  // изменённое поле и серверное время. В журнал не копируем контакты и переписку.
  const logged = {
    services:['Услуга','price'], users:['Сотрудник','role'], clients:['Профиль клиента',''],
    orders:['Заказ','status'], leads:['Заявка','status'], messages:['Сообщение',''],
    faq_items:['Вопрос','published'], site_reviews:['Отзыв','published']
  };
  function trackedDb(auth) {
    async function write(changes, registered) {
      const actor = registered ? {...registered,role:'client'} : auth;
      const key = Object.keys(changes).find(k => Object.hasOwn(logged,k.split('/')[0]) && !k.endsWith('/is_read'));
      if (!actor || !key) return request('PATCH','',changes,registered);
      const [entity,record_id] = key.split('/');
      const path = entity + '/' + record_id;
      const whole = Object.hasOwn(changes,path);
      const inserting = registered || (whole && ['orders','leads','messages'].includes(entity));
      const old = inserting ? null : await db.get(path);
      const next = whole ? changes[path] : {...old};
      if (!whole) {
        for (const [k,v] of Object.entries(changes)) {
          if (k.startsWith(path + '/')) next[k.slice(path.length + 1)] = v;
        }
      }
      const [title,primary] = logged[entity];
      const action = !old ? 'create' : !next ? 'delete' : 'update';
      const field = action !== 'update' ? primary : [primary,'active','name',...Object.keys(next)]
        .find(col => col && old[col] !== next[col]);
      if (field === undefined) return request('PATCH','',changes,registered);
      const describe = row => {
        if (!row || !field || ['clients','messages'].includes(entity)) return '';
        if (field === 'active' && row.active == null) return '1';
        return String(row[field] ?? '').slice(0,150);
      };
      const record = next || old;
      const label = entity === 'services' ? record.name : entity === 'users' ? record.username
        : entity === 'faq_items' ? record.question : entity === 'orders' ? title+' №'+record_id : title;
      const id = db.next();
      const event = {
        id:Number(id), at:{'.sv':'timestamp'}, actor:actor.uid, role:actor.role, entity, record_id,
        action, field, before:describe(old), after:describe(next), label:String(label || title).slice(0,150)
      };
      return request('PATCH','',{...changes,['change_log/'+id]:event},registered);
    }
    return {...db, patch:changes=>write(changes), put:(key,value,user)=>write({[key]:value},user),
      remove:key=>write({[key]:null})};
  }
  async function orderRows(auth) {
    if (!auth) fail(401,'Войдите в аккаунт.');
    const read=table=>auth.role==='client'?db.where(table,'client_id',auth.uid):db.get(table);
    const [orders,items]=await Promise.all([read('orders'),read('order_items')]);
    const grouped = new Map();
    for(const item of rows(items)) {
      if (!grouped.has(item.order_id)) grouped.set(item.order_id,[]);
      grouped.get(item.order_id).push(item.service_name+' x'+item.quantity);
    }
    return rows(orders).sort((a,b)=>b.id-a.id).map(o=>({...o,client_name:o.customer_name,client_email:o.customer_email,
      items:(grouped.get(o.id)||[]).join(', ')}));
  }
  const tables = {
    orders:'id client_id customer_name customer_phone customer_email comment total_price status created_at',
    order_items:'id order_id service_id service_name quantity price',
    order_status_history:'id order_id status source created_at',
    clients:'id name email phone created_at',
    users:'id username role active created_at',
    services:'id name description features price icon target_audience result process created_at',
    messages:'id client_id manager_id sender message is_read created_at',
    leads:'id client_id name phone status created_at',
    faq_items:'id question answer sort_order published',site_reviews:'id author body sort_order published'
  };
  const counts=data=>Object.keys(tables).map(name=>({name,count:rows(data?.[name]).length}));
  const connection=async()=>({engine:'Firebase Realtime Database',project:(await settings()).projectId});
  async function browse({auth,method,query}) {
    if(!['manager','admin'].includes(auth?.role)) fail(403,'Войдите как сотрудник.');
    if(method!=='GET') fail(405,'Только просмотр.');
    const table=query.table||'orders';
    if (!Object.hasOwn(tables,table)) fail(404,'Неизвестная таблица.');
    const columns=tables[table].split(' ');
    const data=await db.get('');
    const names=counts(data);
    const find=(query.search||'').trim().toLowerCase();
    const list=rows(data?.[table]).map(r=>Object.fromEntries(columns.map(k=>[k,r[k]??(k==='active'?1:null)])))
      .filter(r=>!find||Object.values(r).some(v=>String(v??'').toLowerCase().includes(find)))
      .sort((a,b)=>String(b.id).localeCompare(String(a.id),'ru',{numeric:true}));
    const page=Math.min(Math.max(1,Math.ceil(list.length/25)),Math.max(1,parseInt(query.page,10)||1));
    return {...await connection(),role:data.users[auth.uid].role,tables:names,table,columns,rows:list.slice((page-1)*25,page*25),total:list.length,page,per_page:25};
  }
  async function administration({auth,method,path,data,db}) {
    const deny = () => fail(403,'Войдите как администратор.');
    if (auth?.role !== 'admin' || !auth.uid) deny();
    const snapshot = path === 'admin/snapshot.php';
    if (method !== (snapshot ? 'GET' : 'POST')) fail(405,'Метод не поддерживается.');
    const all = snapshot ? await db.get('') : null;
    const users = snapshot ? all?.users : await db.get('users');
    const self = users?.[auth.uid];
    if (self?.role !== 'admin' || self.active === 0) deny();
    if (snapshot) {
      const staff = rows(users).map(({id,username,email,role,active=1}) => ({id,username,email,role,active}));
      const events = rows(all.change_log).sort((a,b)=>b.at-a.at || b.id-a.id).slice(0,100);
      return {...await connection(),self_id:auth.uid,tables:counts(all),events,staff,
        services:rows(all.services).sort((a,b)=>b.id-a.id)};
    }
    if (path === 'admin/set-active.php') {
      const {id,active} = data;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || users[id]?.role !== 'manager'
          || ![0,1].includes(active)) fail(400,'Выберите менеджера и действие.');
      if ((users[id].active ?? 1) !== active) await db.patch({['users/'+id+'/active']:active});
      return {success:true};
    }
    if (path !== 'admin/create-manager.php') fail(404,'Раздел не найден.');
    const username = String(data.username || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const {password} = data;
    if (!username || username.length > 100 || /[<>]/.test(username)) fail(400,'Проверьте имя сотрудника.');
    if (rows(users).some(u=>u.username.toLowerCase()===username.toLowerCase())) fail(409,'Это имя уже занято.');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'Проверьте электронную почту.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 1024) fail(400,'Пароль должен содержать минимум 8 символов.');
    // Временный токен нового сотрудника не заменяет сеанс администратора.
    const user = await signup(email,password);
    await db.put('users/'+user.uid,{id:user.uid,username,email:user.email,role:'manager',active:1,created_at:now()});
    return {success:true};
  }
  const response = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  window.fetch = async (input, options={}) => {
    const url=new URL(input instanceof Request ? input.url : input, location.href);
    if(url.origin!==location.origin || !url.pathname.startsWith('/api/')) return apiFetch(input,options);
    try {
      const path=url.pathname.slice(5);
      const auth=await session();
      const ctx={path,method:(options.method||'GET').toUpperCase(),query:Object.fromEntries(url.searchParams),
        data:options.body?JSON.parse(options.body):{},auth,db:trackedDb(auth),fail,rows,orderRows:()=>orderRows(auth),signin,signup,logout,updateAuth,now};
      if (path.startsWith('admin/')) return response(await administration(ctx));
      if (path==='manager/database.php') return response(await browse(ctx));
      let result=await window.accountRoutes(ctx);
      if(result===undefined) result=await window.managementRoutes(ctx);
      if(result===undefined) fail(404,'Раздел не найден.');
      return response(result);
    } catch (e) {
      return response({success:false,error:e.status?e.message:'Проверьте подключение к интернету и повторите.'},e.status||503);
    }
  };
})();
