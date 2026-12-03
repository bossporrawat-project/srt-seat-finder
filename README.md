# SRT Seat Finder — ระบบค้นหาวันว่างตั๋วรถไฟ รฟท. & Non-Commercial Public API

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/bossporrawat-project/srt-seat-finder&project-name=srt-seat-finder&repository-name=srt-seat-finder)

เว็บแอปและ REST API สำหรับสแกนหาวันที่มีที่นั่งว่างตามชั้นโดยสารที่ต้องการ ตารางเดินรถ และติดตามสถานการณ์เดินรถไฟในประเทศไทย

🌐 **Demo / ใช้งานจริง:** https://srt-seat-finder.vercel.app

> **Disclaimer:** โปรเจกต์อิสระเพื่อการศึกษาและอำนวยความสะดวก ไม่ใช่ระบบอย่างเป็นทางการของการรถไฟแห่งประเทศไทย (รฟท.)

---

## ฟีเจอร์หลัก
- **ค้นหาตั๋วว่างข้ามหลายวัน (Seat Finder)**: กรองตามชั้นโดยสาร (ชั้น 1 / 2 / 3), ประเภท (นอน / นั่ง), แอร์ / พัดลม, จำนวนที่นั่งขั้นต่ำ และเลขขบวน พร้อม Server-side TTL Cache (3 นาที) เพื่อลดภาระเซิร์ฟเวอร์ต้นทาง
- **ตารางเดินรถ (Timetable)**: แสดง Timeline เวลาออก–ถึง ระยะเวลาเดินทาง ราคา และสถานะที่นั่ง
- **ติดตามรถไฟ & แผนที่สถานการณ์ (Leaflet + OpenStreetMap)**: ภาพรวมแสดงจุดปิดทาง/เหตุขัดข้องจริง และโหมดติดตามรายขบวนแบบ Real-time
- **Non-Commercial Public API (`/api/v1/*`)**:
  - `GET /api/v1/stations` — ค้นหาสถานีรถไฟทั้งหมด 752 สถานี
  - `GET /api/v1/availability` — สแกนหาวันว่างช่วงวันที่ (สูงสุด 7 วัน/request)
  - `GET /api/v1/trains` — ดูขบวนรถและตู้โดยสารทั้งหมดในวันที่ระบุ
  - `GET /api/v1/tracking/network` — สถานะเครือข่ายและจุดปิดทาง/เหตุขัดข้อง
  - `GET /api/v1/tracking/trains` — รายชื่อขบวนรถวันนี้สำหรับติดตาม
  - `GET /api/v1/health` — ตรวจสอบสถานะระบบ
  - Swagger UI ที่ `/docs`

---

## นโยบายข้อมูลส่วนบุคคล (PDPA Notice)
- ระบบมีการจัดเก็บ **IP Address** และ **`X-API-Key`** ชั่วคราวในหน่วยความจำ (Memory) และ Log เพื่อควบคุม Rate Limit (รายบุคคลและ Global Rate Limit) รวมถึงความปลอดภัยของระบบเท่านั้น
- ไม่มีการบันทึกข้อมูลส่วนบุคคลของผู้ใช้งานลงฐานข้อมูลถาวร และไม่มีการนำไปใช้เพื่อการตลาดหรือเปิดเผยต่อบุคคลภายนอก

---

## วิธีติดตั้งและรัน (Local)
```bash
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8080 --reload
```

---

## ลิขสิทธิ์และเงื่อนไขการใช้งาน (License & Terms)

พัฒนาโดย **bossporrawat-project** © 2026

- **Non-Commercial Public API & Source Code:** อนุญาตให้ใช้งาน คัดลอก ดัดแปลง และแจกจ่ายได้ฟรี สำหรับ **การใช้งานส่วนตัว (Personal) หรือเพื่อการศึกษา (Educational) เท่านั้น** โดยต้องคงเครดิตผู้พัฒนา (`bossporrawat-project`) ไว้เสมอ
- **ห้ามนำไปใช้ในเชิงพาณิชย์ (No Commercial Use):** ห้ามนำไปขายต่อ, เปิดบริการเก็บเงิน, ใช้ในเชิงธุรกิจ/เอเจนต์ขายตั๋ว หรือนำไปรวมกับผลิตภัณฑ์เชิงพาณิชย์โดยไม่ได้รับอนุญาต
- **หากต้องการนำไปใช้ในเชิงพาณิชย์ กรุณาติดต่อขออนุญาตจากผู้พัฒนาก่อน** ผ่านทาง [GitHub Issues](https://github.com/bossporrawat-project/srt-seat-finder/issues)

### Open-Source Libraries & Data Attribution
- [FastAPI](https://fastapi.tiangolo.com/) — MIT License
- [segno](https://github.com/heuer/segno) — BSD-3-Clause License
- [Leaflet](https://leafletjs.com/) — BSD-2-Clause License
- Map tiles & data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) — ODbL
