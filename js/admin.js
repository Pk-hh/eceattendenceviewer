/**
 * GIITS ECE Attendance Portal - Academic Year Separation & Day-to-Day Roster Management
 */

let editingRoll = null;
let currentYearFilter = "All";

// Daily Attendance Modal State (Individual Student)
let activeDailyRoll = null;
let activeDailyStudent = null;
let activeDailyMonth = null;
let activeDailyRecords = [];

// Particular Date Roster State
let particularRosterData = [];

// Multi-Student Selection State
const selectedStudentRolls = new Set();
let visibleRosterRolls = [];

// Upload Loader State
let isAdminUploadInProgress = false;

function showUploadLoader(title, status = "Connecting to Firebase...", percent = 10, countText = "Please wait...") {
  const overlay = document.getElementById("adminUploadLoaderOverlay");
  if (!overlay) return;
  const titleEl = document.getElementById("uploadLoaderTitle");
  const statusEl = document.getElementById("uploadLoaderStatus");
  const barEl = document.getElementById("uploadLoaderBar");
  const pctEl = document.getElementById("uploadLoaderPercent");
  const countEl = document.getElementById("uploadLoaderCount");

  if (titleEl) titleEl.textContent = title || "Uploading to Firebase...";
  if (statusEl) statusEl.textContent = status;
  const clampedPct = Math.max(5, Math.min(100, Math.round(percent)));
  if (barEl) barEl.style.width = `${clampedPct}%`;
  if (pctEl) pctEl.textContent = `${Math.round(percent)}%`;
  if (countEl) countEl.textContent = countText;

  overlay.classList.remove("hidden");
  overlay.classList.add("flex");
}

function updateUploadLoaderProgress(done, total, statusMsg) {
  const safeTotal = total > 0 ? total : 1;
  const pct = Math.min(95, Math.max(10, Math.round((done / safeTotal) * 90) + 5));
  const countText = total > 1 ? `${done} / ${total} records` : "Syncing with Firebase...";
  showUploadLoader(
    document.getElementById("uploadLoaderTitle") ? document.getElementById("uploadLoaderTitle").textContent : "Uploading...",
    statusMsg || "Uploading records...",
    pct,
    countText
  );
}

function hideUploadLoader() {
  const overlay = document.getElementById("adminUploadLoaderOverlay");
  if (!overlay) return;
  overlay.classList.add("hidden");
  overlay.classList.remove("flex");
}

async function runWithUploadLoader(title, initialStatus, taskFn) {
  if (isAdminUploadInProgress) {
    alert("An upload is already in progress. Please wait for it to finish.");
    return { skipped: true };
  }
  isAdminUploadInProgress = true;
  showUploadLoader(title, initialStatus || "Preparing records...", 10, "Starting upload...");
  // Yield one paint frame so the loader renders immediately before heavy work
  await new Promise(resolve => setTimeout(resolve, 20));
  try {
    const result = await taskFn(updateUploadLoaderProgress);
    showUploadLoader(title, "Refreshing roster table...", 98, "Finalizing...");
    return { skipped: false, result };
  } finally {
    isAdminUploadInProgress = false;
    hideUploadLoader();
  }
}

// --------------------------------------------------------------------------
// SEMESTER VISIBILITY SETTINGS
// --------------------------------------------------------------------------
async function loadSemesterSettingsUI() {
  if (!window.AttendanceDB) return;
  const settings = await window.AttendanceDB.getSemesterSettings();
  if (!settings) return;

  const globalSelect = document.getElementById("settingGlobalEnded");
  if (globalSelect) globalSelect.value = settings.globalEnded ? "ended" : "active";

  const y1 = document.getElementById("settingYear1Ended");
  if (y1) y1.value = (settings.years && settings.years["1st Year"] && settings.years["1st Year"].ended) ? "ended" : "active";

  const y2 = document.getElementById("settingYear2Ended");
  if (y2) y2.value = (settings.years && settings.years["2nd Year"] && settings.years["2nd Year"].ended) ? "ended" : "active";

  const y3 = document.getElementById("settingYear3Ended");
  if (y3) y3.value = (settings.years && settings.years["3rd Year"] && settings.years["3rd Year"].ended) ? "ended" : "active";

  const y4 = document.getElementById("settingYear4Ended");
  if (y4) y4.value = (settings.years && settings.years["4th Year"] && settings.years["4th Year"].ended) ? "ended" : "active";
}

async function saveSemesterSettingsUI() {
  if (!window.AttendanceDB) return;

  const globalVal = document.getElementById("settingGlobalEnded").value === "ended";
  const y1Val = document.getElementById("settingYear1Ended").value === "ended";
  const y2Val = document.getElementById("settingYear2Ended").value === "ended";
  const y3Val = document.getElementById("settingYear3Ended").value === "ended";
  const y4Val = document.getElementById("settingYear4Ended").value === "ended";

  const newSettings = {
    globalEnded: globalVal,
    endedMessage: "The academic semester attendance session has ended. Attendance viewing has been locked for final university condonation review and examination eligibility processing.",
    years: {
      "1st Year": { ended: y1Val },
      "2nd Year": { ended: y2Val },
      "3rd Year": { ended: y3Val },
      "4th Year": { ended: y4Val }
    }
  };

  await window.AttendanceDB.saveSemesterSettings(newSettings);
  alert("Semester status updated! When set to 'Ended', students will see the official semester conclusion notice instead of attendance metrics.");
}

// --------------------------------------------------------------------------
// YEAR FILTER & ROSTER TABLE
// --------------------------------------------------------------------------
function setYearFilter(year) {
  currentYearFilter = year;

  const yearTabs = [
    { id: "tabYearAll", key: "All" },
    { id: "tabYear1", key: "1st Year" },
    { id: "tabYear2", key: "2nd Year" },
    { id: "tabYear3", key: "3rd Year" },
    { id: "tabYear4", key: "4th Year" }
  ];

  yearTabs.forEach(t => {
    const el = document.getElementById(t.id);
    if (!el) return;
    if (t.key === year) {
      el.className = "year-tab-btn px-3 py-1.5 rounded-xl text-xs font-black bg-[#0b192e] text-white shadow-sm transition";
    } else {
      el.className = "year-tab-btn px-3 py-1.5 rounded-xl text-xs font-extrabold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
    }
  });

  loadRosterTable();
}

function getYearBadgeClass(year) {
  if (year === "1st Year") return "bg-teal-50 text-teal-800 border-teal-200";
  if (year === "2nd Year") return "bg-indigo-50 text-indigo-800 border-indigo-200";
  if (year === "3rd Year") return "bg-purple-50 text-purple-800 border-purple-200";
  return "bg-amber-50 text-amber-900 border-amber-200";
}

