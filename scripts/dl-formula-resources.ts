/**
 * Digital Library formula-resource seed — "Digital Library: Complete Layout,
 * Resource and Functionality Update" (PART 4).
 *
 * What this does (data only):
 *   1. Registers the 18 "CampusShelf Revision Sheet" PDFs generated into
 *      public/revision-sheets/ as APPROVED, verified FORMULA_SHEET records.
 *      These are ORIGINAL CampusShelf study aids compiled from the official
 *      VTU scheme & syllabus topics — the cards and the PDF header both carry
 *      the "CampusShelf Revision Sheet" label, never "official VTU handbook".
 *   2. Registers VTU's official 2025-Scheme Formula Handbook circular
 *      (Ref VTU/BGM/1071/2026-27/4578, downloaded from vtu.ac.in and verified
 *      HTTP 200 application/pdf). It is labelled a circular — it documents
 *      which 2025-scheme courses have prescribed (print) formula handbooks.
 *
 * Every record carries subjectCode + scheme + semester so the Digital Library's
 * curriculum-based matching can place it under the right programme(s).
 *
 * Run once:  bun scripts/dl-formula-resources.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

type Sheet = {
  code: string; scheme: "2022 Scheme" | "2025 Scheme"; sem: number;
  title: string; dept: "CSE" | "ECE" | "ME" | "ASH"; module: string | null;
};

// dept = CampusShelf internal owning department (teaching department for maths
// courses, per VTU's own TD column). It is never shown as the student's
// programme — the Digital Library maps resources to programmes via subjectCode.
const SHEETS: Sheet[] = [
  { code: "BCS301", scheme: "2022 Scheme", sem: 3, title: "Mathematics for Computer Science", dept: "ASH", module: "Modules 1-4" },
  { code: "BCS405A", scheme: "2022 Scheme", sem: 4, title: "Discrete Mathematical Structures", dept: "CSE", module: "Modules 1-4" },
  { code: "BCS304", scheme: "2022 Scheme", sem: 3, title: "Data Structures and Applications — Complexity and Analysis Reference", dept: "CSE", module: "All modules" },
  { code: "BCS303", scheme: "2022 Scheme", sem: 3, title: "Operating Systems — Quantitative Reference", dept: "CSE", module: "All modules" },
  { code: "BEC304", scheme: "2022 Scheme", sem: 3, title: "Network Analysis", dept: "ECE", module: "Modules 1-4" },
  { code: "BEC403", scheme: "2022 Scheme", sem: 4, title: "Control Systems", dept: "ECE", module: "Modules 1-4" },
  { code: "BEE302", scheme: "2022 Scheme", sem: 3, title: "Electric Circuit Analysis", dept: "ECE", module: "Modules 1-4" },
  { code: "BME304", scheme: "2022 Scheme", sem: 3, title: "Basic Thermodynamics", dept: "ME", module: "Modules 1-4" },
  { code: "BME403", scheme: "2022 Scheme", sem: 4, title: "Fluid Mechanics — Key Relations", dept: "ME", module: "Modules 1-3" },
  { code: "BCV301", scheme: "2022 Scheme", sem: 3, title: "Strength of Materials", dept: "ASH", module: "Modules 1-4" },
  { code: "BCIVC103", scheme: "2022 Scheme", sem: 1, title: "Engineering Mechanics (CV Stream)", dept: "ASH", module: "Modules 1-4" },
  { code: "BAI602", scheme: "2022 Scheme", sem: 6, title: "Machine Learning — I: Mathematics and Metrics Reference", dept: "AIML", module: "Modules 1-4" },
  { code: "1BMATCS301", scheme: "2025 Scheme", sem: 3, title: "Probability, Distributions and Statistics (CSE Stream)", dept: "ASH", module: "Modules 1-4" },
  { code: "1BMATEE301", scheme: "2025 Scheme", sem: 3, title: "Complex Analysis, Transform Techniques and Numerical Methods (EEE Stream)", dept: "ECE", module: "Modules 1-4" },
  { code: "1BMATEC301", scheme: "2025 Scheme", sem: 3, title: "Transform Techniques and Optimization Techniques (ECE Stream)", dept: "ECE", module: "Modules 1-4" },
  { code: "1BMATCV301", scheme: "2025 Scheme", sem: 3, title: "Probability and Statistics (CV Stream)", dept: "ASH", module: "Modules 1-4" },
  { code: "1BMATM301", scheme: "2025 Scheme", sem: 3, title: "Transforms and Statistics (ME Stream)", dept: "ME", module: "Modules 1-4" },
  { code: "1BCS305", scheme: "2025 Scheme", sem: 3, title: "Data Structures and Applications — Complexity and Analysis Reference", dept: "CSE", module: "All modules" },
];

const CIRCULAR = {
  title: "Official VTU Circular — 2025 Scheme Formula Handbooks (Semesters 1-4)",
  description:
    "VTU registrar's circular Ref: VTU/BGM/1071/2026-27/4578 listing the Formula Handbooks prescribed under the 2025 Scheme: Applied Mathematics (1BMATx101/201), Applied Chemistry (1BCHEX102), Applied Physics (1BPHYX102), Fundamentals of Electronics & Communication (1BESC104C/204C), Electronics & Communication Engineering (1BECE105/205), Electrical Engineering (1BBEE105/205), Introduction to Electrical Engineering (1BESC104B/204B), plus the Third and Fourth Semester Mathematics handbooks. The prescribed handbooks are supplied in printed form through colleges; this circular documents which courses have them. It is an official VTU circular, not a formula handbook itself.",
  link: "https://vtu.ac.in/wp-content/uploads/2026/11/4578-Formula-Handbook-Mathes-.pdf",
};

async function main() {
  const uploader = await db.user.findFirst({
    where: { loginId: "LIB001", role: "LIBRARIAN" },
    select: { id: true },
  });
  if (!uploader) throw new Error("LIB001 librarian not found");
  const depts = await db.department.findMany({ select: { id: true, code: true } });
  const deptId = Object.fromEntries(depts.map((d) => [d.code, d.id]));

  let inserted = 0;
  for (const s of SHEETS) {
    const link = `/revision-sheets/${s.scheme === "2022 Scheme" ? "2022" : "2025"}/${s.code}.pdf`;
    const exists = await db.digitalResource.findFirst({ where: { link }, select: { id: true } });
    if (exists) {
      console.log("skip:", s.code);
      continue;
    }
    // link to the official Subject row when the 2022-scheme course has one
    const subject = s.scheme === "2022 Scheme"
      ? await db.subject.findFirst({
          where: { code: s.code, scheme: "2022 Scheme" },
          select: { id: true },
        })
      : null;
    await db.digitalResource.create({
      data: {
        title: `${s.code} · ${s.title} — CampusShelf Revision Sheet`,
        description:
          `Original CampusShelf revision sheet for ${s.title} (${s.code}, ${s.scheme}, Semester ${s.sem}). ` +
          "Concise formula reference compiled by CampusShelf from the topics of the official VTU scheme and syllabus documents — each formula is listed with its symbols and units and the module it belongs to. This is a CampusShelf study aid, not an official VTU Formula Handbook.",
        type: "FORMULA_SHEET",
        departmentId: deptId[s.dept],
        semester: s.sem,
        subjectId: subject?.id ?? null,
        subjectCode: s.code,
        module: s.module,
        link,
        uploadedById: uploader.id,
        verifiedById: uploader.id,
        verifiedAt: new Date(),
        status: "APPROVED",
        isSample: false,
        verificationStatus: "VERIFIED",
        lastChecked: new Date(),
        documentType: "EXTERNAL_PDF",
        scheme: s.scheme,
        sourceName: "CampusShelf",
        sourceUrl: link,
      },
    });
    inserted += 1;
    console.log("inserted:", s.code);
  }

  const circ = await db.digitalResource.findFirst({ where: { link: CIRCULAR.link }, select: { id: true } });
  if (!circ) {
    await db.digitalResource.create({
      data: {
        title: CIRCULAR.title,
        description: CIRCULAR.description,
        type: "FORMULA_SHEET",
        departmentId: deptId["ASH"],
        semester: 1,
        subjectId: null,
        subjectCode: null,
        module: null,
        link: CIRCULAR.link,
        uploadedById: uploader.id,
        verifiedById: uploader.id,
        verifiedAt: new Date(),
        status: "APPROVED",
        isSample: false,
        verificationStatus: "VERIFIED",
        lastChecked: new Date(),
        documentType: "EXTERNAL_PDF",
        scheme: "2025 Scheme",
        sourceName: "VTU – Official University Source",
        sourceUrl: "https://vtu.ac.in/wp-content/uploads/2026/11/4578-Formula-Handbook-Mathes-.pdf",
      },
    });
    inserted += 1;
    console.log("inserted: 4578 circular");
  } else {
    console.log("skip: 4578 circular");
  }
  console.log(`done — ${inserted} new formula resource(s)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
