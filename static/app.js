let stations = [];
let scanAbortController = null;
let dayResultsData = [];

const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const TH_DAYS_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const TH_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];
const TH_MONTHS_FULL = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

function toYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toDMY(date) {
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

function parseYMD(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function parseDMY(dmy) {
  const [dd, mm, yyyy] = dmy.split("/").map(Number);
  return new Date(yyyy, mm - 1, dd);
}

function formatThaiShort(dmy) {
  const d = parseDMY(dmy);
  return `${TH_DAYS[d.getDay()]} ${d.getDate()} ${TH_MONTHS_SHORT[d.getMonth()]}`;
}

function formatThaiFull(dmy) {
  const d = parseDMY(dmy);
  const yearBE = d.getFullYear() + 543;
  return `วัน${TH_DAYS_FULL[d.getDay()]}ที่ ${d.getDate()} ${TH_MONTHS_FULL[d.getMonth()]} ${yearBE}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setupDates(days = 14) {
  const today = new Date();
  const end = new Date();
  end.setDate(today.getDate() + (days - 1));
  document.getElementById("startDate").value = toYMD(today);
  document.getElementById("endDate").value = toYMD(end);
}

function setupCombobox(inputId, hiddenId, dropdownId) {
  const input = document.getElementById(inputId);
  const hidden = document.getElementById(hiddenId);
  const dropdown = document.getElementById(dropdownId);

  function renderList(query) {
    const q = query.trim().toLowerCase();
    const matches = stations
      .filter((s) => {
        if (!q) return true;
        return (
          s.nameTh.toLowerCase().includes(q) ||
          s.nameEn.toLowerCase().includes(q) ||
          s.codeTh.toLowerCase().includes(q) ||
          s.codeEn.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);

    if (matches.length === 0) {
      dropdown.innerHTML = `<div class="dropdown-item"><span>ไม่พบสถานี</span></div>`;
    } else {
      dropdown.innerHTML = matches
        .map(
          (s) => `
          <div class="dropdown-item" data-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.nameTh)}">
            <span>${escapeHtml(s.nameTh)}</span>
            <span class="dropdown-en">${escapeHtml(s.nameEn)}</span>
          </div>`
        )
        .join("");
    }
    dropdown.classList.add("open");
  }

  input.addEventListener("focus", () => renderList(input.value));
  input.addEventListener("input", () => {
    hidden.value = "";
    renderList(input.value);
  });

  dropdown.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".dropdown-item");
    if (!item || !item.dataset.id) return;
    input.value = item.dataset.name;
    hidden.value = item.dataset.id;
    dropdown.classList.remove("open");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(`#${dropdownId}`) && e.target !== input) {
      dropdown.classList.remove("open");
    }
  });
}

function selectStationByName(target, name) {
  const found =
    stations.find((s) => s.nameTh === name) ||
    stations.find((s) => s.nameTh.includes(name));
  if (!found) return;
  if (target === "origin") {
    document.getElementById("originInput").value = found.nameTh;
    document.getElementById("originId").value = found.id;
  } else if (target === "dest") {
    document.getElementById("destInput").value = found.nameTh;
    document.getElementById("destId").value = found.id;
  } else if (target === "tt-origin") {
    document.getElementById("ttOriginInput").value = found.nameTh;
    document.getElementById("ttOriginId").value = found.id;
  } else if (target === "tt-dest") {
    document.getElementById("ttDestInput").value = found.nameTh;
    document.getElementById("ttDestId").value = found.id;
  } else if (target === "tr-origin") {
    document.getElementById("trOriginInput").value = found.nameTh;
    document.getElementById("trOriginId").value = found.id;
  } else if (target === "tr-dest") {
    document.getElementById("trDestInput").value = found.nameTh;
    document.getElementById("trDestId").value = found.id;
  }
}

async function loadStations() {
  const statusEl = document.getElementById("stationStatus");
  try {
    const res = await fetch("/api/v1/stations");
    const data = await res.json();
    stations = data.stations || [];
    statusEl.textContent = `พร้อมใช้งาน (โหลดข้อมูล ${stations.length} สถานีจากการรถไฟฯ แล้ว)`;
    selectStationByName("origin", "สถานีกลางกรุงเทพอภิวัฒน์");
    selectStationByName("dest", "เชียงใหม่");
    selectStationByName("tt-origin", "สถานีกลางกรุงเทพอภิวัฒน์");
    selectStationByName("tt-dest", "เชียงใหม่");
    selectStationByName("tr-origin", "สถานีกลางกรุงเทพอภิวัฒน์");
    selectStationByName("tr-dest", "เชียงใหม่");
  } catch (err) {
    statusEl.textContent = "ไม่สามารถโหลดรายชื่อสถานีได้ กรุณารีเฟรชหน้าเว็บ";
  }
}

function getActivePillValue(groupId) {
  const active = document.querySelector(`#${groupId} .pill.active`);
  return active ? active.dataset.val : "all";
}

