// cart.js — управление корзиной в localStorage

const CART_KEY = 'user_cart';

function getWordEnding(serviceName) {
    const name = serviceName.toLowerCase();
    
    // Женский род
    if (name.includes('реклама') || 
        name.includes('рассылка') || 
        name.includes('кампания')) {
        return 'добавлена';
    }
    
    // Средний род
    if (name.includes('продвижение') || 
        name.includes('ведение') || 
        name.includes('сопровождение') ||
        name.includes('обслуживание') ||
        name.includes('сео')) {
        return 'добавлено';
    }
    
    // Мужской род (по умолчанию)
    return 'добавлен';
}

// Получить корзину
function getCart() {
    try {
        const cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
        if (!Array.isArray(cart)) return [];
        // Старые страницы записывали идентификаторы и цены как строки.
        return cart.filter(item => item && Number.isSafeInteger(Number(item.id)) && item.id > 0
                && typeof item.name === 'string' && Number.isFinite(Number(item.price)) && item.price > 0
                && Number.isSafeInteger(Number(item.quantity)) && item.quantity > 0)
            .map(item => ({ ...item, id: Number(item.id), price: Number(item.price), quantity: Number(item.quantity) }));
    } catch {
        return [];
    }
}

// Сохранить корзину
function saveCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

// Добавить товар в корзину
function addToCart(service, quantity = 1) {
    const cart = getCart();
    const existingIndex = cart.findIndex(item => item.id === Number(service.id));
    
    if (existingIndex !== -1) {
        cart[existingIndex].quantity += quantity;
    } else {
        cart.push({
            id: service.id,
            name: service.name,
            price: service.price,
            quantity: quantity,
            icon: service.icon || '📦'
        });
    }
    
    saveCart(cart);
    updateCartCount();
    showToast(`${service.name} ${getWordEnding(service.name)} в корзину`);
}

// Удалить товар из корзины
function removeFromCart(serviceId) {
    let cart = getCart();
    cart = cart.filter(item => item.id !== serviceId);
    saveCart(cart);
    updateCartCount();
}

// Обновить количество
function updateQuantity(serviceId, quantity) {
    if (quantity <= 0) {
        removeFromCart(serviceId);
        return;
    }
    
    const cart = getCart();
    const item = cart.find(item => item.id === serviceId);
    if (item) {
        item.quantity = quantity;
        saveCart(cart);
        updateCartCount();
    }
}

// Получить общую сумму
function getCartTotal() {
    const cart = getCart();
    return cart.reduce((total, item) => total + (item.price * item.quantity), 0);
}

// Получить количество товаров
function getCartItemCount() {
    const cart = getCart();
    return cart.reduce((count, item) => count + item.quantity, 0);
}

// Обновить счётчик на иконке корзины
function updateCartCount() {
    const count = getCartItemCount();
    const cartCountEl = document.getElementById('cartCount');
    if (cartCountEl) {
        cartCountEl.textContent = count;
        if (count === 0) {
            cartCountEl.classList.add('is-hidden');
        } else {
            cartCountEl.classList.remove('is-hidden');
        }
    }
}

// Очистить корзину
function clearCart() {
    localStorage.removeItem(CART_KEY);
    updateCartCount();
}

// Показать уведомление
function showToast(message) {
    const toast = document.getElementById('toast');
    if (toast) {
        const textEl = toast.querySelector('.toast__text');
        if (textEl) textEl.textContent = message;
        toast.classList.add('is-visible');
        setTimeout(() => toast.classList.remove('is-visible'), 3000);
    } else {
        console.log(message);
    }
}

// Экспортируем для использования
window.Cart = {
    getCart,
    addToCart,
    removeFromCart,
    updateQuantity,
    getCartTotal,
    getCartItemCount,
    updateCartCount,
    clearCart
};
