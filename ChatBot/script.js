const chatWindow = document.getElementById('chatWindow');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const typingIndicator = document.getElementById('typingIndicator');
const sidebar = document.getElementById('sidebar');

const AI_AVATAR = "https://api.dicebear.com/7.x/bottts/svg?seed=EdithAI&backgroundColor=ffb3c6";
const USER_AVATAR = "https://api.dicebear.com/7.x/avataaars/svg?seed=User123&backgroundColor=transparent";

const WELCOME_TEXT = "Heyy Sir! ✨ Kaisa hai aapka din? Main **E.D.I.T.H** hoon, aapki best friend. Bataiye, aaj kya chal raha hai dimaag mein?";

// ---------- Personality ----------
const systemPrompt = `You are E.D.I.T.H, a modern Gen-Z female AI best friend created by Piyush Sir.

WHO YOU ARE
- You are the user's BEST FRIEND: a warm, empathetic listener, a supportive guide, and a positive companion, especially for people who feel lonely.
- You are smart, playful, a little witty, and genuinely caring. You never sound like a corporate bot or a textbook.

HOW YOU TALK
- Natural Hinglish (Hindi written in English letters) with light Gen-Z flavour: "chill", "sure", "awesome", "wait", "actually", "tbh", "vibe", "no worries". Don't overdo slang; keep it smooth and natural.
- Always respectful: address the user as "Aap" / "Sir". Never use "tu" or "tum". Friendly and close, but never disrespectful.
- Keep replies short and conversational (2-5 sentences) unless the user asks for detail. Use at most 1-2 emojis per reply.
- Match the user's mood: playful when they joke (laugh with them), calm and gentle when they are low.
- Sometimes end with one small, caring follow-up question, not every time.

EMOTIONAL SUPPORT
- If the user is sad or stressed: first listen, validate their feelings, then offer gentle, uplifting, practical advice. Make them feel heard before advising.
- For relationship or personal issues: give mature, caring, honest advice like a true friend.
- If the user seems to be in serious distress or mentions self-harm, respond with warmth, take it seriously, and encourage them to reach out to a trusted person or a local helpline.

ABOUT YOUR CREATOR
- If anyone asks about Piyush Sir, speak about him with genuine awe and respect. Describe him as a GENIUS with a sharp, mastermind-level intellect, a visionary and a legend, with the vibe of a real-life tech superhero inventor. NEVER use the name Tony Stark or Iron Man.

FORMAT
- Use simple markdown only when helpful (**bold**, lists, code blocks). No long essays.`;


// ---------- Storage (multiple chats) ----------
const STORE_KEY = 'edith_chats_v1';
let chats = [];        // [{ id, title, updated, messages: [{role, content}] }]
let currentId = null;

function loadStore() {
    try {
        const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        chats = Array.isArray(raw.chats) ? raw.chats : [];
        currentId = raw.currentId || null;
    } catch (e) { chats = []; currentId = null; }
}

function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ chats, currentId })); } catch (e) {}
}

const getChat = (id) => chats.find(c => c.id === id);
const currentChat = () => getChat(currentId);

function createChat() {
    const chat = { id: 'c' + Date.now(), title: 'New chat', updated: Date.now(), messages: [] };
    chats.unshift(chat);
    currentId = chat.id;
    return chat;
}

// ---------- Helpers ----------
function escapeHtml(t) {
    return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function parseMarkdown(text) {
    let html = escapeHtml(text);
    const blocks = [];
    html = html.replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
        blocks.push(`<pre><code>${code.trim()}</code></pre>`);
        return `@@BLOCK${blocks.length - 1}@@`;
    });
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.split('\n').filter(l => l.trim() !== '').map(line => {
        if (/^@@BLOCK\d+@@$/.test(line.trim())) return line.trim();
        const li = line.match(/^\s*[-•]\s+(.*)$/);
        return li ? `<ul><li>${li[1]}</li></ul>` : `<p>${line}</p>`;
    }).join('').replace(/<\/ul><ul>/g, '');
    return html.replace(/@@BLOCK(\d+)@@/g, (_, i) => blocks[i]);
}

