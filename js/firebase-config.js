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
async function waitForDb(maxWaitMs = 4000) {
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

// Sanitize student record to retain only October 2026 - April 2027 months and recalculate totals
function sanitizeSemesterRecord(data) {
  if (!data) return data;
  if (!data.academicYear && data.rollNumber) {
    data.academicYear = window.AttendanceDB ? window.AttendanceDB.inferAcademicYear(data.rollNumber) : "2nd Year";
  }

  if (data.monthlyHistory && typeof data.monthlyHistory === "object") {
    let hasObsolete = false;
    const cleanedHistory = {};
    let totalW = 0;
    let totalP = 0;

    for (const k of Object.keys(data.monthlyHistory)) {
      if (!SEMESTER_VALID_MONTHS.includes(k)) {
        hasObsolete = true;
      }
    }

    SEMESTER_VALID_MONTHS.forEach(m => {
      if (data.monthlyHistory[m]) {
        cleanedHistory[m] = data.monthlyHistory[m];
        totalW += (parseInt(data.monthlyHistory[m].workingDays) || 0);
        totalP += (parseInt(data.monthlyHistory[m].presentDays) || 0);
      }
    });

    if (hasObsolete) {
      data.monthlyHistory = cleanedHistory;
      if (Object.keys(cleanedHistory).length > 0) {
        data.workingDays = totalW;
        data.presentDays = totalP;
        data.attendancePercentage = totalW > 0 ? Math.round((totalP / totalW) * 100) : 0;
      }
    }
  }

  if (!data.latestMonth || !SEMESTER_VALID_MONTHS.includes(data.latestMonth)) {
    if (data.monthlyHistory) {
      const activeKeys = SEMESTER_VALID_MONTHS.filter(m => data.monthlyHistory[m]);
      data.latestMonth = activeKeys[activeKeys.length - 1] || "October 2026";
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

  // Fetch all student records for Admin Portal (excluding internal config docs)
  getAllStudents: async function() {
    const db = await waitForDb(3500);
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

        if (Object.keys(result).length > 0) {
          localStorage.setItem("giits_all_records", JSON.stringify(result));
          return result;
        }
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
        return parsed;
      } catch (e) {}
    }

    return {};
  },

  // Purge Pre-October 2026 months across all students in Firestore & LocalStorage
  purgeOldSemesterMonths: async function() {
    const db = await waitForDb(3500);
    const all = await window.AttendanceDB.getAllStudents();
    let updatedCount = 0;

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
          student.workingDays = totalW;
          student.presentDays = totalP;
          student.attendancePercentage = totalW > 0 ? Math.round((totalP / totalW) * 100) : 0;
          const availableMonths = SEMESTER_VALID_MONTHS.filter(m => cleanedHistory[m]);
          student.latestMonth = availableMonths[availableMonths.length - 1] || "October 2026";
          updatedCount++;

          // Update local storage
          localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(student));

          // Update Firestore
          if (db) {
            try {
              await db.collection(STUDENTS_COLLECTION).doc(roll).set(student, { merge: true });
            } catch (err) {
              console.warn("Purge firestore error for " + roll, err);
            }
          }
        }
      }
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return updatedCount;
  },

  // Save or update student record in Firestore & Local Storage
  saveStudent: async function(studentData) {
    const roll = studentData.rollNumber.trim().toUpperCase();
    const existing = (await window.AttendanceDB.getAllStudents())[roll] || {};

    const payload = {
      studentName: studentData.studentName,
      rollNumber: roll,
      academicYear: studentData.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll),
      workingDays: parseInt(studentData.workingDays) || 0,
      presentDays: parseInt(studentData.presentDays) || 0,
      attendancePercentage: Math.round(((parseInt(studentData.presentDays) || 0) / (parseInt(studentData.workingDays) || 1)) * 100),
      lastUpdated: studentData.lastUpdated || new Date().toLocaleDateString('en-GB'),
      latestMonth: studentData.latestMonth || existing.latestMonth || "October 2026",
      monthlyHistory: studentData.monthlyHistory || existing.monthlyHistory || {}
    };

    // Save to Local Storage immediately
    localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(payload));
    
    // Save to all records cache
    const all = await window.AttendanceDB.getAllStudents();
    all[roll] = payload;
    localStorage.setItem("giits_all_records", JSON.stringify(all));

    const db = await waitForDb(3500);
    if (db) {
      try {
        await db.collection(STUDENTS_COLLECTION).doc(roll).set(payload, { merge: true });
      } catch (err) {
        console.error("Firestore save notice:", err);
      }
    }

    return payload;
  },

  // Save or Register Multiple Students in Bulk
  saveBulkStudents: async function(studentsArray) {
    const db = await waitForDb(3500);
    const all = await window.AttendanceDB.getAllStudents();

    for (const s of studentsArray) {
      if (!s.rollNumber) continue;
      const roll = s.rollNumber.trim().toUpperCase();
      const existing = all[roll] || {};

      const academicYear = s.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll);
      const studentName = s.studentName || existing.studentName || "Student";
      const workingDays = s.workingDays !== undefined ? parseInt(s.workingDays) : (existing.workingDays !== undefined ? existing.workingDays : 0);
      const presentDays = s.presentDays !== undefined ? parseInt(s.presentDays) : (existing.presentDays !== undefined ? existing.presentDays : 0);

      const payload = {
        studentName: studentName,
        rollNumber: roll,
        academicYear: academicYear,
        workingDays: workingDays,
        presentDays: presentDays,
        attendancePercentage: Math.round(((presentDays || 0) / (workingDays || 1)) * 100),
        lastUpdated: s.lastUpdated || existing.lastUpdated || new Date().toLocaleDateString('en-GB'),
        latestMonth: existing.latestMonth || "October 2026",
        monthlyHistory: existing.monthlyHistory || {}
      };

      all[roll] = payload;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(payload));

      if (db) {
        try {
          await db.collection(STUDENTS_COLLECTION).doc(roll).set(payload, { merge: true });
        } catch (e) {
          console.warn("Firestore bulk student save notice:", e);
        }
      }
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Save Bulk Monthly Attendance Batch with Academic Year & Daily Log Generator
  saveMonthlyBatch: async function(monthName, recordsArray, targetYear) {
    const db = await waitForDb(3500);
    const all = await window.AttendanceDB.getAllStudents();

    for (const r of recordsArray) {
      const roll = r.rollNumber.trim().toUpperCase();
      const existing = all[roll] || {
        rollNumber: roll,
        studentName: r.studentName || "Student",
        monthlyHistory: {}
      };

      const history = existing.monthlyHistory || {};
      const wDays = parseInt(r.workingDays) || 0;
      const pDays = parseInt(r.presentDays) || 0;

      // Generate or preserve day-to-day attendance records
      const dailyRecs = (history[monthName] && history[monthName].dailyRecords && history[monthName].dailyRecords.length > 0)
        ? history[monthName].dailyRecords
        : generateMonthDailyRecords(monthName, wDays, pDays);

      history[monthName] = {
        workingDays: wDays,
        presentDays: pDays,
        updatedAt: new Date().toLocaleDateString('en-GB'),
        dailyRecords: dailyRecs
      };

      // Calculate total cumulative working days & present days across all months
      let totalWorking = 0;
      let totalPresent = 0;
      Object.values(history).forEach(m => {
        totalWorking += parseInt(m.workingDays) || 0;
        totalPresent += parseInt(m.presentDays) || 0;
      });

      if (Object.keys(history).length === 0) {
        totalWorking = wDays;
        totalPresent = pDays;
      }

      const assignedYear = (targetYear && targetYear !== "Auto")
        ? targetYear
        : (r.academicYear || existing.academicYear || window.AttendanceDB.inferAcademicYear(roll));

      const updatedDoc = {
        rollNumber: roll,
        studentName: r.studentName || existing.studentName || "Student",
        academicYear: assignedYear,
        workingDays: totalWorking,
        presentDays: totalPresent,
        attendancePercentage: Math.round((totalPresent / (totalWorking || 1)) * 100),
        lastUpdated: new Date().toLocaleDateString('en-GB'),
        latestMonth: monthName,
        monthlyHistory: history
      };

      all[roll] = updatedDoc;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(updatedDoc));

      if (db) {
        try {
          await db.collection(STUDENTS_COLLECTION).doc(roll).set(updatedDoc, { merge: true });
        } catch (e) {
          console.warn("Firestore batch upload notice:", e);
        }
      }
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Save specific Day-to-Day attendance for a student
  saveStudentDailyAttendance: async function(rollNumber, monthName, dailyRecords) {
    const roll = rollNumber.trim().toUpperCase();
    const all = await window.AttendanceDB.getAllStudents();
    const student = all[roll];
    if (!student) return null;

    if (!student.monthlyHistory) student.monthlyHistory = {};
    const presentCount = dailyRecords.filter(d => d.status === "Present").length;
    const workingCount = dailyRecords.length;

    student.monthlyHistory[monthName] = {
      workingDays: workingCount,
      presentDays: presentCount,
      updatedAt: new Date().toLocaleDateString('en-GB'),
      dailyRecords: dailyRecords
    };

    let totalWorking = 0;
    let totalPresent = 0;
    Object.values(student.monthlyHistory).forEach(m => {
      totalWorking += parseInt(m.workingDays) || 0;
      totalPresent += parseInt(m.presentDays) || 0;
    });

    student.workingDays = totalWorking;
    student.presentDays = totalPresent;
    student.attendancePercentage = Math.round((totalPresent / (totalWorking || 1)) * 100);
    student.lastUpdated = new Date().toLocaleDateString('en-GB');

    return await window.AttendanceDB.saveStudent(student);
  },

  // Record Attendance for a Particular Date across multiple students
  recordParticularDateAttendance: async function(dateInput, studentStatusList) {
    const dateInfo = parseDateInfo(dateInput);
    if (!dateInfo) throw new Error("Invalid date provided.");

    const db = await waitForDb(3500);
    const all = await window.AttendanceDB.getAllStudents();

    for (const item of studentStatusList) {
      const roll = item.rollNumber.trim().toUpperCase();
      const existing = all[roll] || {
        rollNumber: roll,
        studentName: item.studentName || "Student",
        academicYear: item.academicYear || window.AttendanceDB.inferAcademicYear(roll),
        monthlyHistory: {}
      };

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

      let dailyRecs = existing.monthlyHistory[monthName].dailyRecords || [];
      const status = (item.status && (item.status.toLowerCase().startsWith("p") || item.status.toLowerCase() === "present")) ? "Present" : "Absent";

      const existingDayIdx = dailyRecs.findIndex(d => d.date === dateInfo.dateFormatted);
      if (existingDayIdx >= 0) {
        dailyRecs[existingDayIdx].status = status;
        dailyRecs[existingDayIdx].day = dateInfo.dayOfWeek;
      } else {
        dailyRecs.push({
          date: dateInfo.dateFormatted,
          day: dateInfo.dayOfWeek,
          status: status
        });
      }

      // Sort daily records chronologically
      dailyRecs.sort((a, b) => {
        const da = a.date.split("/").map(Number);
        const db = b.date.split("/").map(Number);
        return new Date(da[2], da[1] - 1, da[0]) - new Date(db[2], db[1] - 1, db[0]);
      });

      const pCount = dailyRecs.filter(d => d.status === "Present").length;
      existing.monthlyHistory[monthName].dailyRecords = dailyRecs;
      existing.monthlyHistory[monthName].workingDays = dailyRecs.length;
      existing.monthlyHistory[monthName].presentDays = pCount;
      existing.monthlyHistory[monthName].updatedAt = new Date().toLocaleDateString('en-GB');

      // Recalculate totals
      let totalWorking = 0;
      let totalPresent = 0;
      Object.values(existing.monthlyHistory).forEach(m => {
        totalWorking += parseInt(m.workingDays) || 0;
        totalPresent += parseInt(m.presentDays) || 0;
      });

      existing.workingDays = totalWorking;
      existing.presentDays = totalPresent;
      existing.attendancePercentage = Math.round((totalPresent / (totalWorking || 1)) * 100);
      existing.lastUpdated = new Date().toLocaleDateString('en-GB');
      existing.latestMonth = monthName;

      all[roll] = existing;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(existing));

      if (db) {
        try {
          await db.collection(STUDENTS_COLLECTION).doc(roll).set(existing, { merge: true });
        } catch (e) {
          console.warn("Firestore save date notice:", e);
        }
      }
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Record Bulk Multi-Date Day-to-Day Attendance
  recordBulkDailyAttendance: async function(dailyRecordsList) {
    const db = await waitForDb(3500);
    const all = await window.AttendanceDB.getAllStudents();

    // Group items by student roll
    const byRoll = {};
    for (const item of dailyRecordsList) {
      const roll = item.rollNumber.trim().toUpperCase();
      if (!byRoll[roll]) byRoll[roll] = [];
      byRoll[roll].push(item);
    }

    for (const [roll, items] of Object.entries(byRoll)) {
      const existing = all[roll] || {
        rollNumber: roll,
        studentName: items[0].studentName || "Student",
        academicYear: items[0].academicYear || window.AttendanceDB.inferAcademicYear(roll),
        monthlyHistory: {}
      };

      if (!existing.monthlyHistory) existing.monthlyHistory = {};

      for (const it of items) {
        const dateInfo = parseDateInfo(it.date);
        if (!dateInfo) continue;
        const monthName = dateInfo.monthName;

        if (!existing.monthlyHistory[monthName]) {
          existing.monthlyHistory[monthName] = {
            workingDays: 0,
            presentDays: 0,
            updatedAt: new Date().toLocaleDateString('en-GB'),
            dailyRecords: []
          };
        }

        let dailyRecs = existing.monthlyHistory[monthName].dailyRecords || [];
        const status = (it.status && (it.status.toLowerCase().startsWith("p") || it.status.toLowerCase() === "present")) ? "Present" : "Absent";

        const existingDayIdx = dailyRecs.findIndex(d => d.date === dateInfo.dateFormatted);
        if (existingDayIdx >= 0) {
          dailyRecs[existingDayIdx].status = status;
          dailyRecs[existingDayIdx].day = dateInfo.dayOfWeek;
        } else {
          dailyRecs.push({
            date: dateInfo.dateFormatted,
            day: dateInfo.dayOfWeek,
            status: status
          });
        }

        dailyRecs.sort((a, b) => {
          const da = a.date.split("/").map(Number);
          const db = b.date.split("/").map(Number);
          return new Date(da[2], da[1] - 1, da[0]) - new Date(db[2], db[1] - 1, db[0]);
        });

        existing.monthlyHistory[monthName].dailyRecords = dailyRecs;
        existing.monthlyHistory[monthName].workingDays = dailyRecs.length;
        existing.monthlyHistory[monthName].presentDays = dailyRecs.filter(d => d.status === "Present").length;
        existing.monthlyHistory[monthName].updatedAt = new Date().toLocaleDateString('en-GB');
        existing.latestMonth = monthName;
      }

      // Recalculate totals
      let totalWorking = 0;
      let totalPresent = 0;
      Object.values(existing.monthlyHistory).forEach(m => {
        totalWorking += parseInt(m.workingDays) || 0;
        totalPresent += parseInt(m.presentDays) || 0;
      });

      existing.workingDays = totalWorking;
      existing.presentDays = totalPresent;
      existing.attendancePercentage = Math.round((totalPresent / (totalWorking || 1)) * 100);
      existing.lastUpdated = new Date().toLocaleDateString('en-GB');

      all[roll] = existing;
      localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(existing));

      if (db) {
        try {
          await db.collection(STUDENTS_COLLECTION).doc(roll).set(existing, { merge: true });
        } catch (e) {
          console.warn("Firestore bulk daily save notice:", e);
        }
      }
    }

    localStorage.setItem("giits_all_records", JSON.stringify(all));
    return all;
  },

  // Delete student record from Firestore & Local Storage
  deleteStudent: async function(rollNumber) {
    const roll = rollNumber.trim().toUpperCase();
    localStorage.removeItem(`giits_roll_${roll}`);

    const all = await window.AttendanceDB.getAllStudents();
    if (all[roll]) {
      delete all[roll];
      localStorage.setItem("giits_all_records", JSON.stringify(all));
    }

    const db = await waitForDb(3500);
    if (db) {
      try {
        await db.collection(STUDENTS_COLLECTION).doc(roll).delete();
      } catch (err) {
        console.error("Firestore delete notice:", err);
      }
    }
  },

  // Real-time Firestore Listener with async db wait
  subscribeUpdates: async function(rollNumber, callback) {
    if (!rollNumber) return;
    const roll = rollNumber.trim().toUpperCase();
    const db = await waitForDb(3500);

    if (db) {
      try {
        return db.collection(STUDENTS_COLLECTION).doc(roll).onSnapshot(doc => {
          if (doc.exists) {
            const data = doc.data();
            localStorage.setItem(`giits_roll_${roll}`, JSON.stringify(data));
            callback(data);
          } else {
            callback(null);
          }
        }, err => {
          console.warn("Firestore snapshot error:", err);
        });
      } catch (e) {
        console.warn("Realtime listener notice:", e);
      }
    }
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
  }
};
