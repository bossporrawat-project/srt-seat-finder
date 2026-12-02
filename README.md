# SRT Seat Finder — ระบบค้นหาวันว่างตั๋วรถไฟ รฟท. & SaaS API

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/bossporrawat-project/srt-seat-finder&project-name=srt-seat-finder&repository-name=srt-seat-finder)

เว็บแอปและ REST API สำหรับสแกนหาวันที่มีที่นั่งว่างตามชั้นโดยสารที่ต้องการของการรถไฟแห่งประเทศไทย (D-Ticket) โดยไม่ต้องกดเปลี่ยนวันเช็กทีละขบวน

## ฟีเจอร์
- **Web App (รองรับมือถือ & คอมพิวเตอร์)**: เลือกต้นทาง-ปลายทาง, ช่วงวันที่, ชั้นโดยสาร (ชั้น 1 / 2 / 3), ประเภท (นอน / นั่ง), แอร์ / พัดลม, จำนวนที่นั่งขั้นต่ำ และกรองเลขขบวน
- **SaaS REST API (`/api/v1/*`)**:
  - `GET /api/v1/stations` — ค้นหาสถานีรถไฟทั้งหมด 752 สถานี
  - `GET /api/v1/availability` — สแกนหาวันว่างช่วงวันที่ (สูงสุด 7 วัน/request)
  - `GET /api/v1/trains` — ดูขบวนรถและตู้โดยสารทั้งหมดในวันที่ระบุ
  - `GET /api/v1/health` — ตรวจสอบสถานะระบบ
  - Swagger Docs ที่ `/docs`
- **API Key & Rate Limiting**: ตั้งค่าได้ผ่าน Environment Variables:
  - `SAAS_REQUIRE_KEY=true` (ค่าเริ่มต้น `false`)
  - `SAAS_API_KEYS=sk_live_xxx,sk_live_yyy`
  - `SAAS_RATE_LIMIT_PER_MIN=60`

## รันบนเครื่อง (Local)
```bash
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8080 --reload
```
