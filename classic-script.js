/**
 * script.js — Маркетинговое агентство ПРОдвижение
 * ─────────────────────────────────────────────────
 * Модули приложения (IIFE-паттерн):
 *  1. Theme        — тёмная/светлая тема
 *  2. Burger       — мобильное меню
 *  3. SmoothScroll — плавная прокрутка
 *  4. ActiveNav    — подсветка активного пункта
 *  5. Reveal       — анимация появления блоков
 *  6. Counters     — анимированные счётчики
 *  7. FAQ          — аккордеон вопросов
 *  8. QuickModal   — быстрое модальное окно
 *  9. PhoneMask    — маска номера телефона
 * 10. FormValidate — валидация форм
 * 11. Calculator   — калькулятор прибыли
 * 12. Toast        — уведомление
 */

'use strict';

/* ================================================================
   ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
================================================================ */

/**
 * Форматирует число с разделителями тысяч (ru-RU).
 * Пример: 150000 → "150 000"
 */
function formatMoney(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

/**
 * Возвращает высоту фиксированной шапки.
 */
function getHeaderHeight() {
  const hdr = document.querySelector('.header');
  return hdr ? hdr.offsetHeight : 72;
}

/**
 * Плавно прокручивает к CSS-селектору с учётом шапки.
 */
function scrollToEl(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - getHeaderHeight() - 12;
  window.scrollTo({ top, behavior: 'smooth' });
}


/* ================================================================
   1. ТЕМА — СВЕТЛАЯ / ТЁМНАЯ
================================================================ */
(function Theme() {
  const KEY    = 'prodv-theme';
  const html   = document.documentElement;
  const btn    = document.getElementById('themeToggle');

  // При загрузке восстанавливаем сохранённую тему
  const saved = localStorage.getItem(KEY);
  if (saved) html.setAttribute('data-theme', saved);

  if (!btn) return;

  btn.addEventListener('click', () => {
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    localStorage.setItem(KEY, next);
  });
})();


/* ================================================================
   2. МОБИЛЬНОЕ МЕНЮ (БУРГЕР)
================================================================ */
(function Burger() {
  const burger = document.getElementById('burger');
  const nav    = document.getElementById('nav');
  if (!burger || !nav) return;

  const lines = burger.querySelectorAll('span');

  function openMenu() {
    nav.classList.add('is-open');
    burger.setAttribute('aria-expanded', 'true');
    lines[0].style.cssText = 'transform: translateY(8.75px) rotate(45deg)';
    lines[1].style.cssText = 'opacity: 0; transform: scaleX(0)';
    lines[2].style.cssText = 'transform: translateY(-8.75px) rotate(-45deg)';
  }

  function closeMenu() {
    nav.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
    lines.forEach(l => l.removeAttribute('style'));
  }

  burger.addEventListener('click', () =>
    nav.classList.contains('is-open') ? closeMenu() : openMenu()
  );

  // Закрыть при клике на ссылку
  nav.querySelectorAll('.nav__link').forEach(link => {
    link.addEventListener('click', closeMenu);
  });

  // Закрыть при клике вне меню
  document.addEventListener('click', e => {
    if (!nav.contains(e.target) && !burger.contains(e.target)) closeMenu();
  });

  // Закрыть по Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMenu();
  });
})();


/* ================================================================
   3. ПЛАВНАЯ ПРОКРУТКА ПО ЯКОРЯМ
================================================================ */
(function SmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', e => {
      const href = link.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      scrollToEl(href);
    });
  });
})();


/* ================================================================
   4. ПОДСВЕТКА АКТИВНОГО ПУНКТА НАВИГАЦИИ
================================================================ */
(function ActiveNav() {
  const links    = document.querySelectorAll('.nav__link[href^="#"]');
  const sections = [];

  links.forEach(link => {
    const id = link.getAttribute('href').slice(1);
    const el = document.getElementById(id);
    if (el) sections.push({ link, el });
  });

  if (!sections.length) return;

  function update() {
    const offset = getHeaderHeight() + 40;
    let currentId = null;

    sections.forEach(({ el }) => {
      if (el.getBoundingClientRect().top <= offset) {
        currentId = el.id;
      }
    });

    sections.forEach(({ link, el }) => {
      link.classList.toggle('is-active', el.id === currentId);
    });
  }

  window.addEventListener('scroll', update, { passive: true });
  update();
})();


