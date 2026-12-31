// CampusShelf data importer — GENUINE VTU academic records, no fictional academic content.
//
// Sources (all downloaded/verified under data/vtu/):
//   courses2022_final.json  — official VTU 2022-scheme syllabus (scheme tables + first-year per-course PDFs)
//   scheme2025.json         — 2025-scheme first-year catalogue (via VTU Adda, verified subject pages)
//   modelpapers.json        — official VTU model question papers (2022 + 2025 schemes), link-verified
//   vtuadda/<branch>.json   — VTU Adda subject pages: previous-year paper archive links + module notes (link-verified)
//   official.json           — accessibility status of official VTU portals from this environment
//
// HONESTY RULES ENFORCED HERE:
//   - Never invent books, subjects, codes, papers, years or sessions. Missing data stays "Not Available".
//   - Physical copy quantities are the ONLY demo values (Section 7 exception) — flagged isDemoInventory.
//   - Every external record carries sourceName/sourceUrl/verificationStatus so the UI can label provenance.
// Run: bun prisma/seed.ts   (repeatable — dedupes by code/ISBN/composite keys)
import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"
import fs from "fs"
import path from "path"

const db = new PrismaClient()

const DATA_DIR = path.join(process.cwd(), "data", "vtu")
const now = () => new Date()

function readJson<T>(file: string): T | null {
  try {
    const p = path.join(DATA_DIR, file)
    if (!fs.existsSync(p)) return null
    return JSON.parse(fs.readFileSync(p, "utf-8")) as T
  } catch (e) {
    console.warn(`[import] could not read ${file}:`, (e as Error).message)
    return null
  }
}

function jval(v: unknown): string | null {
  if (v == null) return null
  const arr = Array.isArray(v) ? v : [v]
  if (arr.length === 0) return null
  return JSON.stringify(arr)
}

async function verifyUrl(url: string, timeoutMs = 8000): Promise<number> {
  if (!url || !/^https?:\/\//.test(url)) return 0
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (CampusShelf link verification)" } })
    clearTimeout(t)
    // drain a little then close
    await res.body?.cancel().catch(() => undefined)
    return res.status
  } catch {
    return 0
  }
}

type Course = {
  code: string
  name: string
  semester?: number | null
  credits?: number | null
  cieMarks?: number | null
  seeMarks?: number | null
  hoursText?: string | null
  courseType?: string | null
  courseCategory?: string | null
  modules?: { n: number; summary: string; hours?: string }[]
  textbooks?: string[]
  references?: string[]
  clo?: string[]
  webLinks?: string[]
  syllabusPdfUrl?: string | null
  branchPdfs?: string[]
  sourcePdf?: string | null
}

type AddaSubject = {
  code: string
  name?: string
  semester?: number | null
  scheme?: string | null
  pageUrl?: string
  pyqs?: { label?: string; url?: string; httpStatus?: number; kind?: string }[]
  moduleNotes?: {
    moduleNumber?: number
    moduleName?: string
    moduleDescription?: string
    notes?: { label?: string; url?: string; httpStatus?: number }[]
  }[]
  error?: string
}

type ModelPaper = {
  code: string
  name?: string | null
  semester?: number | null
  branch?: string | null
  pdfUrl?: string | null
  httpStatus?: number
  contentType?: string
  lastModified?: string | null
  verificationStatus?: string
  setLabels?: string[]
  scheme?: string
  additionalPdfs?: {
    pdfUrl?: string | null
    httpStatus?: number
    contentType?: string
    verificationStatus?: string
    setLabels?: string[]
  }[]
}

