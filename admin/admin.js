const loginView = document.getElementById('loginView');
const dashView = document.getElementById('dashView');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const configNotice = document.getElementById('configNotice');
const storageBadge = document.getElementById('storageBadge');
const dataNotice = document.getElementById('dataNotice');

let currentRange = '7d';
let reportData = null;
let currentPage = 1;
const PAGE_SIZE = 20;
const charts = {};

const fmtNum = (n) => Number(n || 0).toLocaleString('vi-VN');
const fmtVnd = (n) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')}₫`;
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtGrowth(rate) {
  if (rate === null || rate === undefined) return 'Mới';
  if (rate > 0) return `+${rate}%`;
  return `${rate}%`;
}

function showLogin(sessionInfo = {}) {
  loginView.hidden = false;
  dashView.hidden = true;
  if (sessionInfo.authConfigured === false) {
    configNotice.hidden = false;
    configNotice.textContent =
      'Chưa cấu hình ADMIN_USERNAME, ADMIN_PASSWORD và ADMIN_SESSION_SECRET trong biến môi trường server.';
  } else {
    configNotice.hidden = true;
  }
}

function showDashboard() {
  loginView.hidden = true;
  dashView.hidden = false;
}

async function checkSession() {
  const res = await fetch('/api/admin/session', { cache: 'no-store' });
  const info = await res.json();
  if (info.authenticated) {
    showDashboard();
    await loadAnalytics();
  } else {
    showLogin(info);
  }
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  const username = document.getElementById('usernameInput').value.trim();
  const password = document.getElementById('passwordInput').value;
  const btn = document.getElementById('loginBtn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      loginError.textContent = data.error || 'Đăng nhập thất bại.';
      loginError.hidden = false;
      return;
    }
    showDashboard();
    await loadAnalytics();
  } catch {
    loginError.textContent = 'Không thể kết nối máy chủ xác thực.';
    loginError.hidden = false;
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/admin/logout', { method: 'POST' });
  reportData = null;
  showLogin({ authConfigured: true });
});

document.getElementById('refreshBtn').addEventListener('click', () => loadAnalytics());

document.getElementById('rangePills').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if (!btn) return;
  currentRange = btn.dataset.range || '7d';
  for (const el of document.querySelectorAll('#rangePills .pill')) {
    el.classList.toggle('active', el === btn);
  }
  const customBox = document.getElementById('customDates');
  if (currentRange === 'custom') {
    customBox.hidden = false;
    return;
  }
  customBox.hidden = true;
  loadAnalytics();
});

document.getElementById('applyCustomBtn').addEventListener('click', () => {
  const from = document.getElementById('fromDate').value;
  const to = document.getElementById('toDate').value;
  if (!from || !to) {
    alert('Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.');
    return;
  }
  loadAnalytics();
});

async function loadAnalytics() {
  const params = new URLSearchParams({ range: currentRange });
  if (currentRange === 'custom') {
    const from = document.getElementById('fromDate').value;
    const to = document.getElementById('toDate').value;
    if (from && to) {
      params.set('from', from);
      params.set('to', to);
    }
  }
  const res = await fetch(`/api/admin/analytics?${params.toString()}`, { cache: 'no-store' });
  if (res.status === 401) {
    showLogin({ authConfigured: true });
    return;
  }
  const data = await res.json();
  if (!res.ok || !data.ok) {
    dataNotice.textContent = data.error || 'Không thể tải dữ liệu thống kê.';
    return;
  }
  reportData = data;
  renderAll();
}