/* ================================================================
   5. REVEAL-АНИМАЦИЯ (IntersectionObserver)
================================================================ */
(function Reveal() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;

  if (!('IntersectionObserver' in window)) {
    items.forEach(el => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

  items.forEach(el => observer.observe(el));
})();


/* ================================================================
   6. АНИМИРОВАННЫЕ СЧЁТЧИКИ
================================================================ */
(function Counters() {
  const cards = document.querySelectorAll('.num-card__val[data-target]');
  if (!cards.length) return;

  let triggered = false;

  /**
   * Анимирует счётчик от 0 до target за duration мс.
   * @param {HTMLElement} el
   * @param {number} target
   * @param {string} prefix  — символ перед числом (например "×")
   * @param {string} suffix  — символ после числа (например "+")
   * @param {number} duration
   */
  function animateCounter(el, target, prefix, suffix, duration) {
    const startTime = performance.now();

    function step(now) {
      const elapsed  = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Cubic ease-out
      const eased    = 1 - Math.pow(1 - progress, 3);
      const current  = Math.floor(eased * target);

      el.textContent = (prefix || '') + current.toLocaleString('ru-RU') + (suffix || '');

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = (prefix || '') + target.toLocaleString('ru-RU') + (suffix || '');
      }
    }

    requestAnimationFrame(step);
  }

  function startAll() {
    if (triggered) return;
    triggered = true;
    cards.forEach(el => {
      const target = parseInt(el.dataset.target, 10);
      const prefix = el.dataset.prefix || '';
      const suffix = el.dataset.suffix || '';
      animateCounter(el, target, prefix, suffix, 2000);
    });
  }

  if (!('IntersectionObserver' in window)) {
    startAll();
    return;
  }

  // Наблюдаем за секцией со счётчиками
  const section = document.getElementById('numbers');
  if (!section) { startAll(); return; }

  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      startAll();
      observer.disconnect();
    }
  }, { threshold: 0.25 });

  observer.observe(section);
})();


/* ================================================================
   7. FAQ — АККОРДЕОН
================================================================ */
(function FAQ() {
  const list = document.querySelector('.faq-list');
  const grid = document.querySelector('.reviews-grid');
  if (!list || !grid) return;

  list.addEventListener('click', event => {
    const button = event.target.closest('.faq-item__q');
    if (!button) return;
    const selected = button.closest('.faq-item');
    const open = !selected.classList.contains('is-open');
    list.querySelectorAll('.faq-item').forEach(item => {
      const active = item === selected && open;
      item.classList.toggle('is-open', active);
      item.querySelector('button').setAttribute('aria-expanded', String(active));
      const answer = item.querySelector('.faq-item__a');
      answer.style.maxHeight = active ? answer.scrollHeight + 'px' : '0px';
    });
  });

  // Сохраняем исходную разметку и её содержимое как резерв при недоступности БД.
  fetch('/api/content/home.php')
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!Array.isArray(data?.faq) || !Array.isArray(data?.reviews)) return;
      const questions = data.faq.map(row => {
        const item = list.firstElementChild.cloneNode(true);
        const button = item.querySelector('button');
        button.firstChild.textContent = row.question;
        button.setAttribute('aria-expanded', 'false');
        item.classList.remove('is-open');
        item.querySelector('.faq-item__a').style.maxHeight = '0px';
        item.querySelector('p').textContent = row.answer;
        return item;
      });
      const reviews = data.reviews.map(row => {
        const item = grid.firstElementChild.cloneNode(true);
        item.querySelector('p').textContent = '«' + row.body + '»';
        item.querySelector('strong').textContent = row.author;
        return item;
      });
      list.replaceChildren(...questions);
      grid.replaceChildren(...reviews);
      list.closest('section').hidden = !questions.length;
      grid.closest('section').hidden = !reviews.length;
    })
    .catch(() => { /* Оставляем блоки из index.html. */ });
})();


