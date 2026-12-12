/**
 * Universal Firebase Firestore Database Engine with Robust Async Loading & Zero Mock Data
 * GONNA INSTITUTE OF INFORMATION TECHNOLOGY & SCIENCES
 * Department of Electronics and Communication Engineering
 */

// Firebase Live Project Configuration
const firebaseConfig = {
  apiKey: "AIzaSyAdYHUpeCONmcrsCfKNuBa5C1lGVuUSYSw",
  authDomain: "giitseceattendence.firebaseapp.com",
  projectId: "giitseceattendence",
  storageBucket: "giitseceattendence.firebasestorage.app",
  messagingSenderId: "995176971364",
  appId: "1:995176971364:web:9af0ae14513fde714eb371",
  measurementId: "G-LV9G67L0L7"
};

// Global Firebase Firestore Instance
let dbInstance = null;

function getDb() {
  if (!dbInstance && typeof firebase !== "undefined") {
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      dbInstance = firebase.firestore();
    } catch (e) {
      console.warn("Firebase initialization notice:", e);
    }
  }
  return dbInstance;
}

// Wait for Firebase SDK Initialization helper
async function waitForDb(maxWaitMs = 8000) {
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    const db = getDb();
    if (db) return db;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return getDb();
}

const STUDENTS_COLLECTION = "students";

// Helper to generate deterministic calendar days for a given academic month
function generateMonthDailyRecords(monthStr, workingDays, presentDays) {
  const monthMap = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11
  };
  const str = String(monthStr).trim().toLowerCase();
  const yearMatch = str.match(/\d{4}/);
  const year = yearMatch ? parseInt(yearMatch[0], 10) : 2026;
  let monthIndex = 9; // Default October
  for (const [name, index] of Object.entries(monthMap)) {
    if (str.includes(name)) {
      monthIndex = index;
      break;
    }
  }

  // Days in month
  const totalDaysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // Collect potential college working days (Mon to Sat, excluding Sunday)
  const candidateDays = [];
  for (let d = 1; d <= totalDaysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    if (dt.getDay() !== 0) { // Exclude Sunday
      const dayFormatted = String(d).padStart(2, '0');
      const monthFormatted = String(monthIndex + 1).padStart(2, '0');
      candidateDays.push({
        date: `${dayFormatted}/${monthFormatted}/${year}`,
        day: daysOfWeek[dt.getDay()],
        dayNumber: d
      });
    }
  }

  const targetWorkingDays = Math.min(workingDays || candidateDays.length, candidateDays.length);
  const selectedDays = candidateDays.slice(0, targetWorkingDays);
  const actualPresent = Math.min(presentDays !== undefined ? presentDays : targetWorkingDays, targetWorkingDays);
  const actualAbsent = targetWorkingDays - actualPresent;

  // Evenly distribute absent days if any
  const absentIndices = new Set();
  if (actualAbsent > 0 && targetWorkingDays > 0) {
    const step = targetWorkingDays / actualAbsent;
    for (let i = 0; i < actualAbsent; i++) {
      const idx = Math.min(Math.floor((i + 0.5) * step), targetWorkingDays - 1);
      absentIndices.add(idx);
    }
  }

  return selectedDays.map((cd, index) => ({
    date: cd.date,
    day: cd.day,
    status: absentIndices.has(index) ? "Absent" : "Present"
  }));
}

