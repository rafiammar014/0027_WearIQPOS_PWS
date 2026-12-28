(function () {
  'use strict';

  const STORAGE_KEYS = {
    accessToken: 'weariq_chat_access_token',
    refreshToken: 'weariq_chat_refresh_token',
    user: 'weariq_chat_user',
    history: 'weariq_chat_history',
  };

  const MAX_MESSAGE_LENGTH = 800;
  const SHOW_COUNTER_THRESHOLD = 650;
  const MAX_HISTORY_SEND = 12;

  const ICONS = {
    chart:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>',
    alert:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    trend:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>',
    compass:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>',
    receipt:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"></path><line x1="8" y1="9" x2="16" y2="9"></line><line x1="8" y1="13" x2="14" y2="13"></line></svg>',
    layers:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>',
    search:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
  };

  const ROLE_PROMPTS = {
    OWNER: [
      {
        icon: 'chart',
        title: 'Bandingkan omzet',
        text: 'Bandingkan omzet 7 hari terakhir dengan minggu sebelumnya',
      },
      {
        icon: 'alert',
        title: 'Stok menipis',
        text: 'Varian apa saja yang stoknya menipis saat ini?',
      },
      {
        icon: 'trend',
        title: 'Produk terlaris',
        text: 'Tampilkan produk paling laris dan yang lambat terjual 30 hari terakhir',
      },
      {
        icon: 'compass',
        title: 'Analisis bisnis',
        text: 'Buatkan ringkasan analisis performa toko dan rekomendasi restock',
      },
    ],
    KASIR: [
      {
        icon: 'alert',
        title: 'Stok menipis',
        text: 'Varian apa saja yang stoknya menipis saat ini?',
      },
      {
        icon: 'receipt',
        title: 'Transaksi shift saya',
        text: 'Ringkasan transaksi shift saya hari ini',
      },
      {
        icon: 'layers',
        title: 'Ringkasan kategori',
        text: 'Tampilkan ringkasan kategori produk beserta jumlah stok',
      },
      {
        icon: 'search',
        title: 'Cari ukuran atau warna',
        text: 'Cek stok kaos ukuran L yang masih tersedia',
      },
    ],
  };

  const el = {
    loginView: document.getElementById('loginView'),
    chatView: document.getElementById('chatView'),
    chatMain: document.getElementById('chatMain'),
    loginForm: document.getElementById('loginForm'),
    loginIdentifier: document.getElementById('loginIdentifier'),
    loginPassword: document.getElementById('loginPassword'),
    togglePasswordBtn: document.getElementById('togglePasswordBtn'),
    loginSubmitBtn: document.getElementById('loginSubmitBtn'),
    loginError: document.getElementById('loginError'),
    sidebar: document.getElementById('sidebar'),
    sidebarOverlay: document.getElementById('sidebarOverlay'),
    openSidebarBtn: document.getElementById('openSidebarBtn'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    topbarContext: document.getElementById('topbarContext'),
    userAvatar: document.getElementById('userAvatar'),
    userName: document.getElementById('userName'),
    userRoleText: document.getElementById('userRoleText'),
    sidebarPrompts: document.getElementById('sidebarPrompts'),
    newChatBtn: document.getElementById('newChatBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    welcomeScreen: document.getElementById('welcomeScreen'),
    welcomeTitle: document.getElementById('welcomeTitle'),
    welcomeDesc: document.getElementById('welcomeDesc'),
    welcomeChips: document.getElementById('welcomeChips'),
    messagesContainer: document.getElementById('messagesContainer'),
    messagesList: document.getElementById('messagesList'),
    chatError: document.getElementById('chatError'),
    composerForm: document.getElementById('composerForm'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),
    charCounter: document.getElementById('charCounter'),
  };

  let state = {
    accessToken: '',
    refreshToken: '',
    user: null,
    messages: [],
    isSending: false,
  };

  // ==================== STORAGE ====================
  function saveSession() {
    try {
      sessionStorage.setItem(STORAGE_KEYS.accessToken, state.accessToken || '');
      sessionStorage.setItem(STORAGE_KEYS.refreshToken, state.refreshToken || '');
      sessionStorage.setItem(STORAGE_KEYS.user, state.user ? JSON.stringify(state.user) : '');
      sessionStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.messages.slice(-24)));
    } catch (_) {}
  }

  function loadSession() {
    try {
      state.accessToken = sessionStorage.getItem(STORAGE_KEYS.accessToken) || '';
      state.refreshToken = sessionStorage.getItem(STORAGE_KEYS.refreshToken) || '';
      const rawUser = sessionStorage.getItem(STORAGE_KEYS.user);
      state.user = rawUser ? JSON.parse(rawUser) : null;
      const rawHistory = sessionStorage.getItem(STORAGE_KEYS.history);
      const parsedHistory = rawHistory ? JSON.parse(rawHistory) : [];
      state.messages = Array.isArray(parsedHistory) ? parsedHistory : [];
    } catch (_) {
      clearSessionStorage();
    }
  }

  function clearSessionStorage() {
    state.accessToken = '';
    state.refreshToken = '';
    state.user = null;
    state.messages = [];
    try {
      Object.values(STORAGE_KEYS).forEach((k) => sessionStorage.removeItem(k));
    } catch (_) {}
  }

  // ==================== SAFE MARKDOWN (ANTI-XSS) ====================
  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInline(escapedText) {
    return escapedText
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  }

  function isTableRow(line) {
    const t = line.trim();
    return t.startsWith('|') && t.endsWith('|') && t.split('|').length >= 3;
  }

  function isTableSeparator(line) {
    const t = line.trim();
    return /^\|[\s:|\-]+\|$/.test(t) && t.includes('-');
  }

  function splitTableCells(line) {
    return line
      .trim()
      .slice(1, -1)
      .split('|')
      .map((cell) => formatInline(cell.trim()));
  }

  function renderSafeMarkdown(raw) {
    const escaped = escapeHtml(raw);
    const lines = escaped.split(/\r?\n/);
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      if (isTableRow(trimmed) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableCells(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && isTableRow(lines[i].trim())) {
          rows.push(splitTableCells(lines[i].trim()));
          i += 1;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody>`;
        html.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(`<li>${formatInline(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
          i += 1;
        }
        html.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(`<li>${formatInline(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
          i += 1;
        }
        html.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      const para = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !(isTableRow(lines[i].trim()) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        para.push(formatInline(lines[i].trim()));
        i += 1;
      }
      html.push(`<p>${para.join('<br />')}</p>`);
    }

    return html.join('');
  }

  // ==================== UI HELPERS ====================
  function getInitials(name) {
    const parts = String(name || 'W')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return 'W';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function showAlert(node, msg) {
    if (!msg) {
      node.textContent = '';
      node.classList.add('hidden');
      return;
    }
    node.textContent = msg;
    node.classList.remove('hidden');
  }

  function formatTimeNow() {
    try {
      return (
        new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date()) + ' WIB'
      );
    } catch (_) {
      return '';
    }
  }

  function formatRoleLabel(role) {
    return String(role || '').toUpperCase() === 'OWNER' ? 'Owner' : 'Kasir';
  }

  function setSidebarOpen(open) {
    if (open) {
      el.sidebar.classList.add('open');
      el.sidebarOverlay.classList.remove('hidden');
    } else {
      el.sidebar.classList.remove('open');
      el.sidebarOverlay.classList.add('hidden');
    }
  }

  function updateCharCounter() {
    const len = el.messageInput.value.length;
    el.charCounter.textContent = `${len} / ${MAX_MESSAGE_LENGTH}`;
    el.charCounter.classList.toggle('hidden', len < SHOW_COUNTER_THRESHOLD);
    el.charCounter.classList.toggle('near-limit', len >= 750);
  }

  function autoResizeTextarea() {
    el.messageInput.style.height = 'auto';
    el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 160)}px`;
  }

  function scrollToBottom() {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  }

  function renderPrompts() {
    const role = String(state.user?.role || 'KASIR').toUpperCase();
    const prompts = ROLE_PROMPTS[role] || ROLE_PROMPTS.KASIR;

    el.sidebarPrompts.innerHTML = '';
    el.welcomeChips.innerHTML = '';

    prompts.forEach((p) => {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = 'prompt-btn';
      sBtn.innerHTML = ICONS[p.icon] || '';
      const labelSpan = document.createElement('span');
      labelSpan.textContent = p.title;
      sBtn.appendChild(labelSpan);
      sBtn.addEventListener('click', () => {
        setSidebarOpen(false);
        submitMessage(p.text);
      });
      el.sidebarPrompts.appendChild(sBtn);

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = p.title;
      chip.addEventListener('click', () => submitMessage(p.text));
      el.welcomeChips.appendChild(chip);
    });

    el.topbarContext.textContent = role === 'OWNER' ? 'Ruang Analitik' : 'Asisten Shift';
    el.welcomeDesc.textContent =
      role === 'OWNER'
        ? 'Tanyakan stok, transaksi, perbandingan omzet, atau produk terlaris.'
        : 'Tanyakan ketersediaan stok, kategori produk, atau transaksi shift Anda.';
  }

  function renderMessages() {
    el.messagesList.innerHTML = '';
    const hasMessages = state.messages.length > 0 || state.isSending;
    el.welcomeScreen.classList.toggle('hidden', hasMessages);
    el.chatMain.classList.toggle('is-empty', !hasMessages);

    state.messages.forEach((msg, idx) => {
      const row = document.createElement('div');
      row.className = `msg-row ${msg.role}`;
      if (msg.restricted) row.classList.add('is-restricted');
      if (msg.error) row.classList.add('is-error');

      if (msg.role === 'assistant') {
        const head = document.createElement('div');
        head.className = 'msg-assistant-head';
        const dot = document.createElement('span');
        dot.className = 'assistant-dot';
        dot.textContent = 'W';
        const label = document.createElement('span');
        label.textContent = 'WearIQ Assistant';
        head.appendChild(dot);
        head.appendChild(label);
        row.appendChild(head);
      }

      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      if (msg.role === 'user') {
        bubble.textContent = msg.content;
      } else {
        bubble.innerHTML = renderSafeMarkdown(msg.content);
      }
      row.appendChild(bubble);

      if (msg.time) {
        const timeSpan = document.createElement('span');
        timeSpan.className = 'msg-time';
        timeSpan.textContent = msg.time;
        row.appendChild(timeSpan);
      }

      const isLast = idx === state.messages.length - 1;
      if (
        isLast &&
        !state.isSending &&
        msg.role === 'assistant' &&
        Array.isArray(msg.quick_replies) &&
        msg.quick_replies.length > 0
      ) {
        const qrWrap = document.createElement('div');
        qrWrap.className = 'quick-replies';
        msg.quick_replies.forEach((label) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'chip';
          chip.textContent = label;
          chip.addEventListener('click', () => submitMessage(label));
          qrWrap.appendChild(chip);
        });
        row.appendChild(qrWrap);
      }

      el.messagesList.appendChild(row);
    });

    if (state.isSending) {
      const typingRow = document.createElement('div');
      typingRow.className = 'msg-row assistant';
      const head = document.createElement('div');
      head.className = 'msg-assistant-head';
      head.innerHTML = '<span class="assistant-dot">W</span><span>WearIQ Assistant</span>';
      typingRow.appendChild(head);

      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      const dots = document.createElement('div');
      dots.className = 'typing-dots';
      dots.setAttribute('aria-label', 'Asisten sedang mengetik');
      dots.innerHTML = '<span></span><span></span><span></span>';
      bubble.appendChild(dots);
      typingRow.appendChild(bubble);
      el.messagesList.appendChild(typingRow);
    }

    if (hasMessages) {
      scrollToBottom();
    }
  }

  function showChatView() {
    el.loginView.classList.add('hidden');
    el.chatView.classList.remove('hidden');

    const name = state.user?.nama_lengkap || state.user?.name || state.user?.username || 'Pengguna';
    el.userAvatar.textContent = getInitials(name);
    el.userName.textContent = name;
    el.userRoleText.textContent = formatRoleLabel(state.user?.role);
    el.welcomeTitle.textContent = `Halo, ${name}`;

    renderPrompts();
    renderMessages();
    el.messageInput.focus();
  }

  function showLoginView(errorMsg) {
    el.chatView.classList.add('hidden');
    el.loginView.classList.remove('hidden');
    showAlert(el.loginError, errorMsg || '');
    el.loginIdentifier.focus();
  }

  // ==================== API ====================
  async function tryRefreshToken() {
    if (!state.refreshToken) return false;
    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: state.refreshToken }),
      });
      if (!res.ok) return false;
      const json = await res.json();
      const nextAccess = json?.data?.access_token;
      const nextRefresh = json?.data?.refresh_token;
      if (!nextAccess || !nextRefresh) return false;
      state.accessToken = nextAccess;
      state.refreshToken = nextRefresh;
      saveSession();
      return true;
    } catch (_) {
      return false;
    }
  }

  async function postChatMessage(message, history, allowRetry) {
    const res = await fetch('/api/v1/chat/message', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.accessToken}`,
      },
      body: JSON.stringify({ message, history }),
    });

    if (res.status === 401 && allowRetry) {
      const refreshed = await tryRefreshToken();
      if (refreshed) {
        return postChatMessage(message, history, false);
      }
    }

    let json = null;
    try {
      json = await res.json();
    } catch (_) {}

    return { ok: res.ok, status: res.status, json };
  }

  async function submitMessage(rawText) {
    if (state.isSending) return;
    const text = String(rawText || '').trim();
    if (!text) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      showAlert(el.chatError, `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter.`);
      return;
    }

    showAlert(el.chatError, '');

    const historyPayload = state.messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && m.content)
      .slice(-MAX_HISTORY_SEND)
      .map((m) => ({
        role: m.role,
        content: String(m.content).slice(0, 1200),
      }));

    state.messages.push({
      role: 'user',
      content: text,
      time: formatTimeNow(),
    });
    el.messageInput.value = '';
    autoResizeTextarea();
    updateCharCounter();

    state.isSending = true;
    el.sendBtn.disabled = true;
    saveSession();
    renderMessages();

    try {
      const result = await postChatMessage(text, historyPayload, true);

      if (result.status === 401) {
        clearSessionStorage();
        state.isSending = false;
        el.sendBtn.disabled = false;
        showLoginView('Sesi Anda telah berakhir. Silakan masuk kembali.');
        return;
      }

      if (!result.ok || !result.json?.success) {
        const errMsg =
          result.json?.message ||
          (result.status === 429
            ? 'Terlalu banyak pesan. Silakan tunggu sebentar.'
            : 'Gagal mendapatkan jawaban dari asisten.');
        state.messages.push({
          role: 'assistant',
          content: errMsg,
          time: formatTimeNow(),
          error: true,
        });
      } else {
        const data = result.json.data || {};
        state.messages.push({
          role: 'assistant',
          content: data.reply || 'Tidak ada respons.',
          time: formatTimeNow(),
          restricted: Boolean(data.restricted),
          quick_replies: Array.isArray(data.quick_replies) ? data.quick_replies : [],
        });
      }
    } catch (_) {
      state.messages.push({
        role: 'assistant',
        content: 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
        time: formatTimeNow(),
        error: true,
      });
    } finally {
      state.isSending = false;
      el.sendBtn.disabled = false;
      saveSession();
      renderMessages();
      el.messageInput.focus();
    }
  }

  // ==================== EVENTS ====================
  el.togglePasswordBtn.addEventListener('click', () => {
    const isPass = el.loginPassword.type === 'password';
    el.loginPassword.type = isPass ? 'text' : 'password';
    el.togglePasswordBtn.textContent = isPass ? 'Tutup' : 'Lihat';
  });

  el.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = el.loginIdentifier.value.trim();
    const password = el.loginPassword.value;

    if (!email || !password) {
      showAlert(el.loginError, 'Email atau username dan kata sandi wajib diisi.');
      return;
    }

    showAlert(el.loginError, '');
    el.loginSubmitBtn.disabled = true;
    el.loginSubmitBtn.querySelector('.btn-spinner').classList.remove('hidden');

    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json.access_token) {
        const fallback =
          res.status === 429
            ? 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit.'
            : 'Email atau kata sandi tidak valid.';
        showAlert(el.loginError, json.message || fallback);
        return;
      }

      state.accessToken = json.access_token;
      state.refreshToken = json.refresh_token || '';
      state.user = json.user || null;
      state.messages = [];
      saveSession();
      el.loginPassword.value = '';
      showChatView();
    } catch (_) {
      showAlert(el.loginError, 'Gagal terhubung ke server.');
    } finally {
      el.loginSubmitBtn.disabled = false;
      el.loginSubmitBtn.querySelector('.btn-spinner').classList.add('hidden');
    }
  });

  el.composerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitMessage(el.messageInput.value);
  });

  el.messageInput.addEventListener('input', () => {
    autoResizeTextarea();
    updateCharCounter();
  });

  el.messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage(el.messageInput.value);
    }
  });

  el.newChatBtn.addEventListener('click', () => {
    state.messages = [];
    showAlert(el.chatError, '');
    saveSession();
    setSidebarOpen(false);
    renderMessages();
    el.messageInput.focus();
  });

  el.logoutBtn.addEventListener('click', async () => {
    const tokenToRevoke = state.refreshToken;
    const accessToken = state.accessToken;
    try {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ refresh_token: tokenToRevoke }),
      });
    } catch (_) {}
    clearSessionStorage();
    setSidebarOpen(false);
    showLoginView('');
  });

  el.openSidebarBtn.addEventListener('click', () => setSidebarOpen(true));
  el.closeSidebarBtn.addEventListener('click', () => setSidebarOpen(false));
  el.sidebarOverlay.addEventListener('click', () => setSidebarOpen(false));

  // ==================== INIT ====================
  loadSession();
  updateCharCounter();
  if (state.accessToken && state.user) {
    showChatView();
  } else {
    showLoginView('');
  }
})();