function renderDateStrip(datesDMY) {
  const strip = document.getElementById("dateStrip");
  strip.innerHTML = datesDMY
    .map((d) => {
      const safeId = d.replace(/\//g, "-");
      return `
        <div class="date-pill pending" id="pill-${safeId}" data-date="${d}">
          <span class="date-pill-label">${formatThaiShort(d)}</span>
          <span class="date-pill-status">รอตรวจ...</span>
        </div>
      `;
    })
    .join("");
}

function updateDatePill(res) {
  const safeId = res.date.replace(/\//g, "-");
  const pill = document.getElementById(`pill-${safeId}`);
  if (!pill) return;

  pill.classList.remove("pending", "avail", "full");
  const statusEl = pill.querySelector(".date-pill-status");

  if (res.error) {
    pill.classList.add("full");
    statusEl.textContent = "ผิดพลาด";
  } else if (res.matchedCount > 0) {
    const totalSeats = res.trains.reduce((acc, t) => acc + t.totalAvailableSeats, 0);
    pill.classList.add("avail");
    statusEl.textContent = `ว่าง ${totalSeats} ที่ (${res.matchedCount} ขบวน)`;
    pill.onclick = () => {
      const card = document.getElementById(`day-${safeId}`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    };
  } else {
    pill.classList.add("full");
    statusEl.textContent = res.totalTrains > 0 ? "เต็ม / ไม่ตรงเงื่อนไข" : "ไม่มีขบวน";
  }
}

function renderAllDayCards() {
  const container = document.getElementById("dayResults");
  const onlyAvail = document.getElementById("onlyAvailToggle").checked;

  const visible = onlyAvail
    ? dayResultsData.filter((d) => d.matchedCount > 0)
    : dayResultsData;

  if (visible.length === 0) {
    const anyDone = dayResultsData.length > 0;
    container.innerHTML = anyDone
      ? `<div class="empty-state">ยังไม่พบวันที่ตรงตามเงื่อนไขที่เลือกในช่วงเวลานี้</div>`
      : "";
    return;
  }

  container.innerHTML = visible
    .map((day) => {
      const safeId = day.date.replace(/\//g, "-");
      const totalSeats = day.trains.reduce((acc, t) => acc + t.totalAvailableSeats, 0);

      const badgeHtml =
        day.matchedCount > 0
          ? `<span class="badge-avail">พบ ${day.matchedCount} ขบวน • ว่างรวม ${totalSeats} ที่</span>`
          : `<span class="badge-full">${day.totalTrains > 0 ? "ไม่มีที่นั่งว่างตามเงื่อนไข" : "ไม่มีขบวนวิ่ง"}</span>`;

      const trainsHtml =
        day.trains.length > 0
          ? `<div class="train-list">
              ${day.trains
                .map(
                  (t) => `
                  <div class="train-item">
                    <div class="train-header">
                      <span class="train-name">ขบวน ${escapeHtml(t.trainNo)} — ${escapeHtml(t.trainTypeNameTh)}</span>
                      <span class="train-time">${escapeHtml(t.departureTime)} → ${escapeHtml(t.arrivalTime)}</span>
                    </div>
                    <div class="coach-grid">
                      ${t.coaches
                        .map((c) => {
                          let priceText = "";
                          if (c.minPrice !== null) {
                            priceText =
                              c.minPrice === c.maxPrice
                                ? `฿${c.minPrice.toLocaleString()}`
                                : `฿${c.minPrice.toLocaleString()}–${c.maxPrice.toLocaleString()}`;
                          }
                          return `
                            <div class="coach-card">
                              <div>
                                <div class="coach-info-title">${escapeHtml(c.coachClassDescTh)} • ${escapeHtml(c.coachSeatTypeTh)} • ${escapeHtml(c.coachAirTypeTh)}</div>
                                <div class="coach-info-sub">${escapeHtml(c.coachDesc)}</div>
                              </div>
                              <div class="coach-right">
                                <div class="coach-right-info">
                                  <span class="coach-avail">ว่าง ${c.availableSeatCount} ที่</span>
                                  <span class="coach-price">${priceText}</span>
                                </div>
                                <button type="button" class="coach-book-btn js-book-dticket" data-date="${escapeHtml(day.date)}" title="เข้าหน้าเลือกขบวน ${escapeHtml(t.trainNo)} บน D-Ticket">จอง ↗</button>
                              </div>
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  </div>`
                )
                .join("")}
            </div>`
          : "";

      return `
        <article class="day-card" id="day-${safeId}">
          <div class="day-card-header">
            <div class="day-title">${formatThaiFull(day.date)}</div>
            <div class="day-badges">
              ${badgeHtml}
              <button type="button" class="book-btn js-book-dticket" data-date="${escapeHtml(day.date)}">ไปหน้าจอง D-Ticket ↗</button>
            </div>
          </div>
          ${trainsHtml}
        </article>
      `;
    })
    .join("");

  container.querySelectorAll(".js-book-dticket").forEach((btn) => {
    btn.addEventListener("click", () => {
      openDticketBooking(
        btn.dataset.date,
        document.getElementById("originId").value,
        document.getElementById("destId").value,
        document.getElementById("minSeats").value || "1"
      );
    });
  });
}

function openDticketBooking(dateDMY, originId, destId, seatPerson = "1") {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "https://dticket.railway.co.th/DTicketPublicWeb/booking/booking";
  form.target = "_blank";
  form.style.display = "none";

  const fields = {
    tripType: "1",
    provinceStart: originId,
    provinceEnd: destId,
    "date-start": dateDMY,
    "date-end": "",
    seatperson: String(seatPerson || "1"),
    lineId: "0",
  };

  Object.entries(fields).forEach(([name, value]) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });

  document.body.appendChild(form);
  form.submit();
  form.remove();
}

function stopScan() {
  if (scanAbortController) {
    scanAbortController.abort();
    scanAbortController = null;
  }
  document.getElementById("searchBtn").disabled = false;
  document.getElementById("stopBtn").classList.add("hidden");
}

function buildDateRangeList(startYMD, endYMD) {
  const start = parseYMD(startYMD);
  let end = parseYMD(endYMD);
  if (end < start) end = new Date(start);
  const maxEnd = new Date(start);
  maxEnd.setDate(start.getDate() + 44);
  if (end > maxEnd) end = maxEnd;

  const ymdList = [];
  const dmyList = [];
  const cur = new Date(start);
  while (cur <= end) {
    ymdList.push(toYMD(cur));
    dmyList.push(toDMY(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return { ymdList, dmyList };
}

async function startScan(e) {
  e.preventDefault();
  const originId = document.getElementById("originId").value;
  const destId = document.getElementById("destId").value;
  const startDate = document.getElementById("startDate").value;
  const endDate = document.getElementById("endDate").value;

  if (!originId || !destId) {
    alert("กรุณาเลือกสถานีต้นทางและปลายทางจากรายการ");
    return;
  }
  if (originId === destId) {
    alert("สถานีต้นทางและปลายทางต้องไม่ซ้ำกัน");
    return;
  }

  stopScan();
  dayResultsData = [];
  scanAbortController = new AbortController();

  const { ymdList, dmyList } = buildDateRangeList(startDate, endDate);
  const total = ymdList.length;

  const resultsSection = document.getElementById("resultsSection");
  resultsSection.classList.remove("hidden");
  document.getElementById("dayResults").innerHTML = "";
  document.getElementById("progressBar").style.width = "0%";
  document.getElementById("progressText").textContent = "กำลังเริ่มสแกนข้อมูลจาก D-Ticket...";
  document.getElementById("searchBtn").disabled = true;
  document.getElementById("stopBtn").classList.remove("hidden");

  renderDateStrip(dmyList);

  const coachClass = getActivePillValue("classGroup");
  const seatType = getActivePillValue("seatTypeGroup");
  const airType = getActivePillValue("airTypeGroup");
  const minSeats = document.getElementById("minSeats").value;
  const trainFilter = document.getElementById("trainFilter").value.trim();

  // Scan in 3-day chunks with 2 concurrent requests so 14 days finishes in ~3-4s
  const chunkSize = 3;
  const chunks = [];
  for (let i = 0; i < ymdList.length; i += chunkSize) {
    chunks.push(ymdList.slice(i, i + chunkSize));
  }
  const dateOrder = new Map(dmyList.map((d, idx) => [d, idx]));
  let completed = 0;

  async function runChunk(chunk) {
    const params = new URLSearchParams({
      origin_id: originId,
      dest_id: destId,
      start_date: chunk[0],
      end_date: chunk[chunk.length - 1],
      coach_class: coachClass,
      seat_type: seatType,
      air_type: airType,
      min_seats: minSeats,
      train_filter: trainFilter,
    });
    const resp = await fetch(`/api/v1/availability?${params.toString()}`, {
      signal: scanAbortController.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    for (const dayRes of data.days || []) {
      dayResultsData.push(dayRes);
      updateDatePill(dayRes);
      completed += 1;
    }
    dayResultsData.sort((a, b) => (dateOrder.get(a.date) ?? 0) - (dateOrder.get(b.date) ?? 0));
    renderAllDayCards();
    const pct = Math.round((completed / total) * 100);
    document.getElementById("progressBar").style.width = `${pct}%`;
    const availDays = dayResultsData.filter((d) => d.matchedCount > 0).length;
    document.getElementById("progressText").textContent =
      `กำลังตรวจวันที่ ${completed}/${total} • พบ ${availDays} วันที่มีที่นั่งว่าง`;
  }

  try {
    const concurrency = 1;
    for (let i = 0; i < chunks.length; i += concurrency) {
      const batch = chunks.slice(i, i + concurrency);
      await Promise.all(batch.map((c) => runChunk(c)));
    }

    const availDays = dayResultsData.filter((d) => d.matchedCount > 0).length;
    document.getElementById("progressText").textContent =
      `สแกนครบ ${total} วันแล้ว — พบทั้งหมด ${availDays} วันที่มีที่นั่งว่างตามเงื่อนไข`;
  } catch (err) {
    if (err.name === "AbortError") {
      document.getElementById("progressText").textContent += " (หยุดโดยผู้ใช้)";
    } else {
      document.getElementById("progressText").textContent =
        `เกิดข้อผิดพลาดในการดึงข้อมูล: ${err.message}`;
    }
  } finally {
    stopScan();
  }
}

function setupApiPortal() {
  const baseUrl = window.location.origin;
  const today = new Date();
  const end = new Date();
  end.setDate(today.getDate() + 3);

  const curlCmd = `curl -s "${baseUrl}/api/v1/availability?origin_id=1679&dest_id=74&start_date=${toYMD(today)}&end_date=${toYMD(end)}&coach_class=2&seat_type=1&air_type=1&min_seats=1"`;
  document.getElementById("curlSnippet").textContent = curlCmd;

  document.getElementById("copyCurlBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(curlCmd);
      const btn = document.getElementById("copyCurlBtn");
      btn.textContent = "คัดลอกแล้ว ✓";
      setTimeout(() => (btn.textContent = "คัดลอก"), 1500);
    } catch {}
  });

  document.getElementById("testApiBtn").addEventListener("click", async () => {
    const out = document.getElementById("apiTestOutput");
    out.textContent = "กำลังเรียก /api/v1/availability ...";
    try {
      const url = `/api/v1/availability?origin_id=1679&dest_id=74&start_date=${toYMD(today)}&end_date=${toYMD(end)}&coach_class=all&min_seats=1`;
      const res = await fetch(url);
      const json = await res.json();
      out.textContent = JSON.stringify(json, null, 2);
    } catch (err) {
      out.textContent = `Error: ${err.message}`;
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupDates(14);
  setupCombobox("originInput", "originId", "originDropdown");
  setupCombobox("destInput", "destId", "destDropdown");
  loadStations();
  setupApiPortal();

  // Tab switcher
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".nav-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const target = tab.dataset.tab;
      ["finder", "timetable", "tracking", "api"].forEach((id) => {
        const el = document.getElementById(`tab-${id}`);
        if (el) el.classList.toggle("hidden", target !== id);
      });
      if (target === "tracking") {
        initTrackingTab();
      }
    });
  });

  // Quick station chips (finder + timetable)
  document.querySelectorAll(".quick-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const box = chip.closest(".quick-chips");
      if (box.dataset.target) {
        selectStationByName(box.dataset.target, chip.dataset.name);
      } else if (box.dataset.ttTarget) {
        selectStationByName(`tt-${box.dataset.ttTarget}`, chip.dataset.name);
      } else if (box.dataset.trTarget) {
        selectStationByName(`tr-${box.dataset.trTarget}`, chip.dataset.name);
      }
    });
  });

  // Swap button
  document.getElementById("swapBtn").addEventListener("click", () => {
    const oIn = document.getElementById("originInput");
    const oId = document.getElementById("originId");
    const dIn = document.getElementById("destInput");
    const dId = document.getElementById("destId");
    [oIn.value, dIn.value] = [dIn.value, oIn.value];
    [oId.value, dId.value] = [dId.value, oId.value];
  });

  // Date presets
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      setupDates(Number(btn.dataset.days));
    });
  });

  // Pill groups
  document.querySelectorAll(".pill-group").forEach((group) => {
    group.addEventListener("click", (e) => {
      const pill = e.target.closest(".pill");
      if (!pill) return;
      group.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
    });
  });

  document.getElementById("onlyAvailToggle").addEventListener("change", renderAllDayCards);
  document.getElementById("searchForm").addEventListener("submit", startScan);
  document.getElementById("stopBtn").addEventListener("click", stopScan);
});

// ---------------- Donate Modal (PTtectStudio Dynamic QR) ----------------
async function loadDonateQr(amount) {
  const imgEl = document.getElementById("donateQrImg");
  const saveBtn = document.getElementById("saveDonateQrBtn");
  const q = amount && amount > 0 ? `?amount=${encodeURIComponent(amount)}` : "";
  const pngUrl = `/api/v1/donate-qr.png${q}`;

  if (imgEl) imgEl.src = pngUrl;
  if (saveBtn) {
    saveBtn.href = pngUrl;
    const suffix = amount && amount > 0 ? `-${amount}THB` : "";
    saveBtn.download = `PTtectStudio-Tip-QR${suffix}.png`;
  }

  document.getElementById("donateIdLabel").textContent =
    amount && amount > 0
      ? `สแกนด้วยแอปธนาคาร • ยอด ฿${Number(amount).toLocaleString()}`
      : `สแกนด้วยแอปธนาคาร • ระบุยอดเองได้`;

  try {
    const res = await fetch(`/api/v1/donate-qr${q}`);
    const data = await res.json();
    const bmcWrap = document.getElementById("donateBmcWrap");
    const bmcLink = document.getElementById("donateBmcLink");
    if (data.bmcUrl) {
      bmcLink.href = data.bmcUrl;
      bmcWrap.classList.remove("hidden");
    } else {
      bmcWrap.classList.add("hidden");
    }
    if (data.name) {
      document.getElementById("donateNameLabel").textContent = data.name;
    }
  } catch (err) {
    console.error("Donate QR error:", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("donateModal");
  const openBtn = document.getElementById("openDonateBtn");
  const closeBtn = document.getElementById("closeDonateBtn");
  const customInput = document.getElementById("customDonateAmt");
  let currentAmt = 20;

  if (!modal || !openBtn) return;

  openBtn.addEventListener("click", () => {
    modal.classList.remove("hidden");
    loadDonateQr(currentAmt);
  });

  closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });

  document.querySelectorAll(".donate-amounts .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".donate-amounts .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentAmt = Number(btn.dataset.amt || 0);
      customInput.value = "";
      loadDonateQr(currentAmt);
    });
  });

  let amtTimer = null;
  customInput.addEventListener("input", () => {
    document.querySelectorAll(".donate-amounts .pill").forEach((b) => b.classList.remove("active"));
    currentAmt = Number(customInput.value || 0);
    clearTimeout(amtTimer);
    amtTimer = setTimeout(() => loadDonateQr(currentAmt), 250);
  });
});

// ---------------- Anti-Copy Protection ----------------
document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest("input, textarea, .code-block, .site-footer, .leaflet-control-attribution, .pdpa-notice")) {
    e.preventDefault();
  }
});

document.addEventListener("keydown", (e) => {
  const key = (e.key || "").toLowerCase();
  const isMod = e.ctrlKey || e.metaKey;
  if (
    key === "f12" ||
    (isMod && ["u", "s"].includes(key)) ||
    (isMod && e.shiftKey && ["i", "j", "c"].includes(key))
  ) {
    e.preventDefault();
  }
});

// ---------------- Timetable Module ----------------
let ttTrainsCache = [];

function calcDurationText(depTime, arrTime) {
  if (!depTime || !arrTime) return "";
  const [dh, dm] = depTime.split(":").map(Number);
  const [ah, am] = arrTime.split(":").map(Number);
  if (Number.isNaN(dh) || Number.isNaN(ah)) return "";
  let mins = ah * 60 + am - (dh * 60 + dm);
  if (mins <= 0) mins += 24 * 60;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} ชม. ${m} นาที`;
}

function matchTimePeriod(depTime, period) {
  if (period === "all" || !depTime) return true;
  const hour = Number(depTime.split(":")[0]);
  if (period === "morning") return hour >= 5 && hour < 12;
  if (period === "afternoon") return hour >= 12 && hour < 18;
  if (period === "night") return hour >= 18 || hour < 5;
  return true;
}

function renderTimetableList() {
  const listEl = document.getElementById("ttResultsList");
  const period = getActivePillValue("ttPeriodGroup");
  const filtered = ttTrainsCache.filter((t) => matchTimePeriod(t.departureTime, period));

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">ไม่พบขบวนรถในช่วงเวลาที่เลือก</div>`;
    return;
  }

  const originName = document.getElementById("ttOriginInput").value || "ต้นทาง";
  const destName = document.getElementById("ttDestInput").value || "ปลายทาง";

  listEl.innerHTML = filtered
    .map((t) => {
      const prices = [];
      (t.coaches || []).forEach((c) => {
        if (c.minPrice != null) prices.push(c.minPrice);
        if (c.maxPrice != null) prices.push(c.maxPrice);
      });
      const priceRange =
        prices.length > 0
          ? Math.min(...prices) === Math.max(...prices)
            ? `฿${Math.min(...prices).toLocaleString()}`
            : `฿${Math.min(...prices).toLocaleString()} – ฿${Math.max(...prices).toLocaleString()}`
          : "ดูราคาหน้าจอง";

      const totalAvail = t.totalAvailableSeats || 0;
      const coachesHtml = (t.coaches || [])
        .map((c) => {
          const has = c.availableSeatCount > 0;
          return `<span class="tt-coach-pill ${has ? "has-seat" : "no-seat"}">
            ${escapeHtml(c.coachClassDescTh)} ${escapeHtml(c.coachSeatTypeTh)} (${escapeHtml(c.coachAirTypeTh)})
            <strong>${has ? `ว่าง ${c.availableSeatCount}` : "เต็ม"}</strong>
          </span>`;
        })
        .join("");

      return `
        <article class="tt-card">
          <div class="tt-card-top">
            <div>
              <div class="tt-train-badge">🚆 ขบวน ${escapeHtml(t.trainNo)}</div>
              <span class="tt-type-tag">${escapeHtml(t.trainTypeNameTh)}</span>
            </div>

            <div class="tt-timeline">
              <div class="tt-time-col">
                <div class="tt-time-big">${escapeHtml(t.departureTime)}</div>
                <div class="tt-time-sub">${escapeHtml(originName)}</div>
              </div>
              <div class="tt-track">
                <span class="tt-duration">${calcDurationText(t.departureTime, t.arrivalTime)}</span>
                <div class="tt-line"></div>
              </div>
              <div class="tt-time-col">
                <div class="tt-time-big">${escapeHtml(t.arrivalTime)}</div>
                <div class="tt-time-sub">${escapeHtml(destName)}</div>
              </div>
            </div>

            <div class="tt-price-col">
              <div class="tt-price-range">${priceRange}</div>
              <span class="${totalAvail > 0 ? "badge-avail" : "badge-full"}">
                ${totalAvail > 0 ? `ว่างรวม ${totalAvail} ที่` : "เต็มทุกตู้"}
              </span>
              <button type="button" class="book-btn js-check-train-days" data-train="${escapeHtml(t.trainNo)}">
                เช็กวันว่างขบวนนี้ →
              </button>
            </div>
          </div>
          <div class="tt-coaches-row">${coachesHtml}</div>
        </article>
      `;
    })
    .join("");

  listEl.querySelectorAll(".js-check-train-days").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("originInput").value = document.getElementById("ttOriginInput").value;
      document.getElementById("originId").value = document.getElementById("ttOriginId").value;
      document.getElementById("destInput").value = document.getElementById("ttDestInput").value;
      document.getElementById("destId").value = document.getElementById("ttDestId").value;
      document.getElementById("trainFilter").value = btn.dataset.train;
      document.querySelector('.nav-tab[data-tab="finder"]').click();
      document.getElementById("searchForm").dispatchEvent(new Event("submit"));
    });
  });
}

async function fetchTimetable(e) {
  e.preventDefault();
  const originId = document.getElementById("ttOriginId").value;
  const destId = document.getElementById("ttDestId").value;
  const dateVal = document.getElementById("ttDate").value;

  if (!originId || !destId) {
    alert("กรุณาเลือกสถานีต้นทางและปลายทางจากรายการ");
    return;
  }

  const sec = document.getElementById("ttResultsSection");
  const sumBar = document.getElementById("ttSummaryBar");
  const listEl = document.getElementById("ttResultsList");
  sec.classList.remove("hidden");
  sumBar.innerHTML = `<div class="progress-text">กำลังดึงตารางเดินรถจาก D-Ticket...</div>`;
  listEl.innerHTML = "";

  try {
    const params = new URLSearchParams({
      origin_id: originId,
      dest_id: destId,
      date: dateVal,
    });
    const res = await fetch(`/api/v1/trains?${params.toString()}`);
    const data = await res.json();
    ttTrainsCache = data.trains || [];
    sumBar.innerHTML = `<div class="progress-text">พบทั้งหมด ${ttTrainsCache.length} ขบวน ในวันที่ ${escapeHtml(data.date || dateVal)}</div>`;
    renderTimetableList();
  } catch (err) {
    sumBar.innerHTML = `<div class="progress-text">ไม่สามารถดึงตารางเดินรถได้: ${escapeHtml(err.message)}</div>`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const ttDate = document.getElementById("ttDate");
  if (ttDate) ttDate.value = toYMD(new Date());
  setupCombobox("ttOriginInput", "ttOriginId", "ttOriginDropdown");
  setupCombobox("ttDestInput", "ttDestId", "ttDestDropdown");

  const ttSwap = document.getElementById("ttSwapBtn");
  if (ttSwap) {
    ttSwap.addEventListener("click", () => {
      const oIn = document.getElementById("ttOriginInput");
      const oId = document.getElementById("ttOriginId");
      const dIn = document.getElementById("ttDestInput");
      const dId = document.getElementById("ttDestId");
      [oIn.value, dIn.value] = [dIn.value, oIn.value];
      [oId.value, dId.value] = [dId.value, oId.value];
    });
  }

  const ttForm = document.getElementById("timetableForm");
  if (ttForm) ttForm.addEventListener("submit", fetchTimetable);

  const ttPeriod = document.getElementById("ttPeriodGroup");
  if (ttPeriod) {
    ttPeriod.addEventListener("click", () => {
      if (ttTrainsCache.length > 0) renderTimetableList();
    });
  }
});

// ---------------- Live Railway Map & Real-time Speed-Based Tracker ----------------
let railwayMap = null;
let alertLayerGroup = null;
let selectedTrainLayer = null;
let liveUpdateTimer = null;
let currentRouteTrains = [];
let selectedTrainObj = null;
let activeTrackData = null;

// Dense station-by-station coordinates following Thailand's real railway curves
const RAIL_LINES = {
  north: {
    color: "#1d4ed8",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "ดอนเมือง", coords: [13.9144, 100.5983] },
      { name: "รังสิต", coords: [13.9875, 100.6016] },
      { name: "อยุธยา", coords: [14.3574, 100.5836] },
      { name: "ชุมทางบ้านภาชี", coords: [14.4488, 100.7351] },
      { name: "ลพบุรี", coords: [14.7988, 100.6137] },
      { name: "บ้านหมี่", coords: [15.0439, 100.5408] },
      { name: "จันเสน", coords: [15.1743, 100.4367] },
      { name: "ตาคลี", coords: [15.2654, 100.3435] },
      { name: "ปากน้ำโพ", coords: [15.7024, 100.1419] },
      { name: "ชุมแสง", coords: [15.8878, 100.3059] },
      { name: "บางมูลนาก", coords: [16.0289, 100.3788] },
      { name: "ตะพานหิน", coords: [16.2155, 100.4222] },
      { name: "พิจิตร", coords: [16.4419, 100.3489] },
      { name: "พิษณุโลก", coords: [16.8172, 100.2643] },
      { name: "พรหมพิราม", coords: [17.0376, 100.2072] },
      { name: "พิชัย", coords: [17.2872, 100.0886] },
      { name: "บ้านดารา", coords: [17.4167, 100.1008] },
      { name: "ตรอน", coords: [17.4682, 100.1194] },
      { name: "อุตรดิตถ์", coords: [17.6203, 100.0987] },
      { name: "ศิลาอาสน์", coords: [17.6431, 100.1072] },
      { name: "เด่นชัย", coords: [17.9818, 100.0566] },
      { name: "บ้านปิน", coords: [18.1066, 99.8634] },
      { name: "แม่เมาะ", coords: [18.2738, 99.6542] },
      { name: "ลำปาง", coords: [18.2818, 99.4716] },
      { name: "ห้างฉัตร", coords: [18.3347, 99.3498] },
      { name: "ขุนตาน", coords: [18.4945, 99.2664] },
      { name: "ทาชมภู", coords: [18.5142, 99.1806] },
      { name: "ลำพูน", coords: [18.5774, 99.0191] },
      { name: "เชียงใหม่", coords: [18.7834, 99.0173] },
    ],
  },
  ne_nk: {
    color: "#059669",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "ดอนเมือง", coords: [13.9144, 100.5983] },
      { name: "อยุธยา", coords: [14.3574, 100.5836] },
      { name: "ชุมทางบ้านภาชี", coords: [14.4488, 100.7351] },
      { name: "สระบุรี", coords: [14.5289, 100.9102] },
      { name: "แก่งคอย", coords: [14.5877, 100.9949] },
      { name: "มวกเหล็ก", coords: [14.6561, 101.2016] },
      { name: "ปากช่อง", coords: [14.7082, 101.4106] },
      { name: "ลำตะคอง", coords: [14.8195, 101.5586] },
      { name: "สีคิ้ว", coords: [14.8924, 101.7204] },
      { name: "สูงเนิน", coords: [14.8975, 101.8211] },
      { name: "นครราชสีมา", coords: [14.9712, 102.0785] },
      { name: "ชุมทางถนนจิระ", coords: [14.9729, 102.1112] },
      { name: "โนนสูง", coords: [15.1742, 102.2546] },
      { name: "บัวใหญ่", coords: [15.5861, 102.4264] },
      { name: "เมืองพล", coords: [15.8147, 102.5997] },
      { name: "บ้านไผ่", coords: [16.0603, 102.7312] },
      { name: "ขอนแก่น", coords: [16.4316, 102.8287] },
      { name: "น้ำพอง", coords: [16.6952, 102.8639] },
      { name: "กุมภวาปี", coords: [17.1066, 102.9873] },
      { name: "อุดรธานี", coords: [17.4063, 102.8012] },
      { name: "หนองคาย", coords: [17.8686, 102.7289] },
    ],
  },
  ne_ub: {
    color: "#0d9488",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "อยุธยา", coords: [14.3574, 100.5836] },
      { name: "สระบุรี", coords: [14.5289, 100.9102] },
      { name: "แก่งคอย", coords: [14.5877, 100.9949] },
      { name: "ปากช่อง", coords: [14.7082, 101.4106] },
      { name: "นครราชสีมา", coords: [14.9712, 102.0785] },
      { name: "ชุมทางถนนจิระ", coords: [14.9729, 102.1112] },
      { name: "จักราช", coords: [15.0044, 102.4161] },
      { name: "ลำปลายมาศ", coords: [15.0258, 102.8384] },
      { name: "บุรีรัมย์", coords: [14.9977, 103.1038] },
      { name: "สุรินทร์", coords: [14.8837, 103.4939] },
      { name: "ศีขรภูมิ", coords: [14.9437, 103.7889] },
      { name: "ศรีสะเกษ", coords: [15.1149, 104.3292] },
      { name: "กันทรารมย์", coords: [15.1072, 104.5653] },
      { name: "อุบลราชธานี", coords: [15.1972, 104.8594] },
    ],
  },
  south: {
    color: "#b91c1c",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "ศาลายา", coords: [13.8027, 100.3237] },
      { name: "นครปฐม", coords: [13.8229, 100.0623] },
      { name: "บ้านโป่ง", coords: [13.8169, 99.8744] },
      { name: "ราชบุรี", coords: [13.5364, 99.8213] },
      { name: "เพชรบุรี", coords: [13.1126, 99.9403] },
      { name: "ชะอำ", coords: [12.7995, 99.9669] },
      { name: "หัวหิน", coords: [12.5673, 99.9547] },
      { name: "ปราณบุรี", coords: [12.3853, 99.9143] },
      { name: "กุยบุรี", coords: [12.0837, 99.8532] },
      { name: "ประจวบคีรีขันธ์", coords: [11.8105, 99.7945] },
      { name: "บางสะพานใหญ่", coords: [11.2131, 99.5125] },
      { name: "ชุมพร", coords: [10.4966, 99.1802] },
      { name: "หลังสวน", coords: [9.9469, 99.0793] },
      { name: "ไชยา", coords: [9.3863, 99.1983] },
      { name: "สุราษฎร์ธานี", coords: [9.1235, 99.2336] },
      { name: "บ้านส้อง", coords: [8.6475, 99.3736] },
      { name: "ทุ่งสง", coords: [8.1636, 99.6798] },
      { name: "พัทลุง", coords: [7.6164, 100.0728] },
      { name: "หาดใหญ่", coords: [7.0049, 100.4682] },
      { name: "ยะลา", coords: [6.5416, 101.2804] },
      { name: "สุไหงโก-ลก", coords: [6.0294, 101.9652] },
    ],
  },
  east: {
    color: "#d97706",
    stops: [
      { name: "กรุงเทพ", coords: [13.7393, 100.517] },
      { name: "หัวหมาก", coords: [13.7383, 100.6454] },
      { name: "ลาดกระบัง", coords: [13.7282, 100.7478] },
      { name: "ฉะเชิงเทรา", coords: [13.6887, 101.0632] },
      { name: "ปราจีนบุรี", coords: [14.0574, 101.3688] },
      { name: "กบินทร์บุรี", coords: [13.9498, 101.7176] },
      { name: "สระแก้ว", coords: [13.8141, 102.0721] },
      { name: "อรัญประเทศ", coords: [13.6929, 102.4998] },
    ],
  },
};