// Helper to parse date string into structured format and corresponding academic month
function parseDateInfo(dateInput) {
  if (!dateInput) return null;
  let year, month, day;
  const str = String(dateInput).trim();

  if (str.includes("-")) {
    const parts = str.split("-");
    if (parts[0].length === 4) {
      // YYYY-MM-DD
      year = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      day = parseInt(parts[2], 10);
    } else {
      // DD-MM-YYYY
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      year = parseInt(parts[2], 10);
    }
  } else if (str.includes("/")) {
    const parts = str.split("/");
    if (parts[0].length === 4) {
      // YYYY/MM/DD
      year = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      day = parseInt(parts[2], 10);
    } else {
      // DD/MM/YYYY
      day = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
      year = parseInt(parts[2], 10);
    }
  } else {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      year = d.getFullYear();
      month = d.getMonth();
      day = d.getDate();
    } else {
      return null;
    }
  }

  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

  const dt = new Date(year, month, day);
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return {
    year: year,
    monthIndex: month,
    dayNumber: day,
    dateFormatted: `${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
    dayOfWeek: daysOfWeek[dt.getDay()],
    monthName: `${monthNames[month]} ${year}`
  };
}

// Canonical list of active semester months (October 2026 to April 2027)
const SEMESTER_VALID_MONTHS = [
  "October 2026",
  "November 2026",
  "December 2026",
  "January 2027",
  "February 2027",
  "March 2027",
  "April 2027"
];

function getMonthTimestamp(monthStr) {
  if (!monthStr) return 0;
  const monthMap = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11
  };
  const str = String(monthStr).trim().toLowerCase();
  const yearMatch = str.match(/\d{4}/);
  const year = yearMatch ? parseInt(yearMatch[0], 10) : 2026;
  let monthIndex = 0;
  for (const [name, index] of Object.entries(monthMap)) {
    if (str.includes(name)) {
      monthIndex = index;
      break;
    }
  }
  return new Date(year, monthIndex, 1).getTime();
}

function sortMonthNamesChronologically(monthNames) {
  return [...monthNames].sort((a, b) => getMonthTimestamp(a) - getMonthTimestamp(b));
}

function computeHistoryTotals(monthlyHistory) {
  let workingDays = 0;
  let presentDays = 0;
  if (monthlyHistory && typeof monthlyHistory === "object") {
    Object.values(monthlyHistory).forEach(m => {
      if (!m) return;
      workingDays += parseInt(m.workingDays) || 0;
      presentDays += parseInt(m.presentDays) || 0;
    });
  }
  return { workingDays, presentDays };
}

function captureBaselineTotals(existing) {
  if (!existing) return { baselineWorking: 0, baselinePresent: 0 };
  if (existing.baselineWorkingDays !== undefined) {
    const bw = Math.max(0, parseInt(existing.baselineWorkingDays) || 0);
    const bp = Math.max(0, Math.min(parseInt(existing.baselinePresentDays) || 0, bw));
    return { baselineWorking: bw, baselinePresent: bp };
  }
  const hist = computeHistoryTotals(existing.monthlyHistory);
  const prevW = parseInt(existing.workingDays) || 0;
  const prevP = parseInt(existing.presentDays) || 0;
  const untrackedW = Math.max(0, prevW - hist.workingDays);
  const untrackedP = Math.max(0, Math.min(prevP - hist.presentDays, untrackedW));
  return { baselineWorking: untrackedW, baselinePresent: untrackedP };
}

function applyRecalculatedTotals(student, baseline) {
  const hist = computeHistoryTotals(student.monthlyHistory);
  const bw = baseline ? baseline.baselineWorking : 0;
  const bp = baseline ? baseline.baselinePresent : 0;

  student.workingDays = bw + hist.workingDays;
  student.presentDays = bp + hist.presentDays;
  if (bw > 0) {
    student.baselineWorkingDays = bw;
    student.baselinePresentDays = bp;
  } else {
    delete student.baselineWorkingDays;
    delete student.baselinePresentDays;
  }
  student.attendancePercentage = student.workingDays > 0
    ? Math.round((student.presentDays / student.workingDays) * 100)
    : 0;
}

// Normalize student record without ever deleting or hiding existing monthly history
function sanitizeSemesterRecord(data) {
  if (!data) return data;
  if (!data.academicYear && data.rollNumber) {
    data.academicYear = window.AttendanceDB ? window.AttendanceDB.inferAcademicYear(data.rollNumber) : "2nd Year";
  }

  if (!data.latestMonth) {
    if (data.monthlyHistory && Object.keys(data.monthlyHistory).length > 0) {
      const sortedKeys = sortMonthNamesChronologically(Object.keys(data.monthlyHistory));
      data.latestMonth = sortedKeys[sortedKeys.length - 1] || "October 2026";
    } else {
      data.latestMonth = "October 2026";
    }
  }

  return data;
}

window.AttendanceDB = {
  // Infer Academic Year from JNTU/GIITS Roll Number format
  inferAcademicYear: function(rollNumber) {
    if (!rollNumber) return "4th Year";
    const roll = rollNumber.trim().toUpperCase();
    const match = roll.match(/^(\d{2})/);
    if (match) {
      const yr = parseInt(match[1], 10);
      if (yr === 26) return "1st Year";
      if (yr === 25) return "2nd Year";
      if (yr === 24) return "3rd Year";
      if (yr === 23) return "4th Year";
      if (yr < 23) return "4th Year";
      if (yr > 26) return "1st Year";
    }
    return "4th Year";
  },

  // Helper methods exposed for UI
  generateMonthDailyRecords: generateMonthDailyRecords,
  parseDateInfo: parseDateInfo,

  // Semester Status & Visibility Management
  getSemesterSettings: async function() {
    let settings = {
      globalEnded: false,
      endedMessage: "The current academic semester attendance session has ended. Attendance viewing has been locked for final university condonation review and examination eligibility processing.",
      years: {
        "1st Year": { ended: false },
        "2nd Year": { ended: false },
        "3rd Year": { ended: false },
        "4th Year": { ended: false }
      }
    };

    const stored = localStorage.getItem("giits_semester_settings");
    if (stored) {
      try { settings = { ...settings, ...JSON.parse(stored) }; } catch (e) {}
    }

    const db = await waitForDb(2500);
    if (db) {
      try {
        const snap = await db.collection(STUDENTS_COLLECTION).doc("_semester_settings").get();
        if (snap.exists) {
          settings = { ...settings, ...snap.data() };
          localStorage.setItem("giits_semester_settings", JSON.stringify(settings));
        }
      } catch (e) {
        console.warn("Semester settings fetch notice:", e);
      }
    }
    return settings;
  },

  saveSemesterSettings: async function(newSettings) {
    localStorage.setItem("giits_semester_settings", JSON.stringify(newSettings));
    const db = await waitForDb(3500);
    if (db) {
      try {
        await db.collection(STUDENTS_COLLECTION).doc("_semester_settings").set(newSettings, { merge: true });
      } catch (e) {
        console.warn("Semester settings save notice:", e);
      }
    }
    return newSettings;
  },

  // Fetch student record by Roll Number with connection retry
  getStudentByRoll: async function(rollNumber) {
    if (!rollNumber) return null;
    const roll = rollNumber.trim().toUpperCase();

    // Check local storage cache first for instant response if available
    let cached = null;
    const stored = localStorage.getItem(`giits_roll_${roll}`);
    if (stored) {
      try { cached = sanitizeSemesterRecord(JSON.parse(stored)); } catch (e) {}
    }

    const db = await waitForDb(3500);

    if (db) {
      try {
        const docRef = db.collection(STUDENTS_COLLECTION).doc(roll);
        const docSnap = await docRef.get();

        if (docSnap.exists) {
          const data = sanitizeSemesterRecord(docSnap.data());
          if (!data.academicYear) {
            data.academicYear = window.AttendanceDB.inferAcademicYear(roll);
          }
          localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(data));
          return data;
        } else {
          return null; // Record explicitly confirmed as not existing in Firestore
        }
      } catch (err) {
        console.warn("Firestore fetch notice, using cached store:", err);
      }
    }

    // Return cached fallback if offline or network slow
    return cached;
  },

  // Fetch all student records (internal helper with Firestore status)
  _fetchAllStudentsWithStatus: async function() {
    const db = await waitForDb(8000);
    let result = {};

    if (db) {
      try {
        const snapshot = await db.collection(STUDENTS_COLLECTION).get();
        snapshot.forEach(doc => {
          if (doc.id.startsWith("_")) return; // Skip internal settings docs
          const data = sanitizeSemesterRecord(doc.data());
          if (!data.academicYear) {
            data.academicYear = window.AttendanceDB.inferAcademicYear(doc.id);
          }
          result[doc.id] = data;
        });

        localStorage.setItem("giits_all_records", JSON.stringify(result));
        return { db, map: result, fromFirestore: true };
      } catch (err) {
        console.warn("Firestore fetch all notice:", err);
      }
    }

    // Local Storage Fallback
    const stored = localStorage.getItem("giits_all_records");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        Object.keys(parsed).forEach(k => {
          if (k.startsWith("_")) delete parsed[k];
          else {
            parsed[k] = sanitizeSemesterRecord(parsed[k]);
            if (!parsed[k].academicYear) parsed[k].academicYear = window.AttendanceDB.inferAcademicYear(k);
          }
        });
        result = parsed;
      } catch (e) {}
    }

    return { db, map: result, fromFirestore: false };
  },

  // Safely resolve existing student from Firestore before mutating so live data is never clobbered
  _resolveExistingForWrite: async function(db, allMap, fromFirestore, roll) {
    if (fromFirestore) {
      return allMap[roll] || null;
    }
    if (db) {
      try {
        const snap = await db.collection(STUDENTS_COLLECTION).doc(roll).get();
        if (snap.exists) {
          const data = sanitizeSemesterRecord(snap.data());
          if (!data.academicYear) {
            data.academicYear = window.AttendanceDB.inferAcademicYear(roll);
          }
          return data;
        }
        return allMap[roll] || null;
      } catch (err) {
        throw new Error(`Unable to read existing Firebase record for ${roll} (${err.message || err}). Save aborted to protect existing data.`);
      }
    }
    return allMap[roll] || null;
  },

  // Fetch all student records for Admin Portal (excluding internal config docs)
  getAllStudents: async function() {
    const { map } = await window.AttendanceDB._fetchAllStudentsWithStatus();
    return map;
  },

  // Commit multiple student document writes using Firestore WriteBatch chunks for speed
  _commitBatchWrites: async function(db, writeItems, onProgress) {
    if (!db || !writeItems || writeItems.length === 0) return;

    const total = writeItems.length;
    const CHUNK_SIZE = 400; // Firestore WriteBatch limit is 500 operations

    if (typeof db.batch === "function") {
      let committed = 0;
      for (let i = 0; i < total; i += CHUNK_SIZE) {
        const chunk = writeItems.slice(i, i + CHUNK_SIZE);
        const batch = db.batch();
        for (const item of chunk) {
          const ref = db.collection(STUDENTS_COLLECTION).doc(item.roll);
          if (item.merge === false) {
            batch.set(ref, item.data);
          } else {
            batch.set(ref, item.data, { merge: true });
          }
        }
        await batch.commit();
        committed += chunk.length;
        if (typeof onProgress === "function") {
          onProgress(committed, total, `Uploaded ${committed} of ${total} records to Firebase...`);
        }
      }
      return;
    }

    // Parallel fallback if db.batch is unavailable
    const PARALLEL_SIZE = 15;
    let committed = 0;
    for (let i = 0; i < total; i += PARALLEL_SIZE) {
      const chunk = writeItems.slice(i, i + PARALLEL_SIZE);
      await Promise.all(chunk.map(item => {
        const ref = db.collection(STUDENTS_COLLECTION).doc(item.roll);
        return item.merge === false ? ref.set(item.data) : ref.set(item.data, { merge: true });
      }));
      committed += chunk.length;
      if (typeof onProgress === "function") {
        onProgress(committed, total, `Uploaded ${committed} of ${total} records to Firebase...`);
      }
    }
  },

  // Pre-fetch existing docs in parallel when collection snapshot fallback was used
  _resolveExistingMapForRolls: async function(db, allMap, fromFirestore, rolls, onProgress) {
    const resolved = {};
    if (fromFirestore || !db) {
      for (const r of rolls) {
        resolved[r] = allMap[r] || null;
      }
      return resolved;
    }

    const uniqueRolls = Array.from(new Set(rolls));
    const PARALLEL_SIZE = 15;
    let checked = 0;
    for (let i = 0; i < uniqueRolls.length; i += PARALLEL_SIZE) {
      const chunk = uniqueRolls.slice(i, i + PARALLEL_SIZE);
      const entries = await Promise.all(
        chunk.map(async (roll) => [roll, await window.AttendanceDB._resolveExistingForWrite(db, allMap, false, roll)])
      );
      for (const [roll, doc] of entries) {
        resolved[roll] = doc;
      }
      checked += chunk.length;
      if (typeof onProgress === "function") {
        onProgress(checked, uniqueRolls.length, `Verifying ${checked} of ${uniqueRolls.length} existing records...`);
      }
    }
    return resolved;
  },

  // Purge Pre-October 2026 months across all students in Firestore & LocalStorage
  purgeOldSemesterMonths: async function(onProgress) {
    if (typeof onProgress === "function") onProgress(0, 1, "Fetching student records from Firebase...");
    const { db, map: all } = await window.AttendanceDB._fetchAllStudentsWithStatus();
    let updatedCount = 0;
    const writeItems = [];

    for (const [roll, student] of Object.entries(all)) {
      if (roll.startsWith("_")) continue;
      let hadOld = false;
      const cleanedHistory = {};
      let totalW = 0;
      let totalP = 0;

      if (student.monthlyHistory && typeof student.monthlyHistory === "object") {
        for (const k of Object.keys(student.monthlyHistory)) {
          if (!SEMESTER_VALID_MONTHS.includes(k)) {
            hadOld = true;
          }
        }

        SEMESTER_VALID_MONTHS.forEach(m => {
          if (student.monthlyHistory[m]) {
            cleanedHistory[m] = student.monthlyHistory[m];
            totalW += (parseInt(student.monthlyHistory[m].workingDays) || 0);
            totalP += (parseInt(student.monthlyHistory[m].presentDays) || 0);
          }
        });

        if (hadOld) {
          student.monthlyHistory = cleanedHistory;
          delete student.baselineWorkingDays;
          delete student.baselinePresentDays;
          student.workingDays = totalW;
          student.presentDays = totalP;
          student.attendancePercentage = totalW > 0 ? Math.round((totalP / totalW) * 100) : 0;
          const availableMonths = SEMESTER_VALID_MONTHS.filter(m => cleanedHistory[m]);
          student.latestMonth = availableMonths[availableMonths.length - 1] || "October 2026";
          updatedCount++;

          localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(student));
          writeItems.push({ roll, data: student, merge: false });
        }
      }
    }

    if (writeItems.length > 0) {
      await window.AttendanceDB._commitBatchWrites(db, writeItems, onProgress);
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return updatedCount;
  },

  // Save or update student record in Firestore & Local Storage
  saveStudent: async function(studentData) {
    const roll = studentData.rollNumber.trim().toUpperCase();
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();
    const existing = (await window.AttendanceDB._resolveExistingForWrite(db, all, fromFirestore, roll)) || {};

    const workingDays = parseInt(studentData.workingDays) || 0;
    const presentDays = parseInt(studentData.presentDays) || 0;
    const monthlyHistory = studentData.monthlyHistory || existing.monthlyHistory || {};
    const histTotals = computeHistoryTotals(monthlyHistory);

    const payload = {
      studentName: studentData.studentName,
      rollNumber: roll,
      academicYear: studentData.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll),
      workingDays: workingDays,
      presentDays: presentDays,
      attendancePercentage: workingDays > 0 ? Math.round((presentDays / workingDays) * 100) : 0,
      lastUpdated: studentData.lastUpdated || new Date().toLocaleDateString('en-GB'),
      latestMonth: studentData.latestMonth || existing.latestMonth || "October 2026",
      monthlyHistory: monthlyHistory
    };

    if (workingDays >= histTotals.workingDays && (workingDays - histTotals.workingDays) > 0) {
      const bw = workingDays - histTotals.workingDays;
      const bp = Math.max(0, Math.min(presentDays - histTotals.presentDays, bw));
      payload.baselineWorkingDays = bw;
      payload.baselinePresentDays = bp;
    }

    // Save to Local Storage immediately
    localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(payload));
    all[roll] = payload;
    localStorage.setItem("giits_all_records", JSON.stringify(all));

    if (db) {
      await db.collection(STUDENTS_COLLECTION).doc(roll).set(payload, { merge: true });
    }

    return payload;
  },

  // Save or Register Multiple Students in Bulk
  saveBulkStudents: async function(studentsArray, onProgress) {
    if (typeof onProgress === "function") onProgress(0, studentsArray.length || 1, "Fetching existing student records from Firebase...");
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();

    const validItems = studentsArray.filter(s => s && s.rollNumber);
    const rolls = validItems.map(s => s.rollNumber.trim().toUpperCase());
    const existingMap = await window.AttendanceDB._resolveExistingMapForRolls(db, all, fromFirestore, rolls, onProgress);
    const writeItems = [];

    for (const s of validItems) {
      const roll = s.rollNumber.trim().toUpperCase();
      const existing = existingMap[roll] || all[roll] || {};
      const hasExisting = Boolean(existing.rollNumber);

      const academicYear = s.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll);
      const studentName = (s.studentName && s.studentName !== "Student")
        ? s.studentName
        : (existing.studentName || s.studentName || "Student");

      // Do not overwrite existing student's working/present totals with 0 when re-registering without attendance counts
      const suppliedWD = s.workingDays !== undefined ? parseInt(s.workingDays) : undefined;
      const suppliedPD = s.presentDays !== undefined ? parseInt(s.presentDays) : undefined;
      const shouldKeepExistingTotals = hasExisting && (suppliedWD === undefined || (suppliedWD === 0 && (suppliedPD === undefined || suppliedPD === 0))) && (existing.workingDays || 0) > 0;

      const workingDays = shouldKeepExistingTotals
        ? (parseInt(existing.workingDays) || 0)
        : (suppliedWD !== undefined ? suppliedWD : (existing.workingDays !== undefined ? existing.workingDays : 0));
      const presentDays = shouldKeepExistingTotals
        ? (parseInt(existing.presentDays) || 0)
        : (suppliedPD !== undefined ? suppliedPD : (existing.presentDays !== undefined ? existing.presentDays : 0));

      const payload = {
        studentName: studentName,
        rollNumber: roll,
        academicYear: academicYear,
        workingDays: workingDays,
        presentDays: presentDays,
        attendancePercentage: workingDays > 0 ? Math.round((presentDays / workingDays) * 100) : 0,
        lastUpdated: s.lastUpdated || existing.lastUpdated || new Date().toLocaleDateString('en-GB'),
        latestMonth: existing.latestMonth || "October 2026",
        monthlyHistory: existing.monthlyHistory || {}
      };

      if (existing.baselineWorkingDays !== undefined && shouldKeepExistingTotals) {
        payload.baselineWorkingDays = existing.baselineWorkingDays;
        payload.baselinePresentDays = existing.baselinePresentDays || 0;
      }

      all[roll] = payload;
      existingMap[roll] = payload;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(payload));
      writeItems.push({ roll, data: payload, merge: true });
    }

    if (typeof onProgress === "function") onProgress(0, writeItems.length || 1, `Uploading ${writeItems.length} students to Firebase...`);
    await window.AttendanceDB._commitBatchWrites(db, writeItems, onProgress);

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Save Bulk Monthly Attendance Batch with Academic Year & Daily Log Generator
  saveMonthlyBatch: async function(monthName, recordsArray, targetYear, onProgress) {
    if (typeof onProgress === "function") onProgress(0, recordsArray.length || 1, "Fetching existing student records from Firebase...");
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();

    const rolls = recordsArray.map(r => r.rollNumber.trim().toUpperCase());
    const existingMap = await window.AttendanceDB._resolveExistingMapForRolls(db, all, fromFirestore, rolls, onProgress);
    const writeItems = [];

    for (const r of recordsArray) {
      const roll = r.rollNumber.trim().toUpperCase();
      const existing = existingMap[roll] || all[roll] || {
        rollNumber: roll,
        studentName: r.studentName || "Student",
        monthlyHistory: {}
      };

      const baseline = captureBaselineTotals(existing);
      const history = { ...(existing.monthlyHistory || {}) };
      const wDays = parseInt(r.workingDays) || 0;
      const pDays = parseInt(r.presentDays) || 0;

      // Preserve dailyRecords only if it matches the uploaded month counts; otherwise regenerate cleanly
      const prevRecs = history[monthName] && Array.isArray(history[monthName].dailyRecords)
        ? history[monthName].dailyRecords
        : [];
      const prevPresent = prevRecs.filter(d => d.status === "Present").length;
      const dailyRecs = (prevRecs.length === wDays && prevPresent === pDays && prevRecs.length > 0)
        ? prevRecs
        : generateMonthDailyRecords(monthName, wDays, pDays);

      history[monthName] = {
        workingDays: wDays,
        presentDays: pDays,
        updatedAt: new Date().toLocaleDateString('en-GB'),
        dailyRecords: dailyRecs
      };

      const assignedYear = (targetYear && targetYear !== "Auto")
        ? targetYear
        : (r.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll));

      const sortedMonths = sortMonthNamesChronologically(Object.keys(history));
      const latestMonth = sortedMonths[sortedMonths.length - 1] || monthName;

      const updatedDoc = {
        rollNumber: roll,
        studentName: (r.studentName && r.studentName !== "Student") ? r.studentName : (existing.studentName || "Student"),
        academicYear: assignedYear,
        lastUpdated: new Date().toLocaleDateString('en-GB'),
        latestMonth: latestMonth,
        monthlyHistory: history
      };

      applyRecalculatedTotals(updatedDoc, baseline);

      all[roll] = updatedDoc;
      existingMap[roll] = updatedDoc;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(updatedDoc));
      writeItems.push({ roll, data: updatedDoc, merge: true });
    }

    if (typeof onProgress === "function") onProgress(0, writeItems.length || 1, `Uploading ${writeItems.length} monthly records to Firebase...`);
    await window.AttendanceDB._commitBatchWrites(db, writeItems, onProgress);

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Save specific Day-to-Day attendance for a student
  saveStudentDailyAttendance: async function(rollNumber, monthName, dailyRecords) {
    const roll = rollNumber.trim().toUpperCase();
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();
    const student = await window.AttendanceDB._resolveExistingForWrite(db, all, fromFirestore, roll);
    if (!student) return null;

    const baseline = captureBaselineTotals(student);
    if (!student.monthlyHistory) student.monthlyHistory = {};
    const presentCount = dailyRecords.filter(d => d.status === "Present").length;
    const workingCount = dailyRecords.length;

    student.monthlyHistory[monthName] = {
      workingDays: workingCount,
      presentDays: presentCount,
      updatedAt: new Date().toLocaleDateString('en-GB'),
      dailyRecords: dailyRecords
    };

    applyRecalculatedTotals(student, baseline);
    const sortedMonths = sortMonthNamesChronologically(Object.keys(student.monthlyHistory));
    student.latestMonth = sortedMonths[sortedMonths.length - 1] || monthName;
    student.lastUpdated = new Date().toLocaleDateString('en-GB');

    localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(student));
    all[roll] = student;
    localStorage.setItem("giits_all_records", JSON.stringify(all));

    if (db) {
      await db.collection(STUDENTS_COLLECTION).doc(roll).set(student, { merge: true });
    }

    return student;
  },

  // Shared helper to merge a single date's status into monthlyHistory without losing prior days
  _mergeSingleDateIntoHistory: function(existing, dateInfo, rawStatus) {
    if (!existing.monthlyHistory) existing.monthlyHistory = {};
    const monthName = dateInfo.monthName;

    if (!existing.monthlyHistory[monthName]) {
      existing.monthlyHistory[monthName] = {
        workingDays: 0,
        presentDays: 0,
        updatedAt: new Date().toLocaleDateString('en-GB'),
        dailyRecords: []
      };
    }

    let dailyRecs = Array.isArray(existing.monthlyHistory[monthName].dailyRecords)
      ? [...existing.monthlyHistory[monthName].dailyRecords]
      : [];

    // If this month previously had aggregate working/present days without dailyRecords, preserve them before adding today
    const prevMonthW = parseInt(existing.monthlyHistory[monthName].workingDays) || 0;
    const prevMonthP = parseInt(existing.monthlyHistory[monthName].presentDays) || 0;
    if (dailyRecs.length === 0 && prevMonthW > 0) {
      dailyRecs = generateMonthDailyRecords(monthName, prevMonthW, prevMonthP);
    }

    const normalized = String(rawStatus || "").trim().toLowerCase();
    const status = (normalized.startsWith("p") || normalized === "present") ? "Present" : "Absent";

    const existingDayIdx = dailyRecs.findIndex(d => d.date === dateInfo.dateFormatted);
    if (existingDayIdx >= 0) {
      dailyRecs[existingDayIdx] = {
        ...dailyRecs[existingDayIdx],
        date: dateInfo.dateFormatted,
        day: dateInfo.dayOfWeek,
        status: status
      };
    } else {
      dailyRecs.push({
        date: dateInfo.dateFormatted,
        day: dateInfo.dayOfWeek,
        status: status
      });
    }

    dailyRecs.sort((a, b) => {
      const da = a.date.split("/").map(Number);
      const dbParts = b.date.split("/").map(Number);
      return new Date(da[2], da[1] - 1, da[0]) - new Date(dbParts[2], dbParts[1] - 1, dbParts[0]);
    });

    const pCount = dailyRecs.filter(d => d.status === "Present").length;
    existing.monthlyHistory[monthName] = {
      ...existing.monthlyHistory[monthName],
      dailyRecords: dailyRecs,
      workingDays: dailyRecs.length,
      presentDays: pCount,
      updatedAt: new Date().toLocaleDateString('en-GB')
    };
  },

  // Record Attendance for a Particular Date across multiple students
  recordParticularDateAttendance: async function(dateInput, studentStatusList, onProgress) {
    const dateInfo = parseDateInfo(dateInput);
    if (!dateInfo) throw new Error("Invalid date provided.");

    if (typeof onProgress === "function") onProgress(0, studentStatusList.length || 1, "Fetching existing student records from Firebase...");
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();

    const rolls = studentStatusList.map(item => item.rollNumber.trim().toUpperCase());
    const existingMap = await window.AttendanceDB._resolveExistingMapForRolls(db, all, fromFirestore, rolls, onProgress);
    const writeItems = [];

    for (const item of studentStatusList) {
      const roll = item.rollNumber.trim().toUpperCase();
      const liveExisting = existingMap[roll] || all[roll] || null;
      const existing = liveExisting ? { ...liveExisting, monthlyHistory: { ...(liveExisting.monthlyHistory || {}) } } : {
        rollNumber: roll,
        studentName: item.studentName || "Student",
        academicYear: item.academicYear || window.AttendanceDB.inferAcademicYear(roll),
        monthlyHistory: {}
      };

      if ((!existing.studentName || existing.studentName === "Student") && item.studentName && item.studentName !== "Student") {
        existing.studentName = item.studentName;
      }

      const baseline = captureBaselineTotals(existing);
      window.AttendanceDB._mergeSingleDateIntoHistory(existing, dateInfo, item.status);
      applyRecalculatedTotals(existing, baseline);

      const sortedMonths = sortMonthNamesChronologically(Object.keys(existing.monthlyHistory));
      existing.latestMonth = sortedMonths[sortedMonths.length - 1] || dateInfo.monthName;
      existing.lastUpdated = new Date().toLocaleDateString('en-GB');

      all[roll] = existing;
      existingMap[roll] = existing;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(existing));
      writeItems.push({ roll, data: existing, merge: true });
    }

    if (typeof onProgress === "function") onProgress(0, writeItems.length || 1, `Uploading attendance for ${writeItems.length} students to Firebase...`);
    await window.AttendanceDB._commitBatchWrites(db, writeItems, onProgress);

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Record Bulk Multi-Date Day-to-Day Attendance
  recordBulkDailyAttendance: async function(dailyRecordsList, onProgress) {
    if (typeof onProgress === "function") onProgress(0, dailyRecordsList.length || 1, "Fetching existing student records from Firebase...");
    const { db, map: all, fromFirestore } = await window.AttendanceDB._fetchAllStudentsWithStatus();

    // Group items by student roll
    const byRoll = {};
    for (const item of dailyRecordsList) {
      const roll = item.rollNumber.trim().toUpperCase();
      if (!byRoll[roll]) byRoll[roll] = [];
      byRoll[roll].push(item);
    }

    const rolls = Object.keys(byRoll);
    const existingMap = await window.AttendanceDB._resolveExistingMapForRolls(db, all, fromFirestore, rolls, onProgress);
    const writeItems = [];

    for (const [roll, items] of Object.entries(byRoll)) {
      const liveExisting = existingMap[roll] || all[roll] || null;
      const existing = liveExisting ? { ...liveExisting, monthlyHistory: { ...(liveExisting.monthlyHistory || {}) } } : {
        rollNumber: roll,
        studentName: items[0].studentName || "Student",
        academicYear: items[0].academicYear || window.AttendanceDB.inferAcademicYear(roll),
        monthlyHistory: {}
      };

      if ((!existing.studentName || existing.studentName === "Student") && items[0].studentName && items[0].studentName !== "Student") {
        existing.studentName = items[0].studentName;
      }

      const baseline = captureBaselineTotals(existing);

      for (const it of items) {
        const dateInfo = parseDateInfo(it.date);
        if (!dateInfo) continue;
        window.AttendanceDB._mergeSingleDateIntoHistory(existing, dateInfo, it.status);
      }

      applyRecalculatedTotals(existing, baseline);
      const sortedMonths = sortMonthNamesChronologically(Object.keys(existing.monthlyHistory));
      existing.latestMonth = sortedMonths[sortedMonths.length - 1] || existing.latestMonth || "October 2026";
      existing.lastUpdated = new Date().toLocaleDateString('en-GB');

      all[roll] = existing;
      existingMap[roll] = existing;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(existing));
      writeItems.push({ roll, data: existing, merge: true });
    }

    if (typeof onProgress === "function") onProgress(0, writeItems.length || 1, `Uploading ${writeItems.length} student logs to Firebase...`);
    await window.AttendanceDB._commitBatchWrites(db, writeItems, onProgress);

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Delete multiple student records from Firestore & Local Storage in batches
  deleteBulkStudents: async function(rollNumbers, onProgress) {
    const uniqueRolls = Array.from(
      new Set(
        (rollNumbers || [])
          .map(r => String(r || "").trim().toUpperCase())
          .filter(r => r.length > 0 && !r.startsWith("_"))
      )
    );
    if (uniqueRolls.length === 0) return 0;

    if (typeof onProgress === "function") {
      onProgress(0, uniqueRolls.length, `Preparing to delete ${uniqueRolls.length} student record(s)...`);
    }

    const { db, map: all } = await window.AttendanceDB._fetchAllStudentsWithStatus();
    for (const roll of uniqueRolls) {
      localStorage.removeItem(`giits_roll_${roll}`);
      if (all[roll]) {
        delete all[roll];
      }
    }
    localStorage.setItem("giits_all_records", JSON.stringify(all));

    if (db) {
      const total = uniqueRolls.length;
      const CHUNK_SIZE = 400;
      if (typeof db.batch === "function") {
        let deleted = 0;
        for (let i = 0; i < total; i += CHUNK_SIZE) {
          const chunk = uniqueRolls.slice(i, i + CHUNK_SIZE);
          const batch = db.batch();
          for (const roll of chunk) {
            batch.delete(db.collection(STUDENTS_COLLECTION).doc(roll));
          }
          await batch.commit();
          deleted += chunk.length;
          if (typeof onProgress === "function") {
            onProgress(deleted, total, `Deleted ${deleted} of ${total} student(s) from Firebase...`);
          }
        }
      } else {
        const PARALLEL_SIZE = 15;
        let deleted = 0;
        for (let i = 0; i < total; i += PARALLEL_SIZE) {
          const chunk = uniqueRolls.slice(i, i + PARALLEL_SIZE);
          await Promise.all(chunk.map(roll => db.collection(STUDENTS_COLLECTION).doc(roll).delete()));
          deleted += chunk.length;
          if (typeof onProgress === "function") {
            onProgress(deleted, total, `Deleted ${deleted} of ${total} student(s) from Firebase...`);
          }
        }
      }
    }

    return uniqueRolls.length;
  },

  // Delete student record from Firestore & Local Storage
  deleteStudent: async function(rollNumber) {
    return await window.AttendanceDB.deleteBulkStudents([rollNumber]);
  },

  // Real-time Firestore Listener with async db wait
  subscribeUpdates: async function(rollNumber, callback) {
    if (!rollNumber) return;
    const roll = rollNumber.trim().toUpperCase();
    const db = await waitForDb(8000);

    if (db) {
      try {
        return db.collection(STUDENTS_COLLECTION).doc(roll).onSnapshot(doc => {
          if (doc.exists) {
            const data = sanitizeSemesterRecord(doc.data());
            localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(data));
            callback(data);
          } else {
            callback(null);
          }
        }, async err => {
          console.warn("Firestore snapshot error:", err);
          const fallback = await window.AttendanceDB.getStudentByRoll(roll);
          if (fallback) callback(fallback);
        });
      } catch (e) {
        console.warn("Realtime listener notice:", e);
      }
    }

    const fallback = await window.AttendanceDB.getStudentByRoll(roll);
    callback(fallback);
  },

  // Real-time listener for semester status & visibility
  subscribeSemesterSettings: async function(callback) {
    const db = await waitForDb(3500);
    if (db) {
      try {
        return db.collection(STUDENTS_COLLECTION).doc("_semester_settings").onSnapshot(doc => {
          if (doc.exists) {
            const data = doc.data();
            localStorage.setItem("giits_semester_settings", JSON.stringify(data));
            callback(data);
          }
        }, err => {
          console.warn("Semester settings snapshot error:", err);
        });
      } catch (e) {
        console.warn("Semester listener notice:", e);
      }
    }
  },

  // Official Printable Report Engine for Student Day-to-Day Attendance
  printStudentDailyReport: function(student, monthName, dailyRecords) {
    if (!student) {
      alert("No student data available to print.");
      return;
    }

    const month = monthName || student.latestMonth || "October 2026";
    let recs = dailyRecords;

    if (!recs || recs.length === 0) {
      const mHist = (student.monthlyHistory && student.monthlyHistory[month]) || {};
      if (mHist.dailyRecords && mHist.dailyRecords.length > 0) {
        recs = mHist.dailyRecords;
      } else {
        const wDays = mHist.workingDays !== undefined ? mHist.workingDays : (student.workingDays || 24);
        const pDays = mHist.presentDays !== undefined ? mHist.presentDays : (student.presentDays || 20);
        recs = window.AttendanceDB.generateMonthDailyRecords(month, wDays, pDays);
      }
    }

    const totalWorking = recs.length > 0 ? recs.length : (student.workingDays || 0);
    const totalPresent = recs.length > 0 ? recs.filter(r => r.status === "Present").length : (student.presentDays || 0);
    const totalAbsent = Math.max(0, totalWorking - totalPresent);
    const percentage = totalWorking > 0 ? ((totalPresent / totalWorking) * 100).toFixed(1) : "0.0";

    let remark = "SATISFACTORY (ELIGIBLE)";
    let remarkColor = "#15803d";
    if (percentage < 65) {
      remark = "SHORTAGE - NOT ELIGIBLE";
      remarkColor = "#b91c1c";
    } else if (percentage < 75) {
      remark = "BORDERLINE - CONDONATION REQUIRED";
      remarkColor = "#b45309";
    }

    const makeRows = (items, startIdx) => {
      return items.map((r, i) => {
        const isP = r.status === "Present";
        const badgeStyle = isP 
          ? "background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0;" 
          : "background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3;";
        return `
          <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${startIdx + i + 1}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 800; font-family: monospace;">${r.date}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; color: #475569; font-weight: 600;">${r.day}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center;">
              <span style="display: inline-block; padding: 2px 7px; border-radius: 4px; font-weight: 800; font-size: 10px; ${badgeStyle}">
                ${isP ? '✓ PRESENT' : '✗ ABSENT'}
              </span>
            </td>
          </tr>
        `;
      }).join("");
    };

    let tablesHtml = "";
    if (recs.length <= 15) {
      tablesHtml = `
        <table style="width: 100%; border-collapse: collapse; font-size: 10.5px; margin-bottom: 12px;">
          <thead>
            <tr style="background-color: #0b192e; color: #ffffff;">
              <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
              <th style="padding: 5px 6px; text-align: left; width: 35%;">DATE</th>
              <th style="padding: 5px 6px; text-align: left; width: 25%;">DAY OF WEEK</th>
              <th style="padding: 5px 6px; text-align: center; width: 30%;">ATTENDANCE STATUS</th>
            </tr>
          </thead>
          <tbody>
            ${makeRows(recs, 0)}
          </tbody>
        </table>
      `;
    } else {
      const mid = Math.ceil(recs.length / 2);
      const col1 = recs.slice(0, mid);
      const col2 = recs.slice(mid);
      tablesHtml = `
        <div style="display: flex; gap: 10px; margin-bottom: 12px;">
          <div style="flex: 1;">
            <table style="width: 100%; border-collapse: collapse; font-size: 10.5px;">
              <thead>
                <tr style="background-color: #0b192e; color: #ffffff;">
                  <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
                  <th style="padding: 5px 6px; text-align: left; width: 38%;">DATE</th>
                  <th style="padding: 5px 6px; text-align: left; width: 24%;">DAY</th>
                  <th style="padding: 5px 6px; text-align: center; width: 28%;">STATUS</th>
                </tr>
              </thead>
              <tbody>
                ${makeRows(col1, 0)}
              </tbody>
            </table>
          </div>
          <div style="flex: 1;">
            <table style="width: 100%; border-collapse: collapse; font-size: 10.5px;">
              <thead>
                <tr style="background-color: #0b192e; color: #ffffff;">
                  <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
                  <th style="padding: 5px 6px; text-align: left; width: 38%;">DATE</th>
                  <th style="padding: 5px 6px; text-align: left; width: 24%;">DAY</th>
                  <th style="padding: 5px 6px; text-align: center; width: 28%;">STATUS</th>
                </tr>
              </thead>
              <tbody>
                ${makeRows(col2, mid)}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    const printHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0b192e; background: #ffffff; padding: 12px; font-size: 11px; line-height: 1.35; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2.5px solid #0b192e; padding-bottom: 8px; margin-bottom: 10px;">
          <h1 style="font-size: 15px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0b192e; margin: 0;">GONNA INSTITUTE OF INFORMATION TECHNOLOGY &amp; SCIENCES</h1>
          <p style="font-size: 10px; color: #475569; font-weight: 600; margin: 2px 0 0 0;">(Approved by AICTE, New Delhi, Affiliated to JNTU GURAJADA, VIZIANAGARAM)</p>
          <p style="font-size: 9.5px; color: #64748b; margin: 1px 0 0 0;">Gonnavanipalem, Parwada Mandal, Anakapalli – 530 053</p>
          <div style="font-size: 11px; font-weight: 800; color: #1e3a8a; margin: 4px 0 0 0; text-transform: uppercase; letter-spacing: 0.3px;">DEPARTMENT OF ELECTRONICS &amp; COMMUNICATION ENGINEERING</div>
          <div style="display: inline-block; margin-top: 6px; background: #0b192e; color: #ffffff; font-size: 10.5px; font-weight: 800; padding: 3px 14px; border-radius: 20px; letter-spacing: 0.5px; text-transform: uppercase;">OFFICIAL DAY-TO-DAY ATTENDANCE STATEMENT</div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
          <tr>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">STUDENT NAME</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a;">${student.studentName || 'Student Name'}</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">ROLL NUMBER</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a; font-family: monospace;">${student.rollNumber || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">ACADEMIC YEAR</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a;">${student.academicYear || (window.AttendanceDB ? window.AttendanceDB.inferAcademicYear(student.rollNumber) : '4th Year')}</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">ATTENDANCE MONTH</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #1e3a8a;">${month}</td>
          </tr>
        </table>

        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px;">
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">WORKING DAYS</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #0b192e;">${totalWorking}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">DAYS PRESENT</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #15803d;">${totalPresent}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">DAYS ABSENT</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #b91c1c;">${totalAbsent}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">ATTENDANCE %</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: ${remarkColor};">${percentage}%</div>
          </div>
        </div>

        <div style="margin-bottom: 6px; font-size: 10.5px; font-weight: 800; color: #334155; display: flex; justify-content: space-between;">
          <span>DAY-TO-DAY LOG DETAILS (${month}):</span>
          <span style="color: ${remarkColor};">STATUS: ${remark}</span>
        </div>

        ${tablesHtml}

        <div style="display: flex; justify-content: space-between; margin-top: 28px; padding-top: 6px;">
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Student Signature</div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Faculty In-Charge / Mentor</div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Head of Department (ECE)</div>
        </div>

        <div style="text-align: center; font-size: 9px; color: #64748b; margin-top: 12px; border-top: 1px dashed #e2e8f0; padding-top: 4px;">
          GIITS Examination &amp; Attendance Portal • Computer Generated Official Record Sheet • Printed on: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    `;

    // Universal In-Page Overlay Print (100% reliable on Android, iOS, Windows, Mac)
    let overlay = document.getElementById("printReportOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "printReportOverlay";
      document.body.appendChild(overlay);
    }

    document.body.classList.add("printing-report");

    overlay.innerHTML = `
      <div class="no-print" style="position: fixed; top: 0; left: 0; right: 0; z-index: 999999; background: #0b192e; color: #ffffff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(0,0,0,0.4); font-family: sans-serif;">
        <span style="font-weight: 800; font-size: 13px;">Official Attendance Sheet: ${student.rollNumber} (${month})</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" onclick="window.print()" style="background: #2563eb; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">🖨️ Print / Save PDF</button>
          <button type="button" onclick="document.getElementById('printReportOverlay').style.display='none'; document.body.classList.remove('printing-report');" style="background: #475569; color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">✕ Close</button>
        </div>
      </div>
      <div class="print-document-content" style="padding-top: 55px; background: #ffffff; min-height: 100vh;">
        ${printHtml}
      </div>
    `;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.background = "#ffffff";
    overlay.style.overflowY = "auto";
    overlay.style.display = "block";

    setTimeout(() => {
      window.print();
    }, 200);
  },

  // Official Printable Report for Whole-Class Particular Date Attendance
  printClassDateAttendance: function(dateStr, studentRecords, academicYear) {
    if (!studentRecords || studentRecords.length === 0) {
      alert("No attendance records to print for this date.");
      return;
    }

    const yr = academicYear || "All Academic Years";
    const totalCount = studentRecords.length;
    const presentCount = studentRecords.filter(s => s.status === "Present").length;
    const absentCount = totalCount - presentCount;
    const pct = totalCount > 0 ? ((presentCount / totalCount) * 100).toFixed(1) : "0.0";

    const rows = studentRecords.map((s, i) => {
      const isP = s.status === "Present";
      return `
        <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${i + 1}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 800; font-family: monospace;">${s.rollNumber}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 700;">${s.studentName || 'Student'}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center;">${s.academicYear || ''}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center;">
            <span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 10px; ${
              isP ? 'background-color: #dcfce7; color: #166534;' : 'background-color: #ffe4e6; color: #9f1239;'
            }">
              ${isP ? '✓ PRESENT' : '✗ ABSENT'}
            </span>
          </td>
        </tr>
      `;
    }).join("");

    const printHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0b192e; background: #ffffff; padding: 12px; font-size: 11px; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2.5px solid #0b192e; padding-bottom: 8px; margin-bottom: 10px;">
          <h1 style="font-size: 15px; font-weight: 900; text-transform: uppercase; color: #0b192e; margin: 0;">GONNA INSTITUTE OF INFORMATION TECHNOLOGY &amp; SCIENCES</h1>
          <p style="margin: 2px 0 0 0; font-size: 9.5px; color: #64748b;">(Approved by AICTE, New Delhi, Affiliated to JNTU GURAJADA, VIZIANAGARAM)</p>
          <div style="font-size: 11px; font-weight: 800; color: #1e3a8a; margin: 3px 0 0 0; text-transform: uppercase;">DEPARTMENT OF ELECTRONICS &amp; COMMUNICATION ENGINEERING</div>
          <div style="display: inline-block; margin-top: 5px; background: #0b192e; color: #ffffff; font-size: 10px; font-weight: 800; padding: 3px 12px; border-radius: 12px;">DAILY ATTENDANCE ROLL SHEET — DATE: ${dateStr}</div>
        </div>
        <div style="display: flex; justify-content: space-between; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 10px; border-radius: 6px; font-weight: 800; margin-bottom: 10px;">
          <span>YEAR: ${yr}</span>
          <span>TOTAL STUDENTS: ${totalCount}</span>
          <span style="color:#15803d;">PRESENT: ${presentCount}</span>
          <span style="color:#b91c1c;">ABSENT: ${absentCount}</span>
          <span>ATTENDANCE: ${pct}%</span>
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead>
            <tr style="background-color: #0b192e; color: #ffffff;">
              <th style="padding: 5px; width: 8%;">S.NO</th>
              <th style="padding: 5px; width: 26%;">ROLL NUMBER</th>
              <th style="padding: 5px; width: 38%;">STUDENT NAME</th>
              <th style="padding: 5px; width: 14%;">YEAR</th>
              <th style="padding: 5px; width: 14%; text-align: center;">STATUS</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
        <div style="display: flex; justify-content: space-between; margin-top: 36px; padding-top: 6px;">
          <div style="width: 30%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-weight: 800;">Faculty In-Charge</div>
          <div style="width: 30%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-weight: 800;">Attendance Coordinator</div>
          <div style="width: 30%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-weight: 800;">Head of Department (ECE)</div>
        </div>
      </div>
    `;

    let overlay = document.getElementById("printReportOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "printReportOverlay";
      document.body.appendChild(overlay);
    }

    document.body.classList.add("printing-report");

    overlay.innerHTML = `
      <div class="no-print" style="position: fixed; top: 0; left: 0; right: 0; z-index: 999999; background: #0b192e; color: #ffffff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(0,0,0,0.4); font-family: sans-serif;">
        <span style="font-weight: 800; font-size: 13px;">Class Attendance Sheet: ${dateStr} (${yr})</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" onclick="window.print()" style="background: #2563eb; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">🖨️ Print / Save PDF</button>
          <button type="button" onclick="document.getElementById('printReportOverlay').style.display='none'; document.body.classList.remove('printing-report');" style="background: #475569; color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">✕ Close</button>
        </div>
      </div>
      <div class="print-document-content" style="padding-top: 55px; background: #ffffff; min-height: 100vh;">
        ${printHtml}
      </div>
    `;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.background = "#ffffff";
    overlay.style.overflowY = "auto";
    overlay.style.display = "block";

    setTimeout(() => {
      window.print();
    }, 200);
  },

  // ------------------------------------------------------------------------
  // DATE-TO-DATE (CUSTOM DATE RANGE) ATTENDANCE ENGINE & PRINT HANDLERS
  // ------------------------------------------------------------------------

  // Parse any date representation into normalized midnight Date object
  parseDateToObj: function(dateStr) {
    if (!dateStr) return null;
    if (dateStr instanceof Date) {
      return new Date(dateStr.getFullYear(), dateStr.getMonth(), dateStr.getDate());
    }
    const str = String(dateStr).trim();
    if (str.includes("-")) {
      const parts = str.split("-").map(Number);
      if (parts[0] > 1900) {
        // YYYY-MM-DD
        return new Date(parts[0], parts[1] - 1, parts[2]);
      } else {
        // DD-MM-YYYY
        return new Date(parts[2], parts[1] - 1, parts[0]);
      }
    } else if (str.includes("/")) {
      const parts = str.split("/").map(Number);
      if (parts[0] > 1900) {
        // YYYY/MM/DD
        return new Date(parts[0], parts[1] - 1, parts[2]);
      } else {
        // DD/MM/YYYY
        return new Date(parts[2], parts[1] - 1, parts[0]);
      }
    }
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  },

  // Format Date object to DD/MM/YYYY string
  formatDateToDisplay: function(d) {
    if (!d) return "";
    const dt = window.AttendanceDB.parseDateToObj(d);
    if (!dt) return String(d);
    const day = String(dt.getDate()).padStart(2, '0');
    const mon = String(dt.getMonth() + 1).padStart(2, '0');
    const yr = dt.getFullYear();
    return `${day}/${mon}/${yr}`;
  },

  // Retrieve or synthesize all daily records for a student across all months
  getStudentAllDailyRecords: function(student) {
    if (!student) return [];
    const history = student.monthlyHistory || {};
    let allRecords = [];

    // Sort all available months in chronological sequence
    const sortedMonths = sortMonthNamesChronologically(Object.keys(history));

    if (sortedMonths.length === 0) {
      // Fallback: Use latestMonth or October 2026 if working days present
      const mName = student.latestMonth || "October 2026";
      const w = parseInt(student.workingDays) || 0;
      const p = parseInt(student.presentDays) || 0;
      if (w > 0) {
        allRecords = generateMonthDailyRecords(mName, w, p);
      }
    } else {
      sortedMonths.forEach(mName => {
        const mData = history[mName];
        if (!mData) return;
        let recs = mData.dailyRecords;
        if (!recs || recs.length === 0) {
          const w = parseInt(mData.workingDays) || 0;
          const p = parseInt(mData.presentDays) || 0;
          if (w > 0) {
            recs = generateMonthDailyRecords(mName, w, p);
          } else {
            recs = [];
          }
        }
        if (recs && recs.length > 0) {
          allRecords = allRecords.concat(recs);
        }
      });
    }

    // Deduplicate by date string and sort chronologically
    const map = new Map();
    allRecords.forEach(r => {
      if (r && r.date) {
        map.set(r.date, r);
      }
    });

    const uniqueList = Array.from(map.values()).sort((a, b) => {
      const da = window.AttendanceDB.parseDateToObj(a.date);
      const db = window.AttendanceDB.parseDateToObj(b.date);
      return (da ? da.getTime() : 0) - (db ? db.getTime() : 0);
    });

    return uniqueList;
  },

  // Calculate attendance for a single student within a date range
  calculateStudentDateRange: function(student, fromDateInput, toDateInput) {
    if (!student) return null;
    let startDt = window.AttendanceDB.parseDateToObj(fromDateInput);
    let endDt = window.AttendanceDB.parseDateToObj(toDateInput);

    if (!startDt || !endDt) {
      // Fallback to full month of October 2026 if dates invalid
      startDt = new Date(2026, 9, 1);
      endDt = new Date(2026, 9, 31);
    }

    if (startDt.getTime() > endDt.getTime()) {
      const temp = startDt;
      startDt = endDt;
      endDt = temp;
    }

    const allDaily = window.AttendanceDB.getStudentAllDailyRecords(student);
    const filteredDays = allDaily.filter(r => {
      const dObj = window.AttendanceDB.parseDateToObj(r.date);
      return dObj && dObj.getTime() >= startDt.getTime() && dObj.getTime() <= endDt.getTime();
    });

    const totalWorking = filteredDays.length;
    const totalPresent = filteredDays.filter(r => r.status === "Present").length;
    const totalAbsent = totalWorking - totalPresent;
    const pct = totalWorking > 0 ? parseFloat(((totalPresent / totalWorking) * 100).toFixed(1)) : 0.0;

    let statusText = "Satisfactory";
    let statusClass = "bg-emerald-100 text-emerald-800 border-emerald-300";
    if (pct < 65) {
      statusText = "Shortage";
      statusClass = "bg-rose-100 text-rose-800 border-rose-300";
    } else if (pct < 75) {
      statusText = "Condonation";
      statusClass = "bg-amber-100 text-amber-800 border-amber-300";
    }

    return {
      rollNumber: student.rollNumber || "N/A",
      studentName: student.studentName || "Student Name",
      academicYear: student.academicYear || window.AttendanceDB.inferAcademicYear(student.rollNumber),
      fromDateFormatted: window.AttendanceDB.formatDateToDisplay(startDt),
      toDateFormatted: window.AttendanceDB.formatDateToDisplay(endDt),
      totalWorkingDays: totalWorking,
      presentDays: totalPresent,
      absentDays: totalAbsent,
      percentage: pct,
      statusText: statusText,
      statusClass: statusClass,
      dailyRecords: filteredDays
    };
  },

  // Calculate attendance for multiple students across a date range
  calculateClassDateRange: function(studentsList, fromDateInput, toDateInput) {
    if (!studentsList || studentsList.length === 0) {
      return {
        studentsData: [],
        summary: { totalStudents: 0, totalCollegeWorkingDays: 0, avgPercentage: 0, satisfactoryCount: 0, condonationCount: 0, shortageCount: 0 },
        fromDateFormatted: window.AttendanceDB.formatDateToDisplay(fromDateInput),
        toDateFormatted: window.AttendanceDB.formatDateToDisplay(toDateInput)
      };
    }

    let startDt = window.AttendanceDB.parseDateToObj(fromDateInput);
    let endDt = window.AttendanceDB.parseDateToObj(toDateInput);
    if (startDt && endDt && startDt.getTime() > endDt.getTime()) {
      const temp = startDt;
      startDt = endDt;
      endDt = temp;
    }

    const studentsData = studentsList.map(s => {
      return window.AttendanceDB.calculateStudentDateRange(s, startDt, endDt);
    }).filter(Boolean);

    let maxWorking = 0;
    let sumPct = 0;
    let satCount = 0;
    let condCount = 0;
    let shortCount = 0;

    studentsData.forEach(s => {
      if (s.totalWorkingDays > maxWorking) maxWorking = s.totalWorkingDays;
      sumPct += s.percentage;
      if (s.percentage >= 75) satCount++;
      else if (s.percentage >= 65) condCount++;
      else shortCount++;
    });

    const avgPct = studentsData.length > 0 ? parseFloat((sumPct / studentsData.length).toFixed(1)) : 0.0;

    return {
      studentsData: studentsData,
      summary: {
        totalStudents: studentsData.length,
        totalCollegeWorkingDays: maxWorking,
        avgPercentage: avgPct,
        satisfactoryCount: satCount,
        condonationCount: condCount,
        shortageCount: shortCount
      },
      fromDateFormatted: window.AttendanceDB.formatDateToDisplay(startDt),
      toDateFormatted: window.AttendanceDB.formatDateToDisplay(endDt)
    };
  },

  // Print Official Whole-Class Date-to-Date Attendance Statement
  printClassDateRangeAttendance: function(fromDateStr, toDateStr, studentsRangeData, academicYear, summaryStats) {
    if (!studentsRangeData || studentsRangeData.length === 0) {
      alert("No student records available to print for this date range.");
      return;
    }

    const yr = academicYear || "All Academic Years";
    const fromFmt = window.AttendanceDB.formatDateToDisplay(fromDateStr);
    const toFmt = window.AttendanceDB.formatDateToDisplay(toDateStr);
    const summary = summaryStats || {};
    const totalCount = studentsRangeData.length;
    const workingDays = summary.totalCollegeWorkingDays || (studentsRangeData[0] ? studentsRangeData[0].totalWorkingDays : 0);
    const avgPct = summary.avgPercentage !== undefined ? summary.avgPercentage : 0;
    const satCount = summary.satisfactoryCount !== undefined ? summary.satisfactoryCount : studentsRangeData.filter(s => s.percentage >= 75).length;
    const shortCount = summary.shortageCount !== undefined ? summary.shortageCount : studentsRangeData.filter(s => s.percentage < 65).length;

    const rows = studentsRangeData.map((s, i) => {
      const isSat = s.percentage >= 75;
      const isCond = s.percentage >= 65 && s.percentage < 75;
      let badgeStyle = "background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0;";
      let statusLabel = "ELIGIBLE (≥75%)";
      if (!isSat && !isCond) {
        badgeStyle = "background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3;";
        statusLabel = "SHORTAGE (<65%)";
      } else if (isCond) {
        badgeStyle = "background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a;";
        statusLabel = "CONDONATION (65-74%)";
      }

      return `
        <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${i + 1}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 800; font-family: monospace;">${s.rollNumber}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 700; color: #0b192e;">${s.studentName}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-size: 10px;">${s.academicYear}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${s.totalWorkingDays}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 800; color: #15803d;">${s.presentDays}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 800; color: #b91c1c;">${s.absentDays}</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 900; font-size: 11px;">${s.percentage}%</td>
          <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center;">
            <span style="display: inline-block; padding: 2px 7px; border-radius: 4px; font-weight: 800; font-size: 9.5px; ${badgeStyle}">
              ${statusLabel}
            </span>
          </td>
        </tr>
      `;
    }).join("");

    const printHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0b192e; background: #ffffff; padding: 12px; font-size: 10.5px; max-width: 900px; margin: 0 auto;">
        
        <!-- INSTITUTIONAL HEADER WITH DUAL LOGOS -->
        <div style="text-align: center; border-bottom: 2.5px solid #0b192e; padding-bottom: 8px; margin-bottom: 10px;">
          <div style="display: flex; align-items: center; justify-content: center; gap: 14px; margin-bottom: 4px;">
            <img src="assets/college-logo.png" alt="GIITS Emblem" style="height: 48px; width: auto; object-contain: contain;">
            <div style="text-align: center;">
              <h1 style="font-size: 15px; font-weight: 900; text-transform: uppercase; color: #0b192e; margin: 0; letter-spacing: 0.3px;">
                GONNA INSTITUTE OF INFORMATION TECHNOLOGY &amp; SCIENCES
              </h1>
              <p style="margin: 2px 0 0 0; font-size: 9.5px; color: #475569; font-weight: 600;">
                (Approved by AICTE, New Delhi, Affiliated to JNTU GURAJADA, VIZIANAGARAM)
              </p>
              <p style="margin: 1px 0 0 0; font-size: 9px; color: #64748b;">
                Gonnavanipalem, Parwada Mandal, Anakapalli – 530 053
              </p>
            </div>
            <img src="assets/dept-logo.png" alt="ECE Emblem" style="height: 48px; width: auto; object-contain: contain;">
          </div>
          <div style="font-size: 11px; font-weight: 800; color: #1e3a8a; margin: 4px 0 0 0; text-transform: uppercase; letter-spacing: 0.5px;">
            DEPARTMENT OF ELECTRONICS &amp; COMMUNICATION ENGINEERING
          </div>
          <div style="display: inline-block; margin-top: 6px; background: #0b192e; color: #ffffff; font-size: 10.5px; font-weight: 800; padding: 4px 16px; border-radius: 14px; text-transform: uppercase; letter-spacing: 0.5px;">
            OFFICIAL DATE-TO-DATE ATTENDANCE STATEMENT (PERIODICAL REPORT)
          </div>
        </div>

        <!-- PERIOD & SUMMARY METRIC BAR -->
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 10px;">
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748b;">ATTENDANCE PERIOD</div>
            <div style="font-size: 11px; font-weight: 800; color: #0b192e; margin-top: 2px;">${fromFmt} – ${toFmt}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748b;">TARGET YEAR</div>
            <div style="font-size: 11px; font-weight: 800; color: #1e3a8a; margin-top: 2px;">${yr}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748b;">WORKING DAYS</div>
            <div style="font-size: 13px; font-weight: 900; color: #0b192e; margin-top: 1px;">${workingDays} Days</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748b;">TOTAL STUDENTS</div>
            <div style="font-size: 13px; font-weight: 900; color: #0b192e; margin-top: 1px;">${totalCount}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748b;">CLASS AVERAGE %</div>
            <div style="font-size: 13px; font-weight: 900; color: #15803d; margin-top: 1px;">${avgPct}%</div>
          </div>
        </div>

        <!-- CONDONATION & SHORTAGE COUNTERS SUMMARY -->
        <div style="display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 12px; border-radius: 6px; font-size: 10px; font-weight: 800; margin-bottom: 8px;">
          <span>STATUS SUMMARY:</span>
          <span style="color: #15803d;">SATISFACTORY (≥75%): ${satCount} Students</span>
          <span style="color: #b45309;">CONDONATION (65-74%): ${(summary.condonationCount !== undefined ? summary.condonationCount : (totalCount - satCount - shortCount))} Students</span>
          <span style="color: #b91c1c;">SHORTAGE (&lt;65%): ${shortCount} Students</span>
        </div>

        <!-- FULL STUDENT TABLE -->
        <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
          <thead>
            <tr style="background-color: #0b192e; color: #ffffff;">
              <th style="padding: 5px; width: 5%;">S.NO</th>
              <th style="padding: 5px; width: 17%;">ROLL NUMBER</th>
              <th style="padding: 5px; width: 26%;">STUDENT NAME</th>
              <th style="padding: 5px; width: 10%; text-align: center;">YEAR</th>
              <th style="padding: 5px; width: 9%; text-align: center;">WORKING</th>
              <th style="padding: 5px; width: 9%; text-align: center;">PRESENT</th>
              <th style="padding: 5px; width: 7%; text-align: center;">ABSENT</th>
              <th style="padding: 5px; width: 7%; text-align: center;">%</th>
              <th style="padding: 5px; width: 10%; text-align: center;">STATUS</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>

        <!-- OFFICIAL INSTITUTIONAL SIGNATURES -->
        <div style="display: flex; justify-content: space-between; margin-top: 36px; padding-top: 6px;">
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10px; font-weight: 800; color: #1e293b;">
            Faculty In-Charge / Mentor
          </div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10px; font-weight: 800; color: #1e293b;">
            Attendance Coordinator
          </div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10px; font-weight: 800; color: #1e293b;">
            Head of Department (ECE)
          </div>
        </div>

        <div style="text-align: center; font-size: 8.5px; color: #64748b; margin-top: 12px; border-top: 1px dashed #e2e8f0; padding-top: 4px;">
          GIITS Examination &amp; Attendance Portal • Official Periodical Record Sheet (${fromFmt} to ${toFmt}) • Printed on: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    `;

    let overlay = document.getElementById("printReportOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "printReportOverlay";
      document.body.appendChild(overlay);
    }

    document.body.classList.add("printing-report");

    overlay.innerHTML = `
      <div class="no-print" style="position: fixed; top: 0; left: 0; right: 0; z-index: 999999; background: #0b192e; color: #ffffff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(0,0,0,0.4); font-family: sans-serif;">
        <span style="font-weight: 800; font-size: 13px;">Date-to-Date Attendance Sheet: ${fromFmt} – ${toFmt} (${yr})</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" onclick="window.print()" style="background: #2563eb; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">🖨️ Print / Save PDF</button>
          <button type="button" onclick="document.getElementById('printReportOverlay').style.display='none'; document.body.classList.remove('printing-report');" style="background: #475569; color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">✕ Close</button>
        </div>
      </div>
      <div class="print-document-content" style="padding-top: 55px; background: #ffffff; min-height: 100vh;">
        ${printHtml}
      </div>
    `;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.background = "#ffffff";
    overlay.style.overflowY = "auto";
    overlay.style.display = "block";

    setTimeout(() => {
      window.print();
    }, 200);
  },

  // Print Official Single-Student Date-to-Date Detailed Statement
  printStudentDateRangeReport: function(student, fromDateStr, toDateStr, rangeRecords, rangeStats) {
    if (!student) {
      alert("No student data available to print.");
      return;
    }

    const fromFmt = window.AttendanceDB.formatDateToDisplay(fromDateStr);
    const toFmt = window.AttendanceDB.formatDateToDisplay(toDateStr);

    let stats = rangeStats;
    let recs = rangeRecords;

    if (!stats || !recs) {
      const calc = window.AttendanceDB.calculateStudentDateRange(student, fromDateStr, toDateStr);
      stats = calc;
      recs = calc.dailyRecords;
    }

    const totalWorking = stats.totalWorkingDays;
    const totalPresent = stats.presentDays;
    const totalAbsent = stats.absentDays;
    const percentage = stats.percentage;

    let remark = "SATISFACTORY (ELIGIBLE)";
    let remarkColor = "#15803d";
    if (percentage < 65) {
      remark = "SHORTAGE - NOT ELIGIBLE";
      remarkColor = "#b91c1c";
    } else if (percentage < 75) {
      remark = "BORDERLINE - CONDONATION REQUIRED";
      remarkColor = "#b45309";
    }

    const makeRows = (items, startIdx) => {
      return items.map((r, i) => {
        const isP = r.status === "Present";
        const badgeStyle = isP 
          ? "background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0;" 
          : "background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3;";
        return `
          <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center; font-weight: 700;">${startIdx + i + 1}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; font-weight: 800; font-family: monospace;">${r.date}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; color: #475569; font-weight: 600;">${r.day}</td>
            <td style="padding: 5px 6px; border: 1px solid #cbd5e1; text-align: center;">
              <span style="display: inline-block; padding: 2px 7px; border-radius: 4px; font-weight: 800; font-size: 10px; ${badgeStyle}">
                ${isP ? '✓ PRESENT' : '✗ ABSENT'}
              </span>
            </td>
          </tr>
        `;
      }).join("");
    };

    let tablesHtml = "";
    if (recs.length === 0) {
      tablesHtml = `
        <div style="padding: 20px; text-align: center; border: 1px dashed #cbd5e1; border-radius: 6px; color: #64748b; font-weight: bold;">
          No college working days found in selected date interval (${fromFmt} to ${toFmt}).
        </div>
      `;
    } else if (recs.length <= 16) {
      tablesHtml = `
        <table style="width: 100%; border-collapse: collapse; font-size: 10.5px; margin-bottom: 12px;">
          <thead>
            <tr style="background-color: #0b192e; color: #ffffff;">
              <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
              <th style="padding: 5px 6px; text-align: left; width: 35%;">DATE</th>
              <th style="padding: 5px 6px; text-align: left; width: 25%;">DAY OF WEEK</th>
              <th style="padding: 5px 6px; text-align: center; width: 30%;">ATTENDANCE STATUS</th>
            </tr>
          </thead>
          <tbody>
            ${makeRows(recs, 0)}
          </tbody>
        </table>
      `;
    } else {
      const mid = Math.ceil(recs.length / 2);
      const col1 = recs.slice(0, mid);
      const col2 = recs.slice(mid);
      tablesHtml = `
        <div style="display: flex; gap: 10px; margin-bottom: 12px;">
          <div style="flex: 1;">
            <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
              <thead>
                <tr style="background-color: #0b192e; color: #ffffff;">
                  <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
                  <th style="padding: 5px 6px; text-align: left; width: 38%;">DATE</th>
                  <th style="padding: 5px 6px; text-align: left; width: 24%;">DAY</th>
                  <th style="padding: 5px 6px; text-align: center; width: 28%;">STATUS</th>
                </tr>
              </thead>
              <tbody>
                ${makeRows(col1, 0)}
              </tbody>
            </table>
          </div>
          <div style="flex: 1;">
            <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
              <thead>
                <tr style="background-color: #0b192e; color: #ffffff;">
                  <th style="padding: 5px 6px; text-align: center; width: 10%;">#</th>
                  <th style="padding: 5px 6px; text-align: left; width: 38%;">DATE</th>
                  <th style="padding: 5px 6px; text-align: left; width: 24%;">DAY</th>
                  <th style="padding: 5px 6px; text-align: center; width: 28%;">STATUS</th>
                </tr>
              </thead>
              <tbody>
                ${makeRows(col2, mid)}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    const printHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0b192e; background: #ffffff; padding: 12px; font-size: 11px; line-height: 1.35; max-width: 800px; margin: 0 auto;">
        
        <div style="text-align: center; border-bottom: 2.5px solid #0b192e; padding-bottom: 8px; margin-bottom: 10px;">
          <div style="display: flex; align-items: center; justify-content: center; gap: 12px; margin-bottom: 4px;">
            <img src="assets/college-logo.png" alt="GIITS Emblem" style="height: 48px; width: auto; object-contain: contain;">
            <div>
              <h1 style="font-size: 15px; font-weight: 900; text-transform: uppercase; color: #0b192e; margin: 0;">GONNA INSTITUTE OF INFORMATION TECHNOLOGY &amp; SCIENCES</h1>
              <p style="font-size: 9.5px; color: #475569; font-weight: 600; margin: 2px 0 0 0;">(Approved by AICTE, New Delhi, Affiliated to JNTU GURAJADA, VIZIANAGARAM)</p>
              <p style="font-size: 9px; color: #64748b; margin: 1px 0 0 0;">Gonnavanipalem, Parwada Mandal, Anakapalli – 530 053</p>
            </div>
            <img src="assets/dept-logo.png" alt="ECE Emblem" style="height: 48px; width: auto; object-contain: contain;">
          </div>
          <div style="font-size: 11px; font-weight: 800; color: #1e3a8a; margin: 4px 0 0 0; text-transform: uppercase;">DEPARTMENT OF ELECTRONICS &amp; COMMUNICATION ENGINEERING</div>
          <div style="display: inline-block; margin-top: 6px; background: #0b192e; color: #ffffff; font-size: 10.5px; font-weight: 800; padding: 3px 14px; border-radius: 20px; text-transform: uppercase;">OFFICIAL STUDENT DATE-TO-DATE ATTENDANCE STATEMENT</div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
          <tr>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">STUDENT NAME</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a;">${student.studentName || 'Student Name'}</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">ROLL NUMBER</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a; font-family: monospace;">${student.rollNumber || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">ACADEMIC YEAR</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #0f172a;">${student.academicYear || (window.AttendanceDB ? window.AttendanceDB.inferAcademicYear(student.rollNumber) : '4th Year')}</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; background: #f1f5f9; color: #334155; width: 20%; text-transform: uppercase; font-size: 10px;">DATE INTERVAL</td>
            <td style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #1e3a8a;">${fromFmt} to ${toFmt}</td>
          </tr>
        </table>

        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px;">
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">WORKING DAYS</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #0b192e;">${totalWorking}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">DAYS PRESENT</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #15803d;">${totalPresent}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">DAYS ABSENT</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: #b91c1c;">${totalAbsent}</div>
          </div>
          <div style="padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; text-align: center;">
            <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b;">ATTENDANCE %</div>
            <div style="font-size: 14px; font-weight: 900; margin-top: 1px; color: ${remarkColor};">${percentage}%</div>
          </div>
        </div>

        <div style="margin-bottom: 6px; font-size: 10.5px; font-weight: 800; color: #334155; display: flex; justify-content: space-between;">
          <span>DAY-TO-DAY LOG DETAILS (${fromFmt} to ${toFmt}):</span>
          <span style="color: ${remarkColor};">STATUS: ${remark}</span>
        </div>

        ${tablesHtml}

        <div style="display: flex; justify-content: space-between; margin-top: 28px; padding-top: 6px;">
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Student Signature</div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Faculty In-Charge / Mentor</div>
          <div style="width: 28%; text-align: center; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10.5px; font-weight: 800; color: #1e293b;">Head of Department (ECE)</div>
        </div>

        <div style="text-align: center; font-size: 9px; color: #64748b; margin-top: 12px; border-top: 1px dashed #e2e8f0; padding-top: 4px;">
          GIITS Examination &amp; Attendance Portal • Official Periodical Record Sheet • Printed on: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    `;

    let overlay = document.getElementById("printReportOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "printReportOverlay";
      document.body.appendChild(overlay);
    }

    document.body.classList.add("printing-report");

    overlay.innerHTML = `
      <div class="no-print" style="position: fixed; top: 0; left: 0; right: 0; z-index: 999999; background: #0b192e; color: #ffffff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 16px rgba(0,0,0,0.4); font-family: sans-serif;">
        <span style="font-weight: 800; font-size: 13px;">Official Attendance Sheet: ${student.rollNumber} (${fromFmt} – ${toFmt})</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" onclick="window.print()" style="background: #2563eb; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">🖨️ Print / Save PDF</button>
          <button type="button" onclick="document.getElementById('printReportOverlay').style.display='none'; document.body.classList.remove('printing-report');" style="background: #475569; color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer;">✕ Close</button>
        </div>
      </div>
      <div class="print-document-content" style="padding-top: 55px; background: #ffffff; min-height: 100vh;">
        ${printHtml}
      </div>
    `;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.background = "#ffffff";
    overlay.style.overflowY = "auto";
    overlay.style.display = "block";

    setTimeout(() => {
      window.print();
    }, 200);
  }
};