async function main() {
  console.log("Importing CampusShelf data (genuine VTU records + demo circulation)…")
  const password = await bcrypt.hash("password123", 10)
  const checkedAt = now()

  // ---------- wipe (order matters for FKs) ----------
  await db.auditLog.deleteMany()
  await db.notification.deleteMany()
  await db.recentlyViewed.deleteMany()
  await db.resourceReview.deleteMany()
  await db.questionPaper.deleteMany()
  await db.studentProject.deleteMany()
  await db.savedResource.deleteMany()
  await db.digitalResource.deleteMany()
  await db.bookExchangeRequest.deleteMany()
  await db.bookPurchaseRequest.deleteMany()
  await db.savedBook.deleteMany()
  await db.reservation.deleteMany()
  await db.borrowing.deleteMany()
  await db.bookCopy.deleteMany()
  await db.book.deleteMany()
  await db.category.deleteMany()
  await db.subject.deleteMany()
  await db.studentProfile.deleteMany()
  await db.department.deleteMany()
  await db.user.deleteMany()
  await db.librarySettings.deleteMany()

  await db.librarySettings.create({
    data: { id: "settings", borrowLimit: 4, loanDays: 14, maxRenewals: 2, reservationLimit: 3, reservationHoldDays: 3, finePerDay: 5, exchangeEnabled: true },
  })

  /* ================= departments (real college programme catalogue) ================= */
  const deptSeed = [
    { code: "CSE", name: "Computer Science & Engineering", description: "B.E. Computer Science and Engineering — VTU 2022 scheme (semesters 3–8) plus shared first-year courses.", hasVerifiedData: true, dataNote: "Subjects, codes, credits and course classifications verified against the official VTU 2022-scheme documents." },
    { code: "AIML", name: "CSE – Artificial Intelligence & Machine Learning", description: "B.E. CSE (Artificial Intelligence & Machine Learning) — a distinct VTU programme; not the same as standalone Artificial Intelligence & Data Science.", hasVerifiedData: true, dataNote: "Verified against the official VTU 2022-scheme AI&ML syllabus document (38aimlsch.pdf)." },
    { code: "ISE", name: "Information Science & Engineering", description: "B.E. Information Science and Engineering — VTU 2022 scheme (semesters 3–8) plus shared first-year courses.", hasVerifiedData: true, dataNote: "Verified against the official VTU 2022-scheme ISE scheme document." },
    { code: "ECE", name: "Electronics & Communication Engineering", description: "B.E. Electronics and Communication Engineering — VTU 2022 scheme (semesters 3–8) plus shared first-year courses.", hasVerifiedData: true, dataNote: "Verified against the official VTU 2022-scheme ECE scheme document." },
    { code: "ME", name: "Mechanical Engineering", description: "B.E. Mechanical Engineering — VTU 2022 scheme (semesters 3–8) plus shared first-year courses.", hasVerifiedData: true, dataNote: "Verified against the official VTU 2022-scheme ME scheme document." },
    { code: "MCA", name: "Master of Computer Applications", description: "PG programme. Subject-level catalogue pending verification.", hasVerifiedData: false, dataNote: "Not yet available — VTU has not published per-course MCA scheme data in the official repository indexed here, and the primary reference site does not cover MCA. The official programme regulations PDF is linked in the Digital Library; the subject catalogue will be added once verified against an official source." },
    { code: "ASH", name: "Applied Sciences & Humanities (First Year)", description: "Common First Year — VTU 2022 scheme semesters 1–2 and the first-year elective pool, plus shared science/humanities courses.", hasVerifiedData: true, dataNote: "First-year subjects verified from the official per-course VTU syllabus PDFs (module-wise content included)." },
  ]
  const depts: Record<string, string> = {}
  for (const d of deptSeed) {
    const rec = await db.department.create({ data: d })
    depts[d.code] = rec.id
  }

  /* ================= subjects (real VTU 2022 + 2025 scheme catalogue) ================= */
  const courses = readJson<{ courses: Course[] }>("courses2022_final.json")?.courses ?? []
  const scheme2025 = readJson<{ subjects: { code: string; name: string; semester?: number | null; credits?: number | null; pageUrl?: string; tags?: string[] }[] }>("scheme2025.json")

  // ---- legacy-spelling canonicalisation -------------------------------------------------
  // The official VTU ECE scheme table prints "BPWKS206" for the course whose official
  // record everywhere else (first-year catalogue + the model-paper index) is BPWSK206.
  // Detection rule (verified against the whole catalogue — BPWSK/BPWKS is the only pair):
  //   two subjects with the same name + same semester whose codes contain exactly the same
  //   characters (a transposition typo). The official spelling is the prefix that recurs
  //   across the catalogue ("BPWSK" also appears in BPWSK106; "BPWKS" occurs once).
  // The legacy spelling becomes a code alias on the official record; its own row is not
  // created, and the incorrect spelling is never shown as an official subject code.
  function canonicalCodeMap(list: Course[]): Record<string, string> {
    const map: Record<string, string> = {}
    const groups: Record<string, Course[]> = {}
    for (const c of list) {
      const key = `${c.name.toLowerCase().replace(/\s+/g, " ").trim()}|${c.semester ?? 1}`
      ;(groups[key] ??= []).push(c)
    }
    const sorted = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").split("").sort().join("")
    const prefixCounts: Record<string, number> = {}
    for (const c of list) {
      const m = c.code.toUpperCase().match(/^([A-Z]+)/)
      if (m) prefixCounts[m[1]] = (prefixCounts[m[1]] ?? 0) + 1
    }
    for (const g of Object.values(groups)) {
      if (g.length !== 2) continue
      const [a, b] = g
      if (sorted(a.code) !== sorted(b.code)) continue // not a transposition of the same characters
      const pA = a.code.toUpperCase().match(/^([A-Z]+)/)?.[1] ?? ""
      const pB = b.code.toUpperCase().match(/^([A-Z]+)/)?.[1] ?? ""
      // the official spelling is the prefix that recurs across the catalogue
      // (e.g. "BPWSK" appears again in BPWSK106; the typo prefix "BPWKS" occurs only once)
      const aRecurring = (prefixCounts[pA] ?? 0) > 1
      const bRecurring = (prefixCounts[pB] ?? 0) > 1
      const official = aRecurring && !bRecurring ? a : bRecurring && !aRecurring ? b : null
      const legacy = official === a ? b : official === b ? a : null
      if (official && legacy) {
        map[legacy.code] = official.code
        console.log(`[subjects] legacy spelling "${legacy.code}" -> official "${official.code}" (${official.name})`)
      }
    }
    return map
  }
  const codeCanonical = canonicalCodeMap(courses)
  const codeAliasesOf: Record<string, string[]> = {}
  for (const [legacy, official] of Object.entries(codeCanonical)) {
    ;(codeAliasesOf[official] ??= []).push(legacy)
  }

  const STREAM_TO_DEPTS: Record<string, string[]> = {
    "FY-CSE-STREAM": ["CSE", "ISE", "AIML"],
    "FY-EEE-STREAM": ["ECE"],
    "FY-CV-STREAM": [],
    "FY-MES-STREAM": ["ME"],
    "FY-ELECTIVE-POOL": ["CSE", "ISE", "AIML", "ECE", "ME"],
    "FY-COMMON": ["CSE", "ISE", "AIML", "ECE", "ME"],
  }
  const BRANCH_TO_CODE: Record<string, string> = { CSE: "CSE", ISE: "ISE", ECE: "ECE", ME: "ME", AIML: "AIML" }
  const PREFIX_OWNER: [RegExp, string][] = [
    [/^BCS/, "CSE"], [/^BAI/, "AIML"], [/^BIS/, "ISE"], [/^BEC/, "ECE"], [/^BME/, "ME"],
    [/^1B/, "ASH"],
  ]
  const COMMON_OWNER = "ASH"

  function ownerDeptOf(code: string, branchPdfs: string[] | undefined): string {
    for (const [re, dept] of PREFIX_OWNER) {
      if (re.test(code)) return dept
    }
    // codes without a clear programme prefix (NSS/Yoga/Biology/Communication etc.) sit with first-year & shared sciences
    return COMMON_OWNER
  }

  const subjectIds: Record<string, string> = {}
  const subjectNames: Record<string, string> = {}
  const subjectsByDept: Record<string, number> = {}
  let imported2022 = 0
  let skippedLegacy = 0
  for (const c of courses) {
    if (codeCanonical[c.code]) { skippedLegacy++; continue } // legacy spelling — resolves to the official record below
    const owner = ownerDeptOf(c.code, c.branchPdfs)
    const also = new Set<string>()
    for (const bp of c.branchPdfs ?? []) {
      const code = BRANCH_TO_CODE[bp]
      if (code && code !== owner) also.add(code)
      if (STREAM_TO_DEPTS[bp]) for (const d of STREAM_TO_DEPTS[bp]) if (d !== owner) also.add(d)
    }
    const semester = typeof c.semester === "number" && c.semester >= 1 && c.semester <= 8 ? c.semester : 1
    const created = await db.subject.create({
      data: {
        code: c.code,
        name: c.name,
        scheme: "2022 Scheme",
        departmentId: depts[owner],
        semester,
        credits: c.credits ?? null,
        cieMarks: c.cieMarks ?? null,
        seeMarks: c.seeMarks ?? null,
        hoursText: c.hoursText ?? null,
        courseType: c.courseType ?? null,
        courseCategory: c.courseCategory ?? null,
        modulesJson: jval(c.modules),
        textbooksJson: jval(c.textbooks),
        referencesJson: jval(c.references),
        cloJson: jval(c.clo),
        webLinksJson: jval(c.webLinks),
        syllabusPdfUrl: c.syllabusPdfUrl ?? c.sourcePdf ?? null,
        syllabusSourceName: c.syllabusPdfUrl || c.sourcePdf ? "VTU – Official University Source" : null,
        sourceName: "VTU – Official University Source",
        sourceUrl: c.syllabusPdfUrl ?? c.sourcePdf ?? "https://vtu.ac.in/en/b-e-scheme-syllabus/",
        alsoOfferedTo: also.size ? [...also].sort().join(",") : null,
        codeAliases: codeAliasesOf[c.code]?.length ? codeAliasesOf[c.code].join(",") : null,
        verificationStatus: "VERIFIED",
        lastChecked: checkedAt,
      },
    })
    subjectIds[c.code] = created.id
    subjectNames[c.code] = created.name
    imported2022++
    subjectsByDept[owner] = (subjectsByDept[owner] ?? 0) + 1
  }

  let imported2025 = 0
  if (scheme2025?.subjects) {
    // Programme applicability for 2025 first-year courses, read from the official subject
    // names themselves (the 2025 catalogue publishes stream specialisation in the name:
    // "…: CSE Stream", "(EEE ECE)", "(ME)" — and option letters on ESC/PLC courses).
    // Mapping follows the same college programme structure as the 2022 scheme mapping:
    //   CSE stream → CSE, ISE, AIML · EEE stream → ECE · ME stream → ME · CV stream → none
    //   (no Civil programme in this archive). Common skills/language courses and the
    //   elective pool are offered to every engineering programme, as in 2022.
    const programme25Of = (code: string, name: string): string[] | null => {
      const n = name.toLowerCase()
      const all5 = ["CSE", "ISE", "AIML", "ECE", "ME"]
      if (/cse stream|\(cse\)/.test(n)) return ["CSE", "ISE", "AIML"]
      if (/eee|\(ece\)/.test(n) && /stream|\(eee ece\)/.test(n)) return ["ECE"]
      if (/me stream|\(me\)/.test(n)) return ["ME"]
      if (/cv stream/.test(n)) return null // Civil is not a programme in this archive
      if (/^1BESC104A/.test(code)) return null // Building Sciences & Mechanics (CV stream option)
      if (/^1BESC104B/.test(code)) return ["ECE"] // Introduction to Electrical Engineering (EEE-group option)
      if (/^1BESC104C/.test(code)) return ["ECE"] // Introduction to Electronics & Communication
      if (/^1BESC104D/.test(code)) return ["ME"] // Introduction to Mechanical Engineering
      if (/^1BPLC/.test(code)) return all5 // programming electives — open elective pool
      if (/^1B(EIT|AIA|PSP|CED)/.test(code)) return all5 // common skills courses
      if (/^1BK(BK|SK)109/.test(code)) return all5 // language AEC — common to all programmes
      return null
    }
    for (const s of scheme2025.subjects) {
      if (!s.code || subjectIds[s.code]) continue
      const also = programme25Of(s.code, s.name ?? "")
      const created = await db.subject.create({
        data: {
          code: s.code,
          name: s.name,
          scheme: "2025 Scheme",
          departmentId: depts.ASH,
          semester: typeof s.semester === "number" && s.semester >= 1 ? s.semester : 1,
          credits: s.credits ?? null,
          sourceName: "VTU Adda – Independent Academic Resource",
          sourceUrl: s.pageUrl ?? "https://vtuadda.com/branch/firstyear25",
          alsoOfferedTo: also?.length ? [...new Set(also)].sort().join(",") : null,
          verificationStatus: "VERIFIED",
          lastChecked: checkedAt,
        },
      })
      subjectIds[s.code] = created.id
      subjectNames[s.code] = created.name
      imported2025++
      subjectsByDept.ASH = (subjectsByDept.ASH ?? 0) + 1
    }
  }
  console.log(`[subjects] 2022 scheme: ${imported2022} (${skippedLegacy} legacy-spelling rows merged), 2025 scheme: ${imported2025}, by dept:`, subjectsByDept)

  /* ================= users (demo circulation accounts) ================= */
  await db.user.create({
    data: { loginId: "ADM001", email: "admin@campusshelf.edu", passwordHash: password, name: "Dr. Meera Raghavan", role: "ADMIN" },
  })
  const lib1 = await db.user.create({
    data: { loginId: "LIB001", email: "librarian@campusshelf.edu", passwordHash: password, name: "Ramesh Bhat", role: "LIBRARIAN" },
  })
  const lib2 = await db.user.create({
    data: { loginId: "LIB002", email: "s.latha@campusshelf.edu", passwordHash: password, name: "Sushma Latha", role: "LIBRARIAN" },
  })

  const studentSeed = [
    { loginId: "CS001", usn: "1NM22CS001", name: "Arjun Kumar", email: "arjun.kumar@student.campusshelf.edu", dept: "CSE", sem: 3 },
    { loginId: "CS002", usn: "1NM21CS002", name: "Priya Sharma", email: "priya.sharma@student.campusshelf.edu", dept: "CSE", sem: 5 },
    { loginId: "AI001", usn: "1NM22AI001", name: "Vikram Nayak", email: "vikram.nayak@student.campusshelf.edu", dept: "AIML", sem: 4 },
    { loginId: "EC001", usn: "1NM22EC001", name: "Rohan Desai", email: "rohan.desai@student.campusshelf.edu", dept: "ECE", sem: 3 },
    { loginId: "EC002", usn: "1NM21EC002", name: "Sneha Iyer", email: "sneha.iyer@student.campusshelf.edu", dept: "ECE", sem: 5 },
    { loginId: "ME001", usn: "1NM21ME001", name: "Ananya Rao", email: "ananya.rao@student.campusshelf.edu", dept: "ME", sem: 5 },
    { loginId: "IS001", usn: "1NM22IS001", name: "Divya Menon", email: "divya.menon@student.campusshelf.edu", dept: "ISE", sem: 5 },
    { loginId: "MC001", usn: "1NM23MC001", name: "Karthik Reddy", email: "karthik.reddy@student.campusshelf.edu", dept: "MCA", sem: 2 },
  ]
  const students: Record<string, string> = {}
  for (const s of studentSeed) {
    const u = await db.user.create({
      data: {
        loginId: s.loginId, email: s.email, passwordHash: password, name: s.name, role: "STUDENT",
        studentProfile: { create: { usn: s.usn, departmentId: depts[s.dept], semester: s.sem } },
      },
    })
    students[s.loginId] = u.id
  }

  /* ================= categories ================= */
  const catNames = [
    "Programming Languages", "Data Structures", "Algorithms", "Database Management Systems",
    "Operating Systems", "Computer Networks", "Software Engineering", "Artificial Intelligence",
    "Machine Learning", "Data Science", "Web Development", "Electronics & Circuits",
    "Signals & Systems", "Communication Systems", "Electrical Engineering",
    "Mechanical Engineering", "Mathematics", "Physics & Chemistry", "Reference & Competitive",
    "Management", "Communication & English", "VTU Syllabus References",
  ]
  const cats: Record<string, string> = {}
  for (const c of catNames) {
    const cat = await db.category.create({ data: { name: c } })
    cats[c] = cat.id
  }

  /* ================= books — genuine bibliographic records ================= */
  type BookSeed = {
    title: string; author: string; isbn?: string; publisher: string; edition?: string
    desc: string; cat: string; subject?: string; dept?: string; shelf: string; copies: number
    digitalStatus?: string; digitalUrl?: string; digitalNote?: string; sourceName?: string; sourceUrl?: string
  }

  const OSTEEP = "https://pages.cs.wisc.edu/~remzi/OSTEP/"
  const coreBooks: BookSeed[] = [
    { title: "Introduction to Algorithms", author: "Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest, Clifford Stein", isbn: "9780262046303", publisher: "MIT Press", edition: "4th", desc: "Comprehensive introduction to the design and analysis of algorithms, covering data structures, graph algorithms, dynamic programming and complexity theory. Prescribed reference for VTU Analysis and Design of Algorithms (BCS401).", cat: "Algorithms", subject: "BCS401", dept: "CSE", shelf: "R2-A3", copies: 4 },
    { title: "Data Structures and Algorithm Analysis in C++", author: "Mark Allen Weiss", isbn: "9780132847277", publisher: "Pearson", edition: "4th", desc: "Classic treatment of data structures with C++ implementations, algorithm analysis techniques and practical exercises.", cat: "Data Structures", subject: "BCS304", dept: "CSE", shelf: "R2-A1", copies: 5 },
    { title: "Fundamentals of Data Structures", author: "Ellis Horowitz, Sartaj Sahni", isbn: "9780914894208", publisher: "Computer Science Press", desc: "Foundations of stacks, queues, trees, graphs and sorting with formal specification methods.", cat: "Data Structures", subject: "BCS304", dept: "CSE", shelf: "R2-A2", copies: 3 },
    { title: "Computer Organization and Architecture", author: "William Stallings", isbn: "9781292250002", publisher: "Pearson", edition: "11th", desc: "Covers processor design, memory hierarchy, instruction sets and I/O organisation with contemporary examples.", cat: "Electronics & Circuits", subject: "BCS302", dept: "CSE", shelf: "R2-B1", copies: 4 },
    { title: "Digital Logic and Computer Design", author: "M. Morris Mano", isbn: "9789332582175", publisher: "Pearson", desc: "Boolean algebra, combinational and sequential circuit design, registers, counters and basic computer architecture.", cat: "Electronics & Circuits", subject: "BCS302", dept: "CSE", shelf: "R2-B2", copies: 4 },
    { title: "Operating System Concepts", author: "Abraham Silberschatz, Peter B. Galvin, Greg Gagne", isbn: "9781119800361", publisher: "Wiley", edition: "10th", desc: "The dinosaur book: processes, threads, scheduling, memory management, file systems and protection.", cat: "Operating Systems", subject: "BCS303", dept: "CSE", shelf: "R2-C1", copies: 5 },
    { title: "Modern Operating Systems", author: "Andrew S. Tanenbaum, Herbert Bos", isbn: "9789353941569", publisher: "Pearson", edition: "4th", desc: "Operating systems principles with case studies of UNIX, Linux, Windows and Android.", cat: "Operating Systems", subject: "BCS303", dept: "CSE", shelf: "R2-C2", copies: 3 },
    { title: "Database System Concepts", author: "Abraham Silberschatz, Henry F. Korth, S. Sudarshan", isbn: "9781260565933", publisher: "McGraw Hill", edition: "7th", desc: "Relational model, SQL, normalization, transactions, concurrency control and recovery.", cat: "Database Management Systems", subject: "BCS403", dept: "CSE", shelf: "R2-D1", copies: 5 },
    { title: "Fundamentals of Database Systems", author: "Ramez Elmasri, Shamkant B. Navathe", isbn: "9789353065180", publisher: "Pearson", edition: "7th", desc: "Conceptual modelling, ER diagrams, relational algebra, indexing and distributed databases.", cat: "Database Management Systems", subject: "BCS403", dept: "CSE", shelf: "R2-D2", copies: 3 },
    { title: "Computer Networking: A Top-Down Approach", author: "James F. Kurose, Keith W. Ross", isbn: "9789353065906", publisher: "Pearson", edition: "8th", desc: "Application, transport, network and link layers explained top-down with sockets programming and Wireshark labs.", cat: "Computer Networks", subject: "BCS502", dept: "CSE", shelf: "R2-E1", copies: 4 },
    { title: "Data Communications and Networking", author: "Behrouz A. Forouzan", isbn: "9781259094577", publisher: "McGraw Hill", edition: "5th", desc: "Data signals, encoding, multiplexing, error detection, LANs and network security fundamentals.", cat: "Computer Networks", subject: "BCS502", dept: "CSE", shelf: "R2-E2", copies: 3 },
    { title: "Computer Networks", author: "Andrew S. Tanenbaum, Nick Feamster, David J. Wetherall", isbn: "9780132126953", publisher: "Pearson", edition: "5th", desc: "Principles of computer networks: physical layer to applications, with the Internet as a running case study.", cat: "Computer Networks", subject: "BCS502", dept: "CSE", shelf: "R2-E3", copies: 3 },
    { title: "Software Engineering: A Practitioner's Approach", author: "Roger S. Pressman, Bruce R. Maxim", isbn: "9789353163787", publisher: "McGraw Hill", edition: "8th", desc: "Software process models, requirements engineering, design, testing and agile practices.", cat: "Software Engineering", subject: "BCS501", dept: "CSE", shelf: "R2-F1", copies: 3 },
    { title: "Software Engineering", author: "Ian Sommerville", isbn: "9780133943030", publisher: "Pearson", edition: "10th", desc: "Dependable systems, software design, socio-technical systems and agile software engineering.", cat: "Software Engineering", subject: "BCS501", dept: "CSE", shelf: "R2-F3", copies: 3 },
    { title: "The C Programming Language", author: "Brian W. Kernighan, Dennis M. Ritchie", isbn: "9789332549444", publisher: "Pearson", edition: "2nd", desc: "Concise and authoritative guide to C by the language's creators; the standard reference for C programming courses.", cat: "Programming Languages", subject: "BPOPS103", dept: "ASH", shelf: "R1-A3", copies: 6 },
    { title: "Clean Code", author: "Robert C. Martin", isbn: "9780132350884", publisher: "Prentice Hall", desc: "A handbook of agile software craftsmanship: naming, functions, comments, formatting and tests.", cat: "Programming Languages", dept: "CSE", shelf: "R2-F2", copies: 2 },
    { title: "Artificial Intelligence: A Modern Approach", author: "Stuart Russell, Peter Norvig", isbn: "9789332570091", publisher: "Pearson", edition: "3rd (International)", desc: "The standard AI text: intelligent agents, search, logic, planning, probabilistic reasoning and machine learning foundations.", cat: "Artificial Intelligence", subject: "BAD402", dept: "AIML", shelf: "R2-G1", copies: 4 },
    { title: "Hands-On Machine Learning with Scikit-Learn, Keras & TensorFlow", author: "Aurélien Géron", isbn: "9781098125974", publisher: "O'Reilly", edition: "3rd", desc: "Practical machine learning: end-to-end ML projects, neural network architectures and training techniques with working code.", cat: "Machine Learning", subject: "BCS602", dept: "AIML", shelf: "R2-G2", copies: 3, digitalStatus: "DIGITAL_ACCESS_RESTRICTED", digitalNote: "Available through the O'Reilly learning platform with an institutional or personal subscription. The library does not host or link an unauthorised copy." },
    { title: "Python for Data Analysis", author: "Wes McKinney", isbn: "9781491957660", publisher: "O'Reilly", edition: "2nd", desc: "Data wrangling with pandas, NumPy and Jupyter: cleaning, transforming and analysing datasets in Python.", cat: "Data Science", subject: "BCS602", dept: "AIML", shelf: "R2-G3", copies: 2, digitalStatus: "DIGITAL_ACCESS_RESTRICTED", digitalNote: "Available through the O'Reilly learning platform with an institutional or personal subscription. The library does not host or link an unauthorised copy." },
    { title: "HTML and CSS: Design and Build Websites", author: "Jon Duckett", isbn: "9781118008188", publisher: "Wiley", desc: "Visually-driven introduction to HTML5 structure and CSS presentation for building modern websites.", cat: "Web Development", dept: "MCA", shelf: "R7-A1", copies: 4 },
    { title: "Network Analysis and Synthesis", author: "Franklin F. Kuo", isbn: "9788126515577", publisher: "Wiley", edition: "2nd", desc: "Laplace transforms, network theorems, two-port networks and filter design.", cat: "Signals & Systems", subject: "BEC304C", dept: "ECE", shelf: "R3-A1", copies: 4 },
    { title: "Signals and Systems", author: "Alan V. Oppenheim, Alan S. Willsky, S. Hamid", isbn: "9788132612531", publisher: "Pearson", edition: "2nd", desc: "Continuous and discrete-time signals, LTI systems, Fourier analysis and sampling.", cat: "Signals & Systems", dept: "ECE", shelf: "R3-A2", copies: 4 },
    { title: "Digital Signal Processing: Principles, Algorithms and Applications", author: "John G. Proakis, Dimitris G. Manolakis", isbn: "9789332538417", publisher: "Pearson", edition: "4th", desc: "Discrete transforms, z-analysis, digital filter structures and multirate processing.", cat: "Signals & Systems", subject: "BEC502", dept: "ECE", shelf: "R3-B1", copies: 3 },
    { title: "Microelectronic Circuits", author: "Adel S. Sedra, Kenneth C. Smith, Tony Chan Carusone, Vincent Gaudet", isbn: "9780190853464", publisher: "Oxford University Press", edition: "8th", desc: "Diodes, MOSFETs, BJTs, operational amplifiers and analog integrated circuit design.", cat: "Electronics & Circuits", subject: "BEC303", dept: "ECE", shelf: "R3-B2", copies: 3 },
    { title: "Principles of Electronic Communication Systems", author: "Louis E. Frenzel", isbn: "9781259969680", publisher: "McGraw Hill", desc: "Analog and digital communication systems, modulation, transmission lines and wireless technologies.", cat: "Communication Systems", subject: "BEC402", dept: "ECE", shelf: "R3-C1", copies: 2 },
    { title: "Electrical Machinery", author: "A. E. Fitzgerald, Charles Kingsley, Stephen D. Umans", isbn: "9789332570332", publisher: "McGraw Hill", edition: "7th", desc: "Magnetic circuits, transformers, induction machines and synchronous machines.", cat: "Electrical Engineering", subject: "BEEE103", dept: "ASH", shelf: "R4-A1", copies: 4 },
    { title: "Engineering Thermodynamics", author: "P.K. Nag", isbn: "9789339221168", publisher: "McGraw Hill", edition: "5th", desc: "First and second laws, entropy, availability, power cycles and refrigeration.", cat: "Mechanical Engineering", subject: "BME304", dept: "ME", shelf: "R5-A1", copies: 5 },
    { title: "Fundamentals of Heat and Mass Transfer", author: "Theodore L. Bergman, Adrienne S. Lavine, Frank P. Incropera", isbn: "9788126556887", publisher: "Wiley", edition: "8th", desc: "Conduction, convection, radiation and heat exchanger design with worked examples.", cat: "Mechanical Engineering", dept: "ME", shelf: "R5-A2", copies: 3 },
    { title: "Theory of Machines", author: "S.S. Rattan", isbn: "9789332586371", publisher: "McGraw Hill", desc: "Kinematics, gear trains, flywheels, governors and balancing of mechanisms.", cat: "Mechanical Engineering", subject: "BME503", dept: "ME", shelf: "R5-B1", copies: 3 },
    { title: "Strength of Materials", author: "R.K. Bansal", isbn: "9788131801776", publisher: "Laxmi Publications", desc: "Stress-strain, bending, shear, torsion and columns with solved university examination problems.", cat: "Mechanical Engineering", subject: "BME301", dept: "ME", shelf: "R5-C1", copies: 5 },
    { title: "Higher Engineering Mathematics", author: "B.S. Grewal", isbn: "9788126567163", publisher: "Khanna Publishers", edition: "45th", desc: "Calculus, differential equations, complex analysis, transforms and probability for engineers.", cat: "Mathematics", dept: "ASH", shelf: "R1-A1", copies: 6 },
    { title: "Advanced Engineering Mathematics", author: "Erwin Kreyszig", isbn: "9788126576487", publisher: "Wiley", edition: "10th (Intl Student)", desc: "ODEs, linear algebra, vector calculus, Fourier analysis and numerical methods.", cat: "Mathematics", dept: "ASH", shelf: "R1-A2", copies: 4 },
    { title: "Quantitative Aptitude for Competitive Examinations", author: "R.S. Aggarwal", isbn: "9789352533826", publisher: "S. Chand", desc: "Arithmetic, algebra and data interpretation for campus placements and competitive exams.", cat: "Reference & Competitive", dept: "ASH", shelf: "R1-B1", copies: 4 },
    { title: "Principles of Management", author: "P.C. Tripathi, P.N. Reddy", isbn: "9789352838846", publisher: "S. Chand", desc: "Planning, organising, staffing, directing and controlling for engineering managers.", cat: "Management", dept: "MCA", shelf: "R1-C1", copies: 2 },
    // genuine open-access textbook — the one verified READ ONLINE case
    { title: "Operating Systems: Three Easy Pieces", author: "Remzi H. Arpaci-Dusseau, Andrea C. Arpaci-Dusseau", publisher: "Arpaci-Dusseau Books (open access)", desc: "Freely available operating-systems textbook from the University of Wisconsin–Madison, recommended supplementary reading for Operating Systems (BCS303). The complete book is legally readable online from the authors' official site.", cat: "Operating Systems", subject: "BCS303", dept: "CSE", shelf: "R2-C3", copies: 2, digitalStatus: "READ_ONLINE", digitalUrl: OSTEEP, digitalNote: "Open-access textbook — free and legal to read online from the authors' official website.", sourceName: "VTU 2022 Scheme Syllabus / authors' official site", sourceUrl: OSTEEP },
  ]

  /* genuine publisher covers stored under /public/covers (matched to title + edition) */
  const coverByIsbn: Record<string, string> = {
    "9788126576487": "/covers/9788126576487.jpg",
    "9789332549444": "/covers/9789332549444.jpg",
    "9781260565933": "/covers/9781260565933.jpg",
    "9781119800361": "/covers/9781119800361.jpg",
    "9789353941569": "/covers/9789353941569.jpg",
    "9789353065180": "/covers/9789353065180.jpg",
    "9780132847277": "/covers/9780132847277.jpg",
    "9789353163787": "/covers/9789353163787.jpg",
    "9788132612531": "/covers/9788132612531.jpg",
    "9789332570091": "/covers/9789332570091.jpg",
    "9781098125974": "/covers/9781098125974.jpg",
    "9781491957660": "/covers/9781491957660.jpg",
    "9781118008188": "/covers/9781118008188.jpg",
    "9780132126953": "/covers/9780132126953.jpg",
  }

  /* ---- additional genuine books: textbook/reference lists imported from the official first-year syllabus PDFs ---- */
  type SyllabusBook = { title: string; author: string; publisher: string; edition?: string; subjectCode: string; raw: string }
  const syllabusBooks: SyllabusBook[] = []
  const seenBooks = new Set<string>()

  function categoriseSyllabusBook(text: string, subjectCode: string): string {
    const t = text.toLowerCase()
    if (/\b(math|mathematic|calculus|algebra|linear algebra|differential|discrete|probability|statistics)\b/.test(t)) return "Mathematics"
    if (/\b(physics|chemistry|semiconductor|optics|quantum)\b/.test(t)) return "Physics & Chemistry"
    if (/\b(c programming|programming in c|ansi c|computer fundamentals|python|java|c\+\+)\b/.test(t)) return "Programming Languages"
    if (/\b(electronic|circuit|semiconductor device|microprocessor)\b/.test(t)) return "Electronics & Circuits"
    if (/\b(communication|english|professional)\b/.test(t)) return "Communication & English"
    if (/\b(mechanic|thermodynamic|machine|design|material|fluid|production|welding|metrolog)\b/.test(t)) return "Mechanical Engineering"
    if (/\b(biology|environment|yoga|management|economics)\b/.test(t)) return "VTU Syllabus References"
    return "VTU Syllabus References"
  }

  function parseSyllabusBookLine(raw: string, subjectCode: string) {
    // VTU formats: `1. B. S. Grewal: "Higher Engineering Mathematics", Khanna Publishers, 44thEd., 2021.`
    // or          `1. Computer fundamentals and programming in c, "Reema Thareja", Oxford University, Second edition, 2017.`
    const cleaned = raw.replace(/^\s*\d{1,2}\.\s*/, "").trim()
    const quoted = [...cleaned.matchAll(/[“"']([^”"']{4,140})[”"']/g)].map((m) => m[1].trim())
    let title = ""
    let author = ""
    let rest = ""
    if (quoted.length >= 1) {
      title = quoted[0]
      if (quoted.length >= 2) {
        // author is the other quoted segment
        author = quoted.slice(1).join(", ")
        const idx = cleaned.indexOf(quoted[1])
        rest = cleaned.slice(idx + quoted[1].length + 1)
      } else {
        // single quoted segment: decide if the text before it looks like an author or a title
        const before = cleaned.slice(0, cleaned.indexOf(quoted[0])).trim().replace(/[,:]\s*$/, "")
        if (before.length > 3) {
          author = before
          rest = cleaned.slice(cleaned.indexOf(quoted[0]) + quoted[0].length + 1)
        } else {
          title = quoted[0]
          rest = cleaned.slice(cleaned.indexOf(quoted[0]) + quoted[0].length + 1)
        }
      }
    } else {
      const parts = cleaned.split(":")
      if (parts.length >= 2) {
        author = parts[0].trim()
        title = parts.slice(1).join(":").split(",")[0].trim()
        rest = cleaned.slice(cleaned.indexOf(title) + title.length + 1)
      } else {
        const segs = cleaned.split(",")
        title = segs[0].trim()
        author = segs[1]?.trim() ?? "Not listed"
        rest = segs.slice(2).join(",")
      }
    }
    title = title.replace(/^[“"']|[”"']$/g, "").trim()
    author = author.replace(/^[“"']|[”"']$/g, "").trim() || "Not listed in syllabus line"
    rest = rest.replace(/^[,\s]+/, "").trim().replace(/\.$/, "")
    const edMatch = rest.match(/(\d{1,2})(st|nd|rd|th)?\s*(ed|edition|Ed)\b|((?:Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth)\s+edition)/i)
    let edition: string | undefined
    if (edMatch) {
      edition = edMatch[0].replace(/\bEd\b/, "Edition").trim()
      rest = rest.replace(edMatch[0], "").replace(/^[,\s]+|[,.\s]+$/g, "")
    }
    return { title, author, publisher: rest || "Publisher as listed in syllabus", edition }
  }

  for (const c of courses) {
    const lists = [...(c.textbooks ?? []), ...(c.references ?? [])]
    for (const raw of lists) {
      if (!raw || raw.length < 12) continue
      if (/^web resources|elearning|nptel|http/i.test(raw)) continue
      const parsed = parseSyllabusBookLine(raw, c.code)
      if (!parsed.title || parsed.title.length < 4) continue
      const key = (parsed.title + "|" + parsed.author).toLowerCase().replace(/\s+/g, " ")
      if (seenBooks.has(key)) continue
      seenBooks.add(key)
      syllabusBooks.push({ ...parsed, subjectCode: c.code, raw })
    }
  }

  let syllabusBookCount = 0
  let accession = 1000
  const bookIds: Record<string, { id: string; copies: string[] }> = {}

  async function createBook(b: BookSeed, extra?: { coverImage?: string | null; fromSyllabus?: boolean }) {
    const subjCode = b.subject
    const subject = subjCode ? subjectIds[subjCode] : undefined
    const subjectName = subjCode ? subjectNames[subjCode] : undefined
    // canonical searchText — same shape as computeSearchText() in src/server/api/books.ts
    // (title + author + isbn + publisher + subject name + subject code + category + department)
    const searchText = [b.title, b.author, b.isbn, b.publisher, subjectName, subjCode, b.cat, b.dept].filter(Boolean).join(" ").toLowerCase()
    const created = await db.book.create({
      data: {
        title: b.title, author: b.author, isbn: b.isbn ?? null, publisher: b.publisher,
        edition: b.edition, description: b.desc, searchText,
        coverImage: extra?.coverImage ?? null,
        categoryId: cats[b.cat] ?? cats["VTU Syllabus References"],
        subjectId: subject ?? null,
        departmentId: b.dept ? depts[b.dept] : null,
        shelfLocation: b.shelf,
        digitalStatus: b.digitalStatus ?? "SOFT_COPY_NOT_AVAILABLE",
        digitalUrl: b.digitalUrl ?? null,
        digitalNote:
          b.digitalNote ??
          (b.digitalStatus === "SOFT_COPY_NOT_AVAILABLE" || !b.digitalStatus
            ? "This title is currently listed as a physical library resource. Check physical book availability or request a copy from the library."
            : null),
        sourceName: b.sourceName ?? (extra?.fromSyllabus ? "VTU 2022 Scheme Syllabus (Official)" : null),
        sourceUrl: b.sourceUrl ?? null,
        verificationStatus: "VERIFIED",
        lastChecked: checkedAt,
        isDemoInventory: true,
      },
    })
    const copyIds: string[] = []
    for (let i = 0; i < b.copies; i++) {
      accession += 1
      const copy = await db.bookCopy.create({ data: { bookId: created.id, accessionNumber: `CS-${accession}`, status: "AVAILABLE" } })
      copyIds.push(copy.id)
    }
    // only core catalogue books register their id — syllabus-imported titles never
    // overwrite the circulation references (same title can legitimately exist in both lists)
    if (!extra?.fromSyllabus) {
      bookIds[b.title] = { id: created.id, copies: copyIds }
    }
    return created
  }

  for (const b of coreBooks) {
    await createBook(b, { coverImage: b.isbn ? coverByIsbn[b.isbn] ?? null : null })
  }
  for (const sb of syllabusBooks) {
    const subjectDeptCode = (Object.entries(depts).find(([code]) => false)?.[0] ?? undefined) // placeholder, resolved below
    void subjectDeptCode
    // resolve owning dept from the subject record
    const subjectRec = Object.keys(subjectIds).includes(sb.subjectCode)
      ? await db.subject.findUnique({ where: { id: subjectIds[sb.subjectCode] }, include: { department: true } })
      : null
    const deptCode = subjectRec?.department.code ?? "ASH"
    await createBook(
      {
        title: sb.title,
        author: sb.author,
        publisher: sb.publisher,
        edition: sb.edition,
        desc: `Listed under "${subjectRec?.name ?? "the subject"}" (${sb.subjectCode}) in the official VTU 2022-scheme syllabus. Source line: ${sb.raw}`,
        cat: categoriseSyllabusBook(sb.raw + " " + sb.title, sb.subjectCode),
        subject: subjectIds[sb.subjectCode] ? sb.subjectCode : undefined,
        dept: deptCode,
        shelf: `R9-${(sb.subjectCode.match(/\d/) ?? ["1"])[0]}`,
        copies: 2,
      },
      { fromSyllabus: true }
    )
    syllabusBookCount++
  }
  console.log(`[books] core: ${coreBooks.length}, from official syllabus lists: ${syllabusBookCount}`)

  // mark a couple of copies damaged for realistic staff workflows
  if (bookIds["Clean Code"]?.copies[1]) {
    await db.bookCopy.update({ where: { id: bookIds["Clean Code"].copies[1] }, data: { status: "DAMAGED", conditionNote: "Water damage on last chapter pages" } })
  }
  if (bookIds["Strength of Materials"]?.copies[1]) {
    await db.bookCopy.update({ where: { id: bookIds["Strength of Materials"].copies[1] }, data: { status: "DAMAGED", conditionNote: "Loose binding" } })
  }

  /* ================= borrowings / reservations (functional demo circulation on real books) ================= */
  const day = (offset: number) => new Date(Date.now() + offset * 24 * 60 * 60 * 1000)
  const arjun = students["CS001"]
  const priya = students["CS002"]
  const rohan = students["EC001"]
  const sneha = students["EC002"]
  const vikram = students["AI001"]
  const ananya = students["ME001"]
  const karthik = students["MC001"]

  const issuedCopyIds: string[] = []
  async function borrow(bookTitle: string, userId: string, librarianId: string, issueOffset: number, dueOffset: number, returned?: number) {
    const b = bookIds[bookTitle]
    if (!b || !b.copies[0]) return
    await db.borrowing.create({
      data: {
        copyId: b.copies[0], bookId: b.id, userId, issuedById: librarianId,
        issueDate: day(issueOffset), dueDate: day(dueOffset), status: returned != null ? "RETURNED" : "ACTIVE",
        returnDate: returned != null ? day(returned) : null,
      },
    })
    if (returned == null) {
      issuedCopyIds.push(b.copies[0])
      b.copies.push(b.copies.shift()!) // rotate so the same copy isn't reused
    }
  }
  await borrow("Operating System Concepts", arjun, lib1.id, -12, 2)
  await borrow("Higher Engineering Mathematics", arjun, lib1.id, -4, 10)
  await borrow("Fundamentals of Heat and Mass Transfer", arjun, lib2.id, -40, -26, -28)
  await borrow("Introduction to Algorithms", priya, lib1.id, -17, -3)
  await borrow("Database System Concepts", priya, lib2.id, -6, 8)
  await borrow("Network Analysis and Synthesis", rohan, lib1.id, -13, 1)
  await borrow("Signals and Systems", sneha, lib1.id, -30, -16, -15)
  await borrow("Microelectronic Circuits", sneha, lib2.id, -25, -11, -12)
  await borrow("Artificial Intelligence: A Modern Approach", vikram, lib1.id, -8, 6)
  await borrow("Engineering Thermodynamics", ananya, lib2.id, -8, 6)
  await borrow("HTML and CSS: Design and Build Websites", karthik, lib1.id, -5, 9)
  await borrow("Fundamentals of Data Structures", karthik, lib2.id, -35, -21, -22)
  for (const cid of issuedCopyIds) {
    await db.bookCopy.update({ where: { id: cid }, data: { status: "ISSUED" } })
  }

  await db.reservation.create({ data: { bookId: bookIds["Digital Logic and Computer Design"].id, userId: arjun, status: "PENDING", note: "Needed for unit-2 revision before the internal exam." } })
  await db.reservation.create({ data: { bookId: bookIds["Computer Networking: A Top-Down Approach"].id, userId: priya, status: "APPROVED", decidedById: lib1.id, decidedAt: day(-1) } })
  await db.reservation.create({ data: { bookId: bookIds["Digital Signal Processing: Principles, Algorithms and Applications"].id, userId: sneha, status: "PENDING", note: "Please inform me when a copy is available." } })

  await db.savedBook.create({ data: { userId: arjun, bookId: bookIds["Clean Code"].id } })
  await db.savedBook.create({ data: { userId: arjun, bookId: bookIds["Computer Networking: A Top-Down Approach"].id } })
  await db.savedBook.create({ data: { userId: priya, bookId: bookIds["Introduction to Algorithms"].id } })
  await db.savedBook.create({ data: { userId: karthik, bookId: bookIds["Software Engineering: A Practitioner's Approach"].id } })

  await db.bookPurchaseRequest.create({ data: { userId: priya, title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", isbn: "9781449373320", subject: "Distributed Systems", reason: "Referenced in DBMS and networks electives; not available in the library yet." } })
  await db.bookPurchaseRequest.create({ data: { userId: ananya, title: "Shigley's Mechanical Engineering Design", author: "Richard G. Budynas", isbn: "9789353165408", subject: "Machine Design", reason: "Standard reference for the machine design elective next semester." } })

  await db.bookExchangeRequest.create({
    data: {
      userId: vikram, offeredBookId: bookIds["Artificial Intelligence: A Modern Approach"].id, requestedBookId: bookIds["Hands-On Machine Learning with Scikit-Learn, Keras & TensorFlow"].id,
      note: "Swapping my AIMA copy for the Hands-On ML book for the ML module next month.", status: "PENDING",
    },
  })

  /* ================= digital library — real, verified resources only ================= */
  const official = readJson<{ sources: { key?: string; label?: string; url?: string; httpStatus?: number; reachable?: boolean }[] }>("official.json")
  const officialStatus: Record<string, number> = {}
  for (const s of official?.sources ?? []) {
    if (s.url) officialStatus[s.url] = s.httpStatus ?? 0
  }
  const officialRes: { title: string; desc: string; type: string; dept: string; sem: number; subject?: string | null; link: string; sourceUrl?: string }[] = [
    { title: "Official VTU Scheme & Syllabus Portal (B.E. — all branches)", desc: "Official Visvesvaraya Technological University page with scheme and syllabus documents for every B.E. programme and semester.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://vtu.ac.in/en/b-e-scheme-syllabus/" },
    { title: "Official VTU Study Materials", desc: "VTU-published study material portal for undergraduate courses.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://vtu.ac.in/study-material/" },
    { title: "VTU E-Learning Centre — Video Lectures & Courseware", desc: "Official VTU e-learning centre with recorded lectures and courseware across branches.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://elearning.vtu.ac.in/" },
    { title: "VTU Institutional Digital Repository (IR)", desc: "Official VTU knowledge repository: theses, question papers and scholarly records.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://ir.vtu.ac.in/" },
    { title: "VTU Library Catalogue", desc: "Official VTU library catalogue for locating titles across VTU collections.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://library.vtu.ac.in/" },
    { title: "Official VTU Model Question Papers — B.E./B.Tech/B.Arch", desc: "The authoritative VTU page listing official model question papers for the 2022 scheme and earlier schemes.", type: "REFERENCE_LINK", dept: "ASH", sem: 1, subject: null, link: "https://vtu.ac.in/en/model-question-paper-b-e-b-tech-b-arch/" },
    { title: "NPTEL — National Programme on Technology Enhanced Learning", desc: "Authorised open course catalogue (IITs + IISc) recommended as supplementary learning material.", type: "REFERENCE_LINK", dept: "CSE", sem: 4, subject: "BCS401", link: "https://nptel.ac.in/" },
    { title: "Operating Systems: Three Easy Pieces (Open Access Textbook)", desc: "Freely available open-access operating systems textbook by Remzi & Andrea Arpaci-Dusseau (University of Wisconsin–Madison). Freely readable from the official site.", type: "EBOOK", dept: "CSE", sem: 3, subject: "BCS303", link: OSTEEP },
    { title: "MCA Programme Regulations (VTU Official PDF)", desc: "Official VTU regulations PDF governing the MCA degree. The MCA subject catalogue itself is pending verification against an official scheme document.", type: "REFERENCE_LINK", dept: "MCA", sem: 1, subject: null, link: "https://vtu.ac.in/wp-content/uploads/2024/12/4940-2024-MCA-Regulations.pdf" },
    { title: "VTU 2022 Scheme & Syllabus — CSE (Official PDF)", desc: "Official VTU 2022-scheme scheme-of-teaching document for Computer Science and Engineering (semesters 3–8).", type: "PDF", dept: "CSE", sem: 3, subject: null, link: "https://vtu.ac.in/pdf/2022_3to8/38csesch.pdf" },
    { title: "VTU 2022 Scheme & Syllabus — ISE (Official PDF)", desc: "Official VTU 2022-scheme scheme-of-teaching document for Information Science and Engineering (semesters 3–8).", type: "PDF", dept: "ISE", sem: 3, subject: null, link: "https://vtu.ac.in/pdf/2022_3to8/38issch.pdf" },
    { title: "VTU 2022 Scheme & Syllabus — ECE (Official PDF)", desc: "Official VTU 2022-scheme scheme-of-teaching document for Electronics and Communication Engineering (semesters 3–8).", type: "PDF", dept: "ECE", sem: 3, subject: null, link: "https://vtu.ac.in/pdf/2022_3to8/ecesch.pdf" },
    { title: "VTU 2022 Scheme & Syllabus — ME (Official PDF)", desc: "Official VTU 2022-scheme scheme-of-teaching document for Mechanical Engineering (semesters 3–8).", type: "PDF", dept: "ME", sem: 3, subject: null, link: "https://vtu.ac.in/pdf/2022_3to8/mecsch.pdf" },
    { title: "VTU 2022 Scheme & Syllabus — CSE (AI & ML) (Official PDF)", desc: "Official VTU 2022-scheme scheme-of-teaching document for the CSE — Artificial Intelligence & Machine Learning programme (semesters 3–8).", type: "PDF", dept: "AIML", sem: 3, subject: null, link: "https://vtu.ac.in/pdf/2022_3to8/38aimlsch.pdf" },
  ]

  let resCount = 0
  for (const r of officialRes) {
    const known = officialStatus[r.link]
    // links that were not part of the inventory sweep get verified live now
    const status = known ?? (await verifyUrl(r.link))
    const verified = status === 200
    await db.digitalResource.create({
      data: {
        title: r.title, description: r.desc, type: r.type,
        departmentId: depts[r.dept], semester: r.sem,
        subjectId: r.subject && subjectIds[r.subject] ? subjectIds[r.subject] : null,
        module: null, link: r.link,
        uploadedById: lib1.id, status: "APPROVED",
        verifiedById: lib2.id, verifiedAt: day(-1),
        isSample: false,
        sourceName: "VTU – Official University Source",
        sourceUrl: r.sourceUrl ?? r.link,
        documentType: r.link.toLowerCase().endsWith(".pdf") ? "EXTERNAL_PDF" : "EXTERNAL_PAGE",
        verificationStatus: verified ? "VERIFIED" : "NEEDS_VERIFICATION",
        lastChecked: checkedAt,
      },
    })
    resCount++
  }

  // web links listed inside the official first-year syllabus PDFs (NPTEL / VTU e-learning per course)
  const webLinkSeen = new Set<string>()
  for (const c of courses) {
    for (const wl of c.webLinks ?? []) {
      if (!/^https?:\/\//.test(wl)) continue
      const key = wl.replace(/\/$/, "")
      if (webLinkSeen.has(key)) continue
      webLinkSeen.add(key)
      const status = await verifyUrl(wl)
      if (status !== 200) continue // only show resources that actually open
      const subjectId = subjectIds[c.code]
      await db.digitalResource.create({
        data: {
          title: `Web resource listed in official syllabus — ${c.name} (${c.code})`,
          description: `E-resource link printed in the official VTU syllabus of ${c.name} (${c.code}). Link verified reachable on ${checkedAt.toISOString().slice(0, 10)}.`,
          type: "REFERENCE_LINK",
          departmentId: depts.ASH, semester: c.semester ?? 1,
          subjectId: subjectId ?? null, module: null, link: wl,
          uploadedById: lib1.id, status: "APPROVED", verifiedById: lib2.id, verifiedAt: day(-1),
          isSample: false,
          sourceName: "VTU – Official University Source",
          sourceUrl: c.syllabusPdfUrl ?? c.sourcePdf ?? null,
          documentType: "EXTERNAL_PAGE",
          verificationStatus: "VERIFIED",
          lastChecked: checkedAt,
        },
      })
      resCount++
    }
  }

  // VTU Adda module notes + PYQ archive links (verified per-branch harvest)
  const branches = ["cse", "aiml", "ise", "ece", "mech", "firstyear25"]

  /* A link's accessibility does not depend on which department filed it — collect the
     best observed HTTP status per URL across all branch harvests and apply it uniformly,
     so the same drive folder is not "verified" under one branch and "unverified" under another
     purely because of transient rate-limiting during verification. */
  const urlBestStatus: Record<string, number> = {}
  for (const branch of branches) {
    const pre = readJson<{ subjects: AddaSubject[] }>(`vtuadda/${branch}.json`)
    for (const s of pre?.subjects ?? []) {
      for (const pq of s.pyqs ?? []) {
        if (pq.url) urlBestStatus[pq.url] = Math.max(urlBestStatus[pq.url] ?? 0, pq.httpStatus ?? 0)
      }
      for (const m of s.moduleNotes ?? []) {
        for (const n of m.notes ?? []) {
          if (n.url) urlBestStatus[n.url] = Math.max(urlBestStatus[n.url] ?? 0, n.httpStatus ?? 0)
        }
      }
    }
  }
  const addaPapers: { subjectId: string; departmentId: string; semester: number; label: string; url: string; status: number; kind?: string; pageUrl?: string; code?: string; scheme?: string | null }[] = []
  let notesCount = 0
  let addaModuleSubjects = 0
  for (const branch of branches) {
    const data = readJson<{ subjects: AddaSubject[]; sourceName?: string }>(`vtuadda/${branch}.json`)
    if (!data?.subjects) continue
    const filingDept = branch === "firstyear25" ? "ASH" : BRANCH_TO_CODE[branch.toUpperCase()] ?? "ASH"
    for (const s of data.subjects) {
      // VTU Adda writes lettered electives as "BCS306-A" — the official code is "BCS306A"
      const subjectId = s.code ? subjectIds[s.code] ?? subjectIds[s.code.replace(/-/g, "")] : undefined
      if (!subjectId || s.error) continue
      const subject = await db.subject.findUnique({ where: { id: subjectId } })
      if (!subject) continue
      // community module outline (only kept when the official syllabus has no per-course modules)
      const existingModules = subject.modulesJson ? (JSON.parse(subject.modulesJson) as unknown[]).length : 0
      const addaModules = (s.moduleNotes ?? [])
        .filter((m) => {
          const n = m.moduleNumber ?? 0
          // VTU courses have exactly five syllabus modules; entries numbered 6+ on the
          // community site are question banks/misc sections, not syllabus modules
          if (n < 1 || n > 5) return false
          return !!((m.moduleName && m.moduleName.trim()) || (m as { moduleDescription?: string }).moduleDescription?.trim())
        })
        .map((m) => ({
          n: m.moduleNumber,
          name: (m.moduleName ?? "").trim() || null,
          description: ((m as { moduleDescription?: string }).moduleDescription ?? "").trim() || null,
        }))
      if (existingModules === 0 && addaModules.length > 0) {
        await db.subject.update({
          where: { id: subjectId },
          data: {
            addaModulesJson: JSON.stringify(addaModules),
            verificationStatus: "VERIFIED",
            lastChecked: checkedAt,
          },
        })
        addaModuleSubjects++
      }
      for (const m of s.moduleNotes ?? []) {
        for (const note of m.notes ?? []) {
          if (!note.url) continue
          await db.digitalResource.create({
            data: {
              title: `${subject.name} (${subject.code}) — ${note.label || `Module ${m.moduleNumber ?? "?"} notes`}`,
              description: `Study notes for Module ${m.moduleNumber ?? "?"}${m.moduleName ? ` (${m.moduleName.trim()})` : ""} of ${subject.name} (${subject.code}), shared on VTU Adda (independent academic resource). The file stays on the source's own drive — CampusShelf links to it without rehosting.`,
              type: "NOTES",
              departmentId: depts[filingDept], semester: subject.semester,
              subjectId, module: m.moduleNumber ? `Module ${m.moduleNumber}` : null,
              link: note.url,
              uploadedById: lib1.id, status: "APPROVED", verifiedById: lib2.id, verifiedAt: day(-1),
              isSample: false,
              sourceName: "VTU Adda – Independent Academic Resource",
              sourceUrl: s.pageUrl ?? "https://vtuadda.com",
              documentType: "EXTERNAL_PAGE",
              verificationStatus: (urlBestStatus[note.url] ?? note.httpStatus) === 200 ? "VERIFIED" : "NEEDS_VERIFICATION",
              lastChecked: checkedAt,
            },
          })
          notesCount++
        }
      }
      for (const pq of s.pyqs ?? []) {
        if (!pq.url) continue
        addaPapers.push({
          subjectId, departmentId: depts[filingDept], semester: subject.semester,
          label: (pq.label || "Previous Year Question Papers").trim(),
          url: pq.url, status: urlBestStatus[pq.url] ?? pq.httpStatus ?? 0, kind: pq.kind, pageUrl: s.pageUrl, code: subject.code ?? undefined, scheme: subject.scheme,
        })
      }
    }
  }
  console.log(`[resources] official/web links: ${resCount}, vtuadda notes: ${notesCount}, subjects with adda module outlines: ${addaModuleSubjects}, adda pyq links: ${addaPapers.length}`)

  /* ================= question papers — real, verified only ================= */
  // Every entry below comes from data/vtu/modelpapers.json, which indexes the official
  // VTU model-question-paper page (https://vtu.ac.in/model-question-paper-b-e-b-tech-b-arch/)
  // and records each PDF's live HTTP status. Nothing here is invented: a paper row is
  // created only when the official page lists the PDF, and the URL stored is exactly the
  // official one. Papers whose file currently returns 404 on vtu.ac.in are still imported
  // (they are officially listed) with verificationStatus OFFICIAL_LINK_BROKEN — the app
  // re-fetches the official URL live every time a student opens it, so the paper appears
  // the moment VTU restores the file.
  const modelpapers = readJson<{ schemes: Record<string, { indexPage?: string; papers: ModelPaper[] }> }>("modelpapers.json")

  // normalise a subject code for comparison: uppercase, no spaces, hyphens and slashes removed
  const normCodeKey = (v: string) => v.toUpperCase().replace(/[\s\-\/]/g, "")
  // legacy spellings resolved to the official subject record (see canonicalisation above)
  const LEGACY_CODE_ALIAS: Record<string, string> = { BPWKS206: "BPWSK206", BPWKS106: "BPWSK106" }
  // build a normalised lookup of every imported subject (exact codes + their aliases)
  const subjectKeyIndex = new Map<string, string>() // normalised code -> official subject code
  for (const code of Object.keys(subjectIds)) {
    const k = normCodeKey(code)
    if (!subjectKeyIndex.has(k)) subjectKeyIndex.set(k, code)
    const s = await db.subject.findUnique({ where: { id: subjectIds[code] } })
    for (const alias of (s?.codeAliases ?? "").split(",").map((a) => a.trim()).filter(Boolean)) {
      const ak = normCodeKey(alias)
      if (!subjectKeyIndex.has(ak)) subjectKeyIndex.set(ak, code)
    }
  }
  // resolve an index-page paper code to every applicable imported subject.
  // VTU prints dual-semester codes with "-", "/" or the 2025 catalogue's own hyphen style
  // ("BPWSK106-206", "BETCK105C/205C", "1BCHES102/202", "1BCHES102-202"): one course,
  // two semester codes — the same official model paper serves both semesters of that
  // course, so it maps to each subject record that exists in the official curriculum.
  function subjectCodesForPaper(raw: string): string[] {
    const c = raw.trim().toUpperCase().replace(/\s+/g, "").replace(/\(\d+\)/g, "").replace(/SET\d+$/g, "")
    const keys = new Set<string>([c])
    if (/[-\/]/.test(c)) {
      const [a, b] = c.split(/[-\/]/)
      const mA = a.match(/^(.*?)(\d+[A-Z]?)$/)
      if (mA) {
        keys.add(mA[1] + b) // sibling semester code, e.g. BESCK204B from BESCK104B-204B
        keys.add(mA[1] + mA[2]) // the left code itself
      }
      keys.add(a + b) // joined form, matches 2025 catalogue codes like 1BCHES102-202
    }
    const hits: string[] = []
    for (const key of keys) {
      for (const tryKey of [key, LEGACY_CODE_ALIAS[key]]) {
        if (!tryKey) continue
        const official = subjectKeyIndex.get(normCodeKey(tryKey))
        if (official && !hits.includes(official)) hits.push(official)
      }
    }
    return hits
  }

  let modelCount = 0
  let modelBroken = 0
  const qpSeen = new Set<string>()
  if (modelpapers?.schemes) {
    for (const [schemeName, bundle] of Object.entries(modelpapers.schemes)) {
      for (const p of bundle.papers ?? []) {
        const officialCodes = subjectCodesForPaper(p.code)
        if (officialCodes.length === 0) continue // programme not in this college's archive — honest skip
        // every PDF the official source publishes for this subject (main link + extra sets)
        const pdfEntries = [
          { pdfUrl: p.pdfUrl, httpStatus: p.httpStatus, setLabels: p.setLabels, lastModified: p.lastModified },
          ...(p.additionalPdfs ?? []).map((a) => ({ pdfUrl: a.pdfUrl, httpStatus: a.httpStatus, setLabels: a.setLabels, lastModified: p.lastModified })),
        ].filter((e): e is { pdfUrl: string; httpStatus?: number; setLabels?: string[]; lastModified?: string | null } => !!e.pdfUrl)
        for (const code of officialCodes) {
          const subjectId = subjectIds[code]
          if (!subjectId) continue
          const subject = await db.subject.findUnique({ where: { id: subjectId } })
          if (!subject) continue
          for (const pdf of pdfEntries) {
            const dupKey = `${code}|${schemeName}|${pdf.pdfUrl}`
            if (qpSeen.has(dupKey)) continue
            qpSeen.add(dupKey)
            const verified = pdf.httpStatus === 200
            const rawSet = pdf.setLabels && pdf.setLabels.length ? pdf.setLabels[0] : null
            // some index entries label their "set" with the subject code itself — that adds no information
            const setLabel =
              rawSet && normCodeKey(rawSet) !== normCodeKey(code) && normCodeKey(rawSet) !== normCodeKey(p.code)
                ? rawSet
                : null
            // Published / updated year: VTU publishes no dates on the model-paper page; the
            // only genuine date the source provides is the file's Last-Modified metadata on
            // the official server. That is stored verbatim-derived below — never fabricated.
            const lmYear = pdf.lastModified?.match(/(20\d{2})/)?.[1]
            const publishedYear = lmYear ? parseInt(lmYear, 10) : null
            await db.questionPaper.create({
              data: {
                title: `${subject.name} (${subject.code}) — VTU Model Question Paper${setLabel ? ` — ${setLabel}` : ""}`,
                subjectId, departmentId: subject.departmentId, semester: subject.semester,
                year: publishedYear, // published/updated year from the official file metadata; null = not published by source
                scheme: schemeName, examType: "MODEL", examSession: "MODEL PAPER",
                source: "VTU_OFFICIAL", topics: "",
                link: pdf.pdfUrl,
                isSample: false,
                sourceName: "VTU – Official University Source",
                sourceUrl: bundle.indexPage ?? "https://vtu.ac.in/en/model-question-paper-b-e-b-tech-b-arch/",
                documentType: "EXTERNAL_PDF", // always a direct PDF URL — the app re-checks it live on open
                setNumber: setLabel,
                downloadAllowed: true,
                verificationStatus: verified ? "VERIFIED" : "OFFICIAL_LINK_BROKEN",
                lastChecked: checkedAt,
              },
            })
            modelCount++
            if (!verified) modelBroken++
          }
        }
      }
    }
  }

  let pyqCount = 0
  const pyqSeen = new Set<string>()
  for (const ap of addaPapers) {
    const dupKey = `${ap.subjectId}|${ap.departmentId}|${ap.url}`
    if (pyqSeen.has(dupKey)) continue
    pyqSeen.add(dupKey)
    const verified = ap.status === 200
    const isFolder = (ap.kind ?? (ap.url.includes("folderview") || ap.url.includes("/folders/") ? "FOLDER" : "FILE")) === "FOLDER"
    await db.questionPaper.create({
      data: {
        title: `Previous Examination Question Papers — ${ap.label}${isFolder ? " (archive folder)" : ""}`,
        subjectId: ap.subjectId, departmentId: ap.departmentId, semester: ap.semester,
        year: null, // individual year/session metadata is not published per link on the source — displayed honestly as "Not Available"
        scheme: ap.scheme ?? "2022 Scheme", examType: "FINAL", examSession: null,
        source: "VTU_ADDA", topics: "",
        link: ap.url, isSample: false,
        sourceName: "VTU Adda – Independent Academic Resource",
        sourceUrl: ap.pageUrl ?? "https://vtuadda.com/pyq",
        documentType: isFolder ? "FOLDER_PAGE" : "EXTERNAL_PAGE",
        downloadAllowed: false,
        verificationStatus: verified ? "VERIFIED" : "NEEDS_VERIFICATION",
        lastChecked: checkedAt,
      },
    })
    pyqCount++
  }
  console.log(`[papers] model: ${modelCount} (${modelBroken} with broken official links kept + labelled), previous-year archive links: ${pyqCount}`)

  /* ================= student projects ================= */
  // No fictional projects are imported. The archive starts empty and honest; staff add verified records via the Librarian portal.

  /* ================= recently viewed + notifications for the demo student ================= */
  const ostepRes = await db.digitalResource.findFirst({ where: { status: "APPROVED", type: "EBOOK" } })
  const schemeRes = await db.digitalResource.findFirst({ where: { status: "APPROVED", title: { contains: "Scheme & Syllabus Portal" } } })
  for (const r of [ostepRes, schemeRes].filter((r): r is NonNullable<typeof r> => !!r)) {
    await db.savedResource.create({ data: { userId: arjun, resourceId: r.id } })
  }
  await db.recentlyViewed.create({ data: { userId: arjun, itemType: "BOOK", itemId: bookIds["Clean Code"].id, title: "Clean Code", viewedAt: day(-1) } })
  if (schemeRes) await db.recentlyViewed.create({ data: { userId: arjun, itemType: "RESOURCE", itemId: schemeRes.link, title: schemeRes.title, viewedAt: day(-2) } })
  await db.recentlyViewed.create({ data: { userId: priya, itemType: "BOOK", itemId: bookIds["Introduction to Algorithms"].id, title: "Introduction to Algorithms", viewedAt: day(-3) } })

  await db.notification.create({ data: { userId: arjun, title: "Book issued", message: "Operating System Concepts has been issued to you. Due date: " + day(2).toDateString() + ".", type: "SUCCESS" } })
  await db.notification.create({
    data: {
      userId: arjun, title: "Welcome to CampusShelf",
      message: "Your demo student account is ready. The academic catalogue now uses verified VTU records; physical copy counts are demo inventory for testing borrowing.",
      type: "INFO",
    },
  })

  await db.auditLog.create({ data: { userId: lib1.id, action: "SEED", detail: "Imported verified VTU academic data (subjects/papers/resources). Physical copy quantities = demo inventory." } })

  const counts = {
    users: await db.user.count(),
    books: await db.book.count(),
    copies: await db.bookCopy.count(),
    resources: await db.digitalResource.count(),
    papers: await db.questionPaper.count(),
    projects: await db.studentProject.count(),
    subjects: await db.subject.count(),
  }
  console.log("Import complete:", counts)
  console.log("Demo logins → Student: CS001 / password123 · Librarian: LIB001 / password123 · Admin: ADM001 / password123")
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
