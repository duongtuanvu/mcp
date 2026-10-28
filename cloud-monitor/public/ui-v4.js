(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const toast = $('#toast');
  let toastHandle;
  function announce(message) {
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastHandle);
    toastHandle = setTimeout(() => toast.classList.remove('visible'), 3000);
  }

  // iOS-like directional crossfade. Keep inactive pages mounted to preserve chat/scroll state.
  const tabOrder = ['desktop', 'chat', 'settings'];
  let activeTab = 'desktop';
  let transitionId = 0;
  let activeAnimations = [];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function updateTabs(tab) {
    $$('.bottom-tab').forEach(button => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle('active', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function goTo(tab) {
    if (!tabOrder.includes(tab) || tab === activeTab) return;
    const previousTab = activeTab;
    const previous = $(`#page-${previousTab}`);
    const incoming = $(`#page-${tab}`);
    const token = ++transitionId;
    activeTab = tab;

    // Interrupt rapid repeated taps safely; never leave an invisible page intercepting touches.
    activeAnimations.forEach(animation => animation.cancel());
    activeAnimations = [];
    $$('.page').forEach(page => {
      page.classList.remove('is-leaving');
      if (page !== previous) {
        page.classList.remove('is-current');
        page.hidden = true;
      }
    });
    previous.hidden = false;
    previous.classList.remove('is-current');
    previous.classList.add('is-leaving');
    incoming.hidden = false;
    incoming.classList.add('is-current');
    updateTabs(tab);
    if (tab !== 'desktop') closePcOptions();

    const complete = () => {
      if (token !== transitionId) return;
      previous.hidden = true;
      previous.classList.remove('is-leaving');
      incoming.classList.add('is-current');
      activeAnimations = [];
    };
    if (reduceMotion.matches || typeof incoming.animate !== 'function') {
      complete();
      return;
    }

    const direction = Math.sign(tabOrder.indexOf(tab) - tabOrder.indexOf(previousTab));
    const exit = previous.animate(
      [{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' },
       { opacity: 0, transform: `translate3d(${-10 * direction}px,0,0) scale(.992)` }],
      { duration: 265, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' }
    );
    const enter = incoming.animate(
      [{ opacity: 0, transform: `translate3d(${14 * direction}px,0,0) scale(.992)` },
       { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
      { duration: 355, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }
    );
    activeAnimations = [exit, enter];
    Promise.allSettled([exit.finished, enter.finished]).then(complete);
  }
  $$('.bottom-tab').forEach(button => button.addEventListener('click', () => goTo(button.dataset.tab)));

  // Device picker — demo state only; it does not connect to any PC.
  const pcBtn = $('#pc-button');
  const pcOptions = $('#pc-options');
  function closePcOptions() { pcOptions.hidden = true; pcBtn.setAttribute('aria-expanded', 'false'); }
  pcBtn.addEventListener('click', () => {
    pcOptions.hidden = !pcOptions.hidden;
    pcBtn.setAttribute('aria-expanded', String(!pcOptions.hidden));
  });
  $$('.pc-option').forEach(option => option.addEventListener('click', () => {
    const isOnline = option.dataset.online === 'true';
    $('#pc-name').textContent = option.dataset.pc;
    $('#pc-status-dot').classList.toggle('offline', !isOnline);
    $('#offline-mask').hidden = isOnline;
    $$('.pc-option').forEach(o => {
      const active = o === option;
      o.classList.toggle('selected', active);
      o.setAttribute('aria-selected', String(active));
    });
    closePcOptions();
  }));
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.pc-dropdown-container')) closePcOptions();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closePcOptions();
  });
  $('#fullscreen-control').addEventListener('click', async () => {
    const card = $('#desktop-card');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (card.requestFullscreen) await card.requestFullscreen();
      else announce('Thiết bị hiện không hỗ trợ toàn màn hình.');
    } catch { announce('Không thể bật toàn màn hình trên trình duyệt này.'); }
  });
  $('#desktop-info').addEventListener('click', () => announce('Bản demo thiết kế: Live Desktop và AI Actions đang dùng dữ liệu mẫu.'));

  // Each tab is an independent local conversation (UI prototype; no backend requests).
  const composer = $('#composer');
  const input = $('#chat-text');
  const messages = $('#messages');
  const tabList = $('#conversation-list');
  const demoMarkup = messages.innerHTML;
  const storageKey = 'linsumi-liquid-glass-conversations-v1';
  const now = () => new Intl.DateTimeFormat('vi-VN', {hour:'2-digit',minute:'2-digit'}).format(new Date());
  const uid = () => 'chat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8);
  const newConversation = (title = 'Chat mới') => ({
    id: uid(), title, seed:false, draft:'', entries:[]
  });
  const starter = {...newConversation('Báo cáo Q3'), seed:true};
  let conversations = [starter];
  let selectedChat = starter.id;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && Array.isArray(saved.items) && saved.items.length) {
      const valid = saved.items.slice(0,40).filter(c => c && typeof c.id === 'string' && typeof c.title === 'string');
      if (valid.length) {
        conversations = valid.map(c => ({
          id:c.id, title:c.title.slice(0,60), seed:c.seed === true,
          draft:typeof c.draft === 'string' ? c.draft.slice(0,4000) : '',
          entries:Array.isArray(c.entries) ? c.entries.slice(-300).filter(e => e && (e.side === 'user' || e.side === 'assistant') && typeof e.text === 'string').map(e => ({side:e.side,text:e.text.slice(0,20000),time:String(e.time || '')})) : []
        }));
        selectedChat = conversations.some(c => c.id === saved.activeId) ? saved.activeId : conversations[0].id;
      }
    }
  } catch { /* file: protocol / private mode may disable localStorage */ }
  const currentChat = () => conversations.find(c => c.id === selectedChat);
  function saveConversations() {
    try {
      localStorage.setItem(storageKey,JSON.stringify({activeId:selectedChat,items:conversations}));
    } catch { /* Storage is optional in the offline prototype. */ }
  }
  function displayEntry(entry) {
    const row = document.createElement('div');
    row.className = 'chat-row ' + entry.side;
    const content = document.createElement('div'); content.className = 'message-content';
    const bubble = document.createElement('div'); bubble.className = 'message-bubble';
    bubble.textContent = entry.text;
    const stamp = document.createElement('span'); stamp.className = 'chat-timestamp';
    stamp.textContent = entry.time || now();
    content.append(bubble,stamp);
    if (entry.side === 'assistant') {
      const avatar = document.createElement('span');
      avatar.className = 'assistant-icon';
      avatar.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-sparkles"/></svg>';
      row.append(avatar,content);
    } else row.append(content);
    messages.append(row);
  }
  function fitInput() {
    // Let the composer grow naturally; never show Chrome's native scroll arrows.
    input.style.height = 'auto';
    const contentHeight = input.scrollHeight;
    input.style.height = Math.min(contentHeight, 104) + 'px';
    input.style.overflowY = contentHeight > 104 ? 'auto' : 'hidden';
  }
  function renderConversation() {
    const convo = currentChat();
    messages.innerHTML = convo.seed ? demoMarkup : '<div class="date-chip"><span>Hôm nay</span></div>';
    convo.entries.forEach(displayEntry);
    input.value = convo.draft;
    fitInput();
    messages.scrollTop = messages.scrollHeight;
    renderConversationTabs();
  }
  function renderConversationTabs() {
    tabList.replaceChildren();
    for (const convo of conversations) {
      const active = convo.id === selectedChat;
      const wrap = document.createElement('div');
      wrap.className = 'conversation-tab' + (active ? ' active' : '');
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'conversation-tab-select';
      select.setAttribute('role','tab');
      select.setAttribute('aria-selected',String(active));
      select.setAttribute('aria-label','Hội thoại: ' + convo.title);
      select.title = convo.title;
      const name = document.createElement('span');
      name.className = 'conversation-tab-title';
      name.textContent = convo.title;
      select.append(name);
      select.addEventListener('click', () => selectConversation(convo.id));
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'conversation-tab-close';
      close.setAttribute('aria-label','Đóng hội thoại ' + convo.title);
      close.title = 'Đóng hội thoại';
      close.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-x"/></svg>';
      close.addEventListener('click', event => {
        event.stopPropagation();
        closeConversation(convo.id);
      });
      wrap.append(select,close);
      tabList.append(wrap);
    }
    const activeTabNode = tabList.querySelector('.conversation-tab.active');
    if (activeTabNode) activeTabNode.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function selectConversation(id) {
    if (selectedChat === id || !conversations.some(c => c.id === id)) return;
    const before = currentChat();
    if (before) before.draft = input.value;
    selectedChat = id;
    renderConversation();
    saveConversations();
  }
  function closeConversation(id) {
    const index = conversations.findIndex(c => c.id === id);
    if (index < 0) return;
    const wasSelected = id === selectedChat;
    conversations.splice(index,1);
    if (!conversations.length) conversations.push(newConversation());
    if (wasSelected) selectedChat = conversations[Math.min(index,conversations.length - 1)].id;
    renderConversation();
    saveConversations();
  }
  function createConversation() {
    const current = currentChat();
    if (current) current.draft = input.value;
    const conversation = newConversation();
    conversations.push(conversation);
    selectedChat = conversation.id;
    renderConversation();
    saveConversations();
    input.focus();
  }
  input.addEventListener('input', () => {
    fitInput();
    const current = currentChat();
    if (current) { current.draft = input.value; saveConversations(); }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault(); composer.requestSubmit();
    }
  });
  composer.addEventListener('submit', event => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    const current = currentChat();
    current.entries.push({side:'user',text:value,time:now()});
    if (!current.seed && current.entries.filter(e => e.side === 'user').length === 1)
      current.title = value.replace(/\\s+/g,' ').slice(0,35) || 'Chat mới';
    current.entries.push({side:'assistant',text:'Đây là bản demo giao diện. Khi tích hợp LinSumi, phản hồi thực của AI sẽ xuất hiện trong hội thoại này.',time:now()});
    current.draft = '';
    input.value = '';
    renderConversation();
    saveConversations();
  });
  $('#new-chat').addEventListener('click',createConversation);
  renderConversation();
  $('#attach-icon').addEventListener('click', () => $('#file-attachment').click());
  $('#file-attachment').addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (file) announce(`Đã chọn ${file.name}. Tải tệp cần tích hợp API.`);
    event.target.value = '';
  });
  $$('[data-theme]').forEach(button => button.addEventListener('click', () => {
    document.body.dataset.theme = button.dataset.theme;
    $$('[data-theme]').forEach(item => {
      const selected = item === button;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
  }));
  // Upgrade fallback SVG icons to official Lucide icons when available.
  window.lucide?.createIcons?.();
})();