function renderAll() {
  if (!reportData) return;
  const { summary, charts: ch, insights, ranking, storageMode } = reportData;

  const modeLabel =
    storageMode === 'supabase'
      ? 'Đang kết nối Supabase thực tế'
      : storageMode === 'local_memory'
        ? 'Chế độ Preview cục bộ (bộ nhớ tạm dev)'
        : 'Chưa gắn Supabase (đang hiển thị trạng thái trống an toàn)';
  storageBadge.textContent = `${modeLabel} · Cập nhật lúc ${new Date(reportData.generatedAt).toLocaleTimeString('vi-VN')}`;

  dataNotice.textContent =
    `Khoảng báo cáo: ${summary.dateRange.label} (${summary.dateRange.startDate} → ${summary.dateRange.endDate}). ` +
    'Lưu ý: Số liệu phản ánh lượt click sang Shopee được ghi nhận thực tế, không tự suy diễn đơn hàng hay hoa hồng Shopee.';

  // 8 KPI
  document.getElementById('kpiTotalProducts').textContent = fmtNum(summary.totalProducts);
  document.getElementById('kpiToday').textContent = fmtNum(summary.todayClicks);
  document.getElementById('kpiYesterday').textContent = fmtNum(summary.yesterdayClicks);
  document.getElementById('kpi7d').textContent = fmtNum(summary.last7dClicks);
  document.getElementById('kpi30d').textContent = fmtNum(summary.last30dClicks);
  document.getElementById('kpiAllTime').textContent = fmtNum(summary.allTimeClicks);
  document.getElementById('kpiActiveProducts').textContent = fmtNum(summary.activeProductsCount);
  document.getElementById('kpiActiveSub').textContent = `trên tổng ${fmtNum(summary.totalProducts)} sản phẩm`;

  const growthEl = document.getElementById('kpiGrowth');
  growthEl.classList.remove('pos', 'neg');
  if (summary.growthRate === null) {
    growthEl.textContent = summary.selectedPeriodClicks > 0 ? 'Mới' : '0%';
    if (summary.selectedPeriodClicks > 0) growthEl.classList.add('pos');
  } else {
    growthEl.textContent = fmtGrowth(summary.growthRate);
    if (summary.growthRate > 0) growthEl.classList.add('pos');
    if (summary.growthRate < 0) growthEl.classList.add('neg');
  }
  document.getElementById('kpiGrowthSub').textContent =
    `${fmtNum(summary.selectedPeriodClicks)} vs ${fmtNum(summary.previousPeriodClicks)} kỳ trước`;

  document.getElementById('dailyTag').textContent = summary.dateRange.label;

  renderCharts(ch);
  renderInsights(insights);
  populateCategorySelect(ranking);
  currentPage = 1;
  renderTable();
}

function setChartState(canvasId, emptyId, hasData, configFactory) {
  const canvas = document.getElementById(canvasId);
  const emptyEl = document.getElementById(emptyId);
  if (charts[canvasId]) {
    charts[canvasId].destroy();
    delete charts[canvasId];
  }
  if (!hasData) {
    canvas.parentElement.hidden = true;
    emptyEl.hidden = false;
    return;
  }
  canvas.parentElement.hidden = false;
  emptyEl.hidden = true;
  if (typeof window.Chart === 'function') {
    charts[canvasId] = new window.Chart(canvas.getContext('2d'), configFactory());
  }
}