function haversineKm(c1, c2) {
  const R = 6371;
  const dLat = ((c2[0] - c1[0]) * Math.PI) / 180;
  const dLng = ((c2[1] - c1[1]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((c1[0] * Math.PI) / 180) *
      Math.cos((c2[0] * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findStopIndex(stops, name) {
  if (!name) return -1;
  const clean = name.replace("สถานีกลาง", "").replace("ชุมทาง", "").trim();
  let idx = stops.findIndex((s) => s.name === name || s.name === clean);
  if (idx >= 0) return idx;
  return stops.findIndex((s) => name.includes(s.name) || s.name.includes(clean));
}

function resolveTrackForStations(originName, destName) {
  for (const line of Object.values(RAIL_LINES)) {
    const i1 = findStopIndex(line.stops, originName);
    const i2 = findStopIndex(line.stops, destName);
    if (i1 >= 0 && i2 >= 0 && i1 !== i2) {
      const sliced = i1 < i2 ? line.stops.slice(i1, i2 + 1) : line.stops.slice(i2, i1 + 1).reverse();
      return buildTrackMetrics(line.color, sliced);
    }
  }
  return buildTrackMetrics(RAIL_LINES.north.color, RAIL_LINES.north.stops);
}

function buildTrackMetrics(color, stops) {
  const cumKm = [0];
  for (let i = 1; i < stops.length; i++) {
    cumKm.push(cumKm[i - 1] + haversineKm(stops[i - 1].coords, stops[i].coords));
  }
  return { color, stops, cumKm, totalKm: cumKm[cumKm.length - 1] || 1 };
}

function getBangkokDateTime() {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMs + 7 * 3600000);
}

function getBangkokTodayYMD() {
  return toYMD(getBangkokDateTime());
}

function estimateTrainState(train, track) {
  const bkkNow = getBangkokDateTime();
  const nowSec = bkkNow.getHours() * 3600 + bkkNow.getMinutes() * 60 + bkkNow.getSeconds();
  const [dh, dm] = (train.departureTime || "00:00").split(":").map(Number);
  const [ah, am] = (train.arrivalTime || "00:00").split(":").map(Number);
  const depSec = dh * 3600 + dm * 60;
  let arrSec = ah * 3600 + am * 60;
  const overnight = arrSec <= depSec;
  if (overnight) arrSec += 86400;
  const durationSec = Math.max(60, arrSec - depSec);

  let elapsedSec = 0;
  let status = "waiting";

  if (nowSec >= depSec && nowSec <= arrSec) {
    elapsedSec = nowSec - depSec;
    status = "running";
  } else if (overnight && nowSec + 86400 <= arrSec) {
    elapsedSec = nowSec + 86400 - depSec;
    status = "running";
  } else if (nowSec > arrSec) {
    status = "arrived";
    elapsedSec = durationSec;
  }

  const speedKmh = track.totalKm / (durationSec / 3600);
  const traveledKm =
    status === "running"
      ? Math.min(track.totalKm, (elapsedSec / 3600) * speedKmh)
      : status === "arrived"
      ? track.totalKm
      : 0;

  // Interpolate exact point along track using distance (km)
  const { stops, cumKm, totalKm } = track;
  let idx = 0;
  while (idx < cumKm.length - 2 && cumKm[idx + 1] < traveledKm) idx++;
  const segLen = Math.max(0.001, cumKm[idx + 1] - cumKm[idx]);
  const frac = Math.max(0, Math.min(1, (traveledKm - cumKm[idx]) / segLen));
  const p1 = stops[idx].coords;
  const p2 = stops[idx + 1].coords;
  const coords = [p1[0] + (p2[0] - p1[0]) * frac, p1[1] + (p2[1] - p1[1]) * frac];
  const nearestStop = frac < 0.5 ? stops[idx] : stops[idx + 1];

  const remMins = Math.max(0, Math.round((durationSec - elapsedSec) / 60));
  const remH = Math.floor(remMins / 60);
  const remM = remMins % 60;
  const progress = traveledKm / totalKm;

  return {
    status,
    pct: Math.round(progress * 100),
    coords,
    speedKmh: Math.round(speedKmh),
    traveledKm: Math.round(traveledKm),
    totalKm: Math.round(totalKm),
    nearestStation: nearestStop.name,
    remainingText: status === "running" ? `อีก ~${remH} ชม. ${remM} นาที` : "",
  };
}

let trackedMarker = null;

function renderSelectedTrainOnMap(shouldZoom = false) {
  if (!railwayMap || !selectedTrainLayer) return;
  const infoBox = document.getElementById("trackedTrainInfo");

  if (!selectedTrainObj || !activeTrackData) {
    selectedTrainLayer.clearLayers();
    trackedMarker = null;
    infoBox.classList.add("hidden");
    return;
  }

  const state = estimateTrainState(selectedTrainObj, activeTrackData);
  const { color, stops } = activeTrackData;

  if (shouldZoom || !trackedMarker) {
    selectedTrainLayer.clearLayers();

    L.polyline(
      stops.map((s) => s.coords),
      { color, weight: 4.5, opacity: 0.8 }
    ).addTo(selectedTrainLayer);

    L.circleMarker(stops[0].coords, { radius: 6, color: "#16233b", fillColor: "#fff", fillOpacity: 1, weight: 2 })
      .bindTooltip(`ต้นทาง: ${stops[0].name}`)
      .addTo(selectedTrainLayer);
    L.circleMarker(stops[stops.length - 1].coords, { radius: 6, color: "#b91c1c", fillColor: "#fff", fillOpacity: 1, weight: 2 })
      .bindTooltip(`ปลายทาง: ${stops[stops.length - 1].name}`)
      .addTo(selectedTrainLayer);

    const trainIcon = L.divIcon({
      className: "",
      html: `<div class="train-pulse-wrap"><span class="train-pulse-ring"></span><span class="train-core">🚆</span></div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
    trackedMarker = L.marker(state.coords, { icon: trainIcon, zIndexOffset: 1000 }).addTo(selectedTrainLayer);
    if (shouldZoom) {
      railwayMap.flyTo(state.coords, 10, { duration: 0.8 });
    }
  } else {
    // Smoothly glide existing marker along real track at real speed!
    trackedMarker.setLatLng(state.coords);
  }

  trackedMarker.bindPopup(`
    <div style="min-width:210px">
      <strong>🚆 ขบวน ${escapeHtml(selectedTrainObj.trainNo)} (${escapeHtml(selectedTrainObj.trainTypeNameTh)})</strong><br>
      เวลา: ${escapeHtml(selectedTrainObj.departureTime)} → ${escapeHtml(selectedTrainObj.arrivalTime)}<br>
      <strong>ความเร็วเฉลี่ยจริง:</strong> ~${state.speedKmh} กม./ชม.<br>
      <strong>ระยะทาง:</strong> ${state.traveledKm} / ${state.totalKm} กม. (${state.pct}%)<br>
      <strong>ใกล้สถานี:</strong> ${escapeHtml(state.nearestStation)}
    </div>
  `);

  const statusBadge =
    state.status === "running"
      ? `<span class="badge-avail">กำลังวิ่ง ~${state.speedKmh} กม./ชม. (${state.pct}%)</span>`
      : state.status === "waiting"
      ? `<span class="zone-badge zone-warn">รอออกเวลา ${selectedTrainObj.departureTime}</span>`
      : `<span class="badge-full">ถึงปลายทางแล้ว</span>`;

  infoBox.classList.remove("hidden");
  infoBox.innerHTML = `
    <div>
      <strong>🚆 ขบวน ${escapeHtml(selectedTrainObj.trainNo)} (${escapeHtml(selectedTrainObj.trainTypeNameTh)})</strong>
      • ${escapeHtml(stops[0].name)} (${escapeHtml(selectedTrainObj.departureTime)}) → ${escapeHtml(stops[stops.length - 1].name)} (${escapeHtml(selectedTrainObj.arrivalTime)})
      <div style="font-size:0.82rem;color:#475569;margin-top:2px;">
        ตำแหน่งคาดการณ์: <strong>ใกล้สถานี${escapeHtml(state.nearestStation)}</strong> • ระยะทาง ${state.traveledKm}/${state.totalKm} กม. ${state.remainingText ? `(${state.remainingText})` : ""}
      </div>
    </div>
    <div>${statusBadge}</div>
  `;
}

function populateTrainSelect() {
  const trainSel = document.getElementById("trackTrainSelect");
  const filterNo = (document.getElementById("trTrainNoInput")?.value || "").trim().toLowerCase();
  const list = filterNo
    ? currentRouteTrains.filter((t) => t.trainNo.toLowerCase().includes(filterNo))
    : currentRouteTrains;

  if (list.length === 0) {
    trainSel.innerHTML = `<option value="">-- ไม่พบขบวนรถที่ตรงกันวันนี้ --</option>`;
    return;
  }

  const opts = list.map((t) => {
    const origIdx = currentRouteTrains.indexOf(t);
    const st = estimateTrainState(t, activeTrackData);
    const tag =
      st.status === "running"
        ? `🟢 กำลังวิ่ง (${st.pct}% - ใกล้${st.nearestStation})`
        : st.status === "waiting"
        ? `🟡 รอออก ${t.departureTime}`
        : `⚪ ถึงแล้ว`;
    return `<option value="${origIdx}">ขบวน ${escapeHtml(t.trainNo)} (${t.departureTime}→${t.arrivalTime}) • ${tag}</option>`;
  });

  trainSel.innerHTML = `<option value="">-- เลือกขบวนรถเพื่อซูมติดตาม (ทั้งหมด ${list.length} ขบวน) --</option>${opts.join("")}`;
}

async function loadRouteTrainsForTracking() {
  const originId = document.getElementById("trOriginId")?.value;
  const destId = document.getElementById("trDestId")?.value;
  const originName = document.getElementById("trOriginInput")?.value || "";
  const destName = document.getElementById("trDestInput")?.value || "";
  const trainSel = document.getElementById("trackTrainSelect");
  if (!originId || !destId || !trainSel) return;

  activeTrackData = resolveTrackForStations(originName, destName);
  trainSel.innerHTML = `<option value="">-- กำลังโหลดขบวนรถวันนี้... --</option>`;

  try {
    const todayBkk = getBangkokTodayYMD();
    const res = await fetch(`/api/v1/tracking/trains?origin_id=${originId}&dest_id=${destId}&date=${todayBkk}`);
    const data = await res.json();
    currentRouteTrains = data.trains || [];
    populateTrainSelect();
  } catch (err) {
    trainSel.innerHTML = `<option value="">-- โหลดขบวนรถไม่สำเร็จ --</option>`;
  }
}

function getAlertVisual(alert) {
  const kind = (alert.kind || "").toLowerCase();
  const title = (alert.title || "").toLowerCase();
  if (kind === "incident" || title.includes("อุบัติเหตุ") || title.includes("ขัดข้อง")) {
    return { emoji: "🚨", cls: "" };
  }
  if (kind.includes("speed") || title.includes("ความเร็ว")) {
    return { emoji: "⚠", cls: "warn" };
  }
  return { emoji: "🚧", cls: kind === "track_block" ? "" : "warn" };
}

async function loadTrackingData() {
  const updatedEl = document.getElementById("trackingUpdatedAt");
  const zoneList = document.getElementById("zoneStatusList");
  const alertList = document.getElementById("alertList");
  const countBadge = document.getElementById("alertCountBadge");

  updatedEl.textContent = "กำลังดึงข้อมูลสดจาก รฟท....";
  try {
    const res = await fetch("/api/v1/tracking/network");
    const data = await res.json();
    updatedEl.textContent = `อัปเดต: ${data.generatedAt || "-"}`;

    const zones = data.zones || [];
    zoneList.innerHTML = zones
      .map((z) => {
        let cls = "zone-ok";
        let label = "ปกติ";
        if (z.incident_count > 0 || z.cancel_count > 0) {
          cls = "zone-danger";
          label = `มีเหตุ ${z.incident_count} • ยกเลิก ${z.cancel_count}`;
        } else if (z.restriction_count > 0 || z.status > 0) {
          cls = "zone-warn";
          label = `ปิดทาง/ข้อจำกัด ${z.restriction_count} จุด`;
        }
        return `
          <div class="zone-item">
            <span><strong>${escapeHtml(z.name_th)}</strong></span>
            <span class="zone-badge ${cls}">${label}</span>
          </div>
        `;
      })
      .join("");

    const alerts = data.alerts || [];
    countBadge.textContent = `${alerts.length} จุด`;
    if (alertLayerGroup) alertLayerGroup.clearLayers();

    if (alerts.length === 0) {
      alertList.innerHTML = `<div class="zone-item"><span>ไม่มีอุบัติเหตุหรือจุดปิดทางในขณะนี้</span><span class="zone-badge zone-ok">ปกติ</span></div>`;
      return;
    }

    const markersRef = [];
    alerts.forEach((a) => {
      const vis = getAlertVisual(a);
      const alertIcon = L.divIcon({
        className: "",
        html: `<div class="alert-marker-wrap"><span class="alert-pulse-ring ${vis.cls}"></span><span class="alert-core ${vis.cls}">${vis.emoji}</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      const m = L.marker(a.coords, { icon: alertIcon }).addTo(alertLayerGroup);
      m.bindPopup(`
        <div style="min-width:190px">
          <strong style="color:#dc2626">${vis.emoji} ${escapeHtml(a.title)}</strong><br>
          <strong>จุด:</strong> ${escapeHtml(a.station)} ${a.line ? `(${escapeHtml(a.line)})` : ""}<br>
          ${a.reason ? `<strong>รายละเอียด:</strong> ${escapeHtml(a.reason)}<br>` : ""}
          ${a.start ? `<small>เริ่ม: ${escapeHtml(a.start)}</small>` : ""}
        </div>
      `);
      markersRef.push(m);
    });

    alertList.innerHTML = alerts
      .map((a, idx) => {
        const vis = getAlertVisual(a);
        return `
          <div class="alert-item" data-idx="${idx}">
            <div class="alert-item-title">${vis.emoji} ${escapeHtml(a.title)} — ${escapeHtml(a.station)}</div>
            <div class="alert-item-sub">${escapeHtml(a.line || "เครือข่าย รฟท.")} ${a.reason ? `• ${escapeHtml(a.reason)}` : ""}</div>
          </div>
        `;
      })
      .join("");

    alertList.querySelectorAll(".alert-item").forEach((item) => {
      item.addEventListener("click", () => {
        const idx = Number(item.dataset.idx);
        const a = alerts[idx];
        if (a && railwayMap) {
          railwayMap.flyTo(a.coords, 10, { duration: 0.7 });
          if (markersRef[idx]) markersRef[idx].openPopup();
        }
      });
    });
  } catch (err) {
    updatedEl.textContent = `โหลดข้อมูลไม่สำเร็จ: ${err.message}`;
  }
}

function initTrackingTab() {
  if (!railwayMap && window.L) {
    railwayMap = L.map("railwayMap").setView([13.2, 100.8], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
      maxZoom: 18,
    }).addTo(railwayMap);

    Object.values(RAIL_LINES).forEach((r) => {
      L.polyline(
        r.stops.map((s) => s.coords),
        { color: r.color, weight: 2.5, opacity: 0.35 }
      ).addTo(railwayMap);
    });

    alertLayerGroup = L.layerGroup().addTo(railwayMap);
    selectedTrainLayer = L.layerGroup().addTo(railwayMap);

    loadTrackingData();
    loadRouteTrainsForTracking();

    if (liveUpdateTimer) clearInterval(liveUpdateTimer);
    liveUpdateTimer = setInterval(() => {
      if (selectedTrainObj) renderSelectedTrainOnMap(false);
    }, 250);
  } else if (railwayMap) {
    setTimeout(() => railwayMap.invalidateSize(), 150);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  setupCombobox("trOriginInput", "trOriginId", "trOriginDropdown");
  setupCombobox("trDestInput", "trDestId", "trDestDropdown");

  const trSwap = document.getElementById("trSwapBtn");
  if (trSwap) {
    trSwap.addEventListener("click", () => {
      const oIn = document.getElementById("trOriginInput");
      const oId = document.getElementById("trOriginId");
      const dIn = document.getElementById("trDestInput");
      const dId = document.getElementById("trDestId");
      [oIn.value, dIn.value] = [dIn.value, oIn.value];
      [oId.value, dId.value] = [dId.value, oId.value];
    });
  }

  const refBtn = document.getElementById("refreshTrackingBtn");
  if (refBtn) refBtn.addEventListener("click", loadTrackingData);

  const loadTrainsBtn = document.getElementById("trLoadTrainsBtn");
  if (loadTrainsBtn) {
    loadTrainsBtn.addEventListener("click", () => {
      selectedTrainObj = null;
      renderSelectedTrainOnMap(false);
      loadRouteTrainsForTracking();
    });
  }

  const trainNoInput = document.getElementById("trTrainNoInput");
  if (trainNoInput) {
    trainNoInput.addEventListener("input", populateTrainSelect);
  }

  const trainSel = document.getElementById("trackTrainSelect");
  if (trainSel) {
    trainSel.addEventListener("change", () => {
      const val = trainSel.value;
      selectedTrainObj = val === "" ? null : currentRouteTrains[Number(val)];
      renderSelectedTrainOnMap(true);
    });
  }

  const resetBtn = document.getElementById("resetOverviewBtn");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (trainSel) trainSel.value = "";
      selectedTrainObj = null;
      renderSelectedTrainOnMap(false);
      if (railwayMap) railwayMap.flyTo([13.2, 100.8], 6, { duration: 0.7 });
    });
  }
});


