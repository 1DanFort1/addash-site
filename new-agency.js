(function () {
  'use strict';

  const { api, escape: esc, money, icon } = Site;
  const priceList = document.querySelector('#price-list');
  const catalog = document.querySelector('#catalog');
  const detail = document.querySelector('#service');
  const number = index => String(index + 1).padStart(2, '0');

  function price(service) {
    return `<span class="agency-price">${money(service.price)} <span>/ мес.</span></span>`;
  }

  function features(service) {
    const rows = (service.features || '').split(';').map(str => str.trim()).filter(Boolean);
    return rows.length
      ? `<ul class="agency-features">${rows.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`
      : '';
  }

  function priceRow(service, index) {
    return `<a class="price-row" href="new-service.html?id=${Number(service.id)}">
      <span class="agency-number" aria-hidden="true">${number(index)}</span>
      <span class="price-name">${esc(service.name)}</span>
      ${price(service)}
      ${icon('diagonal', 28)}
    </a>`;
  }

  function catalogRow(service, index) {
    const href = `new-service.html?id=${Number(service.id)}`;
    return `<article class="catalog-row">
      <span class="agency-number" aria-hidden="true">${number(index)}</span>
      <div>
        <h2 class="subtitle"><a href="${href}">${esc(service.name)}</a></h2>
        <p>${esc(service.description)}</p>
        <a class="agency-link" href="${href}">Подробнее ${icon('diagonal', 16)}</a>
      </div>
      <div>${features(service)}</div>
      <div class="agency-buy">
        ${price(service)}
        <button class="btn" type="button" data-buy="${index}"></button>
      </div>
    </article>`;
  }

  function servicePage(service) {
    document.title = `${service.name} — AdDash`;
    const list = features(service);
    const sections = [
      ['Что входит в услугу', list],
      ['Кому подходит', service.target_audience && `<p>${esc(service.target_audience)}</p>`],
      ['Как работаем', service.process && `<p>${esc(service.process)}</p>`],
      ['Результат', service.result && `<p>${esc(service.result)}</p>`]
    ];
    return `<article class="service-body">
      <div>
        <h1 class="title">${esc(service.name)}</h1>
        <p class="service-lead">${esc(service.description)}</p>
      </div>
      <div class="agency-buy">
        ${price(service)}
        <button class="btn" type="button" data-buy="0"></button>
      </div>
      <div class="service-info">
        ${sections.filter(([, content]) => content).map(([title, content]) => `
          <section><h2>${title}</h2>${content}</section>`).join('')}
      </div>
    </article>`;
  }

  function bindCart(services) {
    const buttons = document.querySelectorAll('[data-buy]');
    function sync() {
      const cart = Cart.getCart();
      buttons.forEach(button => {
        const service = services[button.dataset.buy];
        const exists = cart.some(row => Number(row.id) === Number(service.id));
        button.dataset.inCart = String(exists);
        button.innerHTML = exists ? 'В корзине ' + icon('right', 18) : 'В корзину ' + icon('plus', 18);
        button.classList.toggle('btn-outline', exists);
      });
    }
    buttons.forEach(button => {
      button.addEventListener('click', () => {
        if (button.dataset.inCart === 'true') {
          location.href = 'new-cart.html';
          return;
        }
        const { id, name, price, icon } = services[button.dataset.buy];
        Cart.addToCart({ id: Number(id), name, price: Number(price), icon });
        sync();
      });
    });
    sync();
    window.addEventListener('storage', sync);
  }

  async function loadServices() {
    const container = priceList || catalog || detail;
    try {
      if (detail) {
        const id = Number(new URLSearchParams(location.search).get('id'));
        if (!Number.isSafeInteger(id) || id < 1) {
          detail.textContent = 'Услуга не указана. Выберите её в каталоге.';
          return;
        }
        const item = await api(`/api/services/get-one.php?id=${id}`);
        detail.innerHTML = servicePage(item);
        bindCart([item]);
        return;
      }
      const services = await api('/api/services/get.php');
      if (!services.length) {
        container.textContent = 'В каталоге пока нет услуг.';
        return;
      }
      if (priceList) {
        priceList.innerHTML = services.slice(0, 4).map(priceRow).join('');
      } else {
        catalog.innerHTML = services.map(catalogRow).join('');
        bindCart(services);
      }
    } catch (error) {
      container.innerHTML = `<div class="agency-retry">
        <p class="muted">${esc(error.message)}</p>
        <button type="button" class="link">Попробовать снова</button>
      </div>`;
      container.querySelector('button').onclick = () => {
        container.textContent = 'Загрузка…';
        loadServices();
      };
    }
  }

  function showReviews(reviews) {
    const prev = document.querySelector('#review-prev');
    const next = document.querySelector('#review-next');
    const body = document.querySelector('#review-body');
    const author = document.querySelector('#review-author');
    const count = document.querySelector('#review-number');
    let index = 0;
    function show(i) {
      index = (i + reviews.length) % reviews.length;
      const item = reviews[index];
      body.textContent = '«' + item.body.replace(/^«|»$/g, '') + '»';
      author.textContent = item.author;
      count.textContent = `${number(index)} / ${number(reviews.length - 1)}`;
    }
    show(0);
    prev.innerHTML = icon('left');
    next.innerHTML = icon('right');
    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));
    document.querySelector('.review-nav').hidden = reviews.length < 2;
    document.querySelector('#reviews').hidden = false;
  }

  function showFAQ(faq) {
    document.querySelector('#faq-list').innerHTML = faq.map(({ question, answer }) => `
      <details>
        <summary>${esc(question)} ${icon('plus', 26)}</summary>
        <p>${esc(answer)}</p>
      </details>`).join('');
    document.querySelector('#faq').hidden = false;
  }

  async function loadContent() {
    const { reviews, faq } = await api('/api/content/home.php').catch(() => ({
      reviews: [
        { author: 'Алексей', body: 'Отличное агентство! Заявки пошли с первого дня.' },
        { author: 'Марина', body: 'SEO вывело сайт в ТОП, очень довольны.' },
        { author: 'Дмитрий', body: 'Соцсети ожили, подписчики растут.' }
      ],
      faq: [
        { question: 'Сколько стоит запуск рекламы?', answer: 'Цены указаны на карточках услуг.' },
        { question: 'Через сколько будет результат?', answer: 'Первые заявки — через 1–2 недели.' },
        { question: 'Вы работаете с малым бизнесом?', answer: 'Да, это наша основная аудитория.' }
      ]
    }));
    if (reviews.length) showReviews(reviews);
    else document.querySelector('.site-nav [href$="#reviews"]').hidden = true;
    if (faq.length) showFAQ(faq);
    else document.querySelector('.site-nav [href$="#faq"]').hidden = true;
  }

  if (priceList) {
    Promise.all([loadServices(), loadContent()]).then(() => {
      if (['#faq', '#reviews', '#why-us'].includes(location.hash)) {
        document.querySelector(location.hash).scrollIntoView({ behavior: 'instant' });
      }
    });
  } else {
    loadServices();
  }
})();
