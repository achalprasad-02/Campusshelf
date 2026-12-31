"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Minus,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookCover, fmtDateTime } from "./ui";
import { useApp } from "./context";
import type {
  BookCardData,
  ConversationContext,
  NewsCardData,
  PaperCardData,
  ProjectCardData,
  ResourceCardData,
} from "@/app/api/assistant/route";

type ChatMessage = {
  id: string;
  role: "assistant" | "user";
  text: string;
  books?: BookCardData[];
  relatedBooks?: BookCardData[];
  resources?: ResourceCardData[];
  papers?: PaperCardData[];
  projects?: ProjectCardData[];
  news?: NewsCardData[];
  followUps?: string[];
  failed?: boolean;
  retryQuestion?: string;
};

const STARTER_QUESTIONS = [
  "What can I find in CampusShelf?",
  "Show me the latest national news.",
  "How can I borrow or reserve a book?",
  "Where can I find VTU question papers?",
  "What resources are available in the Digital Library?",
  "Explain how the Library Guide works.",
];

const WELCOME_MSG: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hi! I am CampusShelf Assistant. Ask me about library rules, books, subject codes, Digital Library notes, VTU question papers, projects, or today's news.",
};

function MascotIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      {/* Cute book-robot mascot in teal & ivory */}
      <rect x="6" y="7" width="24" height="22" rx="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.9" />
      <path d="M18 3.5V7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="18" cy="3" r="1.6" fill="#e78f78" />
      <circle cx="13.5" cy="16" r="1.9" fill="currentColor" />
      <circle cx="22.5" cy="16" r="1.9" fill="currentColor" />
      <path d="M13.5 21.5C15 23.2 21 23.2 22.5 21.5" stroke="#e78f78" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M10 29V30.8M26 29V30.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export default function AssistantWidget() {
  const { navigate } = useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MSG]);
  const [context, setContext] = useState<ConversationContext>({});
  const [pointerInside, setPointerInside] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevBodyOverflow = useRef<string | null>(null);

  // Smoothly auto-scroll to the newest message inside the chat container only
  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTo({
        top: listRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, open, busy]);

  // Auto-resize textarea up to 4 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [input]);

  // Lock background webpage scroll while chat is open on mobile OR interacted with on desktop,
  // and cleanly restore previous overflow when closed or unmounted.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const shouldLock = open && (isMobile || pointerInside);

    if (shouldLock) {
      if (prevBodyOverflow.current === null) {
        prevBodyOverflow.current = document.body.style.overflow;
      }
      document.body.style.overflow = "hidden";
    } else if (prevBodyOverflow.current !== null) {
      document.body.style.overflow = prevBodyOverflow.current;
      prevBodyOverflow.current = null;
    }

    return () => {
      if (prevBodyOverflow.current !== null) {
        document.body.style.overflow = prevBodyOverflow.current;
        prevBodyOverflow.current = null;
      }
    };
  }, [open, pointerInside]);

  const resetChat = () => {
    setMessages([WELCOME_MSG]);
    setContext({});
    setInput("");
    setConfirmClear(false);
  };

  const copyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const sendQuestion = async (rawText: string, opts?: { replaceFailedId?: string }) => {
    const text = rawText.trim();
    if (!text || busy) return;

    setConfirmClear(false);
    if (opts?.replaceFailedId) {
      setMessages((prev) => prev.filter((m) => m.id !== opts.replaceFailedId));
    } else {
      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
    }
    setBusy(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, context }),
      });
      const data = (await res.json()) as {
        reply?: string;
        error?: string;
        books?: BookCardData[];
        relatedBooks?: BookCardData[];
        resources?: ResourceCardData[];
        papers?: PaperCardData[];
        projects?: ProjectCardData[];
        news?: NewsCardData[];
        followUps?: string[];
        context?: ConversationContext;
      };

      if (data.context) setContext(data.context);

      const assistantMsg: ChatMessage =
        res.ok && data.reply
          ? {
              id: `a-${Date.now()}`,
              role: "assistant",
              text: data.reply,
              books: data.books,
              relatedBooks: data.relatedBooks,
              resources: data.resources,
              papers: data.papers,
              projects: data.projects,
              news: data.news,
              followUps: data.followUps,
            }
          : {
              id: `a-${Date.now()}`,
              role: "assistant",
              text:
                data.error ||
                "Sorry, I could not generate a response right now. Please retry or contact the librarian.",
              failed: true,
              retryQuestion: text,
            };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: "I could not reach the assistant service. Check your connection and retry.",
          failed: true,
          retryQuestion: text,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const renderBookCard = (b: BookCardData) => (
    <div key={b.id} className="flex items-center gap-2.5 rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-soft">
      <BookCover book={{ title: b.title, author: b.author, coverImage: b.coverImage }} className="aspect-[3/4] w-10 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold text-ink">{b.title}</p>
        <p className="truncate text-[11px] text-ink-soft">{b.author}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {b.subjectCode ? (
            <Badge variant="outline" className="h-4 border-teal-action/30 bg-teal-tint px-1.5 text-[10px] text-teal-deep">
              {b.subjectCode}
            </Badge>
          ) : b.departmentCode ? (
            <Badge variant="outline" className="h-4 border-teal-action/30 bg-teal-tint px-1.5 text-[10px] text-teal-deep">
              {b.departmentCode}
            </Badge>
          ) : null}
          <span className={`text-[10px] font-semibold ${b.availableCopies > 0 ? "text-emerald-700" : "text-coral-deep"}`}>
            {b.availableCopies > 0 ? `${b.availableCopies}/${b.totalCopies} available` : "Checked out"}
          </span>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 shrink-0 border-teal-action/40 px-2 text-[11px] text-teal-action hover:bg-teal-tint"
        onClick={() => navigate({ name: "book", bookId: b.id })}
      >
        View Book
      </Button>
    </div>
  );

  const hasConversation = messages.length > 1;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 sm:bottom-5 sm:right-5"
      onMouseEnter={() => setPointerInside(true)}
      onMouseLeave={() => setPointerInside(false)}
      onTouchStart={() => setPointerInside(true)}
    >
      {open ? (
        <section
          aria-label="CampusShelf Assistant"
          className="flex h-[min(580px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-teal-deep/20 bg-panel shadow-teal-lift sm:w-[390px] sm:max-w-[390px]"
        >
          {/* Fixed Header */}
          <header className="teal-nav flex shrink-0 items-center justify-between gap-2 px-4 py-3 text-mist">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-mist">
                <MascotIcon className="h-6 w-6" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold leading-tight text-white">CampusShelf Assistant</h2>
                <p className="text-[11px] text-mist/75">Library &amp; Academic Help</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!hasConversation || busy}
                onClick={() => setConfirmClear(true)}
                aria-label="New chat"
                title="Clear / New chat"
                className="rounded-lg p-1.5 text-mist/80 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPointerInside(false);
                  setOpen(false);
                }}
                aria-label="Minimise CampusShelf Assistant"
                title="Minimise"
                className="rounded-lg p-1.5 text-mist/80 transition hover:bg-white/10 hover:text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPointerInside(false);
                  setOpen(false);
                }}
                aria-label="Close CampusShelf Assistant"
                title="Close"
                className="rounded-lg p-1.5 text-mist/80 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Clear Chat Confirmation Bar */}
          {confirmClear ? (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-coral/30 bg-coral-tint px-3.5 py-2 text-xs text-coral-deep">
              <span className="font-medium">Clear this conversation?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-coral/30 bg-panel px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-mist"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={resetChat}
                  className="rounded-md bg-coral-deep px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
                >
                  Clear Chat
                </button>
              </div>
            </div>
          ) : null}

          {/* Independently Scrolling Conversation Area */}
          <div
            ref={listRef}
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            style={{ overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}
            className="cs-scroll-teal min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-mist/60 p-3.5"
          >
            {messages.map((m, idx) => {
              const isLast = idx === messages.length - 1;
              return (
                <div key={m.id} className="space-y-2">
                  <div className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                    <div
                      className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                        m.role === "user"
                          ? "rounded-br-sm bg-teal-action text-white"
                          : m.failed
                            ? "rounded-bl-sm border border-coral/40 bg-coral-tint text-coral-deep"
                            : "rounded-bl-sm border border-teal-deep/10 bg-panel text-ink shadow-teal-soft"
                      }`}
                    >
                      {m.text}
                    </div>

                    {/* Assistant Message Actions: Copy or Retry */}
                    {m.role === "assistant" && m.id !== "welcome" ? (
                      <div className="mt-1 flex items-center gap-2 px-1">
                        {!m.failed ? (
                          <button
                            type="button"
                            onClick={() => void copyMessage(m.id, m.text)}
                            className="inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-soft transition hover:text-teal-action"
                            aria-label="Copy assistant response"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-700" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy
                              </>
                            )}
                          </button>
                        ) : m.retryQuestion ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void sendQuestion(m.retryQuestion!, { replaceFailedId: m.id })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-coral-deep hover:underline disabled:opacity-50"
                          >
                            <RefreshCw className="h-3 w-3" /> Retry
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Exact / Matched Book Cards */}
                  {m.books && m.books.length > 0 ? (
                    <div className="space-y-1.5">
                      {m.books.map(renderBookCard)}
                    </div>
                  ) : null}

                  {/* Related Book Cards (shown separately when no exact match) */}
                  {m.relatedBooks && m.relatedBooks.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-soft">Closest related books</p>
                      {m.relatedBooks.map(renderBookCard)}
                    </div>
                  ) : null}

                  {/* Academic Resources */}
                  {m.resources && m.resources.length > 0 ? (
                    <div className="space-y-1.5">
                      {m.resources.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-soft">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                              <BookOpen className="h-3.5 w-3.5 shrink-0 text-teal-action" />
                              <span className="truncate">{r.title}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-ink-soft">
                              {r.type}{r.subjectCode ? ` · ${r.subjectCode}` : ""}{r.semester ? ` · Sem ${r.semester}` : ""}{r.scheme ? ` · ${r.scheme}` : ""}
                            </p>
                          </div>
                          {!r.isSample && r.link ? (
                            <a
                              href={r.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-action/40 px-2 text-[11px] font-medium text-teal-action hover:bg-teal-tint"
                            >
                              Open <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">Desk only</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Question Papers */}
                  {m.papers && m.papers.length > 0 ? (
                    <div className="space-y-1.5">
                      {m.papers.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-soft">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-teal-action" />
                              <span className="truncate">{p.title}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-ink-soft">
                              {p.type}{p.subjectCode ? ` · ${p.subjectCode}` : ""} · Sem {p.semester}{p.year ? ` · ${p.year}` : ""}
                            </p>
                          </div>
                          {!p.isSample && p.link ? (
                            <a
                              href={p.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-action/40 px-2 text-[11px] font-medium text-teal-action hover:bg-teal-tint"
                            >
                              Open <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Archive Projects */}
                  {m.projects && m.projects.length > 0 ? (
                    <div className="space-y-1.5">
                      {m.projects.map((pr) => (
                        <div key={pr.id} className="flex items-center justify-between gap-2 rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-soft">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-teal-action" />
                              <span className="truncate">{pr.title}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-ink-soft">
                              {pr.academicYear} · {pr.sourceLabel}
                            </p>
                          </div>
                          <a
                            href={pr.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-action/40 px-2 text-[11px] font-medium text-teal-action hover:bg-teal-tint"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* News & Insights Articles */}
                  {m.news && m.news.length > 0 ? (
                    <div className="space-y-1.5">
                      {m.news.map((n) => (
                        <article key={n.id} className="rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-soft">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="h-4 border-teal-action/30 bg-teal-tint px-1.5 text-[10px] text-teal-deep">
                              <Newspaper className="mr-1 h-2.5 w-2.5" />
                              {n.category}
                            </Badge>
                            <span className="truncate text-[10px] font-medium text-ink-soft">{n.sourceName}</span>
                          </div>
                          <p className="mt-1.5 text-xs font-bold leading-snug text-ink">{n.title}</p>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-soft">{n.summary}</p>
                          <div className="mt-2 flex items-center justify-between gap-2 border-t border-teal-deep/10 pt-1.5 text-[10px] text-ink-soft">
                            <span>{fmtDateTime(n.publishedAt)}</span>
                            <a
                              href={n.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-teal-action hover:text-teal-action-dark"
                            >
                              Read More <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : null}

                  {/* Suggested Follow-ups */}
                  {isLast && m.role === "assistant" && m.followUps && m.followUps.length > 0 && !busy ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {m.followUps.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          onClick={() => void sendQuestion(fq)}
                          className="rounded-full border border-teal-action/30 bg-panel px-2.5 py-1 text-[11px] font-medium text-teal-action transition hover:bg-teal-tint"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {busy ? (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-teal-deep/10 bg-panel px-3.5 py-2 text-xs text-ink-soft shadow-teal-soft">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-action" />
                  Assistant is typing…
                </div>
              </div>
            ) : null}

            {/* Starter questions (hidden once conversation starts) */}
            {messages.length === 1 ? (
              <div className="pt-1">
                <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                  <Sparkles className="h-3 w-3 text-coral-deep" /> Suggested questions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={busy}
                      onClick={() => void sendQuestion(q)}
                      className="rounded-full border border-teal-action/30 bg-panel px-2.5 py-1 text-left text-[11px] font-medium text-teal-action transition hover:bg-teal-tint hover:text-teal-action-dark disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Fixed Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex shrink-0 items-end gap-2 border-t border-teal-deep/10 bg-panel p-2.5"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion(input);
                }
              }}
              placeholder="Ask about books, news, rules… (Enter to send)"
              disabled={busy}
              className="max-h-24 min-h-[36px] flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:text-sm"
              aria-label="Ask CampusShelf Assistant"
            />
            <Button
              type="submit"
              size="icon"
              disabled={busy || !input.trim()}
              className="h-9 w-9 shrink-0 bg-teal-action text-white hover:bg-teal-action-dark disabled:opacity-50"
              aria-label="Send question"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open CampusShelf Assistant"
          title="CampusShelf Assistant"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-teal-action text-ivory shadow-teal-lift transition-transform duration-200 hover:scale-105 hover:bg-teal-action-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral sm:h-13 sm:w-13"
        >
          <MascotIcon className="h-7 w-7" />
        </button>
      )}
    </div>
  );
}
