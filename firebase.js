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
    const user = await identity('signInWithPassword',{email,password});
    const manager = await request('GET','users/'+user.uid,undefined,user);
    const role = manager?.role === 'manager' ? 'manager':'client';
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
  async function orderRows(auth) {
    if (!auth) fail(401,'Войдите в аккаунт.');
    const read=table=>auth.role==='manager'?db.get(table):db.where(table,'client_id',auth.uid);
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
    users:'id username role created_at',
    services:'id name description features price icon target_audience result process created_at',
    messages:'id client_id manager_id sender message is_read created_at',
    leads:'id client_id name phone status created_at',
    faq_items:'id question answer sort_order published',site_reviews:'id author body sort_order published'
  };
  async function browse({auth,method,query}) {
    if(auth?.role!=='manager') fail(403,'Войдите как менеджер.');
    if(method!=='GET') fail(405,'Только просмотр.');
    const table=query.table||'orders';
    if (!Object.hasOwn(tables,table)) fail(404,'Неизвестная таблица.');
    const columns=tables[table].split(' ');
    const data=await db.get('');
    const names=Object.keys(tables).map(name=>({name,count:rows(data?.[name]).length}));
    const find=(query.search||'').trim().toLowerCase();
    const list=rows(data?.[table]).map(r=>Object.fromEntries(columns.map(k=>[k,r[k]??null])))
      .filter(r=>!find||Object.values(r).some(v=>String(v??'').toLowerCase().includes(find)))
      .sort((a,b)=>String(b.id).localeCompare(String(a.id),'ru',{numeric:true}));
    const page=Math.min(Math.max(1,Math.ceil(list.length/25)),Math.max(1,parseInt(query.page,10)||1));
    return {tables:names,table,columns,rows:list.slice((page-1)*25,page*25),total:list.length,page,per_page:25};
  }
  const response = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  window.fetch = async (input, options={}) => {
    const url=new URL(input instanceof Request ? input.url : input, location.href);
    if(url.origin!==location.origin || !url.pathname.startsWith('/api/')) return apiFetch(input,options);
    try {
      const path=url.pathname.slice(5);
      const auth=await session();
      const ctx={path,method:(options.method||'GET').toUpperCase(),query:Object.fromEntries(url.searchParams),
        data:options.body?JSON.parse(options.body):{},auth,db,fail,rows,orderRows:()=>orderRows(auth),signin,signup,logout,updateAuth,now};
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
