"use client";

import { useEffect, useState } from "react";
import ModelPapers from "./ModelPapers";
import PyqPapers from "./PyqPapers";
import { LoginRequiredDialog, PageHeader } from "../ui";
import { useApp } from "../context";

type TabCode = "MODEL" | "FINAL";

/* Each category owns a fully self-contained view — model papers open VTU's own
   official PDFs directly, previous papers open each subject's own Google Drive
   folder. The two filter sets never share state. */
const TABS: {
  code: TabCode;
  label: string;
}[] = [
  { code: "MODEL", label: "VTU Model Question Papers" },
  { code: "FINAL", label: "Previous Year Question Papers" },
];

export default function QuestionPapers({ initialTab }: { initialTab?: TabCode }) {
  const [activeTab, setActiveTab] = useState<TabCode>(initialTab ?? "MODEL");
  const { goBack, session, navigate } = useApp();
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginReturnTo, setLoginReturnTo] = useState(`/?view=qp&tab=${initialTab ?? "MODEL"}`);

  useEffect(() => {
    if (initialTab && initialTab !== activeTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, activeTab]);

  const promptLogin = (intendedReturnTo: string) => {
    setLoginReturnTo(intendedReturnTo);
    setLoginOpen(true);
  };

  const selectTab = (tab: TabCode) => {
    if (!session) {
      promptLogin(`/?view=qp&tab=${tab}`);
      return;
    }
    setActiveTab(tab);
    navigate({ name: "qp", tab }, { mode: "replace" });
  };

  return (
    <section className="bg-mist" aria-label="Question Papers">
      {/* Shared page header — same design as the other public archive pages */}
      <PageHeader title="Question Papers" onBack={() => goBack({ name: "landing" })} />

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Two prominent categories — always visible; switching requires login */}
        <div role="tablist" aria-label="Question paper categories" className="grid gap-3 sm:grid-cols-2">
          {TABS.map((t) => {
            const active = activeTab === t.code;
            return (
              <button
                key={t.code}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.code)}
                className={`rounded-xl border px-4 py-3.5 text-left transition ${
                  active
                    ? "border-teal-action bg-teal-action text-white shadow-teal-soft"
                    : "border-teal-deep/10 bg-panel text-ink hover:border-teal-action/40 hover:shadow-teal-soft"
                }`}
              >
                <span className="text-sm font-bold leading-tight sm:text-base">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          {activeTab === "MODEL" ? (
            <ModelPapers onRequireLogin={promptLogin} />
          ) : (
            <PyqPapers onRequireLogin={promptLogin} />
          )}
        </div>
      </div>

      <LoginRequiredDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        returnTo={loginReturnTo}
      />
    </section>
  );
}
