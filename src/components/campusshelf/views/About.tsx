"use client";

import {
  ArrowRight,
  BookOpen,
  Database,
  GraduationCap,
  LayoutDashboard,
  LibraryBig,
  LogIn,
  Quote,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "../ui";
import { useApp } from "../context";

const audiences = [
  {
    icon: <GraduationCap className="h-5 w-5" />,
    title: "Students",
    points: ["Search the full catalogue", "Reserve books or join waitlists", "Build a personal digital shelf and wishlist"],
  },
  {
    icon: <LibraryBig className="h-5 w-5" />,
    title: "Librarians",
    points: ["Track every physical copy", "Issue, return and renew loans", "Verify uploaded digital resources"],
  },
  {
    icon: <Settings className="h-5 w-5" />,
    title: "Administrators",
    points: ["Manage accounts and policies", "Curate departments and subjects", "Review audit logs and analytics"],
  },
];

const physicalPoints = [
  "Catalogued by department, subject and syllabus",
  "Every copy carries its own accession number and status",
  "Issue, return and renew handled at the circulation desk",
  "Reservations and waitlists for popular titles",
  "A supervised exchange moves finished books between readers",
];

const digitalPoints = [
  "Verified VTU subjects, codes, credits and module outlines — imported from official VTU documents",
  "Study notes and previous-paper archives indexed from VTU Adda (independent academic resource), with per-link verification",
  "Official model question papers that link straight to the VTU website — shown separately from exam papers",
  "An embedded reader for verified official PDFs, and honest “Resource Not Yet Added” shelves where nothing verified exists",
  "Librarian verification before any college-contributed resource is published",
];

export default function About() {
  const { navigate, session, authLoading } = useApp();

  return (
    <div className="min-h-full bg-mist">
      {/* ---------------- Hero ---------------- */}
      <section className="hero-teal relative overflow-hidden" aria-label="About CampusShelf">
        <div className="hero-grid-teal absolute inset-0" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-action/25 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-3xl fade-in-up">
            <h1 className="font-display text-4xl font-bold leading-tight text-mist sm:text-5xl">
              About <span className="text-coral-gradient">CampusShelf</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-mist/80 sm:text-lg">
              CampusShelf is an integrated academic library platform that brings a college
              catalogue, physical copy tracking, reservations and a verified digital shelf into one
              place — built to show how a modern campus library experience could work end to end.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- What it is & why it exists ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
          <div>
            <SectionTitle
              kicker="The project"
              title="What CampusShelf is, and why it is being developed"
            />
            <p className="mt-4 text-sm leading-relaxed text-ink-soft sm:text-base">
              CampusShelf is an academic library platform designed around the everyday needs of a
              college: a searchable catalogue organised by department and syllabus, a precise record
              of every physical copy on the shelves, and a curated digital library of notes,
              question papers and approved project documentation.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">
              It is being developed as a college project to demonstrate how the physical and
              digital halves of a library can operate as one service. Students get a clear view of
              what is available before they walk to the shelf; librarians get simple tools for
              circulation and verification; administrators get oversight of accounts, policies and
              analytics — the goal is not to replace the librarian, but to make the whole library
              easier to use for everyone.
            </p>
          </div>
          <div className="card-teal rounded-xl p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-coral-tint text-coral-deep">
              <Quote className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              The academic catalogue is real: subject codes, schemes, semesters and module outlines
              come from verified VTU documents and the VTU Adda academic index, with every external
              link checked before it is shown. Only physical copy counts are deliberately
              demonstration values — so the borrowing workflow can be tested honestly.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- Physical + digital integration ---------------- */}
      <section className="aqua-band border-y border-teal-deep/10">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <SectionTitle
            kicker="One platform, two halves"
            title="Physical shelves and a digital library, integrated"
            description="CampusShelf models the complete life of a book on campus — and wraps the same catalogue around a verified digital layer, so both halves stay in step."
          />
          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <div className="card-teal rounded-xl p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-tint text-teal-deep">
                  <LibraryBig className="h-5 w-5" />
                </div>
                <p className="font-display text-lg font-bold text-ink">The physical half</p>
              </div>
              <ul className="mt-4 space-y-2">
                {physicalPoints.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-sm text-ink-soft">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" /> {p}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card-teal rounded-xl p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-coral-tint text-coral-deep">
                  <BookOpen className="h-5 w-5" />
                </div>
                <p className="font-display text-lg font-bold text-ink">The digital half</p>
              </div>
              <ul className="mt-4 space-y-2">
                {digitalPoints.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-sm text-ink-soft">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" /> {p}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Academic purpose */}
          <div className="card-teal mt-4 rounded-xl p-6">
            <p className="flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep">
              <span className="hidden h-[1.5px] w-6 bg-coral/70 sm:block" aria-hidden="true" />
              Academic purpose
              <span className="ornament-coral" aria-hidden="true" />
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">
              Every part of the platform is anchored to academic work: books map to subjects and
              semesters, question papers support exam preparation with topic-level analysis, the
              project archive shows real approaches to departmental project work, and due-date
              reminders build disciplined borrowing habits. The purpose is a library service that
              supports coursework from the first lecture to final submissions — and demonstrates,
              end to end, how such a service could run in a real college.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- Who it serves ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <SectionTitle
          kicker="Who it serves"
          title="Three roles, one shared catalogue"
          align="center"
        />
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {audiences.map((a) => (
            <div key={a.title} className="card-teal rounded-xl p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-action text-white">
                  {a.icon}
                </div>
                <p className="font-display text-lg font-bold text-ink">{a.title}</p>
              </div>
              <ul className="mt-4 space-y-2">
                {a.points.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-sm text-ink-soft">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" /> {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- Designed for the future ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <SectionTitle
          kicker="Designed for the future"
          title="Structured the way a real library works"
        />
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-soft sm:text-base">
          Departments contain subjects, subjects anchor books and resources, and every physical
          copy carries its own accession number and status. Role-based access for students,
          librarians and administrators is already enforced at the API level, so a production
          college could plug in its own account directory and go live with the same workflows
          you see here.
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Badge variant="outline" className="gap-1.5 border-teal-action/30 bg-teal-tint text-teal-deep">
            <Database className="h-3.5 w-3.5" /> Normalised catalogue schema
          </Badge>
          <Badge variant="outline" className="gap-1.5 border-teal-action/30 bg-teal-tint text-teal-deep">
            <Users className="h-3.5 w-3.5" /> Role-based access control
          </Badge>
          <Badge variant="outline" className="gap-1.5 border-teal-action/30 bg-teal-tint text-teal-deep">
            <ShieldCheck className="h-3.5 w-3.5" /> Audit-logged staff actions
          </Badge>
        </div>
      </section>

      {/* ---------------- CTA banner ---------------- */}
      <section className="hero-teal relative overflow-hidden" aria-label="Call to action">
        <div className="hero-grid-teal absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center gap-5 px-4 py-14 text-center sm:px-6">
          <h2 className="font-display text-3xl font-bold text-mist">
            See the catalogue for yourself
          </h2>
          <p className="max-w-xl text-mist/75">
            Browse the shelves, reserve a title or sign in with the demo student account to explore
            the full borrowing workflow.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button
              size="lg"
              className="bg-teal-action font-semibold text-white shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)] ring-1 ring-white/15 transition hover:bg-teal-action-dark active:scale-[0.98]"
              onClick={() => navigate({ name: "explore" })}
            >
              Explore the catalogue <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            {!authLoading ? (
              session ? (
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/25 bg-transparent text-mist hover:bg-white/10 hover:text-white"
                  onClick={() => {
                    if (session.role === "STUDENT") navigate({ name: "student" });
                    else if (session.role === "LIBRARIAN") navigate({ name: "librarian" });
                    else navigate({ name: "admin" });
                  }}
                >
                  <LayoutDashboard className="mr-2 h-4 w-4" />
                  {session.role === "STUDENT"
                    ? "Go to My Dashboard"
                    : session.role === "LIBRARIAN"
                      ? "Go to Librarian Dashboard"
                      : "Go to Admin Dashboard"}
                </Button>
              ) : (
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/25 bg-transparent text-mist hover:bg-white/10 hover:text-white"
                  onClick={() => navigate({ name: "auth", mode: "login" })}
                >
                  <LogIn className="mr-2 h-4 w-4" /> Student login
                </Button>
              )
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
