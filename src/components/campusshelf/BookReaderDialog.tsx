"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

declare global {
  interface Window {
    google?: {
      books?: {
        load: (options?: Record<string, unknown>) => void;
        setOnLoadCallback: (cb: () => void) => void;
        DefaultViewer?: new (element: HTMLElement, options?: Record<string, unknown>) => {
          load: (
            identifier: string | string[],
            notFoundCallback?: () => void,
            successCallback?: () => void,
          ) => void;
          nextPage?: () => void;
          previousPage?: () => void;
          zoomIn?: () => void;
          zoomOut?: () => void;
          resize?: () => void;
          isLoaded?: () => boolean;
        };
      };
    };
  }
}

let googleBooksLoaderPromise: Promise<void> | null = null;

function loadGoogleBooksViewerApi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required"));
  }
  if (window.google?.books?.DefaultViewer) {
    return Promise.resolve();
  }
  if (googleBooksLoaderPromise) {
    return googleBooksLoaderPromise;
  }
  googleBooksLoaderPromise = new Promise<void>((resolve, reject) => {
    const finishLoad = () => {
      try {
        if (!window.google?.books) {
          reject(new Error("Google Books viewer API did not initialize"));
          return;
        }
        if (window.google.books.DefaultViewer) {
          resolve();
          return;
        }
        window.google.books.setOnLoadCallback(() => {
          if (window.google?.books?.DefaultViewer) {
            resolve();
          } else {
            reject(new Error("Google Books DefaultViewer unavailable"));
          }
        });
        window.google.books.load();
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Failed to initialize Google Books viewer"));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-campusshelf-google-books="1"]',
    );
    if (existingScript) {
      if (window.google?.books) {
        finishLoad();
      } else {
        existingScript.addEventListener("load", finishLoad, { once: true });
        existingScript.addEventListener(
          "error",
          () => reject(new Error("Could not load Google Books script")),
          { once: true },
        );
      }
      return;
    }

    const script = document.createElement("script");
    script.src = "https://www.google.com/books/jsapi.js";
    script.async = true;
    script.dataset.campusshelfGoogleBooks = "1";
    script.onload = finishLoad;
    script.onerror = () => {
      googleBooksLoaderPromise = null;
      reject(new Error("Could not load Google Books Embedded Viewer"));
    };
    document.head.appendChild(script);
  });
  return googleBooksLoaderPromise;
}

export type BookReaderTarget = {
  title: string;
  author: string;
  edition?: string | null;
  viewerIdentifier: string;
  embeddedMode: "FULL" | "PARTIAL";
  previewLink?: string | null;
  infoLink?: string | null;
};

