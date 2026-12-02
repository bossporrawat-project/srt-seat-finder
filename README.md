# SRT Seat Finder — ระบบค้นหาวันว่างตั๋วรถไฟ รฟท. & SaaS API

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/bossporrawat-project/srt-seat-finder&project-name=srt-seat-finder&repository-name=srt-seat-finder)

เว็บแอปและ REST API สำหรับสแกนหาวันที่มีที่นั่งว่างตามชั้นโดยสารที่ต้องการของการรถไฟแห่งประเทศไทย (D-Ticket) โดยไม่ต้องกดเปลี่ยนวันเช็กทีละขบวน

🌐 **Demo / ใช้งานจริง:** https://srt-seat-finder.vercel.app

---

## ฟีเจอร์หลัก
- **Web App (รองรับมือถือ & คอมพิวเตอร์)**: เลือกต้นทาง-ปลายทาง, ช่วงวันที่, ชั้นโดยสาร (ชั้น 1 / 2 / 3), ประเภท (นอน / นั่ง), แอร์ / พัดลม, จำนวนที่นั่งขั้นต่ำ และกรองเลขขบวน
- **SaaS REST API (`/api/v1/*`)**:
  - `GET /api/v1/stations` — ค้นหาสถานีรถไฟทั้งหมด 752 สถานี
  - `GET /api/v1/availability` — สแกนหาวันว่างช่วงวันที่ (สูงสุด 7 วัน/request)
  - `GET /api/v1/trains` — ดูขบวนรถและตู้โดยสารทั้งหมดในวันที่ระบุ
  - `GET /api/v1/health` — ตรวจสอบสถานะระบบ
  - Swagger UI ที่ `/docs`
- **API Key & Rate Limiting**: ตั้งค่าผ่าน Environment Variables (`SAAS_REQUIRE_KEY`, `SAAS_API_KEYS`, `SAAS_RATE_LIMIT_PER_MIN`)
- **ระบบ Donate (PromptPay QR)**: ตั้งค่าผ่าน `DONATE_PROMPTPAY_ID`, `DONATE_NAME`, `DONATE_BMC_URL`

---

## วิธีติดตั้งและรัน (Local)
```bash
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8080 --reload
```

---

## ลิขสิทธิ์และเงื่อนไขการใช้งาน (License & Terms)

พัฒนาโดย **bossporrawat-project** © 2026

- **อนุญาตให้ใช้งาน คัดลอก ดัดแปลง และแจกจ่ายได้ฟรี** สำหรับ **การใช้งานส่วนตัว (Personal) หรือเพื่อการศึกษา (Educational) เท่านั้น** โดยต้องคงเครดิตผู้พัฒนา (`bossporrawat-project`) ไว้เสมอ
- **ไม่อนุญาตให้นำไปใช้ในเชิงพาณิชย์ (No Commercial Use)** เช่น นำไปขายต่อ, เปิดบริการเก็บเงิน, ใช้ในเชิงธุรกิจ/เอเจนต์ขายตั๋ว หรือนำไปรวมกับผลิตภัณฑ์เชิงพาณิชย์โดยไม่ได้รับอนุญาต
- **หากต้องการนำไปใช้ในเชิงพาณิชย์ กรุณาติดต่อขออนุญาตจากผู้พัฒนาก่อน** ผ่านทาง [GitHub Issues](https://github.com/bossporrawat-project/srt-seat-finder/issues)

> **Non-Commercial License:** Free for personal and educational use with attribution to `bossporrawat-project`. Commercial use is strictly prohibited without prior written permission. Please open an issue on GitHub for commercial licensing inquiries.
