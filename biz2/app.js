/* ============================================================
   FinanceAI Pro — app.js  v2.0
   Real-time personal finance management engine
   All data persists in localStorage — no server required
   ============================================================ */
'use strict';

// ══════════════════════════════════════════════════════════════
//  STORAGE LAYER
// ══════════════════════════════════════════════════════════════
const DB = {
  KEY: 'financeai_v2',
  load() {
    try { return JSON.parse(localStorage.getItem(this.KEY)) || null; } catch { return null; }
  },
  save(data) {
    try { localStorage.setItem(this.KEY, JSON.stringify(data)); } catch (e) { console.warn('Storage full', e); }
  },
  clear() { localStorage.removeItem(this.KEY); }
};

// ══════════════════════════════════════════════════════════════
//  DEFAULT DATA FACTORY
// ══════════════════════════════════════════════════════════════
function createDefaultData(profile) {
  const now = new Date();
  const m = now.getMonth(), y = now.getFullYear();
  return {
    profile: {
      name: profile.name,
      role: profile.role || 'Financial Professional',
      income: parseFloat(profile.income) || 0,
      currency: profile.currency || 'USD',
      currencySymbol: profile.currencySymbol || '$',
      createdAt: new Date().toISOString()
    },
    categories: [
      { id: 'housing',    name: 'Housing',     emoji: '🏠', color: '#3b82f6', limit: Math.round((profile.income||0)*.3)  },
      { id: 'food',       name: 'Food',        emoji: '🍔', color: '#f59e0b', limit: Math.round((profile.income||0)*.12) },
      { id: 'transport',  name: 'Transport',   emoji: '🚗', color: '#10b981', limit: Math.round((profile.income||0)*.1)  },
      { id: 'utilities',  name: 'Utilities',   emoji: '💡', color: '#8b5cf6', limit: Math.round((profile.income||0)*.08) },
      { id: 'health',     name: 'Health',      emoji: '💊', color: '#ef4444', limit: Math.round((profile.income||0)*.05) },
      { id: 'entertain',  name: 'Entertainment',emoji: '🎬', color: '#ec4899', limit: Math.round((profile.income||0)*.08) },
      { id: 'savings',    name: 'Savings',     emoji: '🏦', color: '#00f5d4', limit: Math.round((profile.income||0)*.2)  },
      { id: 'other',      name: 'Other',       emoji: '📦', color: '#94a3b8', limit: Math.round((profile.income||0)*.07) },
    ],
    transactions: [],
    extraIncome: [],
    goals: [],
    chatHistory: []
  };
}

// ══════════════════════════════════════════════════════════════
//  CURRENCY CONFIG
// ══════════════════════════════════════════════════════════════
const CURRENCY_SYMBOLS = {
  USD:'$', EUR:'€', GBP:'£', JPY:'¥', CAD:'CA$', AUD:'A$', ZAR:'R', NGN:'₦', INR:'₹'
};

// ══════════════════════════════════════════════════════════════
//  AI ENGINE — analyses real user data
// ══════════════════════════════════════════════════════════════
const AIEngine = {
  /* ── compute monthly totals ── */
  monthlyTotals(data, month, year) {
    const txs = data.transactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === month && d.getFullYear() === year;
    });
    const expenses = txs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const income = txs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    return { expenses, income, txs };
  },

  /* ── total income for month (salary + extra) ── */
  totalIncome(data, month, year) {
    const d = new Date(year, month);
    const extra = data.extraIncome
      .filter(ei => { const ed = new Date(ei.date); return ed.getMonth() === month && ed.getFullYear() === year; })
      .reduce((s, ei) => s + ei.amount, 0);
    return data.profile.income + extra;
  },

  /* ── spending by category this month ── */
  categorySpending(data, month, year) {
    const { txs } = this.monthlyTotals(data, month, year);
    const map = {};
    txs.filter(t => t.type === 'expense').forEach(t => {
      map[t.category] = (map[t.category] || 0) + t.amount;
    });
    return map;
  },

  /* ── savings rate ── */
  savingsRate(data, month, year) {
    const income = this.totalIncome(data, month, year);
    const { expenses } = this.monthlyTotals(data, month, year);
    if (!income) return 0;
    return Math.max(0, ((income - expenses) / income) * 100);
  },

  /* ── net worth / cash left ── */
  cashLeft(data, month, year) {
    const income = this.totalIncome(data, month, year);
    const { expenses } = this.monthlyTotals(data, month, year);
    return income - expenses;
  },

  /* ── budget health score (0-100) ── */
  healthScore(data) {
    const now = new Date();
    const income = this.totalIncome(data, now.getMonth(), now.getFullYear());
    const { expenses } = this.monthlyTotals(data, now.getMonth(), now.getFullYear());
    const catSpend = this.categorySpending(data, now.getMonth(), now.getFullYear());
    let score = 100;

    // Deduct for spending more than income
    if (expenses > income && income > 0) score -= 30;
    else if (income > 0) {
      const ratio = expenses / income;
      if (ratio > 0.95) score -= 20;
      else if (ratio > 0.85) score -= 10;
      else if (ratio > 0.7) score -= 5;
    }

    // Deduct for over-budget categories
    data.categories.forEach(cat => {
      const spent = catSpend[cat.id] || 0;
      if (cat.limit > 0 && spent > cat.limit) score -= 8;
      else if (cat.limit > 0 && spent > cat.limit * 0.9) score -= 3;
    });

    // Bonus for savings goal progress
    if (data.goals.length > 0) {
      const avgProgress = data.goals.reduce((s, g) => s + (g.saved / Math.max(g.target, 1)), 0) / data.goals.length;
      score += Math.round(avgProgress * 10);
    }

    return Math.max(0, Math.min(100, score));
  },

  /* ── generate personalised AI insights ── */
  generateInsights(data) {
    const now = new Date();
    const month = now.getMonth(), year = now.getFullYear();
    const income = this.totalIncome(data, month, year);
    const { expenses } = this.monthlyTotals(data, month, year);
    const catSpend = this.categorySpending(data, month, year);
    const savings = income - expenses;
    const savingsRate = this.savingsRate(data, month, year);
    const sym = data.profile.currencySymbol || '$';
    const insights = [];

    if (!income) {
      insights.push({ type: 'tip', text: 'Set your monthly income in Settings to unlock personalised AI insights and budget recommendations.' });
      return insights;
    }

    // Overspending check
    if (expenses > income) {
      insights.push({ type: 'alert', text: `⚠️ You've spent ${sym}${fmt(expenses - income)} MORE than your income this month. Immediate action needed to avoid debt.` });
    } else if (savings < income * 0.1) {
      insights.push({ type: 'warn', text: `Your savings rate is only ${savingsRate.toFixed(1)}%. Aim for at least 20% to build financial security.` });
    } else {
      insights.push({ type: 'good', text: `Excellent! You're saving ${sym}${fmt(savings)} (${savingsRate.toFixed(1)}%) this month. You're on track!` });
    }

    // Category overspend
    data.categories.forEach(cat => {
      const spent = catSpend[cat.id] || 0;
      if (cat.limit > 0 && spent > cat.limit) {
        insights.push({ type: 'warn', text: `${cat.emoji} ${cat.name} is over budget by ${sym}${fmt(spent - cat.limit)}. Consider cutting back.` });
      }
    });

    // Savings rule (50/30/20)
    const needsRatio = (catSpend['housing'] || 0) + (catSpend['utilities'] || 0) + (catSpend['food'] || 0);
    if (income > 0 && needsRatio / income > 0.6) {
      insights.push({ type: 'tip', text: `Your necessities (housing, food, utilities) use ${((needsRatio/income)*100).toFixed(0)}% of income. The 50/30/20 rule suggests keeping needs under 50%.` });
    }

    // Emergency fund
    const totalSaved = data.goals.reduce((s, g) => s + g.saved, 0);
    const emergencyTarget = income * 6;
    if (totalSaved < emergencyTarget) {
      insights.push({ type: 'tip', text: `Emergency fund tip: aim for ${sym}${fmt(emergencyTarget)} (6 months income). You currently have ${sym}${fmt(totalSaved)} saved across all goals.` });
    }

    // Positive reinforcement
    if (data.transactions.filter(t => t.type === 'expense').length > 0 && savingsRate >= 20) {
      insights.push({ type: 'good', text: `Great discipline! Maintaining a 20%+ savings rate puts you in the top tier of savers. Keep it up!` });
    }

    // No transactions
    if (data.transactions.length === 0) {
      insights.push({ type: 'tip', text: `Start by adding your first transaction. The more data you enter, the smarter the AI advice becomes.` });
    }

    return insights.slice(0, 5);
  },

  /* ── AI chat response based on real data ── */
  chatResponse(userMsg, data) {
    const now = new Date();
    const month = now.getMonth(), year = now.getFullYear();
    const income = this.totalIncome(data, month, year);
    const { expenses } = this.monthlyTotals(data, month, year);
    const catSpend = this.categorySpending(data, month, year);
    const savings = income - expenses;
    const rate = this.savingsRate(data, month, year);
    const health = this.healthScore(data);
    const sym = data.profile.currencySymbol || '$';
    const msg = userMsg.toLowerCase();

    if (msg.includes('sav') || msg.includes('how much')) {
      if (!income) return `Please set your monthly income in Settings so I can give you personalised savings advice.`;
      return `Based on your data, you're saving **${sym}${fmt(savings)}** this month — that's a **${rate.toFixed(1)}% savings rate**.\n\n${rate >= 20 ? '✅ Excellent! You exceed the recommended 20% savings rate.' : rate >= 10 ? '⚠️ You\'re saving, but the ideal target is 20%. Try reducing discretionary spend.' : '❌ Your savings rate is below 10%. Review your largest expense categories immediately.'}`;
    }
    if (msg.includes('budget') || msg.includes('overspend') || msg.includes('over budget')) {
      const overBudget = data.categories.filter(c => c.limit > 0 && (catSpend[c.id]||0) > c.limit);
      if (!overBudget.length) return `🎉 Great news! You're within budget for all categories this month. Keep it up!`;
      return `You're over budget in **${overBudget.length}** ${overBudget.length === 1 ? 'category' : 'categories'}:\n\n${overBudget.map(c => `• **${c.emoji} ${c.name}**: spent ${sym}${fmt(catSpend[c.id]||0)} vs limit ${sym}${fmt(c.limit)} (over by ${sym}${fmt((catSpend[c.id]||0)-c.limit)})`).join('\n')}\n\nI recommend reviewing these categories and setting a spending plan for the rest of the month.`;
    }
    if (msg.includes('income') || msg.includes('earn') || msg.includes('salary')) {
      return `Your registered monthly income is **${sym}${fmt(income)}**${data.extraIncome.length ? ` (including ${data.extraIncome.length} extra income source${data.extraIncome.length>1?'s':''})` : ''}.\n\nThis month you've spent **${sym}${fmt(expenses)}** which leaves you with **${sym}${fmt(savings)}** remaining.`;
    }
    if (msg.includes('advice') || msg.includes('recommend') || msg.includes('tip') || msg.includes('help')) {
      const insights = this.generateInsights(data);
      return `Here are my top recommendations for you:\n\n${insights.slice(0,3).map((i,n) => `${n+1}. ${i.text}`).join('\n\n')}`;
    }
    if (msg.includes('health') || msg.includes('score')) {
      return `Your current **Financial Health Score is ${health}/100** — ${health >= 80 ? '🟢 Excellent' : health >= 60 ? '🟡 Good, with room to improve' : health >= 40 ? '🟠 Fair — some action needed' : '🔴 Needs immediate attention'}.\n\nKey factors:\n• Savings rate: ${rate.toFixed(1)}%\n• Monthly surplus: ${sym}${fmt(savings)}\n• Active goals: ${data.goals.length}\n\nTo improve: ${health < 80 ? 'Reduce overspent categories and increase your savings goal contributions.' : 'Maintain current habits and consider investing your surplus.'}`;
    }
    if (msg.includes('goal') || msg.includes('target')) {
      if (!data.goals.length) return `You haven't set any savings goals yet. Click **Savings Goals** in the sidebar to create your first goal — I'll help project when you'll reach it!`;
      const g = data.goals[0];
      const monthsLeft = g.monthly > 0 ? Math.ceil((g.target - g.saved) / g.monthly) : Infinity;
      return `You have **${data.goals.length} savings goal${data.goals.length>1?'s':''}**.\n\nYour top goal: **${g.name}**\n• Target: ${sym}${fmt(g.target)}\n• Saved: ${sym}${fmt(g.saved)} (${((g.saved/g.target)*100).toFixed(1)}%)\n• Monthly contribution: ${sym}${fmt(g.monthly||0)}\n• ${monthsLeft === Infinity ? 'Set a monthly contribution to see your timeline' : `Projected completion: ~${monthsLeft} month${monthsLeft>1?'s':''}`}`;
    }
    if (msg.includes('spend') || msg.includes('category') || msg.includes('most')) {
      if (!Object.keys(catSpend).length) return `No expenses recorded yet this month. Add some transactions and I'll analyse your spending patterns!`;
      const top = Object.entries(catSpend).sort((a,b)=>b[1]-a[1])[0];
      const topCat = data.categories.find(c=>c.id===top[0]);
      return `Your highest spending category this month is **${topCat?.emoji||'📦'} ${topCat?.name||top[0]}** at **${sym}${fmt(top[1])}**.\n\nFull breakdown:\n${Object.entries(catSpend).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,amt]) => { const c=data.categories.find(x=>x.id===id); return `• ${c?.emoji||'📦'} ${c?.name||id}: ${sym}${fmt(amt)}`; }).join('\n')}`;
    }
    if (msg.includes('invest') || msg.includes('stock') || msg.includes('market')) {
      return `Based on your ${rate.toFixed(1)}% savings rate, here's my investment readiness assessment:\n\n${savings > 0 ? `✅ You have ${sym}${fmt(savings)} available this month after expenses.\n\n` : ''}**General guidance** (not financial advice):\n1. First build a 6-month emergency fund (${sym}${fmt(income*6)})\n2. Pay off high-interest debt first\n3. Then consider index funds or ETFs for long-term growth\n4. Diversify across asset classes\n\nWould you like me to analyse how much you could realistically invest each month?`;
    }
    if (msg.includes('debt') || msg.includes('loan') || msg.includes('credit')) {
      return `To manage debt effectively:\n\n1. **List all debts** by interest rate\n2. **Avalanche method**: Pay minimums on all, extra towards highest interest first\n3. **Snowball method**: Pay off smallest balances first for motivation\n\nWith your current surplus of **${sym}${fmt(savings)}**, you could potentially allocate **${sym}${fmt(Math.round(savings*0.5))}** per month to accelerate debt payoff while maintaining a basic emergency buffer.`;
    }
    // Default contextual response
    return `Thanks for asking! Based on your current financial data:\n\n• **Monthly income**: ${sym}${fmt(income)}\n• **Monthly expenses**: ${sym}${fmt(expenses)}\n• **Savings this month**: ${sym}${fmt(savings)}\n• **Health score**: ${health}/100\n\nYou can ask me about your savings rate, budget performance, spending by category, savings goals, or investment readiness. What would you like to know?`;
  },

  /* ── savings goal projection ── */
  goalProjection(goal) {
    if (!goal.monthly || goal.monthly <= 0) return null;
    const remaining = goal.target - goal.saved;
    if (remaining <= 0) return { months: 0, date: new Date().toLocaleDateString('en-US',{month:'short',year:'numeric'}) };
    const months = Math.ceil(remaining / goal.monthly);
    const date = new Date();
    date.setMonth(date.getMonth() + months);
    return { months, date: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) };
  },

  /* ── ticker message ── */
  tickerMessage(data) {
    const now = new Date();
    const income = this.totalIncome(data, now.getMonth(), now.getFullYear());
    const { expenses } = this.monthlyTotals(data, now.getMonth(), now.getFullYear());
    const sym = data.profile.currencySymbol || '$';
    const msgs = [
      `${sym}${fmt(income - expenses)} remaining this month`,
      `Savings rate: ${this.savingsRate(data, now.getMonth(), now.getFullYear()).toFixed(1)}%`,
      `Health score: ${this.healthScore(data)}/100`,
      `${data.transactions.length} transactions recorded`,
      data.goals.length ? `${data.goals.length} active savings goal${data.goals.length>1?'s':''}` : 'Set a savings goal in the Goals tab',
    ];
    return msgs[Math.floor(Math.random() * msgs.length)];
  }
};

