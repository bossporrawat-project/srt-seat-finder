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
                                <span class="coach-avail">ว่าง ${c.availableSeatCount} ที่</span>
                                <span class="coach-price">${priceText}</span>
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
              <a class="book-btn" href="https://dticket.railway.co.th/DTicketPublicWeb/home/Home" target="_blank" rel="noopener">จอง D-Ticket ↗</a>
            </div>
          </div>
          ${trainsHtml}
        </article>
      `;
    })
    .join("");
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

  // Scan in 4-day chunks so every request finishes fast on Serverless (Vercel)
  const chunkSize = 4;
  let completed = 0;

  try {
    for (let i = 0; i < ymdList.length; i += chunkSize) {
      const chunk = ymdList.slice(i, i + chunkSize);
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
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = await resp.json();
      for (const dayRes of data.days || []) {
        dayResultsData.push(dayRes);
        updateDatePill(dayRes);
        completed += 1;
      }
      renderAllDayCards();

      const pct = Math.round((completed / total) * 100);
      document.getElementById("progressBar").style.width = `${pct}%`;
      const availDays = dayResultsData.filter((d) => d.matchedCount > 0).length;
      document.getElementById("progressText").textContent =
        `กำลังตรวจวันที่ ${completed}/${total} • พบ ${availDays} วันที่มีที่นั่งว่าง`;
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
    saveBtn.download = `PTtectStudio-Donate-QR${suffix}.png`;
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
  if (!e.target.closest("input, textarea, .code-block")) {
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

// ---------------- Live Railway Map & Real-time Train Estimator ----------------
let railwayMap = null;
let alertLayerGroup = null;
let selectedTrainLayer = null;
let liveUpdateTimer = null;
let currentRouteTrains = [];
let selectedTrainObj = null;
let currentRouteKey = "north_up";

const ROUTE_WAYPOINTS = {
  north_up: {
    color: "#1d4ed8",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "อยุธยา", coords: [14.3574, 100.5836] },
      { name: "ลพบุรี", coords: [14.7988, 100.6137] },
      { name: "นครสวรรค์", coords: [15.6897, 100.1355] },
      { name: "พิษณุโลก", coords: [16.8172, 100.2643] },
      { name: "อุตรดิตถ์", coords: [17.6203, 100.0987] },
      { name: "เด่นชัย", coords: [17.9818, 100.0566] },
      { name: "ลำปาง", coords: [18.2818, 99.4716] },
      { name: "ลำพูน", coords: [18.5774, 99.0191] },
      { name: "เชียงใหม่", coords: [18.7834, 99.0173] },
    ],
  },
  ne_nk_up: {
    color: "#059669",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "สระบุรี", coords: [14.5289, 100.9102] },
      { name: "ปากช่อง", coords: [14.7082, 101.4106] },
      { name: "นครราชสีมา", coords: [14.9712, 102.0785] },
      { name: "บัวใหญ่", coords: [15.5861, 102.4264] },
      { name: "ขอนแก่น", coords: [16.4316, 102.8287] },
      { name: "อุดรธานี", coords: [17.4063, 102.8012] },
      { name: "หนองคาย", coords: [17.8686, 102.7289] },
    ],
  },
  ne_ub_up: {
    color: "#0d9488",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "สระบุรี", coords: [14.5289, 100.9102] },
      { name: "นครราชสีมา", coords: [14.9712, 102.0785] },
      { name: "บุรีรัมย์", coords: [14.9977, 103.1038] },
      { name: "สุรินทร์", coords: [14.8837, 103.4939] },
      { name: "ศรีสะเกษ", coords: [15.1149, 104.3292] },
      { name: "อุบลราชธานี", coords: [15.1972, 104.8594] },
    ],
  },
  south_down: {
    color: "#b91c1c",
    stops: [
      { name: "กรุงเทพอภิวัฒน์", coords: [13.8037, 100.5403] },
      { name: "นครปฐม", coords: [13.8229, 100.0623] },
      { name: "ราชบุรี", coords: [13.5364, 99.8213] },
      { name: "เพชรบุรี", coords: [13.1126, 99.9403] },
      { name: "หัวหิน", coords: [12.5673, 99.9547] },
      { name: "ประจวบคีรีขันธ์", coords: [11.8105, 99.7945] },
      { name: "ชุมพร", coords: [10.4966, 99.1802] },
      { name: "สุราษฎร์ธานี", coords: [9.1235, 99.2336] },
      { name: "ทุ่งสง", coords: [8.1636, 99.6798] },
      { name: "พัทลุง", coords: [7.6164, 100.0728] },
      { name: "หาดใหญ่", coords: [7.0049, 100.4682] },
    ],
  },
};

function getRouteData(routeKey) {
  const isDown = routeKey.endsWith("_down") && routeKey !== "south_down";
  const isSouthUp = routeKey === "south_up";
  let baseKey = routeKey;
  if (routeKey === "north_down") baseKey = "north_up";
  if (routeKey === "ne_nk_down") baseKey = "ne_nk_up";
  if (routeKey === "ne_ub_down") baseKey = "ne_ub_up";
  if (routeKey === "south_up") baseKey = "south_down";

  const base = ROUTE_WAYPOINTS[baseKey] || ROUTE_WAYPOINTS.north_up;
  const stops = isDown || isSouthUp ? [...base.stops].reverse() : base.stops;
  return { color: base.color, stops };
}

function getBangkokDateTime() {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMs + 7 * 3600000);
}

function getBangkokTodayYMD() {
  const bkk = getBangkokDateTime();
  return toYMD(bkk);
}

function estimateTrainState(train, stops) {
  const bkkNow = getBangkokDateTime();
  const nowMins = bkkNow.getHours() * 60 + bkkNow.getMinutes() + bkkNow.getSeconds() / 60;
  const [dh, dm] = (train.departureTime || "00:00").split(":").map(Number);
  const [ah, am] = (train.arrivalTime || "00:00").split(":").map(Number);
  const depMins = dh * 60 + dm;
  let arrMins = ah * 60 + am;
  const overnight = arrMins <= depMins;
  if (overnight) arrMins += 1440;
  const duration = arrMins - depMins;

  let elapsed = null;
  let status = "waiting";

  // Check if running from today's departure
  if (nowMins >= depMins && nowMins <= arrMins) {
    elapsed = nowMins - depMins;
    status = "running";
  } else if (overnight && nowMins + 1440 <= arrMins) {
    // Overnight train that departed yesterday evening and is still running early morning
    elapsed = nowMins + 1440 - depMins;
    status = "running";
  } else if (nowMins > arrMins) {
    status = "arrived";
    elapsed = duration;
  }

  let progress = 0;
  if (status === "running" && duration > 0) {
    progress = Math.max(0, Math.min(1, elapsed / duration));
  } else if (status === "arrived") {
    progress = 1;
  }

  const scaled = progress * (stops.length - 1);
  const idx = Math.min(Math.floor(scaled), stops.length - 2);
  const frac = scaled - idx;
  const p1 = stops[idx].coords;
  const p2 = stops[idx + 1].coords;
  const coords = [p1[0] + (p2[0] - p1[0]) * frac, p1[1] + (p2[1] - p1[1]) * frac];
  const nearestStop = frac < 0.5 ? stops[idx] : stops[idx + 1];

  const remMins = Math.max(0, Math.round(duration - (elapsed || 0)));
  const remH = Math.floor(remMins / 60);
  const remM = remMins % 60;

  return {
    status,
    progress,
    pct: Math.round(progress * 100),
    coords,
    nearestStation: nearestStop.name,
    remainingText: status === "running" ? `อีก ~${remH} ชม. ${remM} นาที` : "",
  };
}

function renderSelectedTrainOnMap(shouldZoom = false) {
  if (!railwayMap || !selectedTrainLayer) return;
  selectedTrainLayer.clearLayers();
  const infoBox = document.getElementById("trackedTrainInfo");

  if (!selectedTrainObj) {
    infoBox.classList.add("hidden");
    return;
  }

  const { color, stops } = getRouteData(currentRouteKey);
  const state = estimateTrainState(selectedTrainObj, stops);

  // Draw route line for selected train
  L.polyline(
    stops.map((s) => s.coords),
    { color, weight: 4, opacity: 0.75, dashArray: "6 6" }
  ).addTo(selectedTrainLayer);

  // Origin & Destination pins
  L.circleMarker(stops[0].coords, { radius: 6, color: "#16233b", fillColor: "#fff", fillOpacity: 1, weight: 2 })
    .bindTooltip(`ต้นทาง: ${stops[0].name}`)
    .addTo(selectedTrainLayer);
  L.circleMarker(stops[stops.length - 1].coords, { radius: 6, color: "#b91c1c", fillColor: "#fff", fillOpacity: 1, weight: 2 })
    .bindTooltip(`ปลายทาง: ${stops[stops.length - 1].name}`)
    .addTo(selectedTrainLayer);

  const statusBadge =
    state.status === "running"
      ? `<span class="badge-avail">กำลังเดินรถ • ${state.pct}%</span>`
      : state.status === "waiting"
      ? `<span class="zone-badge zone-warn">รอออกเวลา ${selectedTrainObj.departureTime}</span>`
      : `<span class="badge-full">ถึงปลายทางแล้ว</span>`;

  const trainIcon = L.divIcon({
    className: "",
    html: `<div class="train-pulse-wrap"><span class="train-pulse-ring"></span><span class="train-core">🚆</span></div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });

  const marker = L.marker(state.coords, { icon: trainIcon, zIndexOffset: 1000 }).addTo(selectedTrainLayer);
  marker.bindPopup(`
    <div style="min-width:200px">
      <strong>🚆 ขบวน ${escapeHtml(selectedTrainObj.trainNo)} (${escapeHtml(selectedTrainObj.trainTypeNameTh)})</strong><br>
      เวลา: ${escapeHtml(selectedTrainObj.departureTime)} → ${escapeHtml(selectedTrainObj.arrivalTime)}<br>
      <strong>คาดการณ์ใกล้สถานี:</strong> ${escapeHtml(state.nearestStation)} (${state.pct}%)<br>
      ${state.remainingText ? `<small>${state.remainingText}</small>` : ""}
    </div>
  `);

  if (shouldZoom) {
    railwayMap.flyTo(state.coords, 9, { duration: 0.8 });
    marker.openPopup();
  }

  infoBox.classList.remove("hidden");
  infoBox.innerHTML = `
    <div>
      <strong>🚆 ขบวน ${escapeHtml(selectedTrainObj.trainNo)} (${escapeHtml(selectedTrainObj.trainTypeNameTh)})</strong>
      • ${escapeHtml(stops[0].name)} (${escapeHtml(selectedTrainObj.departureTime)}) → ${escapeHtml(stops[stops.length - 1].name)} (${escapeHtml(selectedTrainObj.arrivalTime)})
      <div style="font-size:0.82rem;color:#475569;margin-top:2px;">
        คาดการณ์ตำแหน่งปัจจุบัน: <strong>ใกล้สถานี${escapeHtml(state.nearestStation)}</strong> ${state.remainingText ? `(${state.remainingText})` : ""}
      </div>
    </div>
    <div>${statusBadge}</div>
  `;
}

