import { useId, useLayoutEffect, useRef, useState } from "react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { MicField } from "voice-kit/composer";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary:
    "bg-cairn-neon text-cairn-void font-semibold shadow-emit hover:shadow-emit-strong",
  secondary:
    "bg-cairn-panel text-cairn-ink border border-cairn-trace hover:border-cairn-neon-soft",
  ghost: "bg-transparent text-cairn-dim hover:text-cairn-ink",
  danger: "bg-cairn-danger/20 text-cairn-danger-ink border border-cairn-danger",
};

export function Button({
  variant = "primary",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`rounded-lg px-4 py-2 font-medium transition-colors active:opacity-80 disabled:opacity-40 disabled:shadow-none ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

const fieldClass =
  "w-full rounded-lg border border-cairn-trace bg-cairn-panel px-3 py-2 text-cairn-ink outline-none transition-colors focus:border-cairn-neon focus:shadow-emit";

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`${fieldClass} ${props.className ?? ""}`}
    />
  );
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`${fieldClass} ${props.className ?? ""}`}
    />
  );
}

interface Dictated {
  value: string;
  /** The box's new text, typed or spoken: set it as `value`. */
  onText: (text: string) => void;
  /** Names the box's microphone, "Hold to talk: <micLabel>". */
  micLabel: string;
  /** Drawn above the box and tied to it. */
  label?: ReactNode;
}

type Boxed<T> = Omit<T, "value" | "onChange" | "className"> &
  Dictated & { /** Placed round the box and its microphone. */ className?: string };

/**
 * A free-text box with the kit's hold-to-talk microphone beside it: the words
 * heard are added after what the box holds. Nothing is saved or sent here; that
 * stays with the box's own Save or Send. No speech support, no microphone.
 */
function SpokenBox({
  id,
  value,
  onText,
  micLabel,
  label,
  className = "",
  maxLength,
  disabled,
  children,
}: Dictated & {
  id: string;
  className?: string;
  maxLength?: number;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [notice, setNotice] = useState<string>();
  const row = useRef<HTMLDivElement>(null);
  const spoke = useRef(false);

  // Keep the newest words in sight in a box too small for all of them.
  useLayoutEffect(() => {
    if (!spoke.current) return;
    spoke.current = false;
    const box = row.current?.querySelector("input, textarea");
    if (box) {
      box.scrollLeft = box.scrollWidth;
      box.scrollTop = box.scrollHeight;
    }
  }, [value]);

  return (
    <div className={`min-w-0 flex-1 ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-sm text-cairn-dim">
          {label}
        </label>
      )}
      <div ref={row} className="flex items-center gap-2">
        {children}
        <MicField
          value={value}
          onChange={(text) => {
            spoke.current = true;
            // maxLength stops typing only; hold what is spoken to it too.
            onText(maxLength === undefined ? text : text.slice(0, maxLength));
          }}
          label={`Hold to talk: ${micLabel}`}
          appName="Cairn"
          onNotice={setNotice}
          disabled={disabled}
        />
      </div>
      {notice && (
        <p role="status" className="mt-1 text-sm text-cairn-danger-ink">
          {notice}
        </p>
      )}
    </div>
  );
}

export function SpokenInput({
  value,
  onText,
  micLabel,
  label,
  className,
  id,
  ...rest
}: Boxed<InputHTMLAttributes<HTMLInputElement>>) {
  const own = useId();
  const boxId = id ?? own;
  return (
    <SpokenBox
      {...{ value, onText, micLabel, label, className }}
      id={boxId}
      maxLength={rest.maxLength}
      disabled={rest.disabled}
    >
      <TextInput
        {...rest}
        id={boxId}
        value={value}
        onChange={(e) => onText(e.target.value)}
        className="min-w-0"
      />
    </SpokenBox>
  );
}

export function SpokenTextArea({
  value,
  onText,
  micLabel,
  label,
  className,
  id,
  ...rest
}: Boxed<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  const own = useId();
  const boxId = id ?? own;
  return (
    <SpokenBox
      {...{ value, onText, micLabel, label, className }}
      id={boxId}
      maxLength={rest.maxLength}
      disabled={rest.disabled}
    >
      <TextArea
        {...rest}
        id={boxId}
        value={value}
        onChange={(e) => onText(e.target.value)}
        className="min-w-0"
      />
    </SpokenBox>
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`rounded-lg border border-cairn-trace bg-cairn-panel px-2 py-2 text-cairn-ink outline-none transition-colors focus:border-cairn-neon ${props.className ?? ""}`}
    />
  );
}

/** A component soldered to the board: panel fill, trace hairline, corner pads. */
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`etched rounded-xl border border-cairn-trace bg-cairn-panel p-4 shadow-trace ${className}`}
    >
      {children}
    </div>
  );
}

export function Screen({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto min-h-full w-full max-w-2xl px-4 pb-28 pt-4">
      <header className="app-chrome mb-4 flex items-center justify-between gap-2">
        <h1 className="glow flex items-center gap-2 text-xl font-semibold uppercase tracking-[0.18em] text-cairn-neon">
          <span
            aria-hidden
            className="inline-block h-1.5 w-1.5 animate-pad-pulse rounded-full bg-cairn-neon"
          />
          {title}
        </h1>
        {action}
      </header>
      {children}
    </div>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-cairn-trace px-4 py-8 text-center text-cairn-dim">
      {children}
    </p>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-cairn-danger bg-cairn-danger/15 px-3 py-2 text-sm text-cairn-danger-ink">
      {children}
    </p>
  );
}

/**
 * A write that failed (`useSaveGuard`'s `notSaved`), shown near what he pressed.
 * What he typed stays in its box, to be sent again.
 */
export function NotSaved({
  when,
  className = "",
}: {
  when: boolean;
  className?: string;
}) {
  if (!when) return null;
  return (
    <div role="alert" className={className}>
      <ErrorNote>Not saved. Try again.</ErrorNote>
    </div>
  );
}

/**
 * A load that failed (a `useAsync` error): never to be shown as an empty list or
 * as something gone. `what` finishes "Could not load …".
 */
export function LoadError({
  what,
  onRetry,
}: {
  what: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="mb-4 space-y-2">
      <ErrorNote>Could not load {what}.</ErrorNote>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
