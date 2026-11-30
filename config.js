// ===================== ตั้งค่ากิจกรรม (แก้ไฟล์นี้ไฟล์เดียว) =====================
// ถ้า SUPABASE_URL ว่าง เว็บจะทำงานใน "โหมดตัวอย่าง" (ข้อมูลเก็บในเครื่องตัวเอง ไว้ลองเล่นเท่านั้น)
window.EVENT_CONFIG = {
  // จาก Supabase > Project Settings > API
  SUPABASE_URL: "https://eehiaqomxoetalrfkvue.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_0h-pRDnbnVimWqMw7iR3Ww_gGnoNr89",          // ใช้ anon / publishable key เท่านั้น ห้ามใส่ service_role

  EVENT_TITLE: "อวดการ์ด JOYPOP ลุ้นการ์ดโปเกมอนจริง",
  STREAMER_NAME: "ชื่อช่องของคุณ",
  STREAMER_JOYPOP_ID: "ไอดี JOYPOP ของคุณ",
  LIVE_URL: "",                   // ลิงก์ไลฟ์/โปรไฟล์ JOYPOP (เว้นว่างได้)

  PRIZE_TEXT: "การ์ดโปเกมอนของจริง ส่งถึงบ้าน",
  PRIZE_IMAGE: "",                // ใส่ลิงก์รูปของรางวัล หรือชื่อไฟล์ในโฟลเดอร์นี้ เช่น "prize.jpg"
  DRAW_DATE: "2026-12-20T20:00:00+07:00",   // วัน-เวลาจับรางวัลในไลฟ์

  FREE_ENTRY: true,               // คนที่ยืนยันตัวตนผ่านได้ 1 สิทธิ์ฟรี แม้ยังไม่มีการ์ด
  MAX_CARDS_PER_DAY: 20,          // อัปโหลดการ์ดได้สูงสุดกี่ใบต่อคนต่อวัน

  RARITIES: [
    { id: "N",   label: "N",   color: "#9aa3b5" },
    { id: "R",   label: "R",   color: "#4fa3ff" },
    { id: "SR",  label: "SR",  color: "#b06bff" },
    { id: "SSR", label: "SSR", color: "#ffb020" },
    { id: "UR",  label: "UR",  color: "#ff4f9a" },
    { id: "SP",  label: "SP",  color: "#ff2d2d" }
  ]
};
