"use client";
import { createContext, startTransition, use, useActionState, useEffect, useRef, type ReactNode } from "react";

export type ActionState = { ok?: string; error?: string; at?: number } | null;
type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

const Pending = createContext(false);

/**
 * An admin form that runs a server action and shows its result next to the button.
 * Fields keep what was typed when the action reports a problem; `resetOnSuccess` clears
 * them after a successful add and puts the cursor back in the field marked `data-refocus`,
 * ready for the next one. `confirm` asks first, for actions that remove things.
 */
export function ActionForm({ action, children, className, resetOnSuccess, confirm, quiet }: {
  action: Action; children: ReactNode; className?: string;
  resetOnSuccess?: boolean; confirm?: string; quiet?: boolean;
}) {
  const [state, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state?.ok || !resetOnSuccess) return;
    form.current?.reset();
    form.current?.querySelector<HTMLElement>("[data-refocus]")?.focus();
  }, [state, resetOnSuccess]);
  const message = state?.error ?? (quiet ? "" : state?.ok ?? "");
  return (
    <form ref={form} className={className} aria-busy={pending || undefined}
      onSubmit={event => {
        event.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}>
      <Pending value={pending}>{children}</Pending>
      <p className={"admin-message" + (state?.error ? " is-error" : "")} role={state?.error ? "alert" : "status"} aria-live="polite">
        {message}
      </p>
    </form>
  );
}

export function Submit({ children, className = "admin-button", pendingText = "Saving…", pressed, label }: {
  children: ReactNode; className?: string; pendingText?: string;
  /** For on/off buttons such as "sold out": announced as a toggle with this label. */
  pressed?: boolean; label?: string;
}) {
  const pending = use(Pending);
  return <button type="submit" className={className} disabled={pending} aria-pressed={pressed} aria-label={label}>
    {pending ? pendingText : children}
  </button>;
}
