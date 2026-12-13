import { PRODUCTS_META } from './products-meta.js';

export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const TRAFFIC_SOURCES = ['Facebook', 'Zalo', 'TikTok', 'YouTube', 'Google', 'Direct', 'Other'];
export const DEVICE_TYPES = ['Mobile', 'Desktop', 'Tablet'];

/**
 * Chuyển mốc UTC ms sang chuỗi ngày YYYY-MM-DD theo múi giờ Việt Nam (UTC+7).
 */
export function toVnDateParts(utcMs) {
  const d = new Date(utcMs + VN_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    shortLabel: `${pad(day)}/${pad(month)}`
  };
}

/**
 * Trả về UTC ms tại 00:00:00.000 UTC+7 của ngày (year, month, day).
 */
export function vnMidnightUtcMs(year, month, day) {
  return Date.UTC(year, month - 1, day, 0, 0, 0, 0) - VN_OFFSET_MS;
}

export function parseVnDateRangeStart(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  return vnMidnightUtcMs(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function resolveDateRange(range = '7d', fromStr = '', toStr = '', nowMs = Date.now()) {
  const today = toVnDateParts(nowMs);
  const todayStart = vnMidnightUtcMs(today.year, today.month, today.day);
  const tomorrowStart = todayStart + DAY_MS;

  let startMs = todayStart - 6 * DAY_MS;
  let endMs = tomorrowStart;
  let label = '7 ngày gần nhất';

  switch (range) {
    case 'today': {
      startMs = todayStart;
      endMs = tomorrowStart;
      label = 'Hôm nay';
      break;
    }
    case 'yesterday': {
      startMs = todayStart - DAY_MS;
      endMs = todayStart;
      label = 'Hôm qua';
      break;
    }
    case '30d': {
      startMs = todayStart - 29 * DAY_MS;
      endMs = tomorrowStart;
      label = '30 ngày gần nhất';
      break;
    }
    case 'this_month': {
      startMs = vnMidnightUtcMs(today.year, today.month, 1);
      endMs = tomorrowStart;
      label = 'Tháng này';
      break;
    }
    case 'last_month': {
      const prevMonth = today.month === 1 ? 12 : today.month - 1;
      const prevYear = today.month === 1 ? today.year - 1 : today.year;
      startMs = vnMidnightUtcMs(prevYear, prevMonth, 1);
      endMs = vnMidnightUtcMs(today.year, today.month, 1);
      label = 'Tháng trước';
      break;
    }
    case 'custom': {
      const s = parseVnDateRangeStart(fromStr);
      const e = parseVnDateRangeStart(toStr);
      if (s !== null && e !== null && e >= s) {
        startMs = s;
        endMs = e + DAY_MS;
        label = `${toVnDateParts(startMs).shortLabel} – ${toVnDateParts(endMs - 1).shortLabel}`;
      } else {
        range = '7d';
      }
      break;
    }
    case '7d':
    default: {
      range = '7d';
      startMs = todayStart - 6 * DAY_MS;
      endMs = tomorrowStart;
      label = '7 ngày gần nhất';
      break;
    }
  }

  const spanMs = Math.max(DAY_MS, endMs - startMs);
  const prevStartMs = startMs - spanMs;
  const prevEndMs = startMs;

  return {
    range,
    label,
    startMs,
    endMs,
    prevStartMs,
    prevEndMs,
    startDate: toVnDateParts(startMs).dateStr,
    endDate: toVnDateParts(endMs - 1).dateStr,
    todayStart,
    tomorrowStart,
    yesterdayStart: todayStart - DAY_MS,
    last7dStart: todayStart - 6 * DAY_MS,
    last30dStart: todayStart - 29 * DAY_MS
  };
}

export function calcGrowthRate(current, previous) {
  if (previous === 0 && current === 0) return 0;
  if (previous === 0) return null; // Không có kỳ trước để chia; UI hiển thị "Mới" hoặc "—"
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * Tổng hợp toàn bộ KPI, biểu đồ, bảng xếp hạng 170 sản phẩm và gợi ý marketing từ dữ liệu click thật.
 */
export function buildDashboardReport(clicks, { range = '7d', from = '', to = '', nowMs = Date.now(), products = null } = {}) {
  const productList = Array.isArray(products) && products.length > 0 ? products : PRODUCTS_META;
  const dr = resolveDateRange(range, from, to, nowMs);
  const categoriesList = [...new Set(productList.map((p) => p.category))];

  let todayClicks = 0;
  let yesterdayClicks = 0;
  let last7dClicks = 0;
  let last30dClicks = 0;
  let allTimeClicks = 0;
  let selectedPeriodClicks = 0;
  let previousPeriodClicks = 0;

  const dailyMap = new Map();
  for (let ms = dr.startMs; ms < dr.endMs; ms += DAY_MS) {
    const parts = toVnDateParts(ms);
    dailyMap.set(parts.dateStr, { date: parts.dateStr, label: parts.shortLabel, clicks: 0 });
  }

  const sourceCounts = Object.fromEntries(TRAFFIC_SOURCES.map((s) => [s, 0]));
  const categoryCounts = Object.fromEntries(categoriesList.map((c) => [c, 0]));
  const deviceCounts = Object.fromEntries(DEVICE_TYPES.map((d) => [d, 0]));
  const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}h`,
    clicks: 0
  }));

  const statsByProduct = new Map();
  for (const prod of productList) {
    statsByProduct.set(prod.product_id, {
      product: prod,
      clicksToday: 0,
      clicks7d: 0,
      clicks30d: 0,
      clicksTotal: 0,
      clicksPeriod: 0,
      clicksPrevPeriod: 0,
      sourceCounts: Object.fromEntries(TRAFFIC_SOURCES.map((s) => [s, 0]))
    });
  }

  for (const row of clicks) {
    const t = Date.parse(row.clicked_at);
    if (Number.isNaN(t)) continue;
    allTimeClicks += 1;

    if (t >= dr.todayStart && t < dr.tomorrowStart) todayClicks += 1;
    if (t >= dr.yesterdayStart && t < dr.todayStart) yesterdayClicks += 1;
    if (t >= dr.last7dStart && t < dr.tomorrowStart) last7dClicks += 1;
    if (t >= dr.last30dStart && t < dr.tomorrowStart) last30dClicks += 1;

    const stat = statsByProduct.get(String(row.product_id));
    if (stat) {
      stat.clicksTotal += 1;
      if (t >= dr.todayStart && t < dr.tomorrowStart) stat.clicksToday += 1;
      if (t >= dr.last7dStart && t < dr.tomorrowStart) stat.clicks7d += 1;
      if (t >= dr.last30dStart && t < dr.tomorrowStart) stat.clicks30d += 1;
    }

    if (t >= dr.prevStartMs && t < dr.prevEndMs) {
      previousPeriodClicks += 1;
      if (stat) stat.clicksPrevPeriod += 1;
    }

    if (t >= dr.startMs && t < dr.endMs) {
      selectedPeriodClicks += 1;
      const parts = toVnDateParts(t);
      const dayBucket = dailyMap.get(parts.dateStr);
      if (dayBucket) dayBucket.clicks += 1;

      hourlyCounts[parts.hour].clicks += 1;

      const src = TRAFFIC_SOURCES.includes(row.traffic_source) ? row.traffic_source : 'Other';
      sourceCounts[src] += 1;

      const dev = DEVICE_TYPES.includes(row.device_type) ? row.device_type : 'Desktop';
      deviceCounts[dev] += 1;

      const catName = stat ? stat.product.category : row.category;
      if (catName in categoryCounts) {
        categoryCounts[catName] += 1;
      }

      if (stat) {
        stat.clicksPeriod += 1;
        stat.sourceCounts[src] += 1;
      }
    }
  }

  const allStats = [...statsByProduct.values()];
  const activeProductsCount = allStats.filter((s) => s.clicksTotal > 0).length;

  const ranking = allStats
    .map((s) => {
      let topSource = '—';
      if (s.clicksPeriod > 0) {
        const sortedSources = Object.entries(s.sourceCounts).sort((a, b) => b[1] - a[1]);
        if (sortedSources[0] && sortedSources[0][1] > 0) topSource = sortedSources[0][0];
      }
      return {
        product_id: s.product.product_id,
        shop_id: s.product.shop_id,
        img: s.product.img,
        name: s.product.name,
        category: s.product.category,
        price: s.product.price,
        clicksToday: s.clicksToday,
        clicks7d: s.clicks7d,
        clicks30d: s.clicks30d,
        clicksTotal: s.clicksTotal,
        clicksPeriod: s.clicksPeriod,
        clicksPrevPeriod: s.clicksPrevPeriod,
        growthRate: calcGrowthRate(s.clicksPeriod, s.clicksPrevPeriod),
        topSource
      };
    })
    .sort((a, b) => b.clicksPeriod - a.clicksPeriod || b.clicksTotal - a.clicksTotal || a.name.localeCompare(b.name, 'vi'))
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  const topProducts = ranking.filter((r) => r.clicksPeriod > 0).slice(0, 10);

  const sources = TRAFFIC_SOURCES.map((source) => ({
    source,
    clicks: sourceCounts[source],
    percent: selectedPeriodClicks ? Math.round((sourceCounts[source] / selectedPeriodClicks) * 1000) / 10 : 0
  }));

  const categories = categoriesList
    .map((category) => ({
      category,
      clicks: categoryCounts[category],
      percent: selectedPeriodClicks ? Math.round((categoryCounts[category] / selectedPeriodClicks) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.clicks - a.clicks);

  const devices = DEVICE_TYPES.map((device) => ({
    device,
    clicks: deviceCounts[device],
    percent: selectedPeriodClicks ? Math.round((deviceCounts[device] / selectedPeriodClicks) * 1000) / 10 : 0
  }));

  // Gợi ý marketing từ dữ liệu thật (không tạo số liệu giả)
  const top10Popular = topProducts.map((p) => ({
    product_id: p.product_id,
    name: p.name,
    category: p.category,
    clicks: p.clicksPeriod
  }));

  const top5FastestGrowing = ranking
    .filter((r) => r.clicksPeriod > 0 && r.clicksPeriod > r.clicksPrevPeriod)
    .sort((a, b) => {
      const aScore = a.growthRate === null ? a.clicksPeriod * 1000 : a.growthRate;
      const bScore = b.growthRate === null ? b.clicksPeriod * 1000 : b.growthRate;
      return bScore - aScore || b.clicksPeriod - a.clicksPeriod;
    })
    .slice(0, 5)
    .map((p) => ({
      product_id: p.product_id,
      name: p.name,
      clicksPeriod: p.clicksPeriod,
      clicksPrevPeriod: p.clicksPrevPeriod,
      growthRate: p.growthRate
    }));

  const topCategory = categories[0] && categories[0].clicks > 0 ? categories[0] : null;
  const peakHourSorted = [...hourlyCounts].sort((a, b) => b.clicks - a.clicks);
  const peakHour = peakHourSorted[0] && peakHourSorted[0].clicks > 0 ? peakHourSorted[0] : null;
  const topChannelSorted = [...sources].sort((a, b) => b.clicks - a.clicks);
  const topChannel = topChannelSorted[0] && topChannelSorted[0].clicks > 0 ? topChannelSorted[0] : null;
  const zeroClickItems = ranking.filter((r) => r.clicksTotal === 0);

  return {
    timezone: 'Asia/Ho_Chi_Minh',
    generatedAt: new Date(nowMs).toISOString(),
    summary: {
      totalProducts: productList.length,
      todayClicks,
      yesterdayClicks,
      last7dClicks,
      last30dClicks,
      allTimeClicks,
      activeProductsCount,
      selectedPeriodClicks,
      previousPeriodClicks,
      growthRate: calcGrowthRate(selectedPeriodClicks, previousPeriodClicks),
      dateRange: {
        range: dr.range,
        label: dr.label,
        startDate: dr.startDate,
        endDate: dr.endDate
      }
    },
    charts: {
      daily: [...dailyMap.values()],
      topProducts,
      sources,
      categories,
      hourly: hourlyCounts,
      devices
    },
    ranking,
    insights: {
      top10Popular,
      top5FastestGrowing,
      topCategory,
      peakHour,
      topChannel,
      zeroClickProducts: {
        count: zeroClickItems.length,
        items: zeroClickItems.slice(0, 20).map((p) => ({
          product_id: p.product_id,
          name: p.name,
          category: p.category,
          price: p.price
        }))
      }
    }
  };
}