// ══════════════════════════════════════════════════════════════
//  UTILITIES
// ══════════════════════════════════════════════════════════════
function fmt(n) {
  return Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function fmtFull(n, sym) {
  return (n < 0 ? '-' : '') + (sym||'$') + fmt(Math.abs(n));
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function monthName(m) {
  return ['January','February','March','April','May','June','July','August','September','October','November','December'][m];
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

function toast(msg, type = 'success') {
  const c = document.getElementById('toastContainer');
  if (!c) return;
  const icons = { success: '✓', error: '✕', warning: '⚠' };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${icons[type]||'ℹ'}</span> ${msg}`;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(20px)'; t.style.transition = 'all .3s'; setTimeout(() => t.remove(), 350); }, 3000);
}

function parseMarkdown(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');
}

// ══════════════════════════════════════════════════════════════
//  LOGIN PAGE
// ══════════════════════════════════════════════════════════════
if (document.getElementById('loginForm')) {
  initLoginPage();
}

function initLoginPage() {
  initParticles();

  // Check for existing user
  const existing = DB.load();
  if (existing?.profile?.name) {
    const block = document.getElementById('existingUserBlock');
    const nameEl = document.getElementById('existingName');
    if (block && nameEl) {
      block.style.display = 'block';
      nameEl.textContent = capitalize(existing.profile.name);
    }
  }

  // Load existing user
  document.getElementById('loadExistingBtn')?.addEventListener('click', () => {
    sessionStorage.setItem('finai_active', '1');
    window.location.href = 'dashboard.html';
  });

  // Currency symbol update
  const currSel = document.getElementById('currencyInput');
  const symEl = document.getElementById('currencySymbol');
  if (currSel && symEl) {
    currSel.addEventListener('change', () => {
      const opt = currSel.options[currSel.selectedIndex];
      symEl.textContent = CURRENCY_SYMBOLS[opt.value] || '$';
    });
  }

  // Form submit
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('nameInput').value.trim();
    const income = parseFloat(document.getElementById('incomeInput').value);
    const currency = document.getElementById('currencyInput').value;
    const role = document.getElementById('roleInput').value;
    let valid = true;

    if (!name) {
      document.getElementById('nameError').textContent = 'Please enter your name';
      document.getElementById('nameWrap').classList.add('error');
      valid = false;
    } else {
      document.getElementById('nameError').textContent = '';
      document.getElementById('nameWrap').classList.remove('error');
    }

    if (!income || income < 0) {
      document.getElementById('incomeError').textContent = 'Please enter a valid monthly income';
      document.getElementById('incomeWrap').classList.add('error');
      valid = false;
    } else {
      document.getElementById('incomeError').textContent = '';
      document.getElementById('incomeWrap').classList.remove('error');
    }

    if (!valid) return;

    const btn = document.getElementById('loginBtn');
    const btnText = document.getElementById('btnText');
    const spinner = document.getElementById('btnSpinner');
    const arrow = document.getElementById('btnArrow');
    btn.disabled = true;
    btnText.style.display = 'none';
    spinner.style.display = 'block';
    arrow.style.display = 'none';

    await new Promise(r => setTimeout(r, 1200));

    const profile = {
      name, role: role || 'Financial Professional', income,
      currency, currencySymbol: CURRENCY_SYMBOLS[currency] || '$'
    };
    const data = createDefaultData(profile);
    DB.save(data);
    sessionStorage.setItem('finai_active', '1');
    window.location.href = 'dashboard.html';
  });
}

// ══════════════════════════════════════════════════════════════
//  DASHBOARD PAGE
// ══════════════════════════════════════════════════════════════
if (document.getElementById('page-dashboard')) {
  initDashboard();
}

let APP_DATA = null; // global mutable state
let SELECTED_EMOJIS = ['🍔'];
let SELECTED_COLOR = '#3b82f6';
let MODAL_TX_TYPE = 'expense';

function initDashboard() {
  // Load data
  APP_DATA = DB.load();
  if (!APP_DATA || !sessionStorage.getItem('finai_active')) {
    window.location.href = 'login.html';
    return;
  }

  // Set user info in UI
  const p = APP_DATA.profile;
  const initials = capitalize(p.name).charAt(0);
  ['sideAvatar', 'topAvatar'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = initials; });
  setText('sideUserName', capitalize(p.name));
  setText('sideUserRole', p.role);
  setText('sideAIStatus', `${p.currencySymbol}${fmt(p.income)}/mo income`);

  // Navigation
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(item.dataset.page);
    });
  });
  document.querySelectorAll('[data-page]').forEach(el => {
    if (el.tagName === 'BUTTON') {
      el.addEventListener('click', () => navigateTo(el.dataset.page));
    }
  });

  // Hamburger
  const ham = document.getElementById('hamburger');
  const sidebar = document.getElementById('sidebar');
  if (ham) ham.addEventListener('click', () => sidebar?.classList.toggle('open'));
  document.addEventListener('click', e => {
    if (sidebar && !sidebar.contains(e.target) && !ham?.contains(e.target)) sidebar.classList.remove('open');
  });

  // Quick add button
  document.getElementById('quickAddBtn')?.addEventListener('click', () => openTxModal());

  // AI ticker
  startTicker();

  // Modals
  setupTxModal();
  setupCatModal();
  setupGoalModal();

  // Settings
  renderSettings();

  // Data management
  renderDataMgmt();

  // Initial render
  renderAll();

  // Auto-save every 30s
  setInterval(saveAndRefresh, 30000);
}

function saveAndRefresh() {
  DB.save(APP_DATA);
}

function renderAll() {
  DB.save(APP_DATA);
  renderKPIs();
  renderBudgetBars();
  renderSpendDonut();
  renderRecentTx();
  renderAIInsights();
  renderBudgetPage();
  renderTransactionsPage();
  renderGoalsPage();
  renderAnalyticsPage();
  renderAdvisorSidebar();
  updateAdvisorBadge();
}

// ── Navigation ────────────────────────────────────────────────
function navigateTo(page) {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pg = document.getElementById(`page-${page}`);
  if (pg) pg.classList.add('active');
  const titles = { dashboard:'Dashboard', budget:'Budget', transactions:'Transactions', goals:'Savings Goals', analytics:'Analytics', advisor:'AI Advisor', settings:'Settings' };
  setText('pageTitle', titles[page] || page);
  setText('pageBreadcrumb', titles[page] || page);
  sidebar?.classList.remove('open');
  if (page === 'advisor') renderAdvisorPage();
  if (page === 'analytics') setTimeout(renderAnalyticsPage, 50);
}

// ── KPIs ──────────────────────────────────────────────────────
function renderKPIs() {
  const now = new Date();
  const income = AIEngine.totalIncome(APP_DATA, now.getMonth(), now.getFullYear());
  const { expenses } = AIEngine.monthlyTotals(APP_DATA, now.getMonth(), now.getFullYear());
  const savings = income - expenses;
  const rate = AIEngine.savingsRate(APP_DATA, now.getMonth(), now.getFullYear());
  const health = AIEngine.healthScore(APP_DATA);
  const sym = APP_DATA.profile.currencySymbol;

  const kpis = [
    {
      label: 'Monthly Income', val: `${sym}${fmt(income)}`,
      sub: `Salary + ${APP_DATA.extraIncome.filter(ei=>{ const d=new Date(ei.date); return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();}).length} extra sources`,
      icon: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>',
      color: '#10b981', badge: null, delay: 0
    },
    {
      label: 'Spent This Month', val: `${sym}${fmt(expenses)}`,
      sub: `${((expenses/Math.max(income,1))*100).toFixed(0)}% of income`,
      icon: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
      color: expenses > income ? '#ef4444' : '#f59e0b',
      badge: expenses > income ? { text:'Over budget', cls:'kpi-neg' } : null, delay: 1
    },
    {
      label: 'Savings This Month', val: `${sym}${fmt(Math.abs(savings))}`,
      sub: `${rate.toFixed(1)}% savings rate`,
      icon: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0016.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 002 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
      color: savings >= 0 ? '#00f5d4' : '#ef4444',
      badge: { text: savings >= 0 ? `+${rate.toFixed(1)}%` : 'Deficit', cls: savings >= 0 ? 'kpi-pos' : 'kpi-neg' }, delay: 2
    },
    {
      label: 'Health Score', val: `${health}`,
      sub: health >= 80 ? 'Excellent shape' : health >= 60 ? 'Good, improving' : health >= 40 ? 'Needs attention' : 'Action required',
      icon: '<path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
      color: health >= 70 ? '#10b981' : health >= 50 ? '#f59e0b' : '#ef4444',
      badge: { text:`${health}/100`, cls: health>=70?'kpi-pos':health>=50?'kpi-warn':'kpi-neg' }, delay: 3
    }
  ];

  const grid = document.getElementById('kpiGrid');
  if (!grid) return;
  grid.innerHTML = kpis.map((k,i) => `
    <div class="kpi-card" style="--kc:${k.color};animation-delay:${k.delay*0.08}s">
      <div class="kpi-top">
        <div class="kpi-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${k.icon}</svg>
        </div>
        ${k.badge ? `<span class="kpi-badge ${k.badge.cls}">${k.badge.text}</span>` : ''}
      </div>
      <div class="kpi-val">${k.val}</div>
      <div class="kpi-lbl">${k.label}</div>
      <div class="kpi-sub">${k.sub}</div>
    </div>
  `).join('');
}

// ── Budget Bars ───────────────────────────────────────────────
function renderBudgetBars() {
  const now = new Date();
  const catSpend = AIEngine.categorySpending(APP_DATA, now.getMonth(), now.getFullYear());
  const sym = APP_DATA.profile.currencySymbol;
  const container = document.getElementById('budgetBars');
  const monthEl = document.getElementById('budgetMonth');
  if (!container) return;
  if (monthEl) monthEl.textContent = monthName(now.getMonth()) + ' ' + now.getFullYear();

  const cats = APP_DATA.categories.filter(c => c.limit > 0);
  if (!cats.length) { container.innerHTML = '<p style="color:var(--text3);font-size:13px;text-align:center;padding:20px">Add budget categories to see this chart</p>'; return; }

  container.innerHTML = cats.map(cat => {
    const spent = catSpend[cat.id] || 0;
    const pct = cat.limit > 0 ? Math.min(100, (spent / cat.limit) * 100) : 0;
    const over = spent > cat.limit;
    const color = pct >= 100 ? '#ef4444' : pct >= 85 ? '#f59e0b' : cat.color;
    return `
      <div class="budget-bar-item">
        <div class="bb-header">
          <div class="bb-name"><span class="bb-emoji">${cat.emoji}</span>${cat.name}</div>
          <div>
            <span class="bb-amounts">${sym}${fmt(spent)} / ${sym}${fmt(cat.limit)}</span>
            <span class="bb-pct ${over ? 'kpi-neg' : pct > 80 ? 'kpi-warn' : 'kpi-pos'}">${pct.toFixed(0)}%</span>
          </div>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
      </div>
    `;
  }).join('');
}

// ── Spend Donut ───────────────────────────────────────────────
function renderSpendDonut() {
  const now = new Date();
  const catSpend = AIEngine.categorySpending(APP_DATA, now.getMonth(), now.getFullYear());
  const entries = Object.entries(catSpend).filter(([,v]) => v > 0).sort((a,b) => b[1]-a[1]);
  const total = entries.reduce((s,[,v]) => s+v, 0);
  const sym = APP_DATA.profile.currencySymbol;
  const svg = document.getElementById('spendDonut');
  const legend = document.getElementById('spendLegend');
  if (!svg) return;

  if (!entries.length) {
    svg.innerHTML = `<text x="110" y="85" text-anchor="middle" fill="rgba(228,236,247,0.3)" font-size="13" font-family="Outfit">No expenses yet</text>`;
    if (legend) legend.innerHTML = '';
    return;
  }

  const cx=110, cy=80, rx=65, ry=40, ird=.56, depth=10;
  const innerRx=rx*ird, innerRy=ry*ird;
  const toE = (a,rX,rY) => ({x:cx+rX*Math.cos(a), y:cy+rY*Math.sin(a)});

  let cum = 0;
  const slices = entries.map(([id,val]) => {
    const cat = APP_DATA.categories.find(c=>c.id===id)||{color:'#94a3b8',name:id};
    const frac = val/total;
    const start = cum*2*Math.PI - Math.PI/2;
    const end = start + frac*2*Math.PI;
    cum += frac;
    return { id, val, frac, start, end, color: cat.color, name: cat.name };
  });

  let html = '';
  slices.forEach(s => {
    const oS=toE(s.start,rx,ry), oE=toE(s.end,rx,ry);
    const la=s.frac>.5?1:0;
    const mid=(s.start+s.end)/2;
    if (Math.sin(mid) > -.2) {
      html += `<path d="M${oS.x},${oS.y} A${rx},${ry} 0 ${la} 1 ${oE.x},${oE.y} L${oE.x},${oE.y+depth} A${rx},${ry} 0 ${la} 0 ${oS.x},${oS.y+depth} Z" fill="${s.color}" opacity=".4"/>`;
    }
  });
  slices.forEach(s => {
    const oS=toE(s.start,rx,ry), oE=toE(s.end,rx,ry);
    const iS=toE(s.start,innerRx,innerRy), iE=toE(s.end,innerRx,innerRy);
    const la=s.frac>.5?1:0;
    html += `<path d="M${oS.x},${oS.y} A${rx},${ry} 0 ${la} 1 ${oE.x},${oE.y} L${iE.x},${iE.y} A${innerRx},${innerRy} 0 ${la} 0 ${iS.x},${iS.y} Z" fill="${s.color}" opacity=".9"><title>${s.name}: ${sym}${fmt(s.val)}</title></path>`;
  });
  html += `<text x="${cx}" y="${cy-5}" text-anchor="middle" fill="white" font-size="12" font-weight="700" font-family="Outfit">${sym}${fmt(total)}</text>`;
  html += `<text x="${cx}" y="${cy+9}" text-anchor="middle" fill="rgba(228,236,247,0.4)" font-size="8" font-family="Outfit">total spent</text>`;
  svg.innerHTML = html;

  if (legend) {
    legend.innerHTML = entries.slice(0,5).map(([id,val]) => {
      const cat = APP_DATA.categories.find(c=>c.id===id)||{color:'#94a3b8',name:id,emoji:'📦'};
      return `<div class="spend-legend-row">
        <div class="sld" style="background:${cat.color}"></div>
        <span class="sln">${cat.emoji} ${cat.name}</span>
        <span class="slv">${sym}${fmt(val)}</span>
        <span class="slp">${((val/total)*100).toFixed(0)}%</span>
      </div>`;
    }).join('');
  }
}

// ── Recent Transactions ───────────────────────────────────────
function renderRecentTx() {
  const el = document.getElementById('recentTxList');
  if (!el) return;
  const sym = APP_DATA.profile.currencySymbol;
  const txs = [...APP_DATA.transactions].sort((a,b) => new Date(b.date)-new Date(a.date)).slice(0,6);
  if (!txs.length) { el.innerHTML = '<p style="color:var(--text3);font-size:12px;text-align:center;padding:16px">No transactions yet</p>'; return; }
  el.innerHTML = txs.map(tx => {
    const cat = APP_DATA.categories.find(c=>c.id===tx.category);
    return `
      <div class="tx-item">
        <div class="tx-emoji" style="background:${cat?.color||'#334155'}22">${cat?.emoji||'💳'}</div>
        <div class="tx-info">
          <div class="tx-desc">${tx.description}</div>
          <div class="tx-meta">${tx.category ? (cat?.name||tx.category) : ''} · ${new Date(tx.date).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</div>
        </div>
        <div class="tx-amt ${tx.type==='expense'?'tx-exp':'tx-inc'}">${tx.type==='expense'?'-':'+'}${sym}${fmt(tx.amount)}</div>
      </div>
    `;
  }).join('');
}

// ── AI Insights ───────────────────────────────────────────────
function renderAIInsights() {
  const el = document.getElementById('aiInsightsList');
  if (!el) return;
  const insights = AIEngine.generateInsights(APP_DATA);
  const dotColors = { tip:'#00f5d4', warn:'#f59e0b', alert:'#ef4444', good:'#10b981' };
  el.innerHTML = insights.map(i => `
    <div class="ai-insight-item ${i.type}">
      <div class="ai-dot" style="background:${dotColors[i.type]};box-shadow:0 0 6px ${dotColors[i.type]}60"></div>
      <div>
        <div class="ai-insight-text">${i.text}</div>
      </div>
    </div>
  `).join('');
}

// ── Budget Page ───────────────────────────────────────────────
function renderBudgetPage() {
  renderBudgetCategoryList();
  renderIncomeSummary();
  renderExtraIncomeList();
}

function renderBudgetCategoryList() {
  const el = document.getElementById('budgetCategoryList');
  if (!el) return;
  const now = new Date();
  const catSpend = AIEngine.categorySpending(APP_DATA, now.getMonth(), now.getFullYear());
  const sym = APP_DATA.profile.currencySymbol;

  el.innerHTML = APP_DATA.categories.map(cat => {
    const spent = catSpend[cat.id] || 0;
    const pct = cat.limit > 0 ? Math.min(100, (spent/cat.limit)*100) : 0;
    const color = pct>=100?'#ef4444':pct>=85?'#f59e0b':cat.color;
    return `
      <div class="cat-item">
        <div class="cat-emoji-badge" style="background:${cat.color}22">${cat.emoji}</div>
        <div class="cat-info">
          <div class="cat-name">${cat.name}</div>
          <div class="cat-spent">${sym}${fmt(spent)} / ${sym}${fmt(cat.limit)} limit</div>
          <div class="cat-mini-bar"><div class="cat-mini-fill" style="width:${pct}%;background:${color}"></div></div>
        </div>
        <span class="cat-limit-badge ${pct>=100?'kpi-neg':pct>=85?'kpi-warn':'kpi-pos'}">${pct.toFixed(0)}%</span>
        <button class="cat-edit-btn" data-catid="${cat.id}" title="Edit limit">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="cat-del-btn" data-catid="${cat.id}" title="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>
        </button>
      </div>
    `;
  }).join('');

  // Edit handler
  el.querySelectorAll('.cat-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = APP_DATA.categories.find(c=>c.id===btn.dataset.catid);
      if (!cat) return;
      const newLimit = prompt(`New monthly limit for ${cat.emoji} ${cat.name} (${sym})?`, cat.limit);
      if (newLimit !== null && !isNaN(parseFloat(newLimit))) {
        cat.limit = parseFloat(newLimit);
        renderAll();
        toast(`${cat.name} limit updated to ${sym}${fmt(cat.limit)}`);
      }
    });
  });

  // Delete handler
  el.querySelectorAll('.cat-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = APP_DATA.categories.find(c=>c.id===btn.dataset.catid);
      if (!cat) return;
      if (confirm(`Delete category "${cat.name}"? This won't delete transactions.`)) {
        APP_DATA.categories = APP_DATA.categories.filter(c=>c.id!==btn.dataset.catid);
        renderAll();
        toast(`${cat.name} deleted`, 'warning');
      }
    });
  });
}