/* ================================================================
   8. БЫСТРОЕ МОДАЛЬНОЕ ОКНО
================================================================ */
(function QuickModal() {
  const overlay  = document.getElementById('quickModalOv');
  const closeBtn = document.getElementById('quickModalClose');
  if (!overlay) return;

  let lastFocused = null;

  function open() {
    lastFocused = document.activeElement;
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    // Фокус на первое поле
    const firstInput = overlay.querySelector('input');
    if (firstInput) setTimeout(() => firstInput.focus(), 60);
  }

  function close() {
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
    // Сбрасываем форму
    const form = overlay.querySelector('form');
    if (form) {
      form.reset();
      clearFormErrors(form);
    }
    if (lastFocused) lastFocused.focus();
  }

  // Кнопки «Заказать» (service-cards) и «Оставить заявку» (hero через data-modal-open)
  document.querySelectorAll('[data-modal-open]').forEach(btn => {
    btn.addEventListener('click', open);
  });

  closeBtn.addEventListener('click', close);

  // Клик на оверлей вне модалки
  overlay.addEventListener('click', e => {
    if (e.target === overlay) close();
  });

  // Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && overlay.classList.contains('is-open')) close();
  });

  // Экспортируем для использования из FormsModule
  window.QuickModal = { open, close };
})();


/* ================================================================
   9. МАСКА ТЕЛЕФОНА
================================================================ */
(function PhoneMask() {
  /**
   * Применяет маску +7 (000) 000-00-00 к полю ввода.
   * @param {HTMLInputElement} input
   */
  function applyMask(input) {
    let digits = input.value.replace(/\D/g, '');

    // Убираем ведущие 7 или 8
    if (digits.length > 0 && (digits[0] === '7' || digits[0] === '8')) {
      digits = digits.slice(1);
    }

    let masked = '+7';

    if (digits.length > 0) {
      masked += ' (' + digits.substring(0, 3);
    }
    if (digits.length >= 3) {
      masked += ') ' + digits.substring(3, 6);
    }
    if (digits.length >= 6) {
      masked += '-' + digits.substring(6, 8);
    }
    if (digits.length >= 8) {
      masked += '-' + digits.substring(8, 10);
    }

    input.value = masked;
  }

  document.querySelectorAll('input.phone-mask').forEach(input => {
    input.addEventListener('input', () => applyMask(input));

    // При фокусе, если поле пустое — ставим "+7"
    input.addEventListener('focus', () => {
      if (!input.value) input.value = '+7 ';
    });

    // Backspace: убираем маску-символы корректно
    input.addEventListener('keydown', e => {
      if (e.key === 'Backspace') {
        const pos = input.selectionStart;
        // Не даём удалять "+7 ("
        if (pos <= 4) e.preventDefault();
      }
    });
  });
})();


/* ================================================================
   10. ВАЛИДАЦИЯ ФОРМ
================================================================ */

/**
 * Устанавливает ошибку у поля.
 */
function setFieldError(input, errorEl, msg) {
  if (errorEl) errorEl.textContent = msg;
  input.classList.add('is-err');
}

/**
 * Убирает ошибку у поля.
 */
function clearFieldError(input, errorEl) {
  if (errorEl) errorEl.textContent = '';
  input.classList.remove('is-err');
}

/**
 * Очищает все ошибки в форме.
 */
function clearFormErrors(form) {
  form.querySelectorAll('.is-err').forEach(el => el.classList.remove('is-err'));
  form.querySelectorAll('.fgroup__err').forEach(el => { el.textContent = ''; });
}

/**
 * Валидирует имя.
 * @returns {boolean}
 */
function validateName(input, errorEl) {
  const val = input.value.trim();
  if (!val) {
    setFieldError(input, errorEl, 'Введите ваше имя.');
    return false;
  }
  if (val.length < 2) {
    setFieldError(input, errorEl, 'Имя должно быть не короче 2 символов.');
    return false;
  }
  clearFieldError(input, errorEl);
  return true;
}

/**
 * Валидирует телефон (проверяем кол-во цифр).
 * @returns {boolean}
 */