async function loadRosterTable() {
  const tbody = document.getElementById("adminTableBody");
  if (!tbody) return;

  if (!window.AttendanceDB) return;

  const recordsObj = await window.AttendanceDB.getAllStudents();
  const allStudents = Object.values(recordsObj || {}).filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"));

  // Update Year Counts
  let countAll = allStudents.length;
  let count1 = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === "1st Year").length;
  let count2 = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === "2nd Year").length;
  let count3 = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === "3rd Year").length;
  let count4 = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === "4th Year").length;

  if (document.getElementById("countAll")) document.getElementById("countAll").textContent = countAll;
  if (document.getElementById("countYear1")) document.getElementById("countYear1").textContent = count1;
  if (document.getElementById("countYear2")) document.getElementById("countYear2").textContent = count2;
  if (document.getElementById("countYear3")) document.getElementById("countYear3").textContent = count3;
  if (document.getElementById("countYear4")) document.getElementById("countYear4").textContent = count4;

  // Filter students based on currentYearFilter
  let students = allStudents;
  if (currentYearFilter !== "All") {
    students = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === currentYearFilter);
  }

  // Prune any rolls no longer present in DB and track currently visible rolls
  const allRollSet = new Set(allStudents.map(s => s.rollNumber));
  for (const r of Array.from(selectedStudentRolls)) {
    if (!allRollSet.has(r)) selectedStudentRolls.delete(r);
  }
  visibleRosterRolls = students.map(s => s.rollNumber);

  if (students.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="py-8 text-center text-xs text-slate-400 font-medium">
          No student records found for ${currentYearFilter === "All" ? "any academic year" : currentYearFilter}.
        </td>
      </tr>
    `;
    syncBulkSelectionUI();
    renderParticularDateClassRoster();
    return;
  }

  tbody.innerHTML = students.map(s => {
    const pct = calculatePercentage(s.presentDays, s.workingDays);
    let badgeClass = "bg-emerald-100 text-emerald-800";
    if (pct < 65) badgeClass = "bg-rose-100 text-rose-800";
    else if (pct < 75) badgeClass = "bg-amber-100 text-amber-800";

    const monthLabel = s.latestMonth || "October 2026";
    const academicYear = s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber);
    const yrBadge = getYearBadgeClass(academicYear);
    const isChecked = selectedStudentRolls.has(s.rollNumber);

    return `
      <tr class="border-b border-slate-100 ${isChecked ? "bg-rose-50/60" : "hover:bg-slate-50/80"} transition text-xs">
        <td class="py-3 px-3 text-center">
          <input
            type="checkbox"
            class="student-row-checkbox w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
            data-roll="${s.rollNumber}"
            ${isChecked ? "checked" : ""}
            onchange="toggleStudentSelection('${s.rollNumber}', this.checked)"
            aria-label="Select ${s.rollNumber}"
          >
        </td>
        <td class="py-3 px-3 font-mono font-bold text-[#0b192e]">${s.rollNumber}</td>
        <td class="py-3 px-3 font-semibold text-slate-800">${s.studentName}</td>
        <td class="py-3 px-3 text-center">
          <span class="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border ${yrBadge}">
            ${academicYear}
          </span>
        </td>
        <td class="py-3 px-3 text-center">
          <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            ${monthLabel}
          </span>
        </td>
        <td class="py-3 px-3 text-center font-bold text-slate-600">${s.workingDays}</td>
        <td class="py-3 px-3 text-center font-bold text-slate-600">${s.presentDays}</td>
        <td class="py-3 px-3 text-center">
          <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-black ${badgeClass}">
            ${pct}%
          </span>
        </td>
        <td class="py-3 px-3 text-center space-x-1 whitespace-nowrap">
          <button onclick="openDailyModal('${s.rollNumber}')" class="px-2.5 py-1 text-[11px] font-black text-blue-700 bg-blue-100 hover:bg-blue-200 rounded-lg transition inline-flex items-center gap-1">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
            Day-to-Day
          </button>
          <button onclick="editStudent('${s.rollNumber}')" class="px-2 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition">Edit</button>
          <button onclick="deleteStudent('${s.rollNumber}')" class="px-2 py-1 text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition">Delete</button>
          <a href="attendance.html?roll=${encodeURIComponent(s.rollNumber)}" target="_blank" class="px-2 py-1 text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition inline-block">View</a>
        </td>
      </tr>
    `;
  }).join("");

  syncBulkSelectionUI();

  // Also refresh particular date roster if visible
  renderParticularDateClassRoster();
}

// --------------------------------------------------------------------------
// DAY-TO-DAY ATTENDANCE: PARTICULAR DATE, DATE RANGE & BULK MULTI-DATE
// --------------------------------------------------------------------------
let rangeReportCache = null;

function switchDailyUploadMode(mode) {
  const particularBox = document.getElementById("modeDailyParticular");
  const rangeBox = document.getElementById("modeDailyRange");
  const bulkBox = document.getElementById("modeDailyBulk");
  const btnParticular = document.getElementById("tabDailyParticularBtn");
  const btnRange = document.getElementById("tabDailyRangeBtn");
  const btnBulk = document.getElementById("tabDailyBulkBtn");

  if (mode === "particular") {
    if (particularBox) particularBox.classList.remove("hidden");
    if (rangeBox) rangeBox.classList.add("hidden");
    if (bulkBox) bulkBox.classList.add("hidden");
    if (btnParticular) btnParticular.className = "segmented-tab active";
    if (btnRange) btnRange.className = "segmented-tab";
    if (btnBulk) btnBulk.className = "segmented-tab";
  } else if (mode === "range") {
    if (particularBox) particularBox.classList.add("hidden");
    if (rangeBox) rangeBox.classList.remove("hidden");
    if (bulkBox) bulkBox.classList.add("hidden");
    if (btnParticular) btnParticular.className = "segmented-tab";
    if (btnRange) btnRange.className = "segmented-tab active";
    if (btnBulk) btnBulk.className = "segmented-tab";

    initDateRangeDefaults();
    populateRangeStudentDropdown();
    calculateAndRenderDateRangeReport();
  } else {
    if (particularBox) particularBox.classList.add("hidden");
    if (rangeBox) rangeBox.classList.add("hidden");
    if (bulkBox) bulkBox.classList.remove("hidden");
    if (btnParticular) btnParticular.className = "segmented-tab";
    if (btnRange) btnRange.className = "segmented-tab";
    if (btnBulk) btnBulk.className = "segmented-tab active";
  }
}

function initDateRangeDefaults() {
  const fromEl = document.getElementById("inputRangeFromDate");
  const toEl = document.getElementById("inputRangeToDate");

  if (fromEl && !fromEl.value) {
    fromEl.value = "2026-10-01"; // Semester start default
  }

  if (toEl && !toEl.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    toEl.value = `${yyyy}-${mm}-${dd}`;
  }
}

function applyRangePreset(presetKey) {
  const fromEl = document.getElementById("inputRangeFromDate");
  const toEl = document.getElementById("inputRangeToDate");
  if (!fromEl || !toEl) return;

  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  if (presetKey === "oct2026") {
    fromEl.value = "2026-10-01";
    toEl.value = "2026-10-31";
  } else if (presetKey === "nov2026") {
    fromEl.value = "2026-11-01";
    toEl.value = "2026-11-30";
  } else if (presetKey === "dec2026") {
    fromEl.value = "2026-12-01";
    toEl.value = "2026-12-31";
  } else if (presetKey === "last30") {
    const d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const d30Y = d30.getFullYear();
    const d30M = String(d30.getMonth() + 1).padStart(2, '0');
    const d30D = String(d30.getDate()).padStart(2, '0');
    fromEl.value = `${d30Y}-${d30M}-${d30D}`;
    toEl.value = todayStr;
  } else if (presetKey === "semester") {
    fromEl.value = "2026-10-01";
    toEl.value = todayStr;
  }

  calculateAndRenderDateRangeReport();
}

async function populateRangeStudentDropdown() {
  const select = document.getElementById("selectRangeStudent");
  if (!select || !window.AttendanceDB) return;

  const selectedYear = document.getElementById("selectRangeYear") ? document.getElementById("selectRangeYear").value : "All Years";
  const recordsObj = await window.AttendanceDB.getAllStudents();
  const allStudents = Object.values(recordsObj || {}).filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"));

  let students = allStudents;
  if (selectedYear !== "All Years") {
    students = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === selectedYear);
  }

  const currentVal = select.value;
  select.innerHTML = `<option value="ALL">All Students in ${selectedYear}</option>`;

  students.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.rollNumber;
    opt.textContent = `${s.rollNumber} - ${s.studentName || 'Student'}`;
    select.appendChild(opt);
  });

  if (currentVal && Array.from(select.options).some(o => o.value === currentVal)) {
    select.value = currentVal;
  }
}

function onRangeYearChanged() {
  populateRangeStudentDropdown();
  calculateAndRenderDateRangeReport();
}

function onRangeFiltersChanged() {
  calculateAndRenderDateRangeReport();
}

// Calculate and render Date-to-Date Attendance Table & KPIs
async function calculateAndRenderDateRangeReport() {
  if (!window.AttendanceDB) return;

  initDateRangeDefaults();

  const fromDate = document.getElementById("inputRangeFromDate").value;
  const toDate = document.getElementById("inputRangeToDate").value;
  const selectedYear = document.getElementById("selectRangeYear").value;
  const selectedStudentRoll = document.getElementById("selectRangeStudent") ? document.getElementById("selectRangeStudent").value : "ALL";

  if (!fromDate || !toDate) return;

  const recordsObj = await window.AttendanceDB.getAllStudents();
  const allStudents = Object.values(recordsObj || {}).filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"));

  let targetStudents = allStudents;
  if (selectedYear !== "All Years") {
    targetStudents = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === selectedYear);
  }

  if (selectedStudentRoll && selectedStudentRoll !== "ALL") {
    targetStudents = targetStudents.filter(s => s.rollNumber === selectedStudentRoll);
  }

  const result = window.AttendanceDB.calculateClassDateRange(targetStudents, fromDate, toDate);
  rangeReportCache = {
    ...result,
    academicYear: selectedYear,
    fromDateInput: fromDate,
    toDateInput: toDate,
    isSingleStudent: selectedStudentRoll !== "ALL",
    selectedRoll: selectedStudentRoll
  };

  // Update KPIs
  const { summary, studentsData, fromDateFormatted, toDateFormatted } = result;

  const kpiStud = document.getElementById("rangeKpiStudents");
  const kpiWork = document.getElementById("rangeKpiWorking");
  const kpiAvg = document.getElementById("rangeKpiAvg");
  const kpiElig = document.getElementById("rangeKpiEligible");
  const kpiShort = document.getElementById("rangeKpiShortage");

  if (kpiStud) kpiStud.textContent = summary.totalStudents;
  if (kpiWork) kpiWork.textContent = summary.totalCollegeWorkingDays;
  if (kpiAvg) kpiAvg.textContent = `${summary.avgPercentage}%`;
  if (kpiElig) kpiElig.textContent = summary.satisfactoryCount;
  if (kpiShort) kpiShort.textContent = summary.shortageCount;

  const hdr = document.getElementById("rangeResultsSubtitle");
  if (hdr) {
    hdr.textContent = `Period: ${fromDateFormatted} to ${toDateFormatted} • ${summary.totalStudents} Students Analyzed`;
  }

  // Render Table
  const tbody = document.getElementById("rangeReportTableBody");
  if (tbody) {
    if (studentsData.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" class="py-8 text-center text-xs text-slate-400 font-medium">
            No student records found in ${selectedYear} for selected date range (${fromDateFormatted} – ${toDateFormatted}).
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = studentsData.map((s, idx) => {
        return `
          <tr class="border-b border-slate-100 hover:bg-slate-50/80 transition text-xs">
            <td class="py-2.5 px-3 text-center font-bold text-slate-400">${idx + 1}</td>
            <td class="py-2.5 px-3 font-mono font-bold text-[#0b192e]">${s.rollNumber}</td>
            <td class="py-2.5 px-3 font-bold text-slate-800">${s.studentName}</td>
            <td class="py-2.5 px-3 text-center">
              <span class="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                ${s.academicYear}
              </span>
            </td>
            <td class="py-2.5 px-3 text-center font-bold text-slate-600">${s.totalWorkingDays}</td>
            <td class="py-2.5 px-3 text-center font-bold text-emerald-700">${s.presentDays}</td>
            <td class="py-2.5 px-3 text-center font-bold text-rose-700">${s.absentDays}</td>
            <td class="py-2.5 px-3 text-center font-black text-[#0b192e]">${s.percentage}%</td>
            <td class="py-2.5 px-3 text-center">
              <span class="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border ${s.statusClass}">
                ${s.statusText}
              </span>
            </td>
            <td class="py-2.5 px-3 text-center space-x-1 whitespace-nowrap">
              <button type="button" onclick="printSingleStudentRangeDirect('${s.rollNumber}')" class="px-2.5 py-1 text-[11px] font-black text-blue-700 bg-blue-100 hover:bg-blue-200 rounded-lg transition inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                Print Log
              </button>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  // If single student is selected, populate their day-by-day log grid
  const singleWrap = document.getElementById("rangeSingleStudentLogWrap");
  if (selectedStudentRoll !== "ALL" && studentsData.length === 1) {
    const s = studentsData[0];
    if (singleWrap) {
      singleWrap.classList.remove("hidden");
      document.getElementById("rangeSingleLogTitle").textContent = `${s.rollNumber} • ${s.studentName}`;
      document.getElementById("rangeSingleLogSubtitle").textContent = `Working: ${s.totalWorkingDays}d | Present: ${s.presentDays}d | Rate: ${s.percentage}% (${s.statusText})`;
      
      const grid = document.getElementById("rangeSingleDaysGrid");
      if (grid) {
        if (!s.dailyRecords || s.dailyRecords.length === 0) {
          grid.innerHTML = `<div class="col-span-full py-4 text-center text-xs text-slate-400">No daily records found in this range.</div>`;
        } else {
          grid.innerHTML = s.dailyRecords.map(d => {
            const isP = d.status === "Present";
            return `
              <div class="p-2 rounded-xl border flex items-center justify-between text-xs ${
                isP ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950' : 'bg-rose-50/80 border-rose-200 text-rose-950'
              }">
                <div class="min-w-0 pr-1.5">
                  <div class="font-black text-xs text-slate-800">${d.date}</div>
                  <div class="text-[10px] font-bold text-slate-500 uppercase">${d.day}</div>
                </div>
                <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black ${
                  isP ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'
                }">
                  ${isP ? '✓ P' : '✗ A'}
                </span>
              </div>
            `;
          }).join("");
        }
      }
    }
  } else {
    if (singleWrap) singleWrap.classList.add("hidden");
  }
}