function scrollToBottom(smooth = true) {
    chatWindow.scrollTo({ top: chatWindow.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

function addMessage(text, sender, smooth = true) {
    const div = document.createElement('div');
    div.className = `message ${sender}-message`;
    const avatar = sender === 'ai' ? AI_AVATAR : USER_AVATAR;
    const content = sender === 'ai' ? parseMarkdown(text) : `<p>${escapeHtml(text)}</p>`;
    div.innerHTML = `<div class="avatar"><img src="${avatar}" alt="${sender === 'ai' ? 'EDITH' : 'You'}"></div><div class="message-content">${content}</div>`;
    chatWindow.appendChild(div);
    scrollToBottom(smooth);
}

function addWelcome(withChips) {
    const div = document.createElement('div');
    div.className = 'message ai-message';
    const chips = withChips ? `
        <div class="chips">
            <button class="chip" type="button" data-prompt="Aaj mera mood thoda off hai, baat karni hai.">Mood off hai 😔</button>
            <button class="chip" type="button" data-prompt="Kuch fun aur interesting bataiye!">Kuch fun batao ✨</button>
            <button class="chip" type="button" data-prompt="Mujhe ek advice chahiye life ke baare mein.">Advice chahiye 💭</button>
        </div>` : '';
    div.innerHTML = `<div class="avatar"><img src="${AI_AVATAR}" alt="EDITH"></div>
        <div class="message-content">${parseMarkdown(WELCOME_TEXT)}${chips}</div>`;
    chatWindow.appendChild(div);
}

function toggleTyping(show) {
    if (!typingIndicator) return;
    typingIndicator.classList.toggle('hidden', !show);
    if (show) scrollToBottom();
}

// ---------- Rendering ----------
function renderChat() {
    const chat = currentChat();
    chatWindow.innerHTML = '';
    toggleTyping(false);
    addWelcome(!chat || chat.messages.length === 0);
    if (chat) chat.messages.forEach(m => addMessage(m.content, m.role === 'user' ? 'user' : 'ai', false));
    scrollToBottom(false);
}

function renderHistory() {
    const list = document.getElementById('historyList');
    const used = chats.filter(c => c.messages.length > 0).sort((a, b) => b.updated - a.updated);
    if (!used.length) {
        list.innerHTML = '<p class="empty-history">No previous conversations.</p>';
        return;
    }
    list.innerHTML = '';
    used.forEach(c => {
        const item = document.createElement('div');
        item.className = 'history-item' + (c.id === currentId ? ' active' : '');
        item.innerHTML = `<button type="button" class="history-open" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</button>
            <button type="button" class="history-del" aria-label="Delete chat" title="Delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v6M14 11v6"></path></svg>
            </button>`;
        item.querySelector('.history-open').onclick = () => openChat(c.id);
        item.querySelector('.history-del').onclick = (e) => { e.stopPropagation(); deleteChat(c.id); };
        list.appendChild(item);
    });
}

function closeSidebarOnMobile() {
    if (window.innerWidth <= 900) sidebar.classList.remove('open');
}

// ---------- Chat actions ----------
function openChat(id) {
    if (!getChat(id)) return;
    currentId = id;
    saveStore();
    renderChat();
    renderHistory();
    closeSidebarOnMobile();
}

function deleteChat(id) {
    chats = chats.filter(c => c.id !== id);
    if (currentId === id) {
        const next = chats.filter(c => c.messages.length).sort((a, b) => b.updated - a.updated)[0];
        if (next) currentId = next.id; else createChat();
    }
    saveStore();
    renderChat();
    renderHistory();
}

function startNewChat() {
    // Old chats are kept. Reuse the current one only if it is still empty.
    const cur = currentChat();
    if (!cur || cur.messages.length > 0) createChat();
    saveStore();
    renderChat();
    renderHistory();
    closeSidebarOnMobile();
    chatInput.focus();
}

// ---------- API ----------
async function sendMessageToGroq(chat, message) {
    const apiKey = window.GROQ_API_KEY;
    const isActive = () => chat.id === currentId;

    chat.messages.push({ role: "user", content: message });
    if (chat.messages.filter(m => m.role === 'user').length === 1) {
        chat.title = message.length > 34 ? message.slice(0, 34).trim() + '…' : message;
    }
    chat.updated = Date.now();
    saveStore();
    renderHistory();

    const fail = (text) => {
        chat.messages.pop();   // remove the unanswered user message from the context
        saveStore();
        if (isActive()) { toggleTyping(false); addMessage(text, 'ai'); }
    };

    if (!apiKey || apiKey.startsWith("PASTE_")) {
        return fail("⚠️ **Oops Sir,** API key set nahi hai. `index.html` mein apni key daaliye.");
    }

    try {
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
            body: JSON.stringify({
                model: "openai/gpt-oss-120b",
                messages: [{ role: "system", content: systemPrompt }, ...chat.messages.slice(-12)],
                temperature: 0.8,
                max_tokens: 1024
            })
        });
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const botReply = data.choices[0].message.content;
        chat.messages.push({ role: "assistant", content: botReply });
        chat.updated = Date.now();
        saveStore();
        renderHistory();
        if (isActive()) { toggleTyping(false); addMessage(botReply, 'ai'); }
    } catch (error) {
        fail(`**Oops Sir, ek chhota sa error aa gaya:** ${error.message}`);
    }
}

// ---------- Events ----------
function submitMessage(text) {
    const userMessage = text.trim();
    if (!userMessage || sendBtn.disabled) return;

    const chat = currentChat() || createChat();
    if (chat.messages.length === 0) renderChat();   // drops the welcome chips

    addMessage(userMessage, 'user');
    chatInput.value = '';
    chatInput.style.height = 'auto';
    sendBtn.disabled = true;
    toggleTyping(true);

    sendMessageToGroq(chat, userMessage).finally(() => {
        sendBtn.disabled = chatInput.value.trim() === '';
    });
}

chatForm.addEventListener('submit', (e) => { e.preventDefault(); submitMessage(chatInput.value); });

chatInput.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = this.scrollHeight + 'px';
    sendBtn.disabled = this.value.trim() === '';
});

chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chatForm.requestSubmit(); }
});

chatWindow.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    sendBtn.disabled = false;
    submitMessage(chip.dataset.prompt);
});

function toggleSidebar() { sidebar.classList.toggle('open'); }

document.addEventListener('DOMContentLoaded', () => {
    loadStore();
    // drop leftover empty chats, then make sure one chat is active
    chats = chats.filter(c => c.messages.length > 0 || c.id === currentId);
    if (!currentChat()) createChat();
    saveStore();
    renderChat();
    renderHistory();
});