function validatePhone(input, errorEl) {
  const digits = input.value.replace(/\D/g, '');
  if (!input.value.trim() || digits.length < 2) {
    setFieldError(input, errorEl, 'Введите номер телефона.');
    return false;
  }
  if (digits.length < 11) {
    setFieldError(input, errorEl, 'Введите полный номер: +7 (___) ___-__-__');
    return false;
  }
  clearFieldError(input, errorEl);
  return true;
}

/**
 * Подключает форму к системе валидации и обработки отправки.
 * @param {HTMLFormElement} form
 * @param {HTMLButtonElement} submitBtn
 * @param {Function} onSuccess — вызывается после успешной "отправки"
 */
function initForm(form, submitBtn, onSuccess) {
  if (!form || !submitBtn) return;

  const nameInput  = form.querySelector('input[type="text"]');
  const phoneInput = form.querySelector('input[type="tel"]');
  const nameErr    = form.querySelector('.fgroup__err:first-of-type') ||
                     form.querySelector(`#${nameInput && nameInput.id}Err`) ||
                     form.querySelectorAll('.fgroup__err')[0];
  const phoneErr   = form.querySelectorAll('.fgroup__err')[1];

  // Поиск ошибочных элементов по ID
  const nameErrEl  = nameInput  ? document.getElementById(nameInput.id  + 'Err')  || nameErr  : null;
  const phoneErrEl = phoneInput ? document.getElementById(phoneInput.id + 'Err')  || phoneErr : null;

  // Валидация на лету
  if (nameInput)  nameInput.addEventListener('input',  () => validateName(nameInput, nameErrEl));
  if (phoneInput) phoneInput.addEventListener('input', () => validatePhone(phoneInput, phoneErrEl));

  form.addEventListener('submit', e => {
    e.preventDefault();

    let ok = true;
    if (nameInput  && !validateName(nameInput,   nameErrEl))  ok = false;
    if (phoneInput && !validatePhone(phoneInput, phoneErrEl)) ok = false;
    if (!ok) return;

    // Имитация отправки
    const origText      = submitBtn.textContent;
    submitBtn.disabled  = true;
    submitBtn.textContent = '⏳ Отправляем...';
  });
}

// Главная форма
(function MainForm() {
  const form      = document.getElementById('mainForm');
  const submitBtn = document.getElementById('mainSubmitBtn');
  initForm(form, submitBtn, () => Toast.show());
})();

// Форма в модальном окне
(function QuickForm() {
  const form      = document.getElementById('quickForm');
  const submitBtn = document.getElementById('quickSubmitBtn');
  initForm(form, submitBtn, () => {
    window.QuickModal && window.QuickModal.close();
    Toast.show();
  });
})();


/* ================================================================
   11. КАЛЬКУЛЯТОР ПРИБЫЛИ
================================================================ */
(function Calculator() {
  const ROAS      = 3;

  const input     = document.getElementById('budgetInput');
  const btn       = document.getElementById('calcBtn');
  const btnLabel  = document.getElementById('calcBtnLabel');
  const errEl     = document.getElementById('calcError');
  const resultBox = document.getElementById('calcResult');
  const bigVal    = document.getElementById('calcBig');
  const budgetEl  = document.getElementById('calcBudgetVal');
  const profitEl  = document.getElementById('calcProfitVal');

  if (!input || !btn) return;

  function showError(msg) {
    errEl.textContent = msg;
    input.classList.add('is-err');
    input.focus();
  }

  function clearError() {
    errEl.textContent = '';
    input.classList.remove('is-err');
  }

  function hideResult() {
    resultBox.classList.remove('is-visible');
    resultBox.style.display = 'none';
  }

  function showResult(budget) {
    const revenue = budget * ROAS;
    const profit  = revenue - budget;

    bigVal.textContent    = formatMoney(revenue) + ' ₽';
    budgetEl.textContent  = formatMoney(budget)  + ' ₽';
    profitEl.textContent  = formatMoney(profit)  + ' ₽';

    resultBox.style.display = 'block';
    // Двойной rAF для запуска CSS-анимации
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resultBox.classList.add('is-visible');
        resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }

  function calculate() {
    const raw    = input.value.trim();
    const budget = parseFloat(raw);

    if (raw === '') {
      showError('Пожалуйста, введите сумму бюджета.');
      hideResult();
      return;
    }
    if (isNaN(budget)) {
      showError('Введите числовое значение, например 50 000.');
      hideResult();
      return;
    }
    if (budget <= 0) {
      showError('Бюджет должен быть больше нуля.');
      hideResult();
      return;
    }
    if (budget < 1000) {
      showError('Минимальный бюджет для расчёта — 1 000 ₽.');
      hideResult();
      return;
    }

    clearError();
    btnLabel.textContent = 'Считаем...';
    btn.disabled = true;

    setTimeout(() => {
      showResult(budget);
      btnLabel.textContent = 'Пересчитать';
      btn.disabled = false;
    }, 700);
  }

  btn.addEventListener('click', calculate);

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') calculate();
  });

  input.addEventListener('input', () => {
    clearError();
    hideResult();
    if (btnLabel) btnLabel.textContent = 'Рассчитать прибыль';
    btn.disabled = false;
  });
})();