// Print Date to Date Attendance Report from Admin UI
function printDateRangeReportUI() {
  if (!rangeReportCache || !rangeReportCache.studentsData || rangeReportCache.studentsData.length === 0) {
    calculateAndRenderDateRangeReport();
  }

  if (!rangeReportCache || !rangeReportCache.studentsData || rangeReportCache.studentsData.length === 0) {
    alert("No student records available to print. Please choose an academic year with students.");
    return;
  }

  if (rangeReportCache.isSingleStudent && rangeReportCache.studentsData.length === 1) {
    const s = rangeReportCache.studentsData[0];
    window.AttendanceDB.printStudentDateRangeReport(
      { rollNumber: s.rollNumber, studentName: s.studentName, academicYear: s.academicYear },
      rangeReportCache.fromDateInput,
      rangeReportCache.toDateInput,
      s.dailyRecords,
      s
    );
  } else {
    window.AttendanceDB.printClassDateRangeAttendance(
      rangeReportCache.fromDateInput,
      rangeReportCache.toDateInput,
      rangeReportCache.studentsData,
      rangeReportCache.academicYear,
      rangeReportCache.summary
    );
  }
}

// Direct single student date-to-date print handler
async function printSingleStudentRangeDirect(rollNumber) {
  if (!window.AttendanceDB) return;
  const s = await window.AttendanceDB.getStudentByRoll(rollNumber);
  if (!s) {
    alert("Student record not found.");
    return;
  }

  const fromDate = document.getElementById("inputRangeFromDate").value || "2026-10-01";
  const toDate = document.getElementById("inputRangeToDate").value || new Date().toISOString().split("T")[0];

  const calc = window.AttendanceDB.calculateStudentDateRange(s, fromDate, toDate);
  window.AttendanceDB.printStudentDateRangeReport(s, fromDate, toDate, calc.dailyRecords, calc);
}

// Print currently active single student from expanded log
function printActiveSingleRangeStudent() {
  if (rangeReportCache && rangeReportCache.studentsData && rangeReportCache.studentsData.length === 1) {
    const s = rangeReportCache.studentsData[0];
    printSingleStudentRangeDirect(s.rollNumber);
  }
}