document.getElementById('addCategoryBtn')?.addEventListener('click', openCatModal);

function renderIncomeSummary() {
  const el = document.getElementById('incomeSummary');
  if (!el) return;
  const now = new Date();
  const baseIncome = APP_DATA.profile.income;
  const extra = APP_DATA.extraIncome.filter(ei => { const d=new Date(ei.date); return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();});
  const extraTotal = extra.reduce((s,ei)=>s+ei.amount,0);
  const total = baseIncome + extraTotal;
  const sym = APP_DATA.profile.currencySymbol;
  const { expenses } = AIEngine.monthlyTotals(APP_DATA, now.getMonth(), now.getFullYear());

  el.innerHTML = [
    { label: 'Base Monthly Salary', val: `${sym}${fmt(baseIncome)}`, color: '#10b981' },
    { label: 'Extra Income (this month)', val: `+${sym}${fmt(extraTotal)}`, color: '#00f5d4' },
    { label: 'Total Income', val: `${sym}${fmt(total)}`, color: '#10b981' },
    { label: 'Total Expenses', val: `-${sym}${fmt(expenses)}`, color: '#ef4444' },
    { label: 'Net Remaining', val: `${sym}${fmt(total-expenses)}`, color: total-expenses>=0?'#10b981':'#ef4444' },
  ].map(r => `
    <div class="income-summary-row">
      <span class="isr-label">${r.label}</span>
      <span class="isr-val" style="color:${r.color}">${r.val}</span>
    </div>
  `).join('');
}