/* ================================================================
   12. TOAST-УВЕДОМЛЕНИЕ
================================================================ */
const Toast = (() => {
  const el       = document.getElementById('toast');
  const closeBtn = document.getElementById('toastClose');
  let   timer    = null;

  if (closeBtn) closeBtn.addEventListener('click', hide);

  function show() {
    if (!el) return;
    clearTimeout(timer);
    el.classList.add('is-visible');
    timer = setTimeout(hide, 5000);
  }

  function hide() {
    if (!el) return;
    el.classList.remove('is-visible');
  }

  return { show, hide };
})();


/* ================================================================
   ИНИЦИАЛИЗАЦИЯ ЗАВЕРШЕНА
================================================================ */
// Все модули инициализируются через IIFE при загрузке скрипта.
// Убедимся, что reveal-анимации сработали для элементов, уже
// видимых при первой загрузке:
document.addEventListener('DOMContentLoaded', () => {
  // Принудительно тригерим scroll-событие для активации Observer
  window.dispatchEvent(new Event('scroll'));
});


/* ================================================================
   17. ДАШБОРД КЛИЕНТОВ (KPI по выпадающему списку)
================================================================ */
(function Dashboard() {
  const select     = document.getElementById('clientSelect');
  const dashROAS   = document.getElementById('dashROAS');
  const dashRev    = document.getElementById('dashRevenue');
  const dashLeads  = document.getElementById('dashLeads');
  const dashCPL    = document.getElementById('dashCPL');
  if (!select) return;

  const clients = [
    { roas: '3.8×', revenue: '190 000 ₽', leads: 42,  cpl: '1 190 ₽' },
    { roas: '4.2×', revenue: '252 000 ₽', leads: 58,  cpl: '993 ₽'   },
    { roas: '2.9×', revenue: '145 000 ₽', leads: 35,  cpl: '1 430 ₽' },
    { roas: '5.1×', revenue: '408 000 ₽', leads: 87,  cpl: '920 ₽'   },
    { roas: '3.3×', revenue: '198 000 ₽', leads: 51,  cpl: '1 150 ₽' },
  ];

  function animateVal(el, newText) {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => {
      el.textContent = newText;
      el.style.transition = 'opacity .3s ease, transform .3s ease';
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    }, 150);
  }

  function update() {
    const idx = parseInt(select.value) || 0;
    const c   = clients[idx] || clients[0];
    animateVal(dashROAS,  c.roas);
    animateVal(dashRev,   c.revenue);
    animateVal(dashLeads, c.leads);
    animateVal(dashCPL,   c.cpl);
  }

  select.addEventListener('change', update);
  update();
})();