export function BookReaderDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: BookReaderTarget | null;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<InstanceType<
    NonNullable<NonNullable<NonNullable<Window["google"]>["books"]>["DefaultViewer"]>
  > | null>(null);

  const [status, setStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      try {
        viewerRef.current?.resize?.();
      } catch {
        /* ignore resize before ready */
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!open || !target) return;
    let cancelled = false;
    setStatus("loading");
    setErrorMessage(null);
    viewerRef.current = null;

    const timer = window.setTimeout(() => {
      if (!cancelled) {
        setStatus((prev) => (prev === "loading" ? "unavailable" : prev));
      }
    }, 15000);

    loadGoogleBooksViewerApi()
      .then(() => {
        if (cancelled || !canvasRef.current || !window.google?.books?.DefaultViewer) return;
        canvasRef.current.innerHTML = "";
        const viewer = new window.google.books.DefaultViewer(canvasRef.current, {
          showLinkChrome: false,
        });
        viewerRef.current = viewer;
        viewer.load(
          target.viewerIdentifier,
          () => {
            if (cancelled) return;
            window.clearTimeout(timer);
            setStatus("unavailable");
            setErrorMessage(
              "Google Books cannot display an embedded preview for this edition in your region or browser.",
            );
          },
          () => {
            if (cancelled) return;
            window.clearTimeout(timer);
            setStatus("ready");
          },
        );
      })
      .catch((err) => {
        if (cancelled) return;
        window.clearTimeout(timer);
        setStatus("error");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Google Books Embedded Viewer could not be loaded.",
        );
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, target]);

  const toggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      /* fullscreen may be blocked by browser policy */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[94vh] w-[97vw] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[92vh] sm:w-[94vw] sm:max-w-[1200px]">
        {target ? (
          <div ref={wrapperRef} className="flex h-full min-h-0 flex-col bg-panel">
            <DialogHeader className="shrink-0 border-b border-teal-deep/15 bg-mist px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenChange(false)}
                      className="h-7 gap-1 px-2 text-xs text-teal-deep hover:bg-teal-tint"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Back to Book Details
                    </Button>
                    <Badge
                      className={
                        target.embeddedMode === "FULL"
                          ? "border-0 bg-sage text-[10.5px] font-semibold text-white"
                          : "border-gold/50 bg-gold/15 text-[10.5px] font-semibold text-gold-deep"
                      }
                      variant={target.embeddedMode === "FULL" ? "default" : "outline"}
                    >
                      <BookOpen className="mr-1 h-3 w-3" />
                      {target.embeddedMode === "FULL"
                        ? "Full Online Access"
                        : "Limited Preview (Publisher Sample)"}
                    </Badge>
                  </div>
                  <DialogTitle className="mt-1.5 truncate font-display text-base text-teal-deep sm:text-lg">
                    {target.title}
                  </DialogTitle>
                  <p className="truncate text-xs text-ink-soft">
                    by {target.author}
                    {target.edition ? ` · ${target.edition}` : ""}
                  </p>
                </div>

                {/* Viewer controls */}
                <div className="flex flex-wrap items-center gap-1.5 pr-7 sm:pr-8">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={status !== "ready"}
                    onClick={() => viewerRef.current?.previousPage?.()}
                    className="h-8 gap-1 border-teal-deep/20 bg-panel px-2.5 text-xs text-teal-deep"
                    title="Previous page"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Prev</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={status !== "ready"}
                    onClick={() => viewerRef.current?.nextPage?.()}
                    className="h-8 gap-1 border-teal-deep/20 bg-panel px-2.5 text-xs text-teal-deep"
                    title="Next page"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={status !== "ready"}
                    onClick={() => viewerRef.current?.zoomOut?.()}
                    className="h-8 w-8 border-teal-deep/20 bg-panel p-0 text-teal-deep"
                    title="Zoom out"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={status !== "ready"}
                    onClick={() => viewerRef.current?.zoomIn?.()}
                    className="h-8 w-8 border-teal-deep/20 bg-panel p-0 text-teal-deep"
                    title="Zoom in"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={toggleFullscreen}
                    className="h-8 w-8 border-teal-deep/20 bg-panel p-0 text-teal-deep"
                    title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                    aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            </DialogHeader>

            {/* Viewer body */}
            <div className="relative min-h-0 flex-1 overflow-hidden bg-slate-100">
              <div
                ref={canvasRef}
                className="h-full w-full"
                style={{ minHeight: "360px" }}
              />

              {status === "loading" ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-panel/90 px-6 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal-action border-t-transparent" />
                  <p className="text-sm font-medium text-teal-deep">
                    Loading Google Books Embedded Viewer…
                  </p>
                  <p className="max-w-md text-xs text-ink-soft">
                    Verifying publisher preview permissions for this edition.
                  </p>
                </div>
              ) : null}

              {status === "unavailable" || status === "error" ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-panel px-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gold/15 text-gold-deep">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-teal-deep">
                    Online preview currently unavailable
                  </h3>
                  <p className="max-w-md text-sm text-ink-soft">
                    {errorMessage ??
                      "This book cannot be embedded right now due to publisher or regional preview restrictions."}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                    {target.previewLink ? (
                      <a
                        href={target.previewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-action px-4 text-sm font-medium text-white transition hover:bg-teal-action-dark"
                      >
                        <ExternalLink className="h-4 w-4" /> Preview on Google Books
                      </a>
                    ) : null}
                    {target.infoLink ? (
                      <a
                        href={target.infoLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-deep/20 bg-mist px-4 text-sm font-medium text-teal-deep transition hover:bg-teal-tint"
                      >
                        <ExternalLink className="h-4 w-4" /> View Book Information
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onOpenChange(false)}
                      className="h-10 gap-1.5 text-ink-soft"
                    >
                      <X className="h-4 w-4" /> Close
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {target.embeddedMode === "PARTIAL" && status === "ready" ? (
              <div className="shrink-0 border-t border-gold/30 bg-gold/10 px-4 py-2 text-xs text-gold-deep">
                Limited preview: only publisher-permitted sample pages are shown here. Check physical copy availability in CampusShelf for the complete textbook.
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