function renderExtraIncomeList() {
  const el = document.getElementById('extraIncomeList');
  if (!el) return;
  const now = new Date();
  const sym = APP_DATA.profile.currencySymbol;
  const items = APP_DATA.extraIncome.filter(ei => {
    const d = new Date(ei.date);
    return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
  });
  el.innerHTML = items.map(ei => `
    <div class="extra-income-item">
      <span style="font-size:13px;color:var(--text2)">${ei.description}</span>
      <div style="display:flex;align-items:center;gap:8px">
        <span style="font-size:14px;font-weight:700;color:#10b981;font-family:var(--mono)">+${sym}${fmt(ei.amount)}</span>
        <button class="ei-del" data-eid="${ei.id}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    </div>
  `).join('');
  el.querySelectorAll('.ei-del').forEach(btn => {
    btn.addEventListener('click', () => {
      APP_DATA.extraIncome = APP_DATA.extraIncome.filter(ei=>ei.id!==btn.dataset.eid);
      renderAll();
      toast('Extra income removed', 'warning');
    });
  });
}

document.getElementById('addExtraIncomeBtn')?.addEventListener('click', () => {
  const desc = document.getElementById('extraIncomeDesc')?.value.trim();
  const amt = parseFloat(document.getElementById('extraIncomeAmt')?.value);
  if (!desc || isNaN(amt) || amt<=0) { toast('Enter a description and amount', 'error'); return; }
  APP_DATA.extraIncome.push({ id:uid(), description:desc, amount:amt, date:todayStr() });
  document.getElementById('extraIncomeDesc').value = '';
  document.getElementById('extraIncomeAmt').value = '';
  renderAll();
  toast(`Extra income +${APP_DATA.profile.currencySymbol}${fmt(amt)} added!`);
});