/* ================================================================
   18. ИСТОРИЯ КАЛЬКУЛЯТОРА
================================================================ */
(function CalcHistory() {
  const KEY        = 'addash-calc-history';
  const historyEl  = document.getElementById('calcHistory');
  const listEl     = document.getElementById('calcHistoryList');
  const clearBtn   = document.getElementById('calcHistoryClear');
  const downloadBtn= document.getElementById('calcDownloadBtn');
  const calcResult = document.getElementById('calcResult');
  if (!historyEl) return;

  function load() { return JSON.parse(localStorage.getItem(KEY) || '[]'); }
  function save(data) { localStorage.setItem(KEY, JSON.stringify(data)); }

  function render() {
    const data = load();
    if (!data.length) {
      historyEl.classList.remove('is-visible');
      return;
    }
    historyEl.classList.add('is-visible');
    listEl.innerHTML = data.map(item => `
      <li class="calc-history__item">
        <span class="calc-history__item-budget">Бюджет: ${item.budget}</span>
        <span class="calc-history__item-result">→ ${item.revenue}</span>
        <span class="calc-history__item-date">${item.date}</span>
      </li>
    `).join('');
  }

  // Добавляем запись в историю при расчёте
  window.addCalcHistory = function(budget, revenue) {
    const data = load();
    data.unshift({
      budget,
      revenue,
      date: new Date().toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
      }),
    });
    if (data.length > 5) data.pop();
    save(data);
    render();
  };

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      save([]);
      render();
    });
  }

  // Кнопка «Скачать отчёт»
  if (downloadBtn) {
    downloadBtn.insertAdjacentHTML('afterend', '<a href="classic-cabinet.html#chat">Чат с поддержкой</a>');
    downloadBtn.addEventListener('click', () => {
      const big = document.getElementById('calcBig');
      const bv  = document.getElementById('calcBudgetVal');
      const pv  = document.getElementById('calcProfitVal');
      const revenue = big  ? big.textContent  : '—';
      const budget  = bv   ? bv.textContent   : '—';
      const profit  = pv   ? pv.textContent   : '—';
      alert(
        `📊 ОТЧЁТ AdDash by 1kside\n` +
        `─────────────────────────────\n` +
        `Бюджет на рекламу:   ${budget}\n` +
        `Прогноз выручки:     ${revenue}\n` +
        `Чистая прибыль:      ${profit}\n` +
        `ROAS:                3×\n` +
        `─────────────────────────────\n` +
        `Дата: ${new Date().toLocaleString('ru-RU')}\n\n`
      );
    });
  }

  render();
})();


/* ================================================================
   ПАТЧ КАЛЬКУЛЯТОРА — добавляем сохранение в историю
================================================================ */
(function PatchCalculator() {
  const btn = document.getElementById('calcBtn');
  if (!btn) return;

  // Перехватываем после задержки расчёта
  const origClick = btn.onclick;
  btn.addEventListener('click', function() {
    setTimeout(() => {
      const big = document.getElementById('calcBig');
      const bv  = document.getElementById('calcBudgetVal');
      if (big && bv && big.textContent !== '—' && bv.textContent !== '—') {
        if (typeof window.addCalcHistory === 'function') {
          window.addCalcHistory(bv.textContent, big.textContent);
        }
      }
    }, 900); // ждём окончания анимации
  });
})();