async function loadRouteTrainsForTracking() {
  const routeSel = document.getElementById("trackRouteSelect");
  const trainSel = document.getElementById("trackTrainSelect");
  if (!routeSel || !trainSel) return;

  const [originId, destId, routeKey] = routeSel.value.split(":");
  currentRouteKey = routeKey;
  trainSel.innerHTML = `<option value="">-- กำลังโหลดขบวนรถวันนี้... --</option>`;

  try {
    const todayBkk = getBangkokTodayYMD();
    const res = await fetch(`/api/v1/trains?origin_id=${originId}&dest_id=${destId}&date=${todayBkk}`);
    const data = await res.json();
    currentRouteTrains = data.trains || [];

    const { stops } = getRouteData(currentRouteKey);
    const opts = currentRouteTrains.map((t, idx) => {
      const st = estimateTrainState(t, stops);
      const tag =
        st.status === "running"
          ? `🟢 กำลังวิ่ง (${st.pct}% - ใกล้${st.nearestStation})`
          : st.status === "waiting"
          ? `🟡 รอออก ${t.departureTime}`
          : `⚪ ถึงแล้ว`;
      return `<option value="${idx}">ขบวน ${escapeHtml(t.trainNo)} (${t.departureTime}→${t.arrivalTime}) • ${tag}</option>`;
    });

    trainSel.innerHTML = `<option value="">-- เลือกขบวนรถเพื่อซูมติดตาม (ภาพรวมแสดงเฉพาะจุดเกิดเหตุ) --</option>${opts.join("")}`;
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
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(railwayMap);

    // Draw subtle rail network lines in background
    Object.values(ROUTE_WAYPOINTS).forEach((r) => {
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
    }, 5000);
  } else if (railwayMap) {
    setTimeout(() => railwayMap.invalidateSize(), 150);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const refBtn = document.getElementById("refreshTrackingBtn");
  if (refBtn) refBtn.addEventListener("click", loadTrackingData);

  const routeSel = document.getElementById("trackRouteSelect");
  if (routeSel) {
    routeSel.addEventListener("change", () => {
      selectedTrainObj = null;
      renderSelectedTrainOnMap(false);
      loadRouteTrainsForTracking();
    });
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