// ── Transactions Page ─────────────────────────────────────────
function renderTransactionsPage() {
  const search = (document.getElementById('txSearch')?.value||'').toLowerCase();
  const catFilter = document.getElementById('txCatFilter')?.value||'';
  const typeFilter = document.getElementById('txTypeFilter')?.value||'';
  const sym = APP_DATA.profile.currencySymbol;

  // Populate category filter
  const catSel = document.getElementById('txCatFilter');
  if (catSel && catSel.options.length <= 1) {
    APP_DATA.categories.forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat.id; opt.textContent = `${cat.emoji} ${cat.name}`;
      catSel.appendChild(opt);
    });
  }

  let txs = [...APP_DATA.transactions].sort((a,b) => new Date(b.date)-new Date(a.date));
  if (search) txs = txs.filter(t => t.description.toLowerCase().includes(search) || (t.notes||'').toLowerCase().includes(search));
  if (catFilter) txs = txs.filter(t => t.category === catFilter);
  if (typeFilter) txs = txs.filter(t => t.type === typeFilter);

  const tbody = document.getElementById('txTableBody');
  const empty = document.getElementById('txEmpty');
  if (!tbody) return;

  if (!txs.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = 'flex';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = txs.map(tx => {
    const cat = APP_DATA.categories.find(c=>c.id===tx.category);
    return `
      <tr>
        <td style="color:var(--text3);font-family:var(--mono);font-size:11px">${new Date(tx.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</td>
        <td style="font-weight:500"><div style="display:flex;align-items:center;gap:8px">${cat?`<span style="font-size:15px">${cat.emoji}</span>`:''}<span>${tx.description}</span></div>${tx.notes?`<div style="font-size:10px;color:var(--text3);margin-top:2px">${tx.notes}</div>`:''}</td>
        <td>${cat?`<span style="color:var(--text2);font-size:12px">${cat.name}</span>`:'-'}</td>
        <td><span class="badge ${tx.type==='expense'?'badge-exp':'badge-inc'}">${tx.type}</span></td>
        <td style="font-family:var(--mono);font-weight:700;color:${tx.type==='expense'?'var(--red)':'var(--green)'}">${tx.type==='expense'?'-':'+'}${sym}${fmt(tx.amount)}</td>
        <td><button class="del-tx-btn" data-txid="${tx.id}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>
        </button></td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.del-tx-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this transaction?')) {
        APP_DATA.transactions = APP_DATA.transactions.filter(t=>t.id!==btn.dataset.txid);
        renderAll();
        toast('Transaction deleted', 'warning');
      }
    });
  });
}

// Filters live
['txSearch','txCatFilter','txTypeFilter'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', renderTransactionsPage);
  document.getElementById(id)?.addEventListener('change', renderTransactionsPage);
});

document.getElementById('openAddTxBtn')?.addEventListener('click', openTxModal);

// ── Goals Page ────────────────────────────────────────────────
function renderGoalsPage() {
  const el = document.getElementById('goalsList');
  const empty = document.getElementById('goalsEmpty');
  const projEl = document.getElementById('savingsProjection');
  if (!el) return;
  const sym = APP_DATA.profile.currencySymbol;

  if (!APP_DATA.goals.length) {
    el.innerHTML = '';
    if (empty) empty.style.display = 'flex';
  } else {
    if (empty) empty.style.display = 'none';
    el.innerHTML = APP_DATA.goals.map(g => {
      const pct = Math.min(100, (g.saved/Math.max(g.target,1))*100);
      const proj = AIEngine.goalProjection(g);
      const color = pct >= 100 ? '#10b981' : pct >= 60 ? '#00f5d4' : '#7c3aed';
      return `
        <div class="goal-item">
          <div class="goal-header">
            <div class="goal-name">${g.emoji||'🎯'} ${g.name}</div>
            <div class="goal-pct" style="color:${color}">${pct.toFixed(1)}%</div>
          </div>
          <div class="goal-track"><div class="goal-fill" style="width:${pct}%;background:${color}"></div></div>
          <div class="goal-footer">
            <div class="goal-amounts">${sym}${fmt(g.saved)} saved of ${sym}${fmt(g.target)}</div>
            ${proj ? `<div class="goal-eta">~${proj.months > 0 ? proj.months + ' months · ' + proj.date : 'Goal reached!'}</div>` : '<div class="goal-eta">Set monthly amount</div>'}
          </div>
          ${g.monthly ? `<div style="font-size:10px;color:var(--text3);margin-top:6px">${sym}${fmt(g.monthly)}/month contribution</div>` : ''}
          <div class="goal-actions">
            <button class="goal-deposit-btn" data-gid="${g.id}">+ Deposit</button>
            <button class="goal-del-btn" data-gid="${g.id}">Delete</button>
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('.goal-deposit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const g = APP_DATA.goals.find(x=>x.id===btn.dataset.gid);
        if (!g) return;
        const amt = prompt(`Deposit to "${g.name}" (${sym})?`);
        if (amt !== null && !isNaN(parseFloat(amt)) && parseFloat(amt) > 0) {
          g.saved += parseFloat(amt);
          if (g.saved >= g.target) toast(`🎉 Goal "${g.name}" completed!`);
          else toast(`${sym}${fmt(parseFloat(amt))} added to ${g.name}!`);
          renderAll();
        }
      });
    });

    el.querySelectorAll('.goal-del-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const g = APP_DATA.goals.find(x=>x.id===btn.dataset.gid);
        if (confirm(`Delete goal "${g?.name}"?`)) {
          APP_DATA.goals = APP_DATA.goals.filter(x=>x.id!==btn.dataset.gid);
          renderAll();
          toast('Goal deleted', 'warning');
        }
      });
    });
  }

  // Projection panel
  if (projEl) {
    const now = new Date();
    const income = AIEngine.totalIncome(APP_DATA, now.getMonth(), now.getFullYear());
    const { expenses } = AIEngine.monthlyTotals(APP_DATA, now.getMonth(), now.getFullYear());
    const surplus = income - expenses;
    const totalSaved = APP_DATA.goals.reduce((s,g)=>s+g.saved,0);
    const totalTarget = APP_DATA.goals.reduce((s,g)=>s+g.target,0);
    projEl.innerHTML = [
      { label:'Total Saved (all goals)', val:`${sym}${fmt(totalSaved)}`, color:'#00f5d4', sub:'across all goals' },
      { label:'Total Target', val:`${sym}${fmt(totalTarget)}`, color:'var(--text)', sub:'combined goal targets' },
      { label:'Monthly Surplus Available', val:`${sym}${fmt(Math.max(0,surplus))}`, color:surplus>0?'#10b981':'#ef4444', sub:'for new contributions' },
      { label:'Months to All Goals', val: APP_DATA.goals.length && surplus>0 ? `~${Math.ceil((totalTarget-totalSaved)/Math.max(surplus,1))} months` : 'N/A', color:'#7c3aed', sub:'at current savings rate' },
    ].map(r => `
      <div class="projection-stat">
        <div class="ps-label">${r.label}</div>
        <div class="ps-val" style="color:${r.color}">${r.val}</div>
        <div class="ps-sub">${r.sub}</div>
      </div>
    `).join('');
  }
}

document.getElementById('addGoalBtn')?.addEventListener('click', openGoalModal);

// ── Analytics Page ────────────────────────────────────────────
function renderAnalyticsPage() {
  renderTrendChart();
  renderTopCategories();
  renderIncomeVsExp();
  renderSavingsRateChart();
  renderHealthScore();
}

