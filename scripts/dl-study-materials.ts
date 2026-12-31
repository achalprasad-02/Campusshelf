/**
 * Digital Library catalogue migration — "Model Question Papers and Digital
 * Library Updates" task (PART C/F).
 *
 * What this does (data only — no UI changes):
 *   1. Retypes the five "VTU 2022 Scheme & Syllabus" official PDFs from the
 *      generic PDF type to SYLLABUS so the new "Syllabus & Scheme" category
 *      surfaces them (records are updated, never deleted).
 *   2. Retypes the scheme/regulation portals (Scheme & Syllabus portal, Study
 *      Materials portal, MCA Programme Regulations) to SYLLABUS.
 *   3. Retypes the "Official VTU Model Question Papers" portal link to
 *      QUESTION_PAPER so the Digital Library no longer duplicates the
 *      Question Papers section (the record stays in the database).
 *   4. Backfills the new `scheme` column for scheme-level documents.
 *   5. Inserts eight starter study materials harvested from VTU's official
 *      study-material page (https://vtu.ac.in/en/study-material/). Every URL
 *      was fetched before insertion and returned HTTP 200 with content-type
 *      application/pdf on the vtu.ac.in server. No invented links, no
 *      placeholder files.
 *
 * The VTU e-Learning Centre (elearning.vtu.ac.in) was inspected separately but
 * is not reachable from this environment, so no document from that portal
 * could be verified — per the honesty rules, nothing from it is inserted
 * (the existing NEEDS_VERIFICATION portal row is left untouched).
 *
 * Run once:  bun scripts/dl-study-materials.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const STUDY_MATERIAL_PAGE = "https://vtu.ac.in/en/study-material/";

async function main() {
  const uploader = await db.user.findFirst({
    where: { loginId: "LIB001", role: "LIBRARIAN" },
    select: { id: true },
  });
  if (!uploader) throw new Error("LIB001 librarian not found — cannot attribute uploads");

  /* ---- 1 + 4: syllabus scheme PDFs → SYLLABUS, tagged 2022 Scheme ---- */
  const syllabusPdfs = await db.digitalResource.updateMany({
    where: { type: "PDF", title: { contains: "Scheme & Syllabus" } },
    data: { type: "SYLLABUS", scheme: "2022 Scheme", lastChecked: new Date() },
  });
  console.log(`syllabus PDFs retyped: ${syllabusPdfs.count}`);

  /* ---- 2: scheme/regulation portals → SYLLABUS ---- */
  const portalTitles = [
    "Official VTU Scheme & Syllabus Portal",
    "Official VTU Study Materials",
    "MCA Programme Regulations",
  ];
  const portals = await db.digitalResource.updateMany({
    where: { type: "REFERENCE_LINK", title: { in: portalTitles } },
    data: { type: "SYLLABUS", lastChecked: new Date() },
  });
  console.log(`portals retyped to SYLLABUS: ${portals.count}`);

  /* ---- 3: model-QP portal link leaves the Digital Library catalogue ---- */
  const qpPortal = await db.digitalResource.updateMany({
    where: { title: { contains: "Official VTU Model Question Papers" } },
    data: { type: "QUESTION_PAPER", lastChecked: new Date() },
  });
  console.log(`model-QP portal retyped to QUESTION_PAPER: ${qpPortal.count}`);

  /* ---- 5: verified starter study materials from the official page ---- */
  const ash = await db.department.findFirst({ where: { code: "ASH" }, select: { id: true } });
  const idt = await db.subject.findFirst({
    where: { code: "BIDTK258", scheme: "2022 Scheme" },
    select: { id: true, semester: true, departmentId: true, name: true },
  });
  const sfh = await db.subject.findFirst({
    where: { code: "BSFHK258", scheme: "2022 Scheme" },
    select: { id: true, semester: true, departmentId: true, name: true },
  });

  type NewResource = {
    title: string;
    description: string;
    type: string;
    departmentId: string;
    semester: number;
    subjectId: string | null;
    module: string | null;
    link: string;
    documentType: string;
    scheme: string | null;
    sourceName: string;
    sourceUrl: string;
  };

  const ASH_ID = ash!.id;
  const records: NewResource[] = [
    {
      title: "Formula Handbook for Mathematics — Semesters 1 & 2 (2022 Scheme)",
      description:
        "Official VTU formula handbook covering the Mathematics-I and Mathematics-II first-year curriculum (2022 Scheme).",
      type: "FORMULA_SHEET",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/wp-content/uploads/2023/05/Sealed-E-version-Mathematics-Handbook-for-I-II-Semester-22-Scheme.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Formula Handbook for Physics — Semesters 1 & 2 (2022 Scheme)",
      description:
        "Official VTU applied-physics formula handbook for the first-year physics curriculum (2022 Scheme).",
      type: "FORMULA_SHEET",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/wp-content/uploads/2023/05/Sealed-E-version-Applied-Physics-Hand-Book-VTU-2022-23-1.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Formula Handbook for Chemistry — Semesters 1 & 2 (2022 Scheme)",
      description:
        "Official VTU engineering-chemistry formula handbook for the first-year chemistry curriculum (2022 Scheme).",
      type: "FORMULA_SHEET",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/wp-content/uploads/2023/05/Sealed-E-version-Engg-Chemistry-Handbook-for-I-II-Semester-22-Sheme.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Formula Handbook for Electrical & Electronics Engineering — Semesters 1 & 2 (2022 Scheme)",
      description:
        "Official VTU formula book for the first-year electrical & electronics engineering curriculum (2022 Scheme).",
      type: "FORMULA_SHEET",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/wp-content/uploads/2023/05/Sealed-E-version-EEE-Formula-Book.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Mathematics I & II — Official VTU Study Material",
      description:
        "Official VTU study material covering the Mathematics-I and Mathematics-II first-year syllabus.",
      type: "NOTES",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/pdf/sm/math12.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Applied Physics — Official VTU Study Material",
      description:
        "Official VTU study material for the first-year Applied Physics syllabus (2022 Scheme).",
      type: "NOTES",
      departmentId: ASH_ID,
      semester: 1,
      subjectId: null,
      module: null,
      link: "https://vtu.ac.in/pdf/sm/appliedphy.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: "2022 Scheme",
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Innovation and Design Thinking — Official VTU Study Material",
      description:
        "Official VTU study material for Innovation and Design Thinking (BIDTK258, 2022 Scheme).",
      type: "NOTES",
      departmentId: idt!.departmentId,
      semester: idt!.semester,
      subjectId: idt!.id,
      module: null,
      link: "https://vtu.ac.in/pdf/sm/idt.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: null, // scheme comes from the mapped subject row
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
    {
      title: "Scientific Foundations of Health (SFH) — Official VTU Study Material",
      description:
        "Official VTU study material for Scientific Foundations of Health (BSFHK258, 2022 Scheme).",
      type: "NOTES",
      departmentId: sfh!.departmentId,
      semester: sfh!.semester,
      subjectId: sfh!.id,
      module: null,
      link: "https://vtu.ac.in/pdf/sm/sfh.pdf",
      documentType: "EXTERNAL_PDF",
      scheme: null, // scheme comes from the mapped subject row
      sourceName: "VTU – Official University Source",
      sourceUrl: STUDY_MATERIAL_PAGE,
    },
  ];

  let inserted = 0;
  for (const r of records) {
    const exists = await db.digitalResource.findFirst({
      where: { link: r.link, type: r.type },
      select: { id: true },
    });
    if (exists) {
      console.log(`skip (already present): ${r.title}`);
      continue;
    }
    await db.digitalResource.create({
      data: {
        ...r,
        uploadedById: uploader.id,
        verifiedById: uploader.id,
        verifiedAt: new Date(),
        status: "APPROVED",
        isSample: false,
        verificationStatus: "VERIFIED",
        lastChecked: new Date(),
      },
    });
    inserted += 1;
    console.log(`inserted: ${r.title}`);
  }
  console.log(`done — ${inserted} new verified study material(s)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