// Export Date Range Attendance as CSV
function exportDateRangeCSV() {
  if (!rangeReportCache || !rangeReportCache.studentsData || rangeReportCache.studentsData.length === 0) {
    alert("Please preview attendance report first before exporting CSV.");
    return;
  }

  const { studentsData, fromDateFormatted, toDateFormatted, academicYear } = rangeReportCache;
  let csvContent = `GIITS ECE Date-to-Date Attendance Report (${fromDateFormatted} to ${toDateFormatted})\n`;
  csvContent += `Academic Year: ${academicYear}\n\n`;
  csvContent += `S.No,Roll Number,Student Name,Academic Year,Working Days,Present Days,Absent Days,Attendance %,Status\n`;

  studentsData.forEach((s, idx) => {
    csvContent += `${idx + 1},"${s.rollNumber}","${s.studentName}","${s.academicYear}",${s.totalWorkingDays},${s.presentDays},${s.absentDays},${s.percentage}%,"${s.statusText}"\n`;
  });

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GIITS_Attendance_${fromDateFormatted.replace(/\//g, '-')}_to_${toDateFormatted.replace(/\//g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function initParticularDateInput() {
  const dateInput = document.getElementById("inputParticularDate");
  if (dateInput && !dateInput.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    dateInput.value = `${yyyy}-${mm}-${dd}`;
  }
}

async function renderParticularDateClassRoster() {
  const grid = document.getElementById("particularDateRosterGrid");
  if (!grid || !window.AttendanceDB) return;

  const recordsObj = await window.AttendanceDB.getAllStudents();
  const allStudents = Object.values(recordsObj || {}).filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"));

  const selectedYear = document.getElementById("selectParticularYear") ? document.getElementById("selectParticularYear").value : "4th Year";
  const dateInput = document.getElementById("inputParticularDate") ? document.getElementById("inputParticularDate").value : "";
  const dateInfo = dateInput ? window.AttendanceDB.parseDateInfo(dateInput) : null;

  let students = allStudents;
  if (selectedYear !== "All Years") {
    students = allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === selectedYear);
  }

  particularRosterData = students.map(s => {
    let savedStatus = "Present";
    if (dateInfo && s.monthlyHistory && s.monthlyHistory[dateInfo.monthName] && Array.isArray(s.monthlyHistory[dateInfo.monthName].dailyRecords)) {
      const foundDay = s.monthlyHistory[dateInfo.monthName].dailyRecords.find(d => d.date === dateInfo.dateFormatted);
      if (foundDay && foundDay.status) {
        savedStatus = foundDay.status;
      }
    }
    return {
      rollNumber: s.rollNumber,
      studentName: s.studentName,
      academicYear: s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber),
      status: savedStatus
    };
  });

  if (particularRosterData.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full py-4 text-center text-xs text-slate-400">
        No students registered in ${selectedYear}. Add students first or select another year.
      </div>
    `;
    return;
  }

  grid.innerHTML = particularRosterData.map((s, idx) => {
    const isPresent = s.status === "Present";
    const cardCls = isPresent
      ? "p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between text-xs transition"
      : "p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 flex items-center justify-between text-xs transition";
    const btnCls = isPresent
      ? "px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-200 text-emerald-800 transition hover:scale-105"
      : "px-2.5 py-1 rounded-lg text-[10px] font-black bg-rose-200 text-rose-800 transition hover:scale-105";
    return `
    <div id="particularCard_${idx}" class="${cardCls}">
      <div class="leading-tight">
        <span class="font-mono font-bold text-slate-800 block">${s.rollNumber}</span>
        <span class="text-[10px] text-slate-500 font-semibold block truncate max-w-[120px]">${s.studentName}</span>
      </div>
      <button 
        type="button" 
        onclick="toggleParticularStudentStatus(${idx})" 
        id="particularBtn_${idx}"
        class="${btnCls}"
      >
        ${isPresent ? "✓ Present" : "✗ Absent"}
      </button>
    </div>
  `;
  }).join("");
}

function toggleParticularStudentStatus(idx) {
  if (!particularRosterData[idx]) return;
  const isCurrentlyPresent = particularRosterData[idx].status === "Present";
  particularRosterData[idx].status = isCurrentlyPresent ? "Absent" : "Present";

  const card = document.getElementById(`particularCard_${idx}`);
  const btn = document.getElementById(`particularBtn_${idx}`);

  if (particularRosterData[idx].status === "Present") {
    if (card) card.className = "p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between text-xs transition";
    if (btn) {
      btn.className = "px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-200 text-emerald-800 transition hover:scale-105";
      btn.textContent = "✓ Present";
    }
  } else {
    if (card) card.className = "p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 flex items-center justify-between text-xs transition";
    if (btn) {
      btn.className = "px-2.5 py-1 rounded-lg text-[10px] font-black bg-rose-200 text-rose-800 transition hover:scale-105";
      btn.textContent = "✗ Absent";
    }
  }
}

function setAllParticularRosterStatus(status) {
  particularRosterData.forEach((s, idx) => {
    s.status = status;
    const card = document.getElementById(`particularCard_${idx}`);
    const btn = document.getElementById(`particularBtn_${idx}`);
    if (status === "Present") {
      if (card) card.className = "p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between text-xs transition";
      if (btn) {
        btn.className = "px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-200 text-emerald-800 transition hover:scale-105";
        btn.textContent = "✓ Present";
      }
    } else {
      if (card) card.className = "p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 flex items-center justify-between text-xs transition";
      if (btn) {
        btn.className = "px-2.5 py-1 rounded-lg text-[10px] font-black bg-rose-200 text-rose-800 transition hover:scale-105";
        btn.textContent = "✗ Absent";
      }
    }
  });
}

// Sample Data Loaders
function loadSampleAbsentees() {
  const ta = document.getElementById("textParticularAbsentees");
  if (ta) {
    ta.value = "23A81A0412, 23A81A0455";
    alert("Sample absentee roll numbers loaded! All other students will be saved as Present.");
  }
}

function loadSampleDateCSV() {
  const ta = document.getElementById("textParticularCSV");
  if (ta) {
    ta.value = "23A81A04XX, Present\n23A81A0412, Absent\n23A81A0455, Present";
    alert("Sample particular date CSV loaded!");
  }
}

function downloadDailySampleCSV() {
  const sample = "RollNumber,Date,Status\n23A81A04XX,01/10/2026,Present\n23A81A0412,01/10/2026,Absent\n23A81A0455,01/10/2026,Present";
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "GIITS_ECE_Daily_Attendance_Template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function loadSampleBulkMultiDate() {
  const ta = document.getElementById("textBulkDailyContent");
  if (ta) {
    ta.value = "RollNumber,Date,Status\n23A81A04XX,01/10/2026,Present\n23A81A04XX,02/10/2026,Present\n23A81A04XX,03/10/2026,Absent\n23A81A0412,01/10/2026,Absent\n23A81A0412,02/10/2026,Present\n23A81A0455,01/10/2026,Present\n23A81A0455,02/10/2026,Absent";
    alert("Sample bulk multi-date CSV data loaded into text area!");
  }
}

function downloadMultiDateSampleCSV() {
  downloadDailySampleCSV();
}

// Print Daily Attendance Sheet for Selected Date Across Class
function printParticularDateSheet() {
  const dateInput = document.getElementById("inputParticularDate").value;
  if (!dateInput) {
    alert("Please select a date first before printing.");
    return;
  }
  const selectedYear = document.getElementById("selectParticularYear").value;

  if (!particularRosterData || particularRosterData.length === 0) {
    alert("No student roster available for this date. Please ensure students exist in this year.");
    return;
  }

  let dateFormatted = dateInput;
  if (dateInput.includes("-")) {
    const parts = dateInput.split("-");
    dateFormatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  if (window.AttendanceDB && window.AttendanceDB.printClassDateAttendance) {
    window.AttendanceDB.printClassDateAttendance(dateFormatted, particularRosterData, selectedYear);
  }
}

// Submit Attendance for a Particular Date
async function submitParticularDateAttendance() {
  const dateInput = document.getElementById("inputParticularDate").value;
  if (!dateInput) {
    alert("Please select a valid date.");
    return;
  }

  const selectedYear = document.getElementById("selectParticularYear").value;
  const absenteesText = document.getElementById("textParticularAbsentees").value.trim();
  const csvText = document.getElementById("textParticularCSV").value.trim();

  let studentStatusList = [];

  if (absenteesText) {
    // Quick Absentees Mode: Mark specified rolls as Absent, all others in this year as Present
    const absentRolls = new Set(
      absenteesText
        .split(/[,\n\r]+/)
        .map(r => r.trim().toUpperCase())
        .filter(r => r.length > 0)
    );

    const recordsObj = await window.AttendanceDB.getAllStudents();
    const allStudents = Object.values(recordsObj || {}).filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"));
    const yearStudents = selectedYear === "All Years" 
      ? allStudents 
      : allStudents.filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === selectedYear);

    studentStatusList = yearStudents.map(s => ({
      rollNumber: s.rollNumber,
      studentName: s.studentName,
      academicYear: s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber),
      status: absentRolls.has(s.rollNumber.toUpperCase()) ? "Absent" : "Present"
    }));

    // If any absentee roll wasn't in existing student list, add them as Absent
    absentRolls.forEach(roll => {
      if (!studentStatusList.find(s => s.rollNumber === roll)) {
        studentStatusList.push({
          rollNumber: roll,
          studentName: "Student",
          academicYear: selectedYear !== "All Years" ? selectedYear : window.AttendanceDB.inferAcademicYear(roll),
          status: "Absent"
        });
      }
    });

  } else if (csvText) {
    // CSV Text Mode (RollNumber, Status)
    const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    for (const line of lines) {
      const parts = line.split(",").map(p => p.trim());
      if (parts.length < 2) continue;
      if (parts[0].toLowerCase().includes("roll")) continue; // Skip header

      const roll = parts[0].toUpperCase();
      let status = parts[1];
      let name = "Student";
      if (parts.length >= 3) {
        name = parts[1];
        status = parts[2];
      }

      studentStatusList.push({
        rollNumber: roll,
        studentName: name,
        academicYear: selectedYear !== "All Years" ? selectedYear : window.AttendanceDB.inferAcademicYear(roll),
        status: status
      });
    }

  } else if (particularRosterData && particularRosterData.length > 0) {
    // Interactive Grid Mode
    studentStatusList = particularRosterData;
  } else {
    alert("Please provide attendance via Absentees list, CSV text, or using the student roster grid.");
    return;
  }

  if (studentStatusList.length === 0) {
    alert("No student records found to mark attendance for.");
    return;
  }

  try {
    const run = await runWithUploadLoader(
      "Saving Date Attendance",
      `Uploading attendance for ${studentStatusList.length} students...`,
      async (onProgress) => {
        await window.AttendanceDB.recordParticularDateAttendance(dateInput, studentStatusList, onProgress);
        await loadRosterTable();
      }
    );
    if (run.skipped) return;

    const dateInfo = window.AttendanceDB.parseDateInfo(dateInput);
    alert(`Successfully recorded attendance for ${dateInfo.dateFormatted} (${dateInfo.dayOfWeek}) for ${studentStatusList.length} students! Day-to-day calendar logs updated.`);
    
    // Clear inputs
    document.getElementById("textParticularAbsentees").value = "";
    document.getElementById("textParticularCSV").value = "";
  } catch (err) {
    alert("Error recording date attendance: " + err.message);
  }
}

// Submit Bulk Multi-Date CSV Upload
async function submitBulkMultiDateAttendance() {
  const fileInput = document.getElementById("inputBulkDailyFile");
  const textArea = document.getElementById("textBulkDailyContent");

  let rawContent = "";
  if (fileInput && fileInput.files && fileInput.files[0]) {
    rawContent = await fileInput.files[0].text();
  } else if (textArea && textArea.value.trim().length > 0) {
    rawContent = textArea.value.trim();
  } else {
    alert("Please choose a CSV file or paste multi-date CSV text.");
    return;
  }

  const lines = rawContent.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  const dailyList = [];

  for (const line of lines) {
    const parts = line.split(",").map(p => p.trim());
    if (parts.length < 3) continue;

    // Skip header line if present
    if (parts[0].toLowerCase().includes("roll") || parts[1].toLowerCase().includes("date")) continue;

    const roll = parts[0].toUpperCase();
    const date = parts[1];
    const status = parts[2];

    dailyList.push({
      rollNumber: roll,
      date: date,
      status: status
    });
  }

  if (dailyList.length === 0) {
    alert("No valid records found. Expected format: RollNumber, Date (DD/MM/YYYY), Status (Present/Absent)");
    return;
  }

  try {
    const run = await runWithUploadLoader(
      "Uploading Bulk Daily Attendance",
      `Processing ${dailyList.length} daily attendance logs...`,
      async (onProgress) => {
        await window.AttendanceDB.recordBulkDailyAttendance(dailyList, onProgress);
        await loadRosterTable();
      }
    );
    if (run.skipped) return;

    alert(`Successfully processed and recorded ${dailyList.length} daily attendance logs across multiple dates!`);
    if (fileInput) fileInput.value = "";
    if (textArea) textArea.value = "";
  } catch (e) {
    alert("Error uploading bulk daily records: " + e.message);
  }
}

// --------------------------------------------------------------------------
// INDIVIDUAL STUDENT DAY-TO-DAY MODAL
// --------------------------------------------------------------------------
function toggleDailyModal(show) {
  const modal = document.getElementById("dailyModal");
  if (!modal) return;
  if (show) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

async function openDailyModal(rollNumber) {
  if (!window.AttendanceDB) return;
  const student = await window.AttendanceDB.getStudentByRoll(rollNumber);
  if (!student) return;

  activeDailyRoll = rollNumber;
  activeDailyStudent = student;

  document.getElementById("dailyModalSubtitle").textContent = `Student: ${student.rollNumber} (${student.studentName}) — ${student.academicYear || window.AttendanceDB.inferAcademicYear(student.rollNumber)}`;

  // Populate Month Dropdown with active semester months (October 2026 - April 2027)
  const monthSelect = document.getElementById("dailyMonthSelect");
  monthSelect.innerHTML = "";

  const semesterMonths = [
    "October 2026",
    "November 2026",
    "December 2026",
    "January 2027",
    "February 2027",
    "March 2027",
    "April 2027"
  ];

  semesterMonths.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    monthSelect.appendChild(opt);
  });

  if (student.latestMonth && semesterMonths.includes(student.latestMonth)) {
    monthSelect.value = student.latestMonth;
  } else {
    monthSelect.value = semesterMonths[0];
  }

  activeDailyMonth = monthSelect.value;
  loadDailyRecordsForActiveMonth();
  toggleDailyModal(true);
}

function onDailyMonthChange() {
  activeDailyMonth = document.getElementById("dailyMonthSelect").value;
  loadDailyRecordsForActiveMonth();
}

function loadDailyRecordsForActiveMonth() {
  if (!activeDailyStudent || !activeDailyMonth) return;

  const mHistory = (activeDailyStudent.monthlyHistory && activeDailyStudent.monthlyHistory[activeDailyMonth]) || {};
  let recs = mHistory.dailyRecords;

  if (!recs || recs.length === 0) {
    const wDays = mHistory.workingDays || 24;
    const pDays = mHistory.presentDays !== undefined ? mHistory.presentDays : 20;
    recs = window.AttendanceDB.generateMonthDailyRecords(activeDailyMonth, wDays, pDays);
  }

  activeDailyRecords = JSON.parse(JSON.stringify(recs));
  renderDailyDaysGrid();
}

function renderDailyDaysGrid() {
  const grid = document.getElementById("dailyDaysGrid");
  if (!grid) return;

  const total = activeDailyRecords.length;
  const present = activeDailyRecords.filter(d => d.status === "Present").length;
  const absent = total - present;
  const pct = total > 0 ? Math.round((present / total) * 100) : 0;

  document.getElementById("dailyTotalCount").textContent = `Total Days: ${total}`;
  document.getElementById("dailyPresentCount").textContent = `Present: ${present}`;
  document.getElementById("dailyAbsentCount").textContent = `Absent: ${absent}`;
  document.getElementById("dailyRateCount").textContent = `Rate: ${pct}%`;

  grid.innerHTML = activeDailyRecords.map((d, index) => {
    const isPresent = d.status === "Present";
    return `
      <div 
        onclick="toggleDailyDayStatus(${index})" 
        class="p-2.5 rounded-xl border cursor-pointer select-none transition flex items-center justify-between ${
          isPresent 
            ? 'bg-emerald-50 border-emerald-300 hover:bg-emerald-100' 
            : 'bg-rose-50 border-rose-300 hover:bg-rose-100'
        }"
      >
        <div>
          <div class="font-extrabold text-xs text-slate-900">${d.date}</div>
          <div class="text-[10px] font-semibold text-slate-500">${d.day}</div>
        </div>
        <span class="px-2 py-0.5 rounded-md text-[10px] font-black ${
          isPresent ? 'bg-emerald-200 text-emerald-800' : 'bg-rose-200 text-rose-800'
        }">
          ${isPresent ? '✓ Present' : '✗ Absent'}
        </span>
      </div>
    `;
  }).join("");
}

function toggleDailyDayStatus(index) {
  if (activeDailyRecords[index]) {
    activeDailyRecords[index].status = activeDailyRecords[index].status === "Present" ? "Absent" : "Present";
    renderDailyDaysGrid();
  }
}

function markAllDays(present) {
  activeDailyRecords.forEach(d => {
    d.status = present ? "Present" : "Absent";
  });
  renderDailyDaysGrid();
}

function autoGenerateDailyFromModal() {
  const mHistory = (activeDailyStudent.monthlyHistory && activeDailyStudent.monthlyHistory[activeDailyMonth]) || {};
  const wDays = parseInt(prompt("Enter total working days for this month:", mHistory.workingDays || 24)) || 24;
  const pDays = parseInt(prompt("Enter total days present for this student:", mHistory.presentDays || 20)) || 0;

  activeDailyRecords = window.AttendanceDB.generateMonthDailyRecords(activeDailyMonth, wDays, pDays);
  renderDailyDaysGrid();
}

async function saveDailyAttendanceFromModal() {
  if (!activeDailyRoll || !activeDailyMonth || !activeDailyRecords) return;

  if (window.AttendanceDB) {
    try {
      const run = await runWithUploadLoader(
        "Saving Day-to-Day Attendance",
        `Updating ${activeDailyMonth} for ${activeDailyRoll}...`,
        async () => {
          await window.AttendanceDB.saveStudentDailyAttendance(activeDailyRoll, activeDailyMonth, activeDailyRecords);
          await loadRosterTable();
        }
      );
      if (run.skipped) return;
      alert(`Day-to-day attendance for ${activeDailyMonth} saved successfully!`);
      toggleDailyModal(false);
    } catch (err) {
      alert("Error saving daily attendance: " + err.message);
    }
  }
}

// Print Day-to-Day Sheet for Active Student from Modal
function printModalDailyAttendance() {
  if (!activeDailyStudent || !activeDailyMonth) {
    alert("Please select a student and month first.");
    return;
  }
  if (window.AttendanceDB && window.AttendanceDB.printStudentDailyReport) {
    window.AttendanceDB.printStudentDailyReport(activeDailyStudent, activeDailyMonth, activeDailyRecords);
  }
}

// --------------------------------------------------------------------------
// BULK STUDENT DATA ADDITION MODAL & ENGINE
// --------------------------------------------------------------------------
function toggleBulkStudentModal(show) {
  const modal = document.getElementById("bulkStudentModal");
  if (!modal) return;
  if (show) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

function openBulkStudentModal() {
  const yearSelect = document.getElementById("bulkFormAcademicYear");
  if (yearSelect && currentYearFilter !== "All") {
    yearSelect.value = currentYearFilter;
  }
  toggleBulkStudentModal(true);
}

function loadSampleBulkStudents() {
  const ta = document.getElementById("bulkStudentTextArea");
  if (ta) {
    ta.value = "23A81A0401, Pradeep Kumar\n23A81A0402, Anitha Sharma\n23A81A0403, Rajesh Varma\n23A81A0404, Sai Krishna\n23A81A0405, Divya Sri";
    alert("Sample student list loaded into text area!");
  }
}

function downloadBulkStudentSampleCSV() {
  const sample = "RollNumber,StudentName,AcademicYear\n23A81A0401,Pradeep Kumar,4th Year\n23A81A0402,Anitha Sharma,4th Year\n23A81A0403,Rajesh Varma,4th Year";
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "GIITS_ECE_Student_Import_Template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function parseBulkStudentText(rawText, targetYear, defaultWD, defaultPD) {
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  const students = [];

  for (const line of lines) {
    const cols = line.split(",").map(c => c.trim());
    if (cols.length === 0) continue;

    // Skip header line
    const firstCol = cols[0].toLowerCase();
    if (firstCol.includes("roll") || firstCol.includes("s.no") || firstCol.includes("student")) continue;

    const rollNumber = cols[0].toUpperCase();
    let studentName = "Student";
    let academicYear = targetYear !== "Auto" ? targetYear : window.AttendanceDB.inferAcademicYear(rollNumber);
    let workingDays = defaultWD;
    let presentDays = defaultPD;

    if (cols.length >= 5) {
      studentName = cols[1];
      academicYear = cols[2];
      workingDays = parseInt(cols[3]) || defaultWD;
      presentDays = parseInt(cols[4]) || defaultPD;
    } else if (cols.length === 4) {
      studentName = cols[1];
      if (isNaN(cols[2])) {
        academicYear = cols[2];
        workingDays = parseInt(cols[3]) || defaultWD;
      } else {
        workingDays = parseInt(cols[2]) || defaultWD;
        presentDays = parseInt(cols[3]) || defaultPD;
      }
    } else if (cols.length === 3) {
      studentName = cols[1];
      if (isNaN(cols[2])) {
        academicYear = cols[2];
      } else {
        workingDays = parseInt(cols[2]) || defaultWD;
      }
    } else if (cols.length === 2) {
      studentName = cols[1];
    }

    if (rollNumber) {
      students.push({
        rollNumber,
        studentName,
        academicYear,
        workingDays,
        presentDays
      });
    }
  }

  return students;
}

async function submitBulkStudentAddition() {
  const fileInput = document.getElementById("bulkStudentFileInput");
  const textArea = document.getElementById("bulkStudentTextArea");
  const targetYear = document.getElementById("bulkFormAcademicYear").value;
  const defaultWD = parseInt(document.getElementById("bulkFormWorkingDays").value) || 0;
  const defaultPD = parseInt(document.getElementById("bulkFormPresentDays").value) || 0;

  let rawContent = "";
  if (fileInput && fileInput.files && fileInput.files[0]) {
    rawContent = await fileInput.files[0].text();
  } else if (textArea && textArea.value.trim().length > 0) {
    rawContent = textArea.value.trim();
  } else {
    alert("Please select a student CSV file or paste student list text.");
    return;
  }

  const students = parseBulkStudentText(rawContent, targetYear, defaultWD, defaultPD);

  if (students.length === 0) {
    alert("No valid student records found in the provided content. Expected format: RollNumber, StudentName");
    return;
  }

  if (window.AttendanceDB) {
    try {
      const run = await runWithUploadLoader(
        "Registering Bulk Students",
        `Uploading ${students.length} student profiles to Firebase...`,
        async (onProgress) => {
          await window.AttendanceDB.saveBulkStudents(students, onProgress);
          await loadRosterTable();
        }
      );
      if (run.skipped) return;
      alert(`Successfully registered/added ${students.length} students into the database!`);
      if (fileInput) fileInput.value = "";
      if (textArea) textArea.value = "";
      toggleBulkStudentModal(false);
    } catch (err) {
      alert("Error registering students: " + err.message);
    }
  }
}

// --------------------------------------------------------------------------
// SINGLE STUDENT MODAL & MONTHLY CSV BATCH
// --------------------------------------------------------------------------
function toggleModal(show) {
  const modal = document.getElementById("adminModal");
  if (!modal) return;
  if (show) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

function openAddModal() {
  editingRoll = null;
  document.getElementById("modalTitle").textContent = "Add Single Student Record";
  document.getElementById("formRollNumber").readOnly = false;
  document.getElementById("formRollNumber").value = "";
  document.getElementById("formStudentName").value = "";
  document.getElementById("formAcademicYear").value = currentYearFilter !== "All" ? currentYearFilter : "4th Year";
  document.getElementById("formWorkingDays").value = 120;
  document.getElementById("formPresentDays").value = 108;
  toggleModal(true);
}

async function editStudent(rollNumber) {
  if (!window.AttendanceDB) return;
  const s = await window.AttendanceDB.getStudentByRoll(rollNumber);
  if (!s) return;

  editingRoll = rollNumber;
  document.getElementById("modalTitle").textContent = `Edit Student: ${rollNumber}`;
  document.getElementById("formRollNumber").value = s.rollNumber;
  document.getElementById("formRollNumber").readOnly = true;
  document.getElementById("formStudentName").value = s.studentName;
  document.getElementById("formAcademicYear").value = s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber);
  document.getElementById("formWorkingDays").value = s.workingDays;
  document.getElementById("formPresentDays").value = s.presentDays;
  toggleModal(true);
}

async function deleteStudent(rollNumber) {
  if (!confirm(`Are you sure you want to delete attendance record for ${rollNumber}?`)) return;
  if (window.AttendanceDB) {
    try {
      const run = await runWithUploadLoader(
        "Deleting Student Record",
        `Removing ${rollNumber} from Firebase...`,
        async (onProgress) => {
          await window.AttendanceDB.deleteBulkStudents([rollNumber], onProgress);
          selectedStudentRolls.delete(rollNumber);
          await loadRosterTable();
        }
      );
      if (run.skipped) return;
    } catch (err) {
      alert("Error deleting student: " + err.message);
    }
  }
}

// --------------------------------------------------------------------------
// MULTI-STUDENT SELECTION & BULK DELETE ENGINE
// --------------------------------------------------------------------------
function syncBulkSelectionUI() {
  const count = selectedStudentRolls.size;
  const bar = document.getElementById("bulkDeleteActionBar");
  const badgeEl = document.getElementById("selectedStudentsBadge");
  const countTextEl = document.getElementById("selectedStudentsCountText");
  const btnCountEl = document.getElementById("selectedStudentsBtnCount");
  const selectAllEl = document.getElementById("selectAllStudentsCheckbox");

  if (badgeEl) badgeEl.textContent = count;
  if (countTextEl) countTextEl.textContent = count;
  if (btnCountEl) btnCountEl.textContent = count;

  if (bar) {
    if (count > 0) {
      bar.classList.remove("hidden");
      bar.classList.add("flex");
    } else {
      bar.classList.add("hidden");
      bar.classList.remove("flex");
    }
  }

  if (selectAllEl) {
    const allVisibleSelected = visibleRosterRolls.length > 0 && visibleRosterRolls.every(r => selectedStudentRolls.has(r));
    selectAllEl.checked = allVisibleSelected;
    selectAllEl.indeterminate = !allVisibleSelected && visibleRosterRolls.some(r => selectedStudentRolls.has(r));
  }
}

function toggleStudentSelection(rollNumber, isChecked) {
  const roll = String(rollNumber || "").trim().toUpperCase();
  if (!roll) return;
  if (isChecked) {
    selectedStudentRolls.add(roll);
  } else {
    selectedStudentRolls.delete(roll);
  }
  const checkboxes = document.querySelectorAll ? document.querySelectorAll(".student-row-checkbox") : [];
  checkboxes.forEach(cb => {
    if (cb.getAttribute("data-roll") === roll) {
      const tr = cb.closest("tr");
      if (tr) {
        tr.className = `border-b border-slate-100 ${isChecked ? "bg-rose-50/60" : "hover:bg-slate-50/80"} transition text-xs`;
      }
    }
  });
  syncBulkSelectionUI();
}

function toggleSelectAllVisibleStudents(checked) {
  visibleRosterRolls.forEach(roll => {
    if (checked) selectedStudentRolls.add(roll);
    else selectedStudentRolls.delete(roll);
  });

  const checkboxes = document.querySelectorAll ? document.querySelectorAll(".student-row-checkbox") : [];
  checkboxes.forEach(cb => {
    const roll = cb.getAttribute("data-roll");
    const isSel = selectedStudentRolls.has(roll);
    cb.checked = isSel;
    const tr = cb.closest("tr");
    if (tr) {
      tr.className = `border-b border-slate-100 ${isSel ? "bg-rose-50/60" : "hover:bg-slate-50/80"} transition text-xs`;
    }
  });

  syncBulkSelectionUI();
}

function clearStudentSelection() {
  toggleSelectAllVisibleStudents(false);
  selectedStudentRolls.clear();
  syncBulkSelectionUI();
}

async function performBulkDelete(rollsToDelete) {
  const uniqueRolls = Array.from(new Set(rollsToDelete.map(r => String(r || "").trim().toUpperCase()).filter(Boolean)));
  if (uniqueRolls.length === 0) {
    alert("No students selected to delete.");
    return false;
  }

  const previewList = uniqueRolls.slice(0, 8).join(", ") + (uniqueRolls.length > 8 ? ` ... (+${uniqueRolls.length - 8} more)` : "");
  const confirmed = confirm(
    `Are you sure you want to permanently delete ${uniqueRolls.length} student record(s) from Firebase?\n\nRoll Numbers: ${previewList}\n\nThis action cannot be undone.`
  );
  if (!confirmed) return false;

  const run = await runWithUploadLoader(
    "Deleting Multiple Students",
    `Removing ${uniqueRolls.length} student record(s) from Firebase...`,
    async (onProgress) => {
      const deletedCount = await window.AttendanceDB.deleteBulkStudents(uniqueRolls, onProgress);
      uniqueRolls.forEach(r => selectedStudentRolls.delete(r));
      await loadRosterTable();
      return deletedCount;
    }
  );
  if (run.skipped) return false;
  alert(`Successfully deleted ${run.result} student record(s) from the database.`);
  return true;
}

async function deleteSelectedStudents() {
  if (!window.AttendanceDB) return;
  try {
    await performBulkDelete(Array.from(selectedStudentRolls));
  } catch (err) {
    alert("Error deleting selected students: " + err.message);
  }
}

function toggleBulkDeleteModal(show) {
  const modal = document.getElementById("bulkDeleteModal");
  if (!modal) return;
  if (show) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

function openBulkDeleteModal() {
  const ta = document.getElementById("bulkDeleteRollsTextArea");
  if (ta && selectedStudentRolls.size > 0 && !ta.value.trim()) {
    ta.value = Array.from(selectedStudentRolls).join("\n");
  }
  const yrSelect = document.getElementById("bulkDeleteYearSelect");
  if (yrSelect && currentYearFilter !== "All") {
    yrSelect.value = currentYearFilter;
  }
  toggleBulkDeleteModal(true);
}

function loadCheckedRollsIntoBulkDeleteModal() {
  const ta = document.getElementById("bulkDeleteRollsTextArea");
  if (!ta) return;
  if (selectedStudentRolls.size === 0) {
    alert("No students are currently checked in the roster table.");
    return;
  }
  ta.value = Array.from(selectedStudentRolls).join("\n");
}

async function submitBulkDeleteByRolls() {
  const ta = document.getElementById("bulkDeleteRollsTextArea");
  const raw = ta ? ta.value.trim() : "";
  if (!raw) {
    alert("Please paste at least one roll number to delete.");
    return;
  }

  const rolls = raw
    .split(/[\s,;\n\r]+/)
    .map(r => r.trim().toUpperCase())
    .filter(r => r.length > 0);

  if (rolls.length === 0) {
    alert("No valid roll numbers found.");
    return;
  }

  try {
    const done = await performBulkDelete(rolls);
    if (done) {
      if (ta) ta.value = "";
      toggleBulkDeleteModal(false);
    }
  } catch (err) {
    alert("Error deleting students: " + err.message);
  }
}

async function submitBulkDeleteByYear() {
  const yrSelect = document.getElementById("bulkDeleteYearSelect");
  const targetYear = yrSelect ? yrSelect.value : "";
  if (!targetYear) {
    alert("Please select an academic year to delete.");
    return;
  }

  const recordsObj = await window.AttendanceDB.getAllStudents();
  const yearRolls = Object.values(recordsObj || {})
    .filter(s => s && s.rollNumber && !s.rollNumber.startsWith("_"))
    .filter(s => (s.academicYear || window.AttendanceDB.inferAcademicYear(s.rollNumber)) === targetYear)
    .map(s => s.rollNumber);

  if (yearRolls.length === 0) {
    alert(`No students found in ${targetYear}.`);
    return;
  }

  try {
    const done = await performBulkDelete(yearRolls);
    if (done) {
      toggleBulkDeleteModal(false);
    }
  } catch (err) {
    alert("Error deleting year students: " + err.message);
  }
}

function downloadSampleCSV() {
  const sampleText = `RollNumber,StudentName,PresentDays\n23A81A04XX,Pradeep Kumar,22\n23A81A0412,Anitha Sharma,18\n23A81A0455,Rajesh Varma,12`;
  const blob = new Blob([sampleText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "GIITS_ECE_Monthly_Attendance_Template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function loadSampleTemplateToTextarea() {
  const sampleText = `RollNumber, StudentName, PresentDays\n23A81A04XX, Pradeep Kumar, 22\n23A81A0412, Anitha Sharma, 18\n23A81A0455, Rajesh Varma, 12`;
  const textarea = document.getElementById("csvTextArea");
  if (textarea) {
    textarea.value = sampleText;
    textarea.focus();
    alert("Sample attendance template data loaded into Option B text area!");
  }
}

function parseCSVContent(csvText, monthWorkingDays) {
  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  const parsedRecords = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(",").map(c => c.trim());
    if (cols.length === 0) continue;

    const firstColLower = cols[0].toLowerCase();
    if (firstColLower.includes("roll") || firstColLower.includes("s.no") || firstColLower.includes("student")) {
      continue;
    }

    const rollNumber = cols[0].toUpperCase();
    let studentName = "Student";
    let presentDays = 0;
    let workingDays = monthWorkingDays;

    if (cols.length >= 3) {
      if (isNaN(cols[1])) {
        studentName = cols[1];
        presentDays = parseInt(cols[2]) || 0;
      } else {
        workingDays = parseInt(cols[1]) || monthWorkingDays;
        presentDays = parseInt(cols[2]) || 0;
      }
    } else if (cols.length === 2) {
      if (isNaN(cols[1])) {
        studentName = cols[1];
      } else {
        presentDays = parseInt(cols[1]) || 0;
      }
    }

    if (rollNumber) {
      parsedRecords.push({
        rollNumber,
        studentName,
        workingDays,
        presentDays
      });
    }
  }

  return parsedRecords;
}

// Purge Obsolete Pre-October 2026 Months Across All Students
async function purgeObsoleteMonths() {
  const confirmed = confirm(
    "Are you sure you want to purge all pre-October 2026 months across all student records in the database?\n\nOnly October 2026 to April 2027 will be retained, and cumulative attendance totals will be recalculated."
  );
  if (!confirmed) return;

  if (window.AttendanceDB && window.AttendanceDB.purgeOldSemesterMonths) {
    try {
      const run = await runWithUploadLoader(
        "Cleaning Obsolete Months",
        "Scanning and updating student records in Firebase...",
        async (onProgress) => {
          const count = await window.AttendanceDB.purgeOldSemesterMonths(onProgress);
          await loadRosterTable();
          return count;
        }
      );
      if (run.skipped) return;
      alert(`Academic semester cleanup complete! Cleaned records for ${run.result} students. Only October 2026 to April 2027 are active.`);
    } catch (err) {
      alert("Error purging obsolete records: " + err.message);
    }
  }
}

// --------------------------------------------------------------------------
// INITIALIZATION
// --------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  initParticularDateInput();
  initDateRangeDefaults();
  loadSemesterSettingsUI();
  loadRosterTable();

  // Monthly Batch Upload Form Submit
  const monthlyForm = document.getElementById("monthlyUploadForm");
  if (monthlyForm) {
    monthlyForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const selectedYear = document.getElementById("selectUploadYear").value;
      const selectedMonth = document.getElementById("selectUploadMonth").value;
      const monthWorkingDays = parseInt(document.getElementById("inputMonthWorkingDays").value) || 24;
      const fileInput = document.getElementById("csvFileInput");
      const textArea = document.getElementById("csvTextArea");

      let rawContent = "";

      if (fileInput && fileInput.files && fileInput.files[0]) {
        const file = fileInput.files[0];
        rawContent = await file.text();
      } else if (textArea && textArea.value.trim().length > 0) {
        rawContent = textArea.value.trim();
      } else {
        alert("Please select a CSV file or paste monthly CSV data.");
        return;
      }

      const records = parseCSVContent(rawContent, monthWorkingDays);

      if (records.length === 0) {
        alert("No valid student records found in the provided CSV data. Check format!");
        return;
      }

      if (window.AttendanceDB) {
        try {
          const run = await runWithUploadLoader(
            "Uploading Monthly Attendance Batch",
            `Processing ${records.length} student records for ${selectedMonth}...`,
            async (onProgress) => {
              await window.AttendanceDB.saveMonthlyBatch(selectedMonth, records, selectedYear, onProgress);
              await loadRosterTable();
            }
          );
          if (run.skipped) return;
          alert(`Successfully processed and updated monthly attendance with day-to-day logs for ${records.length} students (${selectedYear !== "Auto" ? selectedYear : "Assigned Years"})!`);
          if (fileInput) fileInput.value = "";
          if (textArea) textArea.value = "";
        } catch (err) {
          alert("Error uploading monthly attendance batch: " + err.message);
        }
      }
    });
  }

  // Single Student Modal Save
  const form = document.getElementById("adminForm");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const rollNumber = document.getElementById("formRollNumber").value.trim().toUpperCase();
      const studentName = document.getElementById("formStudentName").value.trim();
      const academicYear = document.getElementById("formAcademicYear").value;
      const workingDays = parseInt(document.getElementById("formWorkingDays").value) || 0;
      const presentDays = parseInt(document.getElementById("formPresentDays").value) || 0;

      if (!rollNumber || !studentName) {
        alert("Please fill in all required fields.");
        return;
      }

      if (presentDays > workingDays) {
        alert("Days present cannot exceed total working days.");
        return;
      }

      const record = {
        rollNumber,
        studentName,
        academicYear,
        workingDays,
        presentDays,
        lastUpdated: new Date().toLocaleDateString('en-GB')
      };

      if (window.AttendanceDB) {
        try {
          const run = await runWithUploadLoader(
            "Saving Student Record",
            `Updating ${rollNumber} in Firebase...`,
            async () => {
              await window.AttendanceDB.saveStudent(record);
              await loadRosterTable();
            }
          );
          if (run.skipped) return;
          toggleModal(false);
        } catch (err) {
          alert("Error saving student record: " + err.message);
        }
      }
    });
  }
});
