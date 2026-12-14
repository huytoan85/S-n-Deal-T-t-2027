// Cấu hình giao diện & đồng hồ đếm ngược cho Săn Deal Tết 2027
// Có thể thay đổi ngày kết thúc (tetTargetIso) hoặc nhãn ngân sách tại đây.
window.SITE_CONFIG = {
  brandName: 'Tạp Hóa Chú Tòn',
  tetTargetIso: '2027-02-06T00:00:00+07:00',
  countdownTitle: '🧧 TẾT ĐINH MÙI 2027 ĐANG ĐẾN GẦN',
  countdownSubtitle: 'Sắm Tết sớm – Chọn quà ngon – Đón lộc vàng',
  newYearTitle: 'CHÚC MỪNG NĂM MỚI 2027',
  newYearSubtitle: 'AN KHANG – THỊNH VƯỢNG – VẠN SỰ NHƯ Ý',
  trackEndpoint: '/api/track-click',
  zaloGroupUrl: 'https://zalo.me/g/xjmjqi637',
  zaloGroupLabel: 'Nhóm Zalo',
  budgetOptions: [
    {
      id: 'all',
      icon: '💰',
      label: 'Tất cả mức giá',
      rangeText: 'Tất cả mức giá'
    },
    {
      id: 'under100',
      icon: '🧧',
      label: 'Dưới 100.000đ',
      rangeText: 'Dưới 100.000đ (< 100.000₫)'
    },
    {
      id: '100to300',
      icon: '🎁',
      label: '100.000đ – 300.000đ',
      rangeText: '100.000đ – dưới 300.000đ'
    },
    {
      id: '300to500',
      icon: '💝',
      label: '300.000đ – 500.000đ',
      rangeText: '300.000đ – 500.000đ'
    },
    {
      id: 'over500',
      icon: '👑',
      label: 'Trên 500.000đ',
      rangeText: 'Trên 500.000đ (> 500.000₫)'
    }
  ]
};