function renderCharts(ch) {
  const hasDaily = ch.daily.some((d) => d.clicks > 0);
  setChartState('dailyChart', 'dailyEmpty', hasDaily, () => ({
    type: 'line',
    data: {
      labels: ch.daily.map((d) => d.label),
      datasets: [
        {
          label: 'Lượt click',
          data: ch.daily.map((d) => d.clicks),
          borderColor: '#8f101d',
          backgroundColor: 'rgba(143, 16, 29, 0.12)',
          borderWidth: 2.5,
          tension: 0.3,
          fill: true,
          pointBackgroundColor: '#e5a91a',
          pointRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  }));

  const hasSources = ch.sources.some((s) => s.clicks > 0);
  const nonZeroSources = ch.sources.filter((s) => s.clicks > 0);
  setChartState('sourceChart', 'sourceEmpty', hasSources, () => ({
    type: 'pie',
    data: {
      labels: nonZeroSources.map((s) => `${s.source} (${s.percent}%)`),
      datasets: [
        {
          data: nonZeroSources.map((s) => s.clicks),
          backgroundColor: ['#1d4ed8', '#0284c7', '#111827', '#dc2626', '#15803d', '#e5a91a', '#64748b']
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  }));

  const hasTop = ch.topProducts.length > 0;
  setChartState('topProductsChart', 'topProductsEmpty', hasTop, () => ({
    type: 'bar',
    data: {
      labels: ch.topProducts.map((p) => (p.name.length > 36 ? `${p.name.slice(0, 36)}…` : p.name)),
      datasets: [
        {
          label: 'Lượt click',
          data: ch.topProducts.map((p) => p.clicksPeriod),
          backgroundColor: '#8f101d',
          borderRadius: 6
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  }));

  const hasDev = ch.devices.some((d) => d.clicks > 0);
  setChartState('deviceChart', 'deviceEmpty', hasDev, () => ({
    type: 'doughnut',
    data: {
      labels: ch.devices.map((d) => `${d.device} (${d.percent}%)`),
      datasets: [
        {
          data: ch.devices.map((d) => d.clicks),
          backgroundColor: ['#8f101d', '#0f243d', '#e5a91a']
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  }));

  const hasCat = ch.categories.some((c) => c.clicks > 0);
  setChartState('categoryChart', 'categoryEmpty', hasCat, () => ({
    type: 'bar',
    data: {
      labels: ch.categories.map((c) => c.category),
      datasets: [
        {
          label: 'Lượt click',
          data: ch.categories.map((c) => c.clicks),
          backgroundColor: '#0f243d',
          borderRadius: 6
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  }));

  const hasHourly = ch.hourly.some((h) => h.clicks > 0);
  setChartState('hourlyChart', 'hourlyEmpty', hasHourly, () => ({
    type: 'bar',
    data: {
      labels: ch.hourly.map((h) => h.label),
      datasets: [
        {
          label: 'Lượt click',
          data: ch.hourly.map((h) => h.clicks),
          backgroundColor: '#e5a91a',
          borderColor: '#8f101d',
          borderWidth: 1,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  }));
}

function renderInsights(insights) {
  const grid = document.getElementById('insightsGrid');

  const top10Html = insights.top10Popular.length
    ? `<ol class="insight-list">${insights.top10Popular
        .map((p) => `<li>${esc(p.name)} <b>(${fmtNum(p.clicks)} click)</b></li>`)
        .join('')}</ol>`
    : '<p class="insight-empty">Chưa có sản phẩm phát sinh lượt click trong kỳ này.</p>';

  const top5GrowthHtml = insights.top5FastestGrowing.length
    ? `<ol class="insight-list">${insights.top5FastestGrowing
        .map((p) => `<li>${esc(p.name)} <b>(${fmtGrowth(p.growthRate)} · ${fmtNum(p.clicksPeriod)} click)</b></li>`)
        .join('')}</ol>`
    : '<p class="insight-empty">Chưa có sản phẩm tăng trưởng so với kỳ trước.</p>';

  const catHtml = insights.topCategory
    ? `<div class="insight-metric">${esc(insights.topCategory.category)}</div><p class="insight-empty">${fmtNum(insights.topCategory.clicks)} lượt click (${insights.topCategory.percent}%)</p>`
    : '<p class="insight-empty">Chưa có dữ liệu danh mục nổi bật.</p>';

  const hourHtml = insights.peakHour
    ? `<div class="insight-metric">${esc(insights.peakHour.label)} – ${String((insights.peakHour.hour + 1) % 24).padStart(2, '0')}h</div><p class="insight-empty">${fmtNum(insights.peakHour.clicks)} lượt click theo giờ Việt Nam</p>`
    : '<p class="insight-empty">Chưa có dữ liệu khung giờ cao điểm.</p>';

  const channelHtml = insights.topChannel
    ? `<div class="insight-metric">${esc(insights.topChannel.source)}</div><p class="insight-empty">${fmtNum(insights.topChannel.clicks)} lượt click (${insights.topChannel.percent}%)</p>`
    : '<p class="insight-empty">Chưa có dữ liệu kênh dẫn traffic.</p>';

  const zeroHtml =
    insights.zeroClickProducts.count > 0
      ? `<div class="insight-metric">${fmtNum(insights.zeroClickProducts.count)} sản phẩm</div><ol class="insight-list">${insights.zeroClickProducts.items
          .slice(0, 5)
          .map((p) => `<li>${esc(p.name)}</li>`)
          .join('')}</ol>`
      : '<p class="insight-empty">Tất cả 170 sản phẩm đều đã có lượt click.</p>';

  grid.innerHTML = `
    <article class="insight-card"><h3>🔥 Top 10 sản phẩm được quan tâm nhất</h3>${top10Html}</article>
    <article class="insight-card"><h3>📈 Top 5 sản phẩm tăng trưởng nhanh nhất</h3>${top5GrowthHtml}</article>
    <article class="insight-card"><h3>🎁 Danh mục được quan tâm nhất</h3>${catHtml}</article>
    <article class="insight-card"><h3>⏰ Khung giờ có nhiều lượt click nhất</h3>${hourHtml}</article>
    <article class="insight-card"><h3>📱 Kênh mang lại nhiều lượt click nhất</h3>${channelHtml}</article>
    <article class="insight-card"><h3>⚠️ Sản phẩm chưa có lượt click</h3>${zeroHtml}</article>
  `;
}

function populateCategorySelect(ranking) {
  const select = document.getElementById('tableCategory');
  const prev = select.value;
  const cats = [...new Set(ranking.map((r) => r.category))];
  select.innerHTML = `<option value="all">Tất cả danh mục</option>${cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}`;
  if (cats.includes(prev)) select.value = prev;
}

function getFilteredRanking() {
  if (!reportData) return [];
  const search = document.getElementById('tableSearch').value.trim().toLowerCase();
  const cat = document.getElementById('tableCategory').value;
  const clickFilter = document.getElementById('tableClickFilter').value;
  const sort = document.getElementById('tableSort').value;

  const list = reportData.ranking.filter((r) => {
    if (cat !== 'all' && r.category !== cat) return false;
    if (clickFilter === 'clicked' && r.clicksTotal === 0) return false;
    if (clickFilter === 'zero' && r.clicksTotal > 0) return false;
    if (search && !r.name.toLowerCase().includes(search) && !r.category.toLowerCase().includes(search)) return false;
    return true;
  });

  list.sort((a, b) => {
    if (sort === 'total_desc') return b.clicksTotal - a.clicksTotal || a.rank - b.rank;
    if (sort === 'today_desc') return b.clicksToday - a.clicksToday || a.rank - b.rank;
    if (sort === 'growth_desc') {
      const ag = a.growthRate === null ? a.clicksPeriod * 1000 : a.growthRate;
      const bg = b.growthRate === null ? b.clicksPeriod * 1000 : b.growthRate;
      return bg - ag || b.clicksPeriod - a.clicksPeriod;
    }
    if (sort === 'price_desc') return b.price - a.price;
    if (sort === 'price_asc') return a.price - b.price;
    return a.rank - b.rank;
  });
  return list;
}

function renderTable() {
  const rows = getFilteredRanking();
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  const slice = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  document.getElementById('tableCountInfo').textContent = `Hiển thị ${rows.length} / 170 sản phẩm`;
  document.getElementById('pageInfo').textContent = `Trang ${currentPage} / ${totalPages}`;
  document.getElementById('prevPageBtn').disabled = currentPage <= 1;
  document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;

  const tbody = document.getElementById('rankingBody');
  if (!slice.length) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;color:#64748b;padding:24px">Không tìm thấy sản phẩm phù hợp.</td></tr>';
    return;
  }

  tbody.innerHTML = slice
    .map((r) => {
      const imgSrc = r.img.startsWith('http') ? r.img : `/${r.img}`;
      const gClass = r.growthRate === null ? (r.clicksPeriod > 0 ? 'growth-pos' : 'growth-flat') : r.growthRate > 0 ? 'growth-pos' : r.growthRate < 0 ? 'growth-neg' : 'growth-flat';
      const gLabel = r.growthRate === null && r.clicksPeriod === 0 ? '0%' : fmtGrowth(r.growthRate);
      return `<tr>
        <td><b>#${r.rank}</b></td>
        <td><img class="prod-thumb" loading="lazy" src="${esc(imgSrc)}" alt=""></td>
        <td class="prod-name">${esc(r.name)}</td>
        <td>${esc(r.category)}</td>
        <td>${fmtVnd(r.price)}</td>
        <td>${fmtNum(r.clicksToday)}</td>
        <td>${fmtNum(r.clicks7d)}</td>
        <td>${fmtNum(r.clicks30d)}</td>
        <td><b>${fmtNum(r.clicksTotal)}</b></td>
        <td><span class="${gClass}">${esc(gLabel)}</span></td>
        <td>${esc(r.topSource)}</td>
      </tr>`;
    })
    .join('');
}

for (const id of ['tableSearch', 'tableCategory', 'tableClickFilter', 'tableSort']) {
  document.getElementById(id).addEventListener(id === 'tableSearch' ? 'input' : 'change', () => {
    currentPage = 1;
    renderTable();
  });
}
document.getElementById('prevPageBtn').addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderTable();
  }
});
document.getElementById('nextPageBtn').addEventListener('click', () => {
  currentPage += 1;
  renderTable();
});

// Xuất CSV UTF-8 BOM
document.getElementById('exportCsvBtn').addEventListener('click', () => {
  if (!reportData) return;
  const headers = ['Thứ hạng', 'Product ID', 'Tên sản phẩm', 'Danh mục', 'Giá bán (VND)', 'Click hôm nay', 'Click 7 ngày', 'Click 30 ngày', 'Tổng click', 'Tăng trưởng', 'Nguồn chính'];
  const lines = [headers.join(',')];
  for (const r of getFilteredRanking()) {
    const gText = r.growthRate === null && r.clicksPeriod === 0 ? '0%' : fmtGrowth(r.growthRate);
    const cells = [r.rank, r.product_id, r.name, r.category, r.price, r.clicksToday, r.clicks7d, r.clicks30d, r.clicksTotal, gText, r.topSource]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
    lines.push(cells.join(','));
  }
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bao-cao-click-san-deal-tet-${reportData.summary.dateRange.startDate}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

// Xuất Excel (.xlsx) nhiều sheet qua SheetJS
document.getElementById('exportExcelBtn').addEventListener('click', () => {
  if (!reportData || typeof window.XLSX === 'undefined') {
    alert('Thư viện xuất Excel chưa sẵn sàng.');
    return;
  }
  const wb = window.XLSX.utils.book_new();
  const s = reportData.summary;
  const summaryRows = [
    ['Chỉ số', 'Giá trị'],
    ['Khoảng báo cáo', `${s.dateRange.label} (${s.dateRange.startDate} -> ${s.dateRange.endDate})`],
    ['Tổng số sản phẩm', s.totalProducts],
    ['Lượt click hôm nay', s.todayClicks],
    ['Lượt click hôm qua', s.yesterdayClicks],
    ['Lượt click 7 ngày', s.last7dClicks],
    ['Lượt click 30 ngày', s.last30dClicks],
    ['Tổng lượt click toàn thời gian', s.allTimeClicks],
    ['Số sản phẩm đã phát sinh click', s.activeProductsCount],
    ['Tăng trưởng so với kỳ trước', s.growthRate === null ? (s.selectedPeriodClicks > 0 ? 'Mới' : '0%') : `${s.growthRate}%`]
  ];
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(summaryRows), 'TongQuan');

  const rankingRows = getFilteredRanking().map((r) => ({
    'Thứ hạng': r.rank,
    'Product ID': r.product_id,
    'Tên sản phẩm': r.name,
    'Danh mục': r.category,
    'Giá bán': r.price,
    'Click hôm nay': r.clicksToday,
    'Click 7 ngày': r.clicks7d,
    'Click 30 ngày': r.clicks30d,
    'Tổng click': r.clicksTotal,
    'Tăng trưởng': r.growthRate === null && r.clicksPeriod === 0 ? '0%' : fmtGrowth(r.growthRate),
    'Nguồn chính': r.topSource
  }));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rankingRows), 'XepHangSanPham');

  const sourceRows = reportData.charts.sources.map((x) => ({ Nguồn: x.source, 'Lượt click': x.clicks, 'Tỷ lệ (%)': x.percent }));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(sourceRows), 'NguonTruyCap');

  window.XLSX.writeFile(wb, `bao-cao-click-san-deal-tet-${s.dateRange.startDate}.xlsx`);
});

checkSession();

// ==================== TAB CHUYỂN ĐỔI & QUẢN LÝ SẢN PHẨM ====================
let managedProducts = [];
let pendingImportItems = [];
let pmPage = 1;
const PM_PAGE_SIZE = 20;

document.getElementById('adminTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  const tab = btn.dataset.tab;
  for (const el of document.querySelectorAll('#adminTabs .tab-btn')) {
    el.classList.toggle('active', el === btn);
  }
  document.getElementById('tabAnalytics').hidden = tab !== 'analytics';
  document.getElementById('tabProducts').hidden = tab !== 'products';
  if (tab === 'products' && managedProducts.length === 0) {
    loadManagedProducts();
  }
});

async function loadManagedProducts() {
  const countEl = document.getElementById('prodMgmtCount');
  countEl.textContent = 'Đang tải danh sách sản phẩm từ server...';
  const res = await fetch('/api/admin/products', { cache: 'no-store' });
  if (res.status === 401) {
    showLogin({ authConfigured: true });
    return;
  }
  const data = await res.json();
  if (!res.ok || !data.ok) {
    countEl.textContent = data.error || 'Không thể tải danh sách sản phẩm.';
    return;
  }
  managedProducts = Array.isArray(data.products) ? data.products : [];
  populatePmCategories();
  pmPage = 1;
  renderManagedTable();
}

function populatePmCategories() {
  const select = document.getElementById('pmCategory');
  const prev = select.value;
  const cats = [...new Set(managedProducts.map((p) => p.category).filter(Boolean))];
  select.innerHTML = `<option value="all">Tất cả danh mục</option>${cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}`;
  if (cats.includes(prev)) select.value = prev;
}

function getFilteredManagedProducts() {
  const q = document.getElementById('pmSearch').value.trim().toLowerCase();
  const cat = document.getElementById('pmCategory').value;
  const st = document.getElementById('pmStatus').value;
  return managedProducts.filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (st === 'active' && !p.is_active) return false;
    if (st === 'hidden' && p.is_active) return false;
    if (q && !String(p.name || '').toLowerCase().includes(q) && !String(p.product_id || '').includes(q)) return false;
    return true;
  });
}

function renderManagedTable() {
  const rows = getFilteredManagedProducts();
  const totalPages = Math.max(1, Math.ceil(rows.length / PM_PAGE_SIZE));
  if (pmPage > totalPages) pmPage = totalPages;
  const slice = rows.slice((pmPage - 1) * PM_PAGE_SIZE, pmPage * PM_PAGE_SIZE);

  const activeCount = managedProducts.filter((p) => p.is_active).length;
  document.getElementById('prodMgmtCount').textContent =
    `Hiển thị ${rows.length} / ${managedProducts.length} sản phẩm (${activeCount} đang mở bán)`;
  document.getElementById('pmPageInfo').textContent = `Trang ${pmPage} / ${totalPages}`;
  document.getElementById('pmPrevBtn').disabled = pmPage <= 1;
  document.getElementById('pmNextBtn').disabled = pmPage >= totalPages;

  const tbody = document.getElementById('pmBody');
  if (!slice.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px">Không có sản phẩm phù hợp.</td></tr>';
    return;
  }

  tbody.innerHTML = slice
    .map((p) => {
      const imgUrl = !p.img ? '' : p.img.startsWith('http') || p.img.startsWith('/') ? p.img : `/${p.img}`;
      return `<tr>
        <td>${imgUrl ? `<img class="prod-thumb" loading="lazy" src="${esc(imgUrl)}" alt="">` : '—'}</td>
        <td class="prod-name">${esc(p.name)}</td>
        <td>${esc(p.category)}</td>
        <td><b>${fmtVnd(p.price)}</b></td>
        <td>${fmtVnd(p.before_price)}</td>
        <td>${fmtNum(p.sold)}</td>
        <td><span class="status-pill ${p.is_active ? 'status-on' : 'status-off'}">${p.is_active ? 'Đang hiện' : 'Đang ẩn'}</span></td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="${esc(p.product_id)}">✏️ Sửa</button>
            <button type="button" class="btn btn-outline btn-sm" data-act="toggle" data-id="${esc(p.product_id)}">${p.is_active ? '🙈 Ẩn' : '👁️ Hiện'}</button>
            <button type="button" class="btn btn-outline btn-sm" data-act="delete" data-id="${esc(p.product_id)}">🗑️ Xóa</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');
}

for (const id of ['pmSearch', 'pmCategory', 'pmStatus']) {
  document.getElementById(id).addEventListener(id === 'pmSearch' ? 'input' : 'change', () => {
    pmPage = 1;
    renderManagedTable();
  });
}
document.getElementById('pmPrevBtn').addEventListener('click', () => {
  if (pmPage > 1) {
    pmPage -= 1;
    renderManagedTable();
  }
});
document.getElementById('pmNextBtn').addEventListener('click', () => {
  pmPage += 1;
  renderManagedTable();
});

// Tải file Excel mẫu chứa toàn bộ sản phẩm hiện có
document.getElementById('downloadTemplateBtn').addEventListener('click', async () => {
  if (typeof window.XLSX === 'undefined') {
    alert('Thư viện Excel chưa sẵn sàng.');
    return;
  }
  if (managedProducts.length === 0) await loadManagedProducts();
  const rows = managedProducts.map((p) => ({
    'Tên sản phẩm': p.name,
    'Giá bán': p.price,
    'Giá gốc': p.before_price,
    'Đã bán': p.sold,
    'Sao': p.star,
    'Danh mục': p.category,
    'Nhóm': p.grp || '',
    'Mới': p.is_new ? '1' : '0',
    'Link Shopee': p.link,
    'Link ảnh': p.img,
    'Hiển thị': p.is_active ? '1' : '0',
    'Thứ tự': p.sort_order
  }));
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rows), 'SanPhamTet2027');
  window.XLSX.writeFile(wb, 'mau-cap-nhat-san-pham-san-deal-tet-2027.xlsx');
});

// Chọn file Excel / CSV để đọc trước
document.getElementById('excelFileInput').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  const statusEl = document.getElementById('excelImportStatus');
  const btn = document.getElementById('importExcelBtn');
  pendingImportItems = [];
  btn.disabled = true;
  statusEl.className = 'import-status';
  if (!file) {
    statusEl.textContent = '';
    return;
  }
  if (typeof window.XLSX === 'undefined') {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Không tải được thư viện đọc file Excel.';
    return;
  }
  try {
    const buf = await file.arrayBuffer();
    const wb = window.XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
    if (!rows.length) {
      statusEl.className = 'import-status err';
      statusEl.textContent = 'File không có dòng dữ liệu nào.';
      return;
    }
    pendingImportItems = rows;
    btn.disabled = false;
    statusEl.className = 'import-status ok';
    statusEl.textContent = `Đã đọc ${rows.length} dòng từ "${file.name}". Bấm "Cập nhật hàng loạt lên Web" để lưu.`;
  } catch {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Không đọc được file. Hãy kiểm tra đúng định dạng .xlsx hoặc .csv.';
  }
});

// Đẩy batch từ file Excel / CSV lên server
document.getElementById('importExcelBtn').addEventListener('click', async () => {
  const statusEl = document.getElementById('excelImportStatus');
  const btn = document.getElementById('importExcelBtn');
  if (!pendingImportItems.length) return;
  btn.disabled = true;
  statusEl.className = 'import-status';
  statusEl.textContent = 'Đang đồng bộ hàng loạt lên Supabase...';
  try {
    const res = await fetch('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk_upsert', items: pendingImportItems })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      statusEl.className = 'import-status err';
      statusEl.textContent = data.error || 'Import thất bại.';
      btn.disabled = false;
      return;
    }
    statusEl.className = 'import-status ok';
    statusEl.textContent = `Thành công! Đã cập nhật ${data.upserted} sản phẩm${data.skipped ? ` (bỏ qua ${data.skipped} dòng lỗi)` : ''}.`;
    pendingImportItems = [];
    document.getElementById('excelFileInput').value = '';
    await loadManagedProducts();
  } catch {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Lỗi kết nối khi import.';
    btn.disabled = false;
  }
});

// Đồng bộ trực tiếp từ Google Sheets
document.getElementById('importSheetBtn').addEventListener('click', async () => {
  const sheetUrl = document.getElementById('googleSheetUrl').value.trim();
  const statusEl = document.getElementById('sheetImportStatus');
  const btn = document.getElementById('importSheetBtn');
  statusEl.className = 'import-status';
  if (!sheetUrl) {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Vui lòng dán link Google Sheets vào ô trên.';
    return;
  }
  btn.disabled = true;
  statusEl.textContent = 'Đang đọc Google Sheets & cập nhật...';
  try {
    const res = await fetch('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'import_sheet', sheetUrl })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      statusEl.className = 'import-status err';
      statusEl.textContent = data.error || 'Đồng bộ Google Sheets thất bại.';
      return;
    }
    statusEl.className = 'import-status ok';
    statusEl.textContent = `Đã đồng bộ xong ${data.upserted} sản phẩm${data.skipped ? ` (bỏ qua ${data.skipped} dòng lỗi)` : ''}!`;
    await loadManagedProducts();
  } catch {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Không kết nối được server.';
  } finally {
    btn.disabled = false;
  }
});

// Form thêm / sửa 1 sản phẩm
function openProductForm(prod = null) {
  const panel = document.getElementById('productFormPanel');
  const title = document.getElementById('productFormTitle');
  document.getElementById('productFormStatus').textContent = '';
  if (prod) {
    title.textContent = `Chỉnh sửa: ${prod.name.slice(0, 50)}`;
    document.getElementById('pfName').value = prod.name || '';
    document.getElementById('pfCategory').value = prod.category || '';
    document.getElementById('pfLink').value = prod.link || '';
    document.getElementById('pfPrice').value = prod.price ?? 0;
    document.getElementById('pfBefore').value = prod.before_price ?? prod.price ?? 0;
    document.getElementById('pfSold').value = prod.sold ?? 0;
    document.getElementById('pfStar').value = prod.star ?? 0;
    document.getElementById('pfGrp').value = prod.grp || '';
    document.getElementById('pfImg').value = prod.img || '';
    document.getElementById('pfSort').value = prod.sort_order ?? 0;
    document.getElementById('pfNew').checked = Boolean(prod.is_new);
    document.getElementById('pfActive').checked = prod.is_active !== false;
  } else {
    title.textContent = 'Thêm sản phẩm mới';
    document.getElementById('productForm').reset();
    document.getElementById('pfStar').value = '5';
    document.getElementById('pfSold').value = '0';
    document.getElementById('pfSort').value = '0';
    document.getElementById('pfNew').checked = true;
    document.getElementById('pfActive').checked = true;
  }
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

document.getElementById('openAddProductBtn').addEventListener('click', () => openProductForm(null));
document.getElementById('closeProductFormBtn').addEventListener('click', () => {
  document.getElementById('productFormPanel').hidden = true;
});

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById('productFormStatus');
  const btn = document.getElementById('saveProductBtn');
  statusEl.className = 'import-status';
  btn.disabled = true;
  const item = {
    name: document.getElementById('pfName').value.trim(),
    category: document.getElementById('pfCategory').value.trim(),
    link: document.getElementById('pfLink').value.trim(),
    price: Number(document.getElementById('pfPrice').value),
    before_price: Number(document.getElementById('pfBefore').value || document.getElementById('pfPrice').value),
    sold: Number(document.getElementById('pfSold').value || 0),
    star: Number(document.getElementById('pfStar').value || 0),
    grp: document.getElementById('pfGrp').value,
    img: document.getElementById('pfImg').value.trim(),
    sort_order: Number(document.getElementById('pfSort').value || 0),
    is_new: document.getElementById('pfNew').checked,
    is_active: document.getElementById('pfActive').checked
  };
  try {
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      statusEl.className = 'import-status err';
      statusEl.textContent = data.error || 'Không thể lưu sản phẩm.';
      return;
    }
    statusEl.className = 'import-status ok';
    statusEl.textContent = 'Đã lưu sản phẩm thành công!';
    await loadManagedProducts();
    setTimeout(() => {
      document.getElementById('productFormPanel').hidden = true;
    }, 800);
  } catch {
    statusEl.className = 'import-status err';
    statusEl.textContent = 'Lỗi kết nối server.';
  } finally {
    btn.disabled = false;
  }
});

// Thao tác từng dòng (Sửa / Ẩn-Hiện / Xóa)
document.getElementById('pmBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const pid = btn.dataset.id;
  const prod = managedProducts.find((p) => p.product_id === pid);
  if (!prod) return;

  if (act === 'edit') {
    openProductForm(prod);
    return;
  }

  if (act === 'toggle') {
    btn.disabled = true;
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: pid, is_active: !prod.is_active })
    });
    if (res.ok) await loadManagedProducts();
    btn.disabled = false;
    return;
  }

  if (act === 'delete') {
    if (!confirm(`Xóa sản phẩm "${prod.name}" khỏi kho?\n(Nếu muốn tạm ẩn thì bấm nút "Ẩn" thay vì Xóa)`)) return;
    btn.disabled = true;
    const res = await fetch(`/api/admin/products?product_id=${encodeURIComponent(pid)}`, { method: 'DELETE' });
    if (res.ok) await loadManagedProducts();
    btn.disabled = false;
  }
});