function renderTrendChart() {
  const svg = document.getElementById('trendChart');
  if (!svg) return;
  const now = new Date();
  const months = Array.from({length:6},(_,i) => {
    const d = new Date(now.getFullYear(), now.getMonth()-5+i);
    return { month: d.getMonth(), year: d.getFullYear(), label: monthName(d.getMonth()).slice(0,3) };
  });
  const sym = APP_DATA.profile.currencySymbol;
  const W=700, H=160, padX=40, padY=20;
  const dataExp = months.map(m => AIEngine.monthlyTotals(APP_DATA, m.month, m.year).expenses);
  const dataInc = months.map(m => AIEngine.totalIncome(APP_DATA, m.month, m.year));
  const maxVal = Math.max(...dataExp, ...dataInc, 1);

  const xPos = (i) => padX + i * ((W - padX*2) / (months.length-1));
  const yPos = (v) => H - padY - (v/maxVal)*(H-padY*2);

  let html = '';
  // Grid
  for (let i=0; i<=4; i++) {
    const y = padY + i*(H-padY*2)/4;
    html += `<line x1="${padX}" y1="${y}" x2="${W-padX}" y2="${y}" stroke="rgba(255,255,255,.05)" stroke-width="1"/>`;
    html += `<text x="${padX-5}" y="${y+4}" text-anchor="end" fill="rgba(228,236,247,.3)" font-size="9" font-family="Outfit">${sym}${fmt(maxVal - (i/4)*maxVal)}</text>`;
  }

  // Income area
  const incPts = months.map((_,i) => `${xPos(i)},${yPos(dataInc[i])}`).join(' ');
  const incArea = `M${xPos(0)},${yPos(dataInc[0])} ${months.slice(1).map((_,i)=>`L${xPos(i+1)},${yPos(dataInc[i+1])}`).join(' ')} L${xPos(months.length-1)},${H-padY} L${xPos(0)},${H-padY} Z`;
  html += `<defs><linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity=".25"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/></linearGradient></defs>`;
  html += `<path d="${incArea}" fill="url(#incGrad)"/>`;
  html += `<polyline points="${incPts}" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Expense area
  const expPts = months.map((_,i) => `${xPos(i)},${yPos(dataExp[i])}`).join(' ');
  const expArea = `M${xPos(0)},${yPos(dataExp[0])} ${months.slice(1).map((_,i)=>`L${xPos(i+1)},${yPos(dataExp[i+1])}`).join(' ')} L${xPos(months.length-1)},${H-padY} L${xPos(0)},${H-padY} Z`;
  html += `<defs><linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ef4444" stop-opacity=".2"/><stop offset="100%" stop-color="#ef4444" stop-opacity="0"/></linearGradient></defs>`;
  html += `<path d="${expArea}" fill="url(#expGrad)"/>`;
  html += `<polyline points="${expPts}" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Dots + labels
  months.forEach((m,i) => {
    html += `<circle cx="${xPos(i)}" cy="${yPos(dataInc[i])}" r="4" fill="#10b981"/>`;
    html += `<circle cx="${xPos(i)}" cy="${yPos(dataExp[i])}" r="4" fill="#ef4444"/>`;
    html += `<text x="${xPos(i)}" y="${H-2}" text-anchor="middle" fill="rgba(228,236,247,.4)" font-size="10" font-family="Outfit">${m.label}</text>`;
  });

  // Legend
  html += `<circle cx="${W-110}" cy="14" r="4" fill="#10b981"/>`;
  html += `<text x="${W-103}" y="18" fill="rgba(228,236,247,.6)" font-size="10" font-family="Outfit">Income</text>`;
  html += `<circle cx="${W-60}" cy="14" r="4" fill="#ef4444"/>`;
  html += `<text x="${W-53}" y="18" fill="rgba(228,236,247,.6)" font-size="10" font-family="Outfit">Expenses</text>`;

  svg.innerHTML = html;
}

function renderTopCategories() {
  const el = document.getElementById('topCategories');
  if (!el) return;
  const now = new Date();
  const catSpend = AIEngine.categorySpending(APP_DATA, now.getMonth(), now.getFullYear());
  const sym = APP_DATA.profile.currencySymbol;
  const entries = Object.entries(catSpend).sort((a,b)=>b[1]-a[1]).slice(0,6);
  const maxVal = entries[0]?.[1]||1;
  if (!entries.length) { el.innerHTML = '<p style="color:var(--text3);font-size:12px;text-align:center;padding:20px">No expenses recorded</p>'; return; }
  el.innerHTML = entries.map(([id,amt]) => {
    const cat = APP_DATA.categories.find(c=>c.id===id)||{name:id,emoji:'📦',color:'#94a3b8'};
    const w = (amt/maxVal)*100;
    return `
      <div class="top-cat-item">
        <span class="tci-emoji">${cat.emoji}</span>
        <div style="flex:1">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="tci-name">${cat.name}</span>
            <span class="tci-amt">${sym}${fmt(amt)}</span>
          </div>
          <div class="tci-bar" style="width:${w}%;background:${cat.color}"></div>
        </div>
      </div>
    `;
  }).join('');
}

function renderIncomeVsExp() {
  const svg = document.getElementById('incomeVsExp');
  if (!svg) return;
  const now = new Date();
  const months = Array.from({length:4},(_,i) => {
    const d = new Date(now.getFullYear(), now.getMonth()-3+i);
    return { month: d.getMonth(), year: d.getFullYear(), label: monthName(d.getMonth()).slice(0,3) };
  });
  const W=300, H=160, bW=24, gap=6;
  const data = months.map(m => ({
    label: m.label,
    income: AIEngine.totalIncome(APP_DATA, m.month, m.year),
    expenses: AIEngine.monthlyTotals(APP_DATA, m.month, m.year).expenses
  }));
  const maxVal = Math.max(...data.flatMap(d=>[d.income,d.expenses]),1);
  const groupW = bW*2+gap;
  const totalGroupW = data.length*groupW;
  const startX = (W-totalGroupW)/2;

  let html = `<line x1="0" y1="${H-24}" x2="${W}" y2="${H-24}" stroke="rgba(255,255,255,.06)" stroke-width="1"/>`;
  data.forEach((d,i) => {
    const x = startX + i*groupW;
    const ih = Math.max(2,(d.income/maxVal)*(H-40));
    const eh = Math.max(2,(d.expenses/maxVal)*(H-40));
    html += `<rect x="${x}" y="${H-24-ih}" width="${bW}" height="${ih}" rx="3" fill="#10b981" opacity=".8"><title>${d.label} Income</title></rect>`;
    html += `<rect x="${x+bW+2}" y="${H-24-eh}" width="${bW}" height="${eh}" rx="3" fill="#ef4444" opacity=".8"><title>${d.label} Expenses</title></rect>`;
    html += `<text x="${x+bW}" y="${H-2}" text-anchor="middle" fill="rgba(228,236,247,.35)" font-size="9" font-family="Outfit">${d.label}</text>`;
  });
  html += `<circle cx="12" cy="10" r="4" fill="#10b981"/><text x="18" y="14" fill="rgba(228,236,247,.5)" font-size="9" font-family="Outfit">Income</text>`;
  html += `<circle cx="60" cy="10" r="4" fill="#ef4444"/><text x="66" y="14" fill="rgba(228,236,247,.5)" font-size="9" font-family="Outfit">Expenses</text>`;
  svg.innerHTML = html;
}

function renderSavingsRateChart() {
  const svg = document.getElementById('savingsRateChart');
  if (!svg) return;
  const now = new Date();
  const months = Array.from({length:6},(_,i) => {
    const d = new Date(now.getFullYear(), now.getMonth()-5+i);
    return { month: d.getMonth(), year: d.getFullYear(), label: monthName(d.getMonth()).slice(0,3) };
  });
  const rates = months.map(m => AIEngine.savingsRate(APP_DATA, m.month, m.year));
  const W=300, H=120, padX=30, padY=15;

  const xPos = (i) => padX + i*((W-padX*2)/(months.length-1));
  const yPos = (v) => H - padY - (v/100)*(H-padY*2);

  let html = '';
  // 20% guideline
  const y20 = yPos(20);
  html += `<line x1="${padX}" y1="${y20}" x2="${W-padX}" y2="${y20}" stroke="rgba(0,245,212,.2)" stroke-width="1" stroke-dasharray="4"/>`;
  html += `<text x="${W-padX+3}" y="${y20+4}" fill="rgba(0,245,212,.4)" font-size="8" font-family="Outfit">20%</text>`;

  const pts = months.map((_,i) => `${xPos(i)},${yPos(rates[i])}`).join(' ');
  const area = `M${xPos(0)},${yPos(rates[0])} ${months.slice(1).map((_,i)=>`L${xPos(i+1)},${yPos(rates[i+1])}`).join(' ')} L${xPos(months.length-1)},${H-padY} L${xPos(0)},${H-padY} Z`;
  html += `<defs><linearGradient id="rateGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#00f5d4" stop-opacity=".25"/><stop offset="100%" stop-color="#00f5d4" stop-opacity="0"/></linearGradient></defs>`;
  html += `<path d="${area}" fill="url(#rateGrad)"/>`;
  html += `<polyline points="${pts}" fill="none" stroke="#00f5d4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  months.forEach((m,i) => {
    html += `<circle cx="${xPos(i)}" cy="${yPos(rates[i])}" r="3.5" fill="#00f5d4"/>`;
    html += `<text x="${xPos(i)}" y="${H-2}" text-anchor="middle" fill="rgba(228,236,247,.35)" font-size="8" font-family="Outfit">${m.label}</text>`;
  });
  svg.innerHTML = html;
}

function renderHealthScore() {
  const el = document.getElementById('healthScorePanel');
  if (!el) return;
  const score = AIEngine.healthScore(APP_DATA);
  const color = score>=80?'#10b981':score>=60?'#00f5d4':score>=40?'#f59e0b':'#ef4444';
  const label = score>=80?'Excellent':score>=60?'Good':score>=40?'Fair':'Needs Work';
  const now = new Date();
  const income = AIEngine.totalIncome(APP_DATA, now.getMonth(), now.getFullYear());
  const { expenses } = AIEngine.monthlyTotals(APP_DATA, now.getMonth(), now.getFullYear());
  const rate = AIEngine.savingsRate(APP_DATA, now.getMonth(), now.getFullYear());
  el.innerHTML = `
    <div class="health-score-wrap">
      <div class="hs-score" style="color:${color}">${score}</div>
      <div class="hs-label">${label} Financial Health</div>
    </div>
    <div class="hs-breakdown">
      ${[
        { label:'Income vs Expenses', val:`${((expenses/Math.max(income,1))*100).toFixed(0)}% utilised`, color:expenses<income?'var(--green)':'var(--red)' },
        { label:'Savings Rate', val:`${rate.toFixed(1)}%`, color:rate>=20?'var(--green)':rate>=10?'var(--yellow)':'var(--red)' },
        { label:'Active Goals', val:APP_DATA.goals.length, color:'var(--accent)' },
        { label:'Transactions This Month', val:AIEngine.monthlyTotals(APP_DATA,now.getMonth(),now.getFullYear()).txs.length, color:'var(--text)' },
      ].map(r=>`<div class="hsb-item"><span class="hsb-label">${r.label}</span><span class="hsb-val" style="color:${r.color}">${r.val}</span></div>`).join('')}
    </div>
  `;
}

