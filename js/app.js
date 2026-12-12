/**
 * GIITS Institutional Attendance Portal Script - Smooth Direct Card & Counter Engine
 */

let currentStudentKey = null;
window.currentSemesterSettings = null;
window.currentStudentData = null;

function calculatePercentage(present, total) {
  if (!total || total <= 0) return 0;
  const pct = (present / total) * 100;
  return Number.isInteger(pct) ? pct : parseFloat(pct.toFixed(2));
}

function getInitials(name) {
  if (!name) return "ST";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}

function getAttendanceTheme(percentage) {
  if (percentage >= 75) {
    return {
      statusTitle: "Attendance Satisfactory",
      statusSubtitle: "Eligible for End Examinations as per University Regulations",
      colorCode: "#10b981", // Emerald Green
      glowClass: "ring-glow-emerald",
      bgStyle: "bg-emerald-50 border-emerald-200 text-emerald-950",
      textClass: "text-emerald-900",
      icon: `<svg class="w-6 h-6 text-emerald-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>`
    };
  } else if (percentage >= 65) {
    return {
      statusTitle: "Attendance Warning",
      statusSubtitle: "Borderline Eligibility (Condonation Application Required)",
      colorCode: "#f59e0b", // Amber Orange
      glowClass: "ring-glow-amber",
      bgStyle: "bg-amber-50 border-amber-200 text-amber-950",
      textClass: "text-amber-900",
      icon: `<svg class="w-6 h-6 text-amber-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`
    };
  } else {
    return {
      statusTitle: "Attendance Shortage",
      statusSubtitle: "Below 65% Cutoff - Not Eligible. Contact HOD Immediately",
      colorCode: "#ef4444", // Rose Red
      glowClass: "ring-glow-rose",
      bgStyle: "bg-rose-50 border-rose-200 text-rose-950",
      textClass: "text-rose-900",
      icon: `<svg class="w-6 h-6 text-rose-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
    };
  }
}

// Smooth Animated Number Counter
function animateNumber(elementId, targetNumber, suffix = "", duration = 900) {
  const element = document.getElementById(elementId);
  if (!element || targetNumber === undefined || targetNumber === null) return;

  const startNumber = 0;
  const startTime = performance.now();

  function updateCount(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const easeProgress = 1 - Math.pow(1 - progress, 3);
    const currentCount = startNumber + (targetNumber - startNumber) * easeProgress;

    if (Number.isInteger(targetNumber)) {
      element.textContent = `${Math.round(currentCount)}${suffix}`;
    } else {
      element.textContent = `${currentCount.toFixed(2)}${suffix}`;
    }

    if (progress < 1) {
      requestAnimationFrame(updateCount);
    } else {
      element.textContent = `${targetNumber}${suffix}`;
    }
  }

  requestAnimationFrame(updateCount);
}

function renderNotFoundState(rollNumber) {
  currentStudentKey = null;
  const notFoundBox = document.getElementById("notFoundBox");
  const endedBox = document.getElementById("semesterEndedBox");
  const cardContent = document.getElementById("studentCardContent");

  if (cardContent) cardContent.classList.add("hidden");
  if (endedBox) endedBox.classList.add("hidden");
  if (notFoundBox && notFoundBox.classList.contains("hidden")) {
    notFoundBox.classList.remove("hidden");
    notFoundBox.classList.add("animate-fade-up");
  }
  const textEl = document.getElementById("notFoundRollText");
  if (textEl) {
    textEl.textContent = `No attendance record found for Roll Number "${rollNumber}" in database. Please check roll number or contact ECE Admin.`;
  }
}

function renderSemesterEndedState(data, rollNumber, academicYear) {
  currentStudentKey = `ended_${rollNumber}`;
  const notFoundBox = document.getElementById("notFoundBox");
  const cardContent = document.getElementById("studentCardContent");
  const endedBox = document.getElementById("semesterEndedBox");

  if (notFoundBox) notFoundBox.classList.add("hidden");
  if (cardContent) cardContent.classList.add("hidden");

  if (endedBox) {
    endedBox.classList.remove("hidden");
    const nameEl = document.getElementById("endedStudentName");
    if (nameEl) nameEl.textContent = data.studentName || "Student";
    const rollEl = document.getElementById("endedRollNumber");
    if (rollEl) rollEl.textContent = data.rollNumber || rollNumber;
    const yearEl = document.getElementById("endedAcademicYear");
    if (yearEl) yearEl.textContent = academicYear || "ECE Department";
  }
}

// Toggle Day-to-Day Attendance View when a month is clicked
window.toggleMonthlyDayView = function(monthSafeId) {
  const panel = document.getElementById(`dayPanel-${monthSafeId}`);
  const chevron = document.getElementById(`chevron-${monthSafeId}`);
  if (!panel) return;
  const isHidden = panel.classList.contains("hidden");
  if (isHidden) {
    panel.classList.remove("hidden");
    if (chevron) chevron.classList.add("rotate-180");
  } else {
    panel.classList.add("hidden");
    if (chevron) chevron.classList.remove("rotate-180");
  }
};

function renderStudentView(data, rollNumber) {
  if (!data) {
    renderNotFoundState(rollNumber);
    return;
  }

  const academicYear = data.academicYear || (window.AttendanceDB ? window.AttendanceDB.inferAcademicYear(data.rollNumber || rollNumber) : "4th Year");

  // Check if Semester has Ended for this student or academic year
  const settings = window.currentSemesterSettings;
  const isEnded = settings && (settings.globalEnded || (settings.years && settings.years[academicYear] && settings.years[academicYear].ended));

  if (isEnded) {
    renderSemesterEndedState(data, rollNumber, academicYear);
    return;
  }

  // Deduplicate renders to prevent double-loading
  window.currentStudentData = data;
  const dataKey = `${data.rollNumber}_${data.workingDays}_${data.presentDays}_${data.lastUpdated}_${JSON.stringify(data.monthlyHistory || {})}`;
  if (dataKey === currentStudentKey) {
    return;
  }
  currentStudentKey = dataKey;

  const notFoundBox = document.getElementById("notFoundBox");
  const endedBox = document.getElementById("semesterEndedBox");
  const cardContent = document.getElementById("studentCardContent");

  if (notFoundBox) notFoundBox.classList.add("hidden");
  if (endedBox) endedBox.classList.add("hidden");
  if (cardContent && cardContent.classList.contains("hidden")) {
    cardContent.classList.remove("hidden");
  }

  const pct = calculatePercentage(data.presentDays, data.workingDays);
  const theme = getAttendanceTheme(pct);

  document.getElementById("studentNameDisplay").textContent = data.studentName || "Student Name";
  document.getElementById("rollNumberDisplay").textContent = data.rollNumber || rollNumber || "N/A";

  const yearDisp = document.getElementById("academicYearDisplay");
  if (yearDisp) yearDisp.textContent = academicYear;

  document.getElementById("lastUpdatedDisplay").textContent = data.lastUpdated || new Date().toLocaleDateString('en-GB');

  // Trigger smooth counter animation for metrics
  animateNumber("workingDaysDisplay", data.workingDays !== undefined ? data.workingDays : 0, "", 900);
  animateNumber("presentDaysDisplay", data.presentDays !== undefined ? data.presentDays : 0, "", 900);

  const avatar = document.getElementById("studentAvatarInitials");
  if (avatar) avatar.textContent = getInitials(data.studentName);

  const pctStr = `${pct}%`;
  const pctText = document.getElementById("percentageDisplay");
  pctText.style.color = theme.colorCode;

  if (pctStr.length > 5) {
    pctText.className = "text-2xl sm:text-3xl font-black tracking-tight transition-all duration-300";
  } else if (pctStr.length > 4) {
    pctText.className = "text-3xl sm:text-4xl font-black tracking-tight transition-all duration-300";
  } else {
    pctText.className = "text-4xl sm:text-5xl font-black tracking-tight transition-all duration-300";
  }

  // Smooth number counter animation
  animateNumber("percentageDisplay", pct, "%", 1000);

  // Silky Smooth Circular Ring Stroke Draw Animation
  const circle = document.getElementById("progressRing");
  if (circle) {
    const r = 50;
    const c = 2 * Math.PI * r;
    circle.style.strokeDasharray = `${c} ${c}`;
    const clamped = Math.min(Math.max(pct, 0), 100);
    const offset = c - (clamped / 100) * c;
    
    // Direct hardware-accelerated stroke draw update
    requestAnimationFrame(() => {
      circle.style.strokeDashoffset = offset;
      circle.style.stroke = theme.colorCode;
      circle.className = `progress-ring-circle ${theme.glowClass}`;
    });
  }

  const statusBox = document.getElementById("statusBox");
  if (statusBox) {
    statusBox.className = `p-4 rounded-2xl border flex items-start space-x-3.5 transition-all ${theme.bgStyle}`;
    document.getElementById("statusIcon").innerHTML = theme.icon;
    document.getElementById("statusTitle").textContent = theme.statusTitle;
    document.getElementById("statusTitle").className = `font-extrabold text-sm ${theme.textClass}`;
    document.getElementById("statusSubtitle").textContent = theme.statusSubtitle;
    document.getElementById("statusSubtitle").className = `text-xs ${theme.textClass} opacity-90 mt-0.5 font-medium`;
  }

  renderMonthlyBreakdown(data.monthlyHistory);
  initStudentDateRangeDefaults();
  updateStudentRangeStats();
}

const ACADEMIC_SEMESTER_ORDER = [
  "October 2026",
  "November 2026",
  "December 2026",
  "January 2027",
  "February 2027",
  "March 2027",
  "April 2027"
];

function parseMonthDate(monthStr) {
  if (!monthStr) return 0;

  const monthMap = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11
  };

  const str = String(monthStr).trim().toLowerCase();
  const yearMatch = str.match(/\d{4}/);
  const year = yearMatch ? parseInt(yearMatch[0], 10) : new Date().getFullYear();

  let monthIndex = 0;
  for (const [name, index] of Object.entries(monthMap)) {
    if (str.includes(name)) {
      monthIndex = index;
      break;
    }
  }

  return new Date(year, monthIndex, 1).getTime();
}

function renderMonthlyBreakdown(history) {
  const container = document.getElementById("monthlyHistoryBox");
  if (!container) return;

  if (!history || Object.keys(history).length === 0) {
    container.innerHTML = "";
    return;
  }

  // Sort all recorded months in chronological order
  const entries = Object.entries(history)
    .filter(([, stats]) => stats && typeof stats === "object")
    .sort((a, b) => parseMonthDate(a[0]) - parseMonthDate(b[0]));

  if (entries.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = `
    <div class="space-y-2.5 sm:space-y-3 mt-3">
      <div class="flex items-center justify-between gap-1">
        <div class="text-[11px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap">
          <svg class="w-4 h-4 text-blue-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          <span>MONTHLY BREAKDOWN</span>
        </div>
        <span class="text-[10px] font-bold text-blue-700 bg-blue-50/90 border border-blue-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
          Tap month for Day Log ▾
        </span>
      </div>

      <div class="grid grid-cols-1 gap-2.5">
        ${entries.map(([month, stats]) => {
          const mPct = calculatePercentage(stats.presentDays, stats.workingDays);
          let mBadge = "bg-emerald-100 text-emerald-800 border-emerald-200";
          if (mPct < 65) mBadge = "bg-rose-100 text-rose-800 border-rose-200";
          else if (mPct < 75) mBadge = "bg-amber-100 text-amber-800 border-amber-200";

          const monthSafeId = month.replace(/[^a-zA-Z0-9]/g, "_");

          // Ensure day-to-day records exist
          let dailyRecords = stats.dailyRecords;
          if (!dailyRecords || dailyRecords.length === 0) {
            if (window.AttendanceDB && window.AttendanceDB.generateMonthDailyRecords) {
              dailyRecords = window.AttendanceDB.generateMonthDailyRecords(month, stats.workingDays, stats.presentDays);
            } else {
              dailyRecords = [];
            }
          }

          const dailyHtml = dailyRecords.map(d => {
            const isPresent = d.status === "Present";
            return `
              <div class="p-2 sm:p-2.5 rounded-xl border flex items-center justify-between text-xs transition shadow-2xs ${
                isPresent 
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950' 
                  : 'bg-rose-50/80 border-rose-200 text-rose-950'
              }">
                <div class="min-w-0 pr-2">
                  <div class="font-black text-xs leading-snug tracking-tight text-slate-800">${d.date}</div>
                  <div class="text-[10px] font-bold text-slate-500 uppercase tracking-wider">${d.day}</div>
                </div>
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black whitespace-nowrap flex-shrink-0 ${
                  isPresent ? 'bg-emerald-100 text-emerald-800 border border-emerald-300/80' : 'bg-rose-100 text-rose-800 border border-rose-300/80'
                }">
                  ${isPresent ? '✓ Present' : '✗ Absent'}
                </span>
              </div>
            `;
          }).join("");

          return `
            <div class="bg-slate-50/80 rounded-2xl border border-slate-200/90 overflow-hidden transition-all hover:border-slate-300 shadow-xs">
              <!-- Clickable Month Header Bar -->
              <button 
                type="button" 
                onclick="toggleMonthlyDayView('${monthSafeId}')" 
                class="w-full p-3 sm:p-3.5 flex items-center justify-between text-left hover:bg-slate-100/70 transition focus:outline-none"
              >
                <div class="min-w-0 pr-2">
                  <div class="font-extrabold text-xs sm:text-sm text-[#0b192e] whitespace-nowrap tracking-tight">${month}</div>
                  <div class="text-[11px] text-slate-500 font-medium mt-0.5 whitespace-nowrap">
                    Working: <span class="font-bold text-slate-700">${stats.workingDays}d</span> · Present: <span class="font-bold text-emerald-700">${stats.presentDays}d</span>
                  </div>
                </div>
                
                <div class="flex items-center gap-2 flex-shrink-0">
                  <span class="px-2.5 py-1 rounded-full text-xs font-black border ${mBadge} shadow-2xs">
                    ${mPct}%
                  </span>
                  <div id="chevron-${monthSafeId}" class="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 transform transition-transform duration-200 shadow-2xs">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"/></svg>
                  </div>
                </div>
              </button>

              <!-- Expandable Day-to-Day Attendance Drawer -->
              <div id="dayPanel-${monthSafeId}" class="hidden p-3 sm:p-3.5 bg-white border-t border-slate-200 space-y-2.5 animate-fade-up">
                <!-- 3-Segment Mini Stats Card: Perfectly balanced on all screen widths -->
                <div class="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                  <div class="py-1 px-1 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <span class="block text-[9px] font-black text-slate-400 uppercase tracking-wider">PRESENT</span>
                    <span class="text-xs font-black text-emerald-600">${stats.presentDays} Days</span>
                  </div>
                  <div class="py-1 px-1 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <span class="block text-[9px] font-black text-slate-400 uppercase tracking-wider">ABSENT</span>
                    <span class="text-xs font-black text-rose-600">${Math.max(0, stats.workingDays - stats.presentDays)} Days</span>
                  </div>
                  <div class="py-1 px-1 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <span class="block text-[9px] font-black text-slate-400 uppercase tracking-wider">RATE</span>
                    <span class="text-xs font-black text-[#0b192e] font-mono">${mPct}%</span>
                  </div>
                </div>

                <!-- Day-to-Day Actions Bar with Print Option -->
                <div class="flex items-center justify-between pt-1 pb-0.5">
                  <span class="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <svg class="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                    DAY-BY-DAY LOG
                  </span>
                  <button 
                    type="button" 
                    onclick="event.stopPropagation(); printMonthDailyLog('${month}')" 
                    class="inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-extrabold transition active:scale-95 shadow-2xs"
                    title="Print official day-to-day sheet for ${month}"
                  >
                    <svg class="w-3.5 h-3.5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                    <span>Print Daily Log</span>
                  </button>
                </div>

                <!-- Daily Breakdown Grid: 1 col on mobile for full horizontal breathing room, 2 col on tablet -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 sm:max-h-72 overflow-y-auto pr-1">
                  ${dailyHtml}
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

// Print Handlers for Day-to-Day Attendance
function printMonthDailyLog(monthName) {
  if (!window.currentStudentData) {
    alert("Student record is still loading. Please wait a moment.");
    return;
  }
  const s = window.currentStudentData;
  const history = s.monthlyHistory || {};
  const mData = history[monthName] || {};

  let recs = mData.dailyRecords;
  if (!recs || recs.length === 0) {
    const w = mData.workingDays !== undefined ? mData.workingDays : (s.workingDays || 24);
    const p = mData.presentDays !== undefined ? mData.presentDays : (s.presentDays || 20);
    recs = window.AttendanceDB.generateMonthDailyRecords(monthName, w, p);
  }

  if (window.AttendanceDB && window.AttendanceDB.printStudentDailyReport) {
    window.AttendanceDB.printStudentDailyReport(s, monthName, recs);
  }
}

// Full Real-time Print for Active Student
function printActiveStudentDailyLog() {
  if (!window.currentStudentData) {
    alert("Student record is still loading. Please wait a moment.");
    return;
  }

  // 1. Expand all monthly day-to-day panels on the live page so every date is open
  const allPanels = document.querySelectorAll("[id^='dayPanel-']");
  allPanels.forEach(panel => {
    panel.classList.remove("hidden");
    panel.style.display = "block";
  });

  const chevrons = document.querySelectorAll("[id^='chevron-']");
  chevrons.forEach(ch => ch.classList.add("rotate-180"));

  // 2. Trigger native browser print for full real-time screen fidelity
  setTimeout(() => {
    window.print();
  }, 120);
}

// --------------------------------------------------------------------------
// STUDENT CUSTOM DATE-TO-DATE ATTENDANCE RANGE & PRINT HANDLERS
// --------------------------------------------------------------------------
function initStudentDateRangeDefaults() {
  const fromEl = document.getElementById("studentRangeFromDate");
  const toEl = document.getElementById("studentRangeToDate");
  if (!fromEl || !toEl) return;

  if (!fromEl.value) {
    fromEl.value = "2026-10-01"; // Semester start
  }
  if (!toEl.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    toEl.value = `${yyyy}-${mm}-${dd}`;
  }
}

function setStudentDateRangePreset(presetKey) {
  const fromEl = document.getElementById("studentRangeFromDate");
  const toEl = document.getElementById("studentRangeToDate");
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

  updateStudentRangeStats();
}

function updateStudentRangeStats() {
  if (!window.currentStudentData || !window.AttendanceDB) return;

  initStudentDateRangeDefaults();

  const fromDate = document.getElementById("studentRangeFromDate") ? document.getElementById("studentRangeFromDate").value : null;
  const toDate = document.getElementById("studentRangeToDate") ? document.getElementById("studentRangeToDate").value : null;
  if (!fromDate || !toDate) return;

  const calc = window.AttendanceDB.calculateStudentDateRange(window.currentStudentData, fromDate, toDate);
  if (!calc) return;

  const workEl = document.getElementById("studentRangeWorking");
  const presEl = document.getElementById("studentRangePresent");
  const absEl = document.getElementById("studentRangeAbsent");
  const rateEl = document.getElementById("studentRangeRate");

  if (workEl) workEl.textContent = `${calc.totalWorkingDays}d`;
  if (presEl) presEl.textContent = `${calc.presentDays}d`;
  if (absEl) absEl.textContent = `${calc.absentDays}d`;
  if (rateEl) {
    rateEl.textContent = `${calc.percentage}%`;
    if (calc.percentage >= 75) rateEl.className = "text-xs font-black text-emerald-600";
    else if (calc.percentage >= 65) rateEl.className = "text-xs font-black text-amber-600";
    else rateEl.className = "text-xs font-black text-rose-600";
  }
}

function printStudentDateToDateReport() {
  if (!window.currentStudentData) {
    alert("Student record is still loading. Please wait a moment.");
    return;
  }

  const fromDate = (document.getElementById("studentRangeFromDate") && document.getElementById("studentRangeFromDate").value) || "2026-10-01";
  const toDate = (document.getElementById("studentRangeToDate") && document.getElementById("studentRangeToDate").value) || new Date().toISOString().split("T")[0];

  const calc = window.AttendanceDB.calculateStudentDateRange(window.currentStudentData, fromDate, toDate);
  if (window.AttendanceDB && window.AttendanceDB.printStudentDateRangeReport) {
    window.AttendanceDB.printStudentDateRangeReport(
      window.currentStudentData,
      fromDate,
      toDate,
      calc.dailyRecords,
      calc
    );
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  // Only initialize student lookup view on attendance.html (not admin.html)
  if (!document.getElementById("studentCardContent") && !document.getElementById("notFoundBox")) {
    return;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const rollParam = (urlParams.get("roll") || "").trim().toUpperCase();

  if (!rollParam) {
    renderNotFoundState("N/A");
    return;
  }

  // Pre-fill initial roll display for instant feedback
  const rollDisp = document.getElementById("rollNumberDisplay");
  if (rollDisp) rollDisp.textContent = rollParam;

  if (window.AttendanceDB) {
    // 1. Fetch semester settings
    window.currentSemesterSettings = await window.AttendanceDB.getSemesterSettings();

    // 2. Real-time updates for semester status
    if (window.AttendanceDB.subscribeSemesterSettings) {
      window.AttendanceDB.subscribeSemesterSettings((settings) => {
        window.currentSemesterSettings = settings;
        if (window.currentStudentData) {
          renderStudentView(window.currentStudentData, rollParam);
        }
      });
    }

    // 3. Single subscription stream handles initial load + live updates seamlessly
    window.AttendanceDB.subscribeUpdates(rollParam, (student) => {
      window.currentStudentData = student;
      renderStudentView(student, rollParam);
    });
  } else {
    renderNotFoundState(rollParam);
  }
});
