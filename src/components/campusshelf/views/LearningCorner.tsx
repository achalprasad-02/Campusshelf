"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen, CheckCircle2, ExternalLink, Lightbulb, Newspaper, Puzzle,
  RotateCcw, Trophy, XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { SectionTitle } from "../ui";

/* ============ Static content (no backend needed) ============ */

type QuizSubject = "CS" | "ECE" | "EEE" | "ME" | "Civil";
type SubjectFilter = "All" | QuizSubject;

type QuizQuestion = {
  subject: QuizSubject;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

type RunQuestion = {
  subject: QuizSubject;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

const QUIZ_LENGTH = 8;

const QUIZ_BANK: QuizQuestion[] = [
  {
    subject: "CS",
    question: "Big-O notation primarily describes how an algorithm's resource needs grow with respect to what?",
    options: ["Input size", "Programming language used", "Number of test cases", "Processor clock speed"],
    answerIndex: 0,
    explanation: "Big-O characterises the growth of time or memory usage as the input size increases, independent of hardware or language.",
  },
  {
    subject: "CS",
    question: "Which data structure follows Last-In-First-Out (LIFO) ordering?",
    options: ["Queue", "Stack", "Linked list", "Binary heap"],
    answerIndex: 1,
    explanation: "A stack pushes and pops from the same end, so the most recently added element is removed first (LIFO).",
  },
  {
    subject: "CS",
    question: "In SQL, which clause filters groups after aggregation with GROUP BY?",
    options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
    answerIndex: 1,
    explanation: "WHERE filters individual rows before grouping; HAVING filters the aggregated groups afterwards.",
  },
  {
    subject: "CS",
    question: "What is the worst-case time complexity of binary search on a sorted array of n elements?",
    options: ["O(1)", "O(n)", "O(log n)", "O(n log n)"],
    answerIndex: 2,
    explanation: "Each comparison halves the remaining search space, giving logarithmic time in the worst case.",
  },
  {
    subject: "CS",
    question: "Which normal form removes transitive dependencies between non-key attributes?",
    options: ["First normal form (1NF)", "Second normal form (2NF)", "Third normal form (3NF)", "Boyce-Codd normal form is unrelated to dependencies"],
    answerIndex: 2,
    explanation: "3NF requires every non-key attribute to depend only on the candidate key, eliminating transitive dependencies.",
  },
  {
    subject: "CS",
    question: "Which transport-layer protocol guarantees ordered, reliable delivery?",
    options: ["UDP", "IP", "TCP", "ICMP"],
    answerIndex: 2,
    explanation: "TCP provides sequencing, acknowledgements and retransmission; UDP is connectionless and does not guarantee delivery.",
  },
  {
    subject: "ECE",
    question: "According to Ohm's law, if voltage is V and resistance is R, the current is given by:",
    options: ["V x R", "V / R", "R / V", "V squared / R"],
    answerIndex: 1,
    explanation: "Ohm's law states V = I x R, so the current I equals V divided by R.",
  },
  {
    subject: "ECE",
    question: "A p-n junction diode conducts current most readily when it is:",
    options: ["Reverse biased", "Forward biased", "Unbiased", "Connected in series with a capacitor"],
    answerIndex: 1,
    explanation: "In forward bias the depletion region narrows and majority carriers cross the junction, allowing conduction.",
  },
  {
    subject: "ECE",
    question: "Which of these logic gates is called a universal gate because any Boolean function can be built from it alone?",
    options: ["AND", "OR", "XOR", "NAND"],
    answerIndex: 3,
    explanation: "NAND (and NOR) are universal: combinations of NAND gates can realise NOT, AND, OR and any other gate.",
  },
  {
    subject: "ECE",
    question: "By the Nyquist sampling theorem, to reconstruct a signal whose highest frequency is f_max, the minimum sampling rate is:",
    options: ["f_max", "1.5 x f_max", "2 x f_max", "4 x f_max"],
    answerIndex: 2,
    explanation: "The Nyquist rate is twice the highest frequency component; sampling below it causes aliasing.",
  },
  {
    subject: "EEE",
    question: "The SI unit of electrical power is the:",
    options: ["Volt", "Ampere", "Watt", "Joule"],
    answerIndex: 2,
    explanation: "Power is energy per unit time, measured in watts; a joule is the unit of energy itself.",
  },
  {
    subject: "EEE",
    question: "A transformer transfers electrical energy between circuits using the principle of:",
    options: ["Mutual induction", "Electrostatic attraction", "Photoelectric emission", "Thermionic emission"],
    answerIndex: 0,
    explanation: "A changing current in the primary winding creates a changing magnetic flux that induces a voltage in the secondary winding.",
  },
  {
    subject: "EEE",
    question: "The power factor of a purely resistive AC load is:",
    options: ["Zero", "0.5 lagging", "Unity (1)", "Infinity"],
    answerIndex: 2,
    explanation: "In a purely resistive load, voltage and current are in phase, so the phase angle is zero and the power factor is 1.",
  },
  {
    subject: "EEE",
    question: "In a balanced three-phase star (Y) connection, the relationship between line voltage V_L and phase voltage V_Ph is:",
    options: ["V_L = V_Ph", "V_L = sqrt(3) x V_Ph", "V_L = V_Ph / sqrt(3)", "V_L = 3 x V_Ph"],
    answerIndex: 1,
    explanation: "In a star connection the line voltage is root-three times the phase voltage, while the line current equals the phase current.",
  },
  {
    subject: "ME",
    question: "The first law of thermodynamics is a statement of the conservation of:",
    options: ["Momentum", "Energy", "Mass", "Entropy"],
    answerIndex: 1,
    explanation: "The first law states that energy cannot be created or destroyed — heat added to a system equals work done plus the change in internal energy.",
  },
  {
    subject: "ME",
    question: "The SI unit of force, named after Isaac Newton, is equivalent to:",
    options: ["kg x m / s", "kg x m / s squared", "kg / m x s", "kg x m squared / s squared"],
    answerIndex: 1,
    explanation: "From F = ma, one newton accelerates one kilogram at one metre per second squared (kg m/s^2).",
  },
  {
    subject: "ME",
    question: "In a four-stroke internal combustion engine, the correct order of strokes is:",
    options: ["Compression, intake, exhaust, power", "Intake, power, compression, exhaust", "Intake, compression, power, exhaust", "Power, intake, exhaust, compression"],
    answerIndex: 2,
    explanation: "The cycle is: intake (air-fuel drawn in), compression (mixture compressed), power (combustion drives the piston), exhaust (gases expelled).",
  },
  {
    subject: "Civil",
    question: "The slump test performed on fresh concrete primarily measures its:",
    options: ["Compressive strength", "Workability (consistency)", "Permeability", "Thermal conductivity"],
    answerIndex: 1,
    explanation: "The slump cone test indicates how workable a fresh mix is — a higher slump means a more fluid consistency.",
  },
  {
    subject: "Civil",
    question: "Reinforced concrete combines concrete's strong compressive capacity with steel's strong:",
    options: ["Tensile capacity", "Insulating capacity", "Elastic limits in compression", "Chemical inertness"],
    answerIndex: 0,
    explanation: "Concrete is strong in compression but weak in tension; embedded steel reinforcement carries the tensile stresses.",
  },
  {
    subject: "Civil",
    question: "Which surveying instrument is primarily used to measure horizontal and vertical angles?",
    options: ["Theodolite", "Barometer", "Hydrometer", "Odometer"],
    answerIndex: 0,
    explanation: "A theodolite measures angles in both horizontal and vertical planes, forming the basis of triangulation surveys.",
  },
];

type TermDef = {
  subject: QuizSubject;
  term: string;
  definition: string;
};

const TERM_BANK: TermDef[] = [
  { subject: "CS", term: "Recursion", definition: "A technique where a function calls itself to solve smaller instances of the same problem." },
  { subject: "CS", term: "Encapsulation", definition: "Bundling data with the methods that operate on it, hiding internal state behind an interface." },
  { subject: "ECE", term: "Modulation", definition: "Varying a carrier wave's amplitude, frequency or phase to encode an information signal." },
  { subject: "ECE", term: "Biasing", definition: "Setting fixed DC voltages and currents in a transistor circuit to establish a stable operating point." },
  { subject: "EEE", term: "Ohm", definition: "The SI unit of electrical resistance; one ohm passes one ampere under one volt." },
  { subject: "EEE", term: "Power factor", definition: "The cosine of the phase angle between voltage and current; a measure of how effectively power is used." },
  { subject: "ME", term: "Moment of inertia", definition: "A body's resistance to rotational acceleration about a given axis, analogous to mass in linear motion." },
  { subject: "ME", term: "Entropy", definition: "A thermodynamic property measuring the dispersal of energy and the unavailability of heat for doing work." },
  { subject: "Civil", term: "Creep", definition: "Slow, permanent deformation of a material subjected to sustained load over a long period." },
  { subject: "Civil", term: "Dead load", definition: "The permanent, static weight of a structure's own members and fixed attachments." },
];

const READING_LINKS = [
  { label: "NPTEL", note: "Video courses and certifications from the IITs and IISc", url: "https://nptel.ac.in" },
  { label: "MIT OpenCourseWare", note: "Free lecture notes, assignments and exams from MIT", url: "https://ocw.mit.edu" },
  { label: "arXiv", note: "Open-access research preprints across science and engineering", url: "https://arxiv.org" },
  { label: "IEEE Open", note: "Open-access IEEE journal articles", url: "https://ieeeaccess.ieee.org/public/open-access" },
];

const NEWS_LINKS = [
  { label: "ScienceDaily", note: "Research news across science, engineering and technology", url: "https://www.sciencedaily.com" },
  { label: "Phys.org", note: "Physics, technology and science news wire", url: "https://phys.org" },
  { label: "The Hindu — Science & Technology", note: "Science and technology coverage from The Hindu", url: "https://www.thehindu.com/sci-tech/" },
];

function shuffle<T>(input: T[]): T[] {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

/* ============ Component ============ */

export default function LearningCorner() {
  return (
    <section className="min-h-full bg-mist py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <SectionTitle
        kicker="Optional practice"
        title="CampusShelf Learning Corner"
        description="Light academic practice between study sessions. The library's core services — books, resources, papers and projects — remain the primary purpose of this platform."
      />

      <div className="card-teal mt-6 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-coral-tint text-coral-deep">
            <Lightbulb className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-ink">A quiet corner for quick revision</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              This section offers a short subject quiz and a terminology matching game built from a
              small built-in bank. It is entirely optional, runs offline in your browser, and nothing here
              is graded or stored. Treat it as a five-minute warm-up, not a syllabus replacement.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <QuizCard />
        <TerminologyCard />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <LinksCard
          icon={<BookOpen className="h-5 w-5" />}
          title="Reading links"
          caption="Approved public academic links"
          links={READING_LINKS}
        />
        <LinksCard
          icon={<Newspaper className="h-5 w-5" />}
          title="Science and technology news"
          caption="Approved public academic links"
          links={NEWS_LINKS}
        />
      </div>
      </div>
    </section>
  );
}

/* ============ Quiz ============ */

function pickRun(subject: SubjectFilter): RunQuestion[] {
  const pool =
    subject === "All" ? QUIZ_BANK : QUIZ_BANK.filter((q) => q.subject === subject);
  return shuffle(pool)
    .slice(0, QUIZ_LENGTH)
    .map((q) => {
      const order = shuffle(q.options.map((_, i) => i));
      return {
        subject: q.subject,
        question: q.question,
        options: order.map((i) => q.options[i]),
        answerIndex: order.indexOf(q.answerIndex),
        explanation: q.explanation,
      };
    });
}

function scoreMessage(score: number, total: number): string {
  const ratio = total > 0 ? score / total : 0;
  if (ratio === 1) return "Flawless run. Consider adding a few tougher questions to your own revision list.";
  if (ratio >= 0.75) return "Strong grasp of the fundamentals. A quick skim of your weaker areas will round it off.";
  if (ratio >= 0.5) return "A solid effort. Revisit the explanations below the questions you missed.";
  if (ratio > 0) return "A fair start. Review the subject notes on the Digital Library shelves and try again.";
  return "Every expert was once a beginner. Start with the Digital Library shelves for this subject.";
}

function QuizCard() {
  const [phase, setPhase] = useState<"start" | "active" | "done">("start");
  const [subject, setSubject] = useState<SubjectFilter>("All");
  const [run, setRun] = useState<RunQuestion[]>([]);
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);

  const start = (subj: SubjectFilter = subject) => {
    setRun(pickRun(subj));
    setQi(0);
    setPicked(null);
    setScore(0);
    setPhase("active");
  };

  const current = run[qi];
  const answered = picked !== null;

  const choose = (idx: number) => {
    if (answered || !current) return;
    setPicked(idx);
    if (idx === current.answerIndex) setScore((s) => s + 1);
  };

  const next = () => {
    if (qi + 1 >= run.length) setPhase("done");
    else {
      setQi((i) => i + 1);
      setPicked(null);
    }
  };

  return (
    <div className="card-teal rounded-xl p-5 lg:col-span-2">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-action text-white">
          <Trophy className="h-5 w-5" />
        </div>
        <div>
          <h3 className="font-display font-bold text-ink">Subject quiz</h3>
          <p className="text-xs text-ink-soft">
            {QUIZ_LENGTH} questions per run, drawn from a built-in bank · not graded, not stored
          </p>
        </div>
      </div>

      {phase === "start" ? (
        <div className="mt-5 rounded-lg border border-dashed border-teal-action/40 p-5">
          <p className="text-sm text-ink-soft">
            Choose a subject area and start a short practice run. Questions are picked at random and
            options are reshuffled every time.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full space-y-1.5 sm:w-56">
              <Label htmlFor="lc-subject">Subject area</Label>
              <Select value={subject} onValueChange={(v) => setSubject(v as SubjectFilter)}>
                <SelectTrigger id="lc-subject" className="h-11 w-full border-teal-deep/20 bg-panel" aria-label="Quiz subject area">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All subjects</SelectItem>
                  <SelectItem value="CS">Computer Science</SelectItem>
                  <SelectItem value="ECE">Electronics</SelectItem>
                  <SelectItem value="EEE">Electrical</SelectItem>
                  <SelectItem value="ME">Mechanical</SelectItem>
                  <SelectItem value="Civil">Civil</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="h-11 bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => start()}>
              Start quiz
            </Button>
          </div>
        </div>
      ) : null}

      {phase === "active" && current ? (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">
              Question {qi + 1} of {run.length}
            </p>
            <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] text-teal-deep">
              {current.subject}
            </Badge>
          </div>
          <Progress className="mt-2 h-1.5" value={((qi + (answered ? 1 : 0)) / run.length) * 100} aria-hidden="true" />

          <p className="mt-4 font-medium leading-relaxed text-ink">{current.question}</p>

          <div className="mt-4 grid gap-2">
            {current.options.map((opt, idx) => {
              const isAnswer = idx === current.answerIndex;
              let cls = "border-teal-deep/15 bg-panel text-ink hover:border-teal-action hover:text-teal-deep";
              if (answered && isAnswer) cls = "border-sage bg-sage/15 text-sage";
              else if (answered && picked === idx) cls = "border-coral-deep bg-coral-tint text-coral-deep";
              else if (answered) cls = "border-teal-deep/10 bg-teal-tint/50 text-ink-soft opacity-70";
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => choose(idx)}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg border px-4 py-2.5 text-left text-sm font-medium transition ${cls}`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-[11px]">
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="flex-1">{opt}</span>
                  {answered && isAnswer ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : null}
                  {answered && picked === idx && !isAnswer ? <XCircle className="h-4 w-4 shrink-0" /> : null}
                </button>
              );
            })}
          </div>

          {answered ? (
            <div className="mt-4 rounded-lg border border-teal-deep/10 bg-aqua/70 p-4">
              <p className="text-sm font-medium text-ink">
                {picked === current.answerIndex ? "Correct." : "Not quite."}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{current.explanation}</p>
              <Button
                className="mt-3 bg-teal-action text-white hover:bg-teal-action-dark"
                onClick={next}
              >
                {qi + 1 >= run.length ? "See results" : "Next question"}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {phase === "done" ? (
        <div className="mt-6 flex flex-col items-center rounded-lg border border-dashed border-teal-action/40 p-8 text-center">
          <Trophy className="h-8 w-8 text-coral" />
          <p className="mt-3 font-display text-4xl font-bold text-coral-gradient">
            {score} / {run.length}
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
            {scoreMessage(score, run.length)}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button variant="outline" className="border-teal-action/40 text-teal-action hover:bg-teal-tint hover:text-teal-deep" onClick={() => { setQi(0); setPicked(null); setScore(0); setPhase("active"); }}>
              <RotateCcw className="mr-2 h-4 w-4" /> Try again
            </Button>
            <Button className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => start()}>
              New questions
            </Button>
            <Button variant="ghost" className="text-ink-soft hover:text-teal-deep" onClick={() => setPhase("start")}>
              Change subject
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ============ Terminology match ============ */

function newRound() {
  const round = shuffle(TERM_BANK).slice(0, 5);
  return { terms: shuffle(round), defs: shuffle([...round]) };
}

function TerminologyCard() {
  const [round, setRound] = useState(() => newRound());
  const { terms, defs } = round;
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [selectedTerm, setSelectedTerm] = useState<number | null>(null);
  const [wrongDef, setWrongDef] = useState<number | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, []);

  const restart = () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setRound(newRound());
    setMatched(new Set());
    setSelectedTerm(null);
    setWrongDef(null);
  };

  const pickTerm = (i: number) => {
    if (matched.has(terms[i].term)) return;
    setSelectedTerm((cur) => (cur === i ? null : i));
    setWrongDef(null);
  };

  const pickDef = (i: number) => {
    if (matched.has(defs[i].term) || selectedTerm === null || wrongDef !== null) return;
    if (defs[i].term === terms[selectedTerm].term) {
      setMatched((prev) => new Set([...prev, defs[i].term]));
      setSelectedTerm(null);
    } else {
      setWrongDef(i);
      flashTimer.current = setTimeout(() => setWrongDef(null), 650);
    }
  };

  const complete = terms.length > 0 && matched.size === terms.length;

  return (
    <div className="card-teal rounded-xl p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-tint text-teal-action">
          <Puzzle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="font-display font-bold text-ink">Terminology match</h3>
          <p className="text-xs text-ink-soft">Pair each term with its correct definition</p>
        </div>
      </div>

      {complete ? (
        <div className="mt-6 flex flex-col items-center rounded-lg border border-dashed border-teal-action/40 p-6 text-center">
          <CheckCircle2 className="h-7 w-7 text-sage" />
          <p className="mt-2 font-display text-xl font-bold text-ink">All pairs matched</p>
          <p className="mt-1 text-sm text-ink-soft">
            Well done — every term found its definition.
          </p>
          <Button variant="outline" className="mt-4 border-teal-action/40 text-teal-action hover:bg-teal-tint hover:text-teal-deep" onClick={restart}>
            <RotateCcw className="mr-2 h-4 w-4" /> Shuffle a new round
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-4 text-xs text-ink-soft">
            Select a term first, then select the definition you think matches it.
            {selectedTerm !== null ? ` Selected: ${terms[selectedTerm].term}.` : ""}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Terms</p>
              <div className="grid gap-2">
                {terms.map((t, i) => {
                  const done = matched.has(t.term);
                  const selected = selectedTerm === i;
                  return (
                    <button
                      key={t.term}
                      type="button"
                      disabled={done}
                      onClick={() => pickTerm(i)}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-sm font-medium transition ${
                        done
                          ? "border-sage bg-sage/15 text-sage"
                          : selected
                            ? "border-teal-action bg-teal-action/10 text-teal-deep"
                            : "border-teal-deep/15 bg-panel text-ink hover:border-teal-action hover:text-teal-deep"
                      }`}
                    >
                      {done ? <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" /> : null}
                      {t.term}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Definitions</p>
              <div className="grid gap-2">
                {defs.map((d, i) => {
                  const done = matched.has(d.term);
                  const wrong = wrongDef === i;
                  return (
                    <button
                      key={d.term}
                      type="button"
                      disabled={done}
                      onClick={() => pickDef(i)}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs leading-relaxed transition ${
                        done
                          ? "border-sage bg-sage/15 text-sage"
                          : wrong
                            ? "border-coral-deep bg-coral-tint text-coral-deep"
                            : "border-teal-deep/15 bg-panel text-ink-soft hover:border-teal-action hover:text-ink"
                      }`}
                    >
                      {done ? <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" /> : null}
                      {d.definition}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-ink-soft">
              Matched {matched.size} of {terms.length}
            </p>
            <Button variant="ghost" size="sm" className="text-teal-action hover:bg-teal-tint hover:text-teal-deep" onClick={restart}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restart
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/* ============ Link cards ============ */

function LinksCard({
  icon,
  title,
  caption,
  links,
}: {
  icon: React.ReactNode;
  title: string;
  caption: string;
  links: { label: string; note: string; url: string }[];
}) {
  const open = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
  return (
    <div className="card-teal rounded-xl p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-tint text-teal-action">
          {icon}
        </div>
        <div>
          <h3 className="font-display font-bold text-ink">{title}</h3>
          <p className="text-xs text-ink-soft">{caption}</p>
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {links.map((l) => (
          <button
            key={l.url}
            type="button"
            onClick={() => open(l.url)}
            className="group flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-teal-deep/15 bg-panel px-3.5 py-2.5 text-left transition hover:border-teal-action"
            aria-label={`Open ${l.label} in a new tab`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{l.label}</span>
              <span className="block truncate text-xs text-ink-soft">{l.note}</span>
            </span>
            <ExternalLink className="h-4 w-4 shrink-0 text-teal-action transition group-hover:text-coral-deep" />
          </button>
        ))}
      </div>
    </div>
  );
}
