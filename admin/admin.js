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