// ── AI Advisor Page ───────────────────────────────────────────
function renderAdvisorPage() {
  const chatEl = document.getElementById('chatMessages');
  if (!chatEl) return;

  // Populate from history or welcome
  chatEl.innerHTML = '';
  if (!APP_DATA.chatHistory.length) {
    const welcome = `Hi ${capitalize(APP_DATA.profile.name)}! 👋 I'm your AI financial advisor. I have access to all your financial data — income, expenses, budget performance, and savings goals.\n\nHere's a quick summary:\n• Monthly income: ${APP_DATA.profile.currencySymbol}${fmt(AIEngine.totalIncome(APP_DATA, new Date().getMonth(), new Date().getFullYear()))}\n• Savings rate: ${AIEngine.savingsRate(APP_DATA, new Date().getMonth(), new Date().getFullYear()).toFixed(1)}%\n• Health score: ${AIEngine.healthScore(APP_DATA)}/100\n\nWhat would you like to know?`;
    addChatMsg('ai', welcome);
  } else {
    APP_DATA.chatHistory.slice(-20).forEach(m => appendChatBubble(m.role, m.text, false));
  }

  chatEl.scrollTop = chatEl.scrollHeight;

  // Quick questions
  const qqEl = document.getElementById('quickQuestions');
  if (qqEl) {
    const questions = [
      'How much can I save this month?',
      'Am I over budget anywhere?',
      'What are my biggest expenses?',
      'How is my financial health?',
      'Give me money-saving advice',
      'When will I reach my goals?',
    ];
    qqEl.innerHTML = questions.map(q => `<button class="qq-btn">${q}</button>`).join('');
    qqEl.querySelectorAll('.qq-btn').forEach(btn => {
      btn.addEventListener('click', () => sendChat(btn.textContent));
    });
  }

  renderAdvisorSidebar();

  // Chat send
  const chatInput = document.getElementById('chatInput');
  const chatSend = document.getElementById('chatSend');
  chatSend?.removeEventListener('click', handleChatSend);
  chatSend?.addEventListener('click', handleChatSend);
  chatInput?.removeEventListener('keydown', handleChatKey);
  chatInput?.addEventListener('keydown', handleChatKey);
}

function handleChatSend() {
  const input = document.getElementById('chatInput');
  if (input?.value.trim()) sendChat(input.value.trim());
}
function handleChatKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSend(); }
}

async function sendChat(msg) {
  const input = document.getElementById('chatInput');
  if (input) input.value = '';
  addChatMsg('user', msg);

  // Typing indicator
  const chatEl = document.getElementById('chatMessages');
  const typingId = 'typing-' + Date.now();
  if (chatEl) {
    const div = document.createElement('div');
    div.id = typingId;
    div.className = 'chat-msg ai';
    div.innerHTML = `<div class="msg-avatar msg-ai-avatar">AI</div><div class="msg-bubble"><div class="typing-indicator"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div></div>`;
    chatEl.appendChild(div);
    chatEl.scrollTop = chatEl.scrollHeight;
  }

  // Simulate response delay
  await new Promise(r => setTimeout(r, 800 + Math.random()*600));

  document.getElementById(typingId)?.remove();

  const response = AIEngine.chatResponse(msg, APP_DATA);
  addChatMsg('ai', response);
}

function addChatMsg(role, text) {
  APP_DATA.chatHistory.push({ role, text, time: new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}) });
  DB.save(APP_DATA);
  appendChatBubble(role, text, true);
  updateAdvisorBadge();
}

function appendChatBubble(role, text, scroll=true) {
  const chatEl = document.getElementById('chatMessages');
  if (!chatEl) return;
  const last = APP_DATA.chatHistory[APP_DATA.chatHistory.length-1];
  const time = last?.time || '';
  const div = document.createElement('div');
  div.className = `chat-msg ${role}`;
  div.innerHTML = `
    <div class="msg-avatar ${role==='ai'?'msg-ai-avatar':'msg-user-avatar'}">${role==='ai'?'AI':capitalize(APP_DATA.profile.name).charAt(0)}</div>
    <div>
      <div class="msg-bubble">${parseMarkdown(text)}</div>
      <div class="msg-time">${time}</div>
    </div>
  `;
  chatEl.appendChild(div);
  if (scroll) chatEl.scrollTop = chatEl.scrollHeight;
}

function renderAdvisorSidebar() {
  const healthEl = document.getElementById('financialHealthPanel');
  const recEl = document.getElementById('aiRecommendations');
  const now = new Date();
  const income = AIEngine.totalIncome(APP_DATA, now.getMonth(), now.getFullYear());
  const { expenses } = AIEngine.monthlyTotals(APP_DATA, now.getMonth(), now.getFullYear());
  const sym = APP_DATA.profile.currencySymbol;

  if (healthEl) {
    healthEl.innerHTML = [
      { label:'Income', val:`${sym}${fmt(income)}`, color:'#10b981' },
      { label:'Expenses', val:`${sym}${fmt(expenses)}`, color:'#ef4444' },
      { label:'Net', val:`${sym}${fmt(income-expenses)}`, color:income>=expenses?'#10b981':'#ef4444' },
      { label:'Savings Rate', val:`${AIEngine.savingsRate(APP_DATA,now.getMonth(),now.getFullYear()).toFixed(1)}%`, color:'#00f5d4' },
      { label:'Health Score', val:`${AIEngine.healthScore(APP_DATA)}/100`, color:'var(--accent2)' },
    ].map(r=>`<div class="health-panel-item"><span class="hpi-label">${r.label}</span><span class="hpi-val" style="color:${r.color}">${r.val}</span></div>`).join('');
  }

  if (recEl) {
    const insights = AIEngine.generateInsights(APP_DATA);
    const colors = { tip:'#00f5d4', warn:'#f59e0b', alert:'#ef4444', good:'#10b981' };
    recEl.innerHTML = insights.slice(0,4).map(i=>`
      <div class="rec-item">
        <div class="rec-icon" style="background:${colors[i.type]}"></div>
        <div class="rec-text">${i.text}</div>
      </div>
    `).join('');
  }
}

function updateAdvisorBadge() {
  const badge = document.getElementById('advisorBadge');
  if (!badge) return;
  const insights = AIEngine.generateInsights(APP_DATA);
  const alerts = insights.filter(i=>i.type==='alert'||i.type==='warn').length;
  badge.textContent = alerts || '!';
  badge.style.display = alerts ? 'block' : 'none';
}

// ── Settings Page ─────────────────────────────────────────────
function renderSettings() {
  const formEl = document.getElementById('profileForm');
  if (!formEl) return;
  const p = APP_DATA.profile;
  const sym = p.currencySymbol||'$';

  formEl.innerHTML = `
    <div class="sf-field">
      <label class="sf-label">Name</label>
      <input type="text" class="sf-input" id="sf-name" value="${capitalize(p.name)}"/>
    </div>
    <div class="sf-field">
      <label class="sf-label">Role</label>
      <input type="text" class="sf-input" id="sf-role" value="${p.role||''}"/>
    </div>
    <div class="sf-field">
      <label class="sf-label">Monthly Net Income (${sym})</label>
      <input type="number" class="sf-input" id="sf-income" value="${p.income}"/>
    </div>
    <div class="sf-field">
      <label class="sf-label">Currency</label>
      <select class="sf-select" id="sf-currency">
        ${Object.keys(CURRENCY_SYMBOLS).map(k=>`<option value="${k}" ${p.currency===k?'selected':''}>${k} (${CURRENCY_SYMBOLS[k]})</option>`).join('')}
      </select>
    </div>
    <button class="save-btn" id="saveProfileBtn">Save Changes</button>
  `;

  document.getElementById('saveProfileBtn')?.addEventListener('click', () => {
    const name = document.getElementById('sf-name')?.value.trim();
    const role = document.getElementById('sf-role')?.value.trim();
    const income = parseFloat(document.getElementById('sf-income')?.value);
    const currency = document.getElementById('sf-currency')?.value;
    if (!name || isNaN(income) || income < 0) { toast('Invalid data', 'error'); return; }
    APP_DATA.profile.name = name;
    APP_DATA.profile.role = role;
    APP_DATA.profile.income = income;
    APP_DATA.profile.currency = currency;
    APP_DATA.profile.currencySymbol = CURRENCY_SYMBOLS[currency]||'$';
    renderAll();
    setText('sideUserName', capitalize(name));
    setText('sideUserRole', role);
    setText('sideAIStatus', `${APP_DATA.profile.currencySymbol}${fmt(income)}/mo income`);
    const init = capitalize(name).charAt(0);
    ['sideAvatar','topAvatar'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=init;});
    toast('Profile saved!');
    renderSettings();
  });
}

function renderDataMgmt() {
  const el = document.getElementById('dataMgmt');
  if (!el) return;
  el.innerHTML = `
    <button class="data-btn" id="exportBtn">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      Export Data (JSON)
    </button>
    <button class="data-btn" id="importBtn">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      Import Data
    </button>
    <p style="font-size:11px;color:var(--text3);padding:4px 0">Total transactions: ${APP_DATA.transactions.length} · Goals: ${APP_DATA.goals.length} · Categories: ${APP_DATA.categories.length}</p>
    <button class="data-btn danger" id="clearDataBtn">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>
      Clear All Data
    </button>
  `;

  document.getElementById('exportBtn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(APP_DATA, null, 2)], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `financeai-export-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    toast('Data exported!');
  });

  document.getElementById('importBtn')?.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const imported = JSON.parse(ev.target.result);
          if (!imported.profile) { toast('Invalid file', 'error'); return; }
          Object.assign(APP_DATA, imported);
          DB.save(APP_DATA);
          renderAll();
          renderSettings();
          renderDataMgmt();
          toast('Data imported successfully!');
        } catch { toast('Failed to parse file', 'error'); }
      };
      reader.readAsText(file);
    };
    input.click();
  });

  document.getElementById('clearDataBtn')?.addEventListener('click', () => {
    if (confirm('This will permanently delete ALL your financial data. Are you sure?')) {
      DB.clear();
      sessionStorage.removeItem('finai_active');
      window.location.href = 'login.html';
    }
  });
}

