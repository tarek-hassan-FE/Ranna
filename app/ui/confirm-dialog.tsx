"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { cycleDialogFocus } from "./dialog-focus";

type Question = {
  t: (en: string, ar: string) => string;
  title: string;
  text?: string;
  /** Names what happens, e.g. "Remove car". The other button always says "Go back". */
  action: string;
  danger?: boolean;
};
type TextQuestion = Question & { minLength: number; maxLength: number };
type Request = { id: number; question: Question; input?: { minLength: number; maxLength: number }; resolve: (answer: string | null) => void };
type Dialogs = {
  /** True only when the person presses the action button. */
  ask: (question: Question) => Promise<boolean>;
  /** The trimmed text, or null when dismissed. */
  askText: (question: TextQuestion) => Promise<string | null>;
};

const DialogContext = createContext<Dialogs | null>(null);

/** Ranna's replacement for the browser's own confirm and prompt boxes. */
export function useDialogs(): Dialogs {
  const dialogs = useContext(DialogContext);
  if (!dialogs) throw new Error("useDialogs needs DialogProvider");
  return dialogs;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const current = useRef<Request | null>(null);
  const dialogs = useMemo<Dialogs>(() => {
    let id = 0;
    const open = (question: Question, input?: Request["input"]) => new Promise<string | null>(resolve => {
      current.current?.resolve(null);
      current.current = { id: ++id, question, input, resolve };
      setRequest(current.current);
    });
    return {
      ask: async question => await open(question) !== null,
      askText: ({ minLength, maxLength, ...question }) => open(question, { minLength, maxLength }),
    };
  }, []);

  function settle(answered: Request, answer: string | null) {
    if (current.current !== answered) return;
    current.current = null;
    setRequest(null);
    answered.resolve(answer);
  }

  return <DialogContext.Provider value={dialogs}>
    {children}
    {request && <ConfirmDialog key={request.id} request={request} settle={answer => settle(request, answer)}/>}
  </DialogContext.Provider>;
}

function ConfirmDialog({ request: { question, input }, settle }: { request: Request; settle: (answer: string | null) => void }) {
  const { t, title, text, action, danger } = question;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const [value, setValue] = useState("");
  const answer = value.trim();

  useEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    element?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => { element?.close(); document.body.style.overflow = overflow; };
  }, []);

  return <dialog ref={dialog} role="alertdialog" className="confirm-dialog" aria-labelledby={`${id}-title`} aria-describedby={text ? `${id}-text` : undefined}
    onKeyDown={cycleDialogFocus}
    onCancel={event => { event.preventDefault(); settle(null); }}
    onClose={event => { if (!event.currentTarget.open) settle(null); }}
    // Only a press that starts and ends on the backdrop dismisses, so selecting text in the field never does.
    onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
    onClick={event => { if (pressedOutside.current && event.target === event.currentTarget) settle(null); }}>
    <form onSubmit={event => { event.preventDefault(); settle(answer); }}>
      <h2 id={`${id}-title`}>{title}</h2>
      {text && <p id={`${id}-text`}>{text}</p>}
      {input && <input data-initial-focus aria-labelledby={`${id}-title`} value={value} maxLength={input.maxLength} autoComplete="off" onChange={event => setValue(event.target.value)}/>}
      <div className="confirm-dialog-actions">
        <button type="submit" className={`btn ${danger ? "danger" : "primary"}`} data-initial-focus={!input && !danger ? "" : undefined}
          disabled={input && answer.length < input.minLength}>{action}</button>
        <button type="button" className="btn secondary" data-initial-focus={!input && danger ? "" : undefined} onClick={() => settle(null)}>{t("Go back", "رجوع")}</button>
      </div>
    </form>
  </dialog>;
}
