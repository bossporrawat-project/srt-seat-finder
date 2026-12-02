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
  } else {
    document.getElementById("destInput").value = found.nameTh;
    document.getElementById("destId").value = found.id;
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
      document.getElementById("tab-finder").classList.toggle("hidden", target !== "finder");
      document.getElementById("tab-api").classList.toggle("hidden", target !== "api");
    });
  });

  // Quick station chips
  document.querySelectorAll(".quick-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const target = chip.closest(".quick-chips").dataset.target;
      selectStationByName(target, chip.dataset.name);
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
  const bmcWrap = document.getElementById("donateBmcWrap");
  const bmcLink = document.getElementById("donateBmcLink");

  try {
    const q = amount && amount > 0 ? `?amount=${encodeURIComponent(amount)}` : "";
    const res = await fetch(`/api/v1/donate-qr${q}`);
    const data = await res.json();

    if (data.bmcUrl) {
      bmcLink.href = data.bmcUrl;
      bmcWrap.classList.remove("hidden");
    } else {
      bmcWrap.classList.add("hidden");
    }

    if (!data.configured || !data.payload) return;

    document.getElementById("donateNameLabel").textContent = data.name || "PTtectStudio";
    document.getElementById("donateIdLabel").textContent =
      amount && amount > 0
        ? `สแกนด้วยแอปธนาคาร • ยอด ฿${Number(amount).toLocaleString()}`
        : `สแกนด้วยแอปธนาคาร • ระบุยอดเองได้`;

    if (window.QRCode) {
      await QRCode.toCanvas(document.getElementById("donateQrCanvas"), data.payload, {
        width: 220,
        margin: 1,
      });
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
  const saveBtn = document.getElementById("saveDonateQrBtn");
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

  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      const canvas = document.getElementById("donateQrCanvas");
      if (!canvas) return;
      const link = document.createElement("a");
      const suffix = currentAmt > 0 ? `-${currentAmt}THB` : "";
      link.download = `PTtectStudio-Donate-QR${suffix}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    });
  }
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