// ── AI Ticker ─────────────────────────────────────────────────
function startTicker() {
  const tickerEl = document.getElementById('tickerText');
  if (!tickerEl) return;
  const update = () => {
    tickerEl.style.opacity = '0';
    setTimeout(() => {
      if (APP_DATA) tickerEl.textContent = AIEngine.tickerMessage(APP_DATA);
      tickerEl.style.opacity = '1';
    }, 350);
  };
  update();
  setInterval(update, 5000);
}

// ══════════════════════════════════════════════════════════════
//  MODALS
// ══════════════════════════════════════════════════════════════
function openModal(id) { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

// ── Transaction Modal ─────────────────────────────────────────
function setupTxModal() {
  document.getElementById('closeTxModal')?.addEventListener('click', ()=>closeModal('txModal'));
  document.getElementById('cancelTxModal')?.addEventListener('click', ()=>closeModal('txModal'));
  document.getElementById('txModal')?.addEventListener('click', e=>{ if(e.target.id==='txModal')closeModal('txModal'); });

  // Type toggle
  document.querySelectorAll('.type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      MODAL_TX_TYPE = btn.dataset.type;
      document.getElementById('txCatField').style.display = MODAL_TX_TYPE === 'expense' ? 'flex' : 'none';
    });
  });

  document.getElementById('saveTxBtn')?.addEventListener('click', saveTx);
  document.getElementById('txAmount')?.addEventListener('keydown', e => { if(e.key==='Enter') saveTx(); });
}

function openTxModal(txType='expense') {
  MODAL_TX_TYPE = txType;
  document.querySelectorAll('.type-btn').forEach(b=>b.classList.toggle('active', b.dataset.type===txType));
  // Populate category select
  const catSel = document.getElementById('txCategory');
  if (catSel) {
    catSel.innerHTML = APP_DATA.categories.map(c=>`<option value="${c.id}">${c.emoji} ${c.name}</option>`).join('');
  }
  // Set currency symbol
  const symEl = document.getElementById('txCurrSym');
  if (symEl) symEl.textContent = APP_DATA.profile.currencySymbol;
  // Set today's date
  const dateEl = document.getElementById('txDate');
  if (dateEl) dateEl.value = todayStr();
  // Clear fields
  ['txDesc','txAmount','txNotes'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
  document.getElementById('txCatField').style.display = txType === 'expense' ? 'flex' : 'none';
  setText('txModalTitle', txType === 'expense' ? 'Add Expense' : 'Add Income');
  openModal('txModal');
  document.getElementById('txDesc')?.focus();
}

function saveTx() {
  const desc = document.getElementById('txDesc')?.value.trim();
  const amount = parseFloat(document.getElementById('txAmount')?.value);
  const category = document.getElementById('txCategory')?.value;
  const date = document.getElementById('txDate')?.value;
  const notes = document.getElementById('txNotes')?.value.trim();
  if (!desc) { toast('Add a description', 'error'); return; }
  if (!amount || amount <= 0) { toast('Enter a valid amount', 'error'); return; }

  APP_DATA.transactions.push({ id:uid(), description:desc, amount, type:MODAL_TX_TYPE, category:MODAL_TX_TYPE==='expense'?category:'income', date:date||todayStr(), notes });
  closeModal('txModal');
  renderAll();
  toast(`${MODAL_TX_TYPE==='expense'?'Expense':'Income'} added!`);
}

// ── Category Modal ────────────────────────────────────────────
const CAT_EMOJIS = ['🏠','🍔','🚗','💡','💊','🎬','🏦','📦','✈️','👗','📱','🎓','💪','🐾','🎮','☕','🛒','💰','🎁','🏋️'];
const CAT_COLORS = ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899','#00f5d4','#f97316','#06b6d4','#84cc16'];
let selectedEmoji = '📦';
let selectedColor = '#3b82f6';

function setupCatModal() {
  document.getElementById('closeCatModal')?.addEventListener('click', ()=>closeModal('catModal'));
  document.getElementById('cancelCatModal')?.addEventListener('click', ()=>closeModal('catModal'));
  document.getElementById('catModal')?.addEventListener('click', e=>{ if(e.target.id==='catModal')closeModal('catModal'); });
  document.getElementById('saveCatBtn')?.addEventListener('click', saveCat);
}

function openCatModal() {
  // Emoji grid
  const emojiGrid = document.getElementById('emojiGrid');
  if (emojiGrid) {
    emojiGrid.innerHTML = CAT_EMOJIS.map(e=>
      `<div class="emoji-opt ${e===selectedEmoji?'selected':''}" data-emoji="${e}">${e}</div>`
    ).join('');
    emojiGrid.querySelectorAll('.emoji-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        selectedEmoji = opt.dataset.emoji;
        emojiGrid.querySelectorAll('.emoji-opt').forEach(o=>o.classList.remove('selected'));
        opt.classList.add('selected');
      });
    });
  }
  // Color grid
  const colorGrid = document.getElementById('colorGrid');
  if (colorGrid) {
    colorGrid.innerHTML = CAT_COLORS.map(c=>
      `<div class="color-opt ${c===selectedColor?'selected':''}" data-color="${c}" style="background:${c}"></div>`
    ).join('');
    colorGrid.querySelectorAll('.color-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        selectedColor = opt.dataset.color;
        colorGrid.querySelectorAll('.color-opt').forEach(o=>o.classList.remove('selected'));
        opt.classList.add('selected');
      });
    });
  }
  ['catName','catLimit'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  document.querySelectorAll('.curr-sym').forEach(el=>el.textContent=APP_DATA.profile.currencySymbol);
  openModal('catModal');
  document.getElementById('catName')?.focus();
}

function saveCat() {
  const name = document.getElementById('catName')?.value.trim();
  const limit = parseFloat(document.getElementById('catLimit')?.value)||0;
  if (!name) { toast('Enter a category name', 'error'); return; }
  APP_DATA.categories.push({ id: name.toLowerCase().replace(/\s+/g,'_')+'_'+Date.now().toString(36), name, emoji: selectedEmoji, color: selectedColor, limit });
  closeModal('catModal');
  renderAll();
  toast(`${selectedEmoji} ${name} category added!`);
  // Refresh filter dropdown
  const catSel = document.getElementById('txCatFilter');
  if (catSel) {
    const last = APP_DATA.categories[APP_DATA.categories.length-1];
    const opt = document.createElement('option');
    opt.value = last.id; opt.textContent = `${last.emoji} ${last.name}`;
    catSel.appendChild(opt);
  }
}

// ── Goal Modal ────────────────────────────────────────────────
function setupGoalModal() {
  document.getElementById('closeGoalModal')?.addEventListener('click', ()=>closeModal('goalModal'));
  document.getElementById('cancelGoalModal')?.addEventListener('click', ()=>closeModal('goalModal'));
  document.getElementById('goalModal')?.addEventListener('click', e=>{ if(e.target.id==='goalModal')closeModal('goalModal'); });
  document.getElementById('saveGoalBtn')?.addEventListener('click', saveGoal);
}

function openGoalModal() {
  ['goalName','goalTarget','goalCurrent','goalMonthly','goalDate'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('goalCurrent').value = '0';
  document.querySelectorAll('.curr-sym').forEach(el=>el.textContent=APP_DATA.profile.currencySymbol);
  openModal('goalModal');
  document.getElementById('goalName')?.focus();
}

function saveGoal() {
  const name = document.getElementById('goalName')?.value.trim();
  const target = parseFloat(document.getElementById('goalTarget')?.value)||0;
  const saved = parseFloat(document.getElementById('goalCurrent')?.value)||0;
  const monthly = parseFloat(document.getElementById('goalMonthly')?.value)||0;
  const date = document.getElementById('goalDate')?.value;
  if (!name) { toast('Enter a goal name', 'error'); return; }
  if (!target || target <= 0) { toast('Enter a target amount', 'error'); return; }
  const goalEmojis = ['🎯','🏖️','🏠','🚀','💎','🎓','🚗','💍','✈️','🏋️'];
  APP_DATA.goals.push({ id:uid(), name, target, saved, monthly, date, emoji: goalEmojis[Math.floor(Math.random()*goalEmojis.length)] });
  closeModal('goalModal');
  renderAll();
  toast(`🎯 Goal "${name}" created!`);
}

// ══════════════════════════════════════════════════════════════
//  PARTICLES (Login)
// ══════════════════════════════════════════════════════════════
function initParticles() {
  const canvas = document.getElementById('particleCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W = canvas.width = innerWidth, H = canvas.height = innerHeight;
  window.addEventListener('resize', () => { W=canvas.width=innerWidth; H=canvas.height=innerHeight; });
  const pts = Array.from({length:50},()=>({ x:Math.random()*W, y:Math.random()*H, vx:(Math.random()-.5)*.3, vy:(Math.random()-.5)*.3, r:Math.random()*1.8+.4, c:Math.random()>.5?'#00f5d4':'#7c3aed', a:Math.random()*.5+.2 }));
  function draw() {
    ctx.clearRect(0,0,W,H);
    pts.forEach(p => {
      p.x+=p.vx; p.y+=p.vy;
      if(p.x<0||p.x>W)p.vx*=-1;
      if(p.y<0||p.y>H)p.vy*=-1;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle=p.c+(Math.round(p.a*255).toString(16).padStart(2,'0'));
      ctx.fill();
    });
    pts.forEach((a,i)=>pts.slice(i+1).forEach(b=>{
      const d=Math.hypot(a.x-b.x,a.y-b.y);
      if(d<110){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=`rgba(0,245,212,${.07*(1-d/110)})`;ctx.lineWidth=.6;ctx.stroke();}
    }));
    requestAnimationFrame(draw);
  }
  draw();
}

// ══════════════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════════════
function setText(id, val) { const el=document.getElementById(id); if(el) el.textContent=val; }
