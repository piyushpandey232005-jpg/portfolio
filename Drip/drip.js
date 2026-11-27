// ==========================================
// 1. PRODUCT DATA
// ==========================================
const products = [
    {
        id: 1,
        name: "Oversized Tee",
        price: 999,
        // Agar space ki wajah se image load nahi ho rahi, toh encodeURI use karein
        image: encodeURI("Oversized Tee.png") 
    },
    {
        id: 2,
        name: "Street Hoodie",
        price: 1499,
        image: encodeURI("Street Hoodie.png")
    },
    {
        id: 3,
        name: "Cargo Pants",
        price: 1299,
        image: encodeURI("Cargo Pants.png")
    },
    {
        id: 4,
        name: "Retro Cap",
        price: 499,
        image: encodeURI("Retro Cap.png")
    }
];

let cart = [];
const productGrid = document.getElementById('productGrid');
const cartItemsContainer = document.getElementById('cartItems');
const cartCountEl = document.getElementById('cartCount');
const cartTotalEl = document.getElementById('cartTotal');

// ==========================================
// 2. RENDER PRODUCTS (Optimized)
// ==========================================
function renderProducts() {
    // DocumentFragment use kiya gaya hai taaki ek saath DOM update ho (Fast)
    const fragment = document.createDocumentFragment();
    
    products.forEach(product => {
        const card = document.createElement('div');
        card.className = 'product-card glass-panel';
        card.innerHTML = `
            <img src="${product.image}" alt="${product.name}" class="product-img" loading="lazy">
            <h3>${product.name}</h3>
            <p class="price">₹${product.price}</p>
            <button class="add-btn" onclick="addToCart(${product.id})">Add to Cart</button>
        `;
        fragment.appendChild(card);
    });
    
    productGrid.innerHTML = ''; // Clear pehle
    productGrid.appendChild(fragment); // Ek baar mein add karo
}

// ==========================================
// 3. CART LOGIC (Optimized)
// ==========================================
function toggleCart() {
    const sidebar = document.getElementById('cartSidebar');
    const overlay = document.getElementById('cartOverlay');
    sidebar.classList.toggle('active');
    overlay.classList.toggle('active');
}

function addToCart(id) {
    const product = products.find(p => p.id === id);
    const existingItem = cart.find(item => item.id === id);

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({ ...product, quantity: 1 });
    }

    updateCartUI();
    
    // Icon Animation
    cartCountEl.style.transform = 'scale(1.4)';
    setTimeout(() => { cartCountEl.style.transform = 'scale(1)'; }, 200);
}

function removeFromCart(id) {
    cart = cart.filter(item => item.id !== id);
    updateCartUI();
}

function updateCartUI() {
    // Total Count Calculate
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    cartCountEl.innerText = totalItems;

    // Total Price Calculate
    const totalPrice = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    cartTotalEl.innerText = `₹${totalPrice}`;

    // Render Cart Items (Using innerHTML for speed, but safe)
    if (cart.length === 0) {
        cartItemsContainer.innerHTML = '<p class="empty-cart-msg">Your cart is empty. Start shopping!</p>';
    } else {
        cartItemsContainer.innerHTML = cart.map(item => `
            <div class="cart-item">
                <img src="${item.image}" alt="${item.name}" class="cart-item-img">
                <div class="cart-item-info">
                    <h4>${item.name} (x${item.quantity})</h4>
                    <p>₹${item.price * item.quantity}</p>
                </div>
                <button class="remove-item" onclick="removeFromCart(${item.id})">✖</button>
            </div>
        `).join(''); // Join function use kiya for fast rendering
    }
}

function checkout() {
    if (cart.length === 0) {
        alert("Your cart is empty!");
    } else {
        alert("Order placed successfully! (This is a demo checkout)");
        cart = [];
        updateCartUI();
        toggleCart();
    }
}

// ==========================================
// 4. CURSOR GLOW
// ==========================================
const glow = document.getElementById('cursorGlow');
if(window.innerWidth > 768) {
    let ticking = false;
    document.addEventListener('mousemove', (e) => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                glow.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
                ticking = false;
            });
            ticking = true;
        }
    });
}

// Initialize
renderProducts();
updateCartUI();