/* ================================================================
   НОВЫЙ РЕЖИМ МЕНЕДЖЕРА — через PHP-авторизацию
================================================================ */
(function ManagerMode() {
    // Элементы, которые видны только авторизованному менеджеру
    const navLeads        = document.getElementById('navLeads');
    const navManagerPanel = document.getElementById('navManagerPanel');
    const notifWrap       = document.getElementById('notifWrap');
    const dashboard       = document.getElementById('dashboard');
    const leads           = document.getElementById('leads');
    const contactNavLink  = document.querySelector('.nav__link[href="#contact"]');
    const contactSection  = document.getElementById('contact');
    const managerBtn      = document.getElementById('managerBtn');

    // Функция проверки авторизации на сервере
    async function checkAuthAndUpdateUI() {
        try {
            const response = await fetch('/api/auth/check.php');
            const data = await response.json();

            if (data.authenticated) {
                // Менеджер авторизован — показываем менеджерские элементы
                if (navLeads)        navLeads.style.display        = '';
                if (navManagerPanel) navManagerPanel.style.display = '';
                if (notifWrap)       notifWrap.style.display       = '';
                if (dashboard)       dashboard.style.display       = '';
                if (leads)           leads.style.display           = '';
                if (contactNavLink)  contactNavLink.style.display  = 'none';
                if (contactSection)  contactSection.style.display  = 'none';
                if (managerBtn) {
                    managerBtn.textContent = '🚪 Выйти';
                    managerBtn.classList.add('is-active');
                }
            } else {
                // Обычный пользователь — скрываем менеджерские элементы
                if (navLeads)        navLeads.style.display        = 'none';
                if (navManagerPanel) navManagerPanel.style.display = 'none';
                if (notifWrap)       notifWrap.style.display       = 'none';
                if (dashboard)       dashboard.style.display       = 'none';
                if (leads)           leads.style.display           = 'none';
                if (contactNavLink)  contactNavLink.style.display  = '';
                if (contactSection)  contactSection.style.display  = '';
                if (managerBtn) {
                    managerBtn.textContent = 'Войти';
                    managerBtn.classList.remove('is-active');
                }
            }
        } catch (err) {
            console.error('Ошибка проверки авторизации:', err);
        }
    }

    // Обработчик кнопки
    if (managerBtn) {
        managerBtn.addEventListener('click', async () => {
            // Проверяем текущий статус
            const response = await fetch('/api/auth/check.php');
            const data = await response.json();

            if (data.authenticated) {
                // Если авторизован — выходим
                if (confirm('Выйти из аккаунта менеджера?')) {
                    await fetch('/api/auth/logout.php', { method: 'POST' });
                    checkAuthAndUpdateUI();
                    window.location.reload();
                }
            } else {
                // Если не авторизован — идём на страницу входа
                window.location.href = 'classic-login.html';
            }
        });
    }

    // Проверяем авторизацию при загрузке страницы
    checkAuthAndUpdateUI();
})();
// Проверка авторизации клиента на главной странице с плавным появлением
async function checkClientAuth() {
    try {
        const response = await fetch('/api/auth/check-client.php');
        const data = await response.json();
        
        const loginBtn = document.getElementById('loginBtn');
        const cabinetBtn = document.getElementById('cabinetBtn');

        
        // Сначала делаем кнопки видимыми, но прозрачными
        if (loginBtn) {
            loginBtn.style.display = 'inline-flex';
            loginBtn.style.opacity = '0';
            loginBtn.style.transform = 'scale(0.9)';
            loginBtn.style.transition = 'opacity 0.3s ease, transform 0.2s ease';
        }
        if (cabinetBtn) {
            cabinetBtn.style.display = 'inline-flex';
            cabinetBtn.style.opacity = '0';
            cabinetBtn.style.transform = 'scale(0.9)';
            cabinetBtn.style.transition = 'opacity 0.3s ease, transform 0.2s ease';
        }
        
        if (!data.authenticated && loginBtn) {
            const staff = await fetch('/api/auth/check.php').then(res => res.json());
            if (staff.authenticated) {
                loginBtn.href = staff.role === 'admin' ? 'classic-admin.html' : 'classic-manager.html';
                loginBtn.textContent = staff.role === 'admin' ? 'Управление' : 'Панель';
            }
        }
        // Небольшая задержка для плавности
        setTimeout(() => {
            if (data.authenticated) {
                if (loginBtn) loginBtn.style.display = 'none';
                if (cabinetBtn) {
                    cabinetBtn.textContent = data.name || 'Кабинет';
                    cabinetBtn.style.opacity = '1';
                    cabinetBtn.style.transform = 'scale(1)';
                }
            } else {
                if (loginBtn) {
                    loginBtn.style.opacity = '1';
                    loginBtn.style.transform = 'scale(1)';
                }
                if (cabinetBtn) cabinetBtn.style.display = 'none';
            }
        }, 50);
        
    } catch (err) {
        console.error('Ошибка проверки авторизации клиента:', err);
        const loginBtn = document.getElementById('loginBtn');
        if (loginBtn) {
            loginBtn.style.display = 'inline-flex';
            loginBtn.style.opacity = '1';
            loginBtn.style.transform = 'scale(1)';
        }
    }
}

// Запускаем проверку при загрузке страницы
checkClientAuth();
// Назначение обработчиков для кнопок «В корзину»
document.querySelectorAll('.add-to-cart-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
        e.preventDefault();
        const id = parseInt(this.dataset.id);
        const name = this.dataset.name;
        const price = parseInt(this.dataset.price);
        
        Cart.addToCart({ id, name, price });
    });
});
