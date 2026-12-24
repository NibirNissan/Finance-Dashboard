import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { readSpokenExpenses } from "@workspace/api-client-react";
import type { SpokenExpense } from "@workspace/api-client-react";
import { ArrowLeft, Loader2, Mic, Square, Trash2 } from "lucide-react";
import { AppSheet } from "@/components/app-sheet";
import { canRecord, useRecorder } from "@/hooks/use-recorder";
import type { Recording } from "@/hooks/use-recorder";
import { useSpeech } from "@/hooks/use-speech";
import type { SpeechProblem } from "@/hooks/use-speech";
import { TITLE_MAX, cleanAmount, draftErrors, draftFrom, localDay } from "@/lib/expense-draft";
import type { ExpenseDraft } from "@/lib/expense-draft";
import { money } from "@/lib/expense-format";
import { readWithoutAi } from "@/lib/spoken-expenses";

const TEXT_MAX = 2000;
const READ_TIMEOUT_MS = 50_000;
const LANG_KEY = "voice-language";
const LANGUAGES = [
  { code: "bn-BD", label: "বাংলা", example: "বাজার ৫০০ টাকা, রিকশা ৬০ টাকা, চা ২০ টাকা" },
  { code: "en-US", label: "English", example: "Groceries 500 taka, rickshaw 60, tea 20" },
];

const NOT_HEARD = "Nothing was heard. Hold the phone closer and try again.";

const PROBLEM_TEXT: Record<SpeechProblem, string> = {
  blocked: "The microphone is blocked. Allow it for this site in your browser settings, or type in the box.",
  "no-microphone": "No microphone was found. Connect one, or type in the box.",
  offline: "Speech needs an internet connection. Try again, or type in the box.",
  unavailable: "This browser can’t turn speech into text. Tap the box and use your keyboard’s microphone, or type.",
};

interface VoiceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Changes on every opening, so each one starts at its first step. */
  formKey: number;
  /** What was said. Kept outside, so closing by accident loses nothing. */
  text: string;
  onTextChange: (text: string) => void;
  /** Entries that failed to save, to go straight back to checking them. */
  unsaved?: ExpenseDraft[];
  categories: string[];
  /** The category this person last gave the same thing, if any. */
  usualCategory: (title: string) => string | undefined;
  onSave: (drafts: ExpenseDraft[]) => void;
}

/** Say what was bought, check the summary, then save. Nothing is saved before that. */
export function VoiceSheet(props: VoiceSheetProps) {
  return (
    <AppSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Add by voice"
      closeTestId="button-close-voice"
    >
      <VoiceForm key={props.formKey} {...props} />
    </AppSheet>
  );
}

interface Row {
  key: number;
  draft: ExpenseDraft;
}

const toRows = (drafts: ExpenseDraft[]): Row[] => drafts.map((draft, key) => ({ key, draft }));

function VoiceForm({ open, text, onTextChange, unsaved, categories, usualCategory, onSave }: VoiceSheetProps) {
  const [rows, setRows] = useState<Row[] | null>(() => (unsaved ? toRows(unsaved) : null));
  const [withoutAi, setWithoutAi] = useState(false);

  const toDraft = (item: SpokenExpense): ExpenseDraft => ({
    ...draftFrom(),
    title: item.title,
    amount: item.amount === null ? "" : cleanAmount(String(item.amount)),
    category: usualCategory(item.title) || item.category || (categories.find((name) => name.toLowerCase() === "other") ?? ""),
    date: item.day,
  });

  if (rows) {
    return (
      <CheckStep
        rows={rows}
        onRowsChange={setRows}
        said={text}
        withoutAi={withoutAi}
        categories={categories}
        onBack={() => setRows(null)}
        onSave={() => onSave(rows.map((row) => row.draft))}
      />
    );
  }
  return (
    <SayStep
      open={open}
      text={text}
      onTextChange={onTextChange}
      categories={categories}
      autoStart={!unsaved && text === ""}
      onRead={(items, usedAi) => {
        setWithoutAi(!usedAi);
        setRows(toRows(items.map(toDraft)));
      }}
    />
  );
}

function SayStep({
  open,
  text,
  onTextChange,
  categories,
  autoStart,
  onRead,
}: {
  open: boolean;
  text: string;
  onTextChange: (text: string) => void;
  categories: string[];
  autoStart: boolean;
  onRead: (items: SpokenExpense[], usedAi: boolean) => void;
}) {
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return LANGUAGES.find(({ code }) => code === saved) ?? LANGUAGES[0];
  });
  // Normally the live captions are read, or the recording when those fail. The
  // browser's own listening is the spare, for when recording isn't possible or the
  // AI can't be reached.
  const [browserListens, setBrowserListens] = useState(() => !canRecord());
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState<string>();
  /** A recording the AI couldn't be reached for. */
  const [unread, setUnread] = useState<Recording | null>(null);
  const mounted = useRef(true);
  const ring = useRef<HTMLSpanElement>(null);

  const speech = useSpeech((said) => onTextChange(said.slice(0, TEXT_MAX)));
  const recorder = useRecorder(ring, () => void finishRecording());
  const listening = recorder.recording || speech.listening;
  const problem = browserListens ? speech.problem : recorder.problem;

  const listen = (code = lang.code) => {
    setNotice(undefined);
    setUnread(null);
    if (browserListens) speech.start(code, text);
    else void recorder.start();
  };

  useEffect(() => {
    mounted.current = true;
    if (autoStart) listen();
    return () => {
      mounted.current = false;
    };
    // Only when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The sheet stays mounted while it slides away; the microphone shouldn't wait
  useEffect(() => {
    if (open) return;
    recorder.cancel();
    speech.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const read = async (audio: Recording | null, said = text.trim()) => {
    if (!said && !audio) return;
    setNotice(undefined);
    setReading(true);
    const today = localDay();
    let items: SpokenExpense[];
    let heard = "";
    let usedAi = true;
    try {
      ({ items, heard } = await readSpokenExpenses(
        { text: said, audio: audio ?? undefined, categories, today },
        { signal: AbortSignal.timeout(READ_TIMEOUT_MS) },
      ));
    } catch {
      if (!mounted.current) return;
      if (audio) {
        setReading(false);
        setUnread(audio);
        setBrowserListens(true);
        setNotice("The AI couldn’t be reached. Your recording is kept, so you can try again.");
        return;
      }
      usedAi = false;
      items = readWithoutAi(said, categories, today);
    }
    if (!mounted.current) return;
    setReading(false);
    setUnread(null);
    if (heard) onTextChange(`${said} ${heard}`.trim().slice(0, TEXT_MAX));
    if (items.length > 0) onRead(items, usedAi);
    else if (audio && !heard) setNotice(NOT_HEARD);
    else setNotice("No spending found in that. Say what you bought and what it cost.");
  };

  const finishRecording = async () => {
    setReading(true);
    const spoken = await recorder.finish().catch(() => null);
    if (!mounted.current) return;
    if (spoken?.caption) {
      // The words the person just watched appear are what gets read. In tests this
      // was quicker than having the AI listen to the recording, and heard better.
      const said = `${text} ${spoken.caption}`.trim().slice(0, TEXT_MAX);
      onTextChange(said);
      return read(null, said);
    }
    if (spoken) return read(spoken.audio);
    setReading(false);
    setNotice(NOT_HEARD);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reading) return;
    if (recorder.recording) return void finishRecording();
    speech.stop();
    void read(unread);
  };

  /** The words appear here while they are said, and stay until the AI has read them. */
  const showCaption = recorder.recording ? recorder.caption !== undefined : reading && !!recorder.caption && !text;
  const message = problem ? PROBLEM_TEXT[problem] : notice;
  const clock = `${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, "0")}`;

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain px-5 pb-4 pt-2">
        {browserListens && (
          <div role="group" aria-label="Language" className="flex justify-center gap-2">
            {LANGUAGES.map((option) => (
              <button
                key={option.code}
                type="button"
                disabled={reading}
                aria-pressed={option.code === lang.code}
                onClick={() => {
                  localStorage.setItem(LANG_KEY, option.code);
                  setLang(option);
                  if (listening) listen(option.code);
                }}
                data-testid={`button-voice-${option.code}`}
                className={`h-11 rounded-full border px-4 text-sm font-medium transition duration-200 ${option.code === lang.code ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid justify-items-center gap-3 text-center">
          <div className="relative grid size-28 place-items-center">
            {recorder.recording && <span ref={ring} aria-hidden className="absolute inset-0 rounded-full bg-accent/40" />}
            {speech.listening && <span aria-hidden className="voice-ring absolute inset-0 rounded-full bg-accent/60" />}
            <button
              type="button"
              disabled={reading}
              onClick={() => {
                if (recorder.recording) void finishRecording();
                else if (speech.listening) speech.stop();
                else listen();
              }}
              aria-label={listening ? "Stop listening" : "Start listening"}
              data-testid="button-voice-mic"
              className={`relative grid size-20 place-items-center rounded-full shadow-lg transition-colors duration-200 disabled:opacity-60 ${listening ? "bg-accent text-accent-foreground" : "bg-primary text-primary-foreground"}`}
            >
              {listening ? <Square size={26} fill="currentColor" /> : <Mic size={30} />}
            </button>
          </div>
          <div>
            <p role="status" className="text-sm font-medium">
              {listening ? "Listening. Tap when you’re done." : text ? "Tap to add more" : "Tap and say what you bought"}
            </p>
            <p className="mt-1 min-h-5 text-sm text-muted-foreground">
              {recorder.recording ? <span className="font-mono">{clock}</span> : !text && "Bangla, English or both, in your own words"}
            </p>
          </div>
        </div>

        {/* Bottom-anchored, so the newest words stay in view */}
        {showCaption && (
          <div
            data-testid="text-voice-caption"
            className="flex max-h-32 min-h-20 flex-col-reverse overflow-y-auto rounded-xl bg-muted px-3.5 py-2.5"
          >
            <p className={`mb-auto text-base ${recorder.caption ? "" : "text-muted-foreground"}`}>
              {recorder.caption || "Your words appear here as you speak"}
            </p>
          </div>
        )}
        {/* While recording there is nothing to edit yet */}
        {!recorder.recording && !showCaption && (
          <label className="grid gap-2 text-sm text-muted-foreground">
            {text ? "What you said" : "Or type it"}
            <textarea
              value={text}
              onChange={(event) => {
                speech.stop();
                onTextChange(event.target.value);
              }}
              readOnly={reading}
              maxLength={TEXT_MAX}
              rows={3}
              placeholder={`e.g. ${lang.example}`}
              data-testid="input-voice-text"
              className="resize-none rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </label>
        )}
        {text && !reading && !recorder.recording && (
          <button
            type="button"
            onClick={() => {
              speech.stop();
              onTextChange("");
            }}
            data-testid="button-voice-clear"
            className="-mt-4 h-11 justify-self-start text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            Clear
          </button>
        )}
        {message && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {message}
          </p>
        )}
      </div>

      <div className="grid shrink-0 gap-2 border-t bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:rounded-b-2xl">
        <button
          disabled={reading || (!recorder.recording && !unread && !text.trim())}
          data-testid="button-voice-read"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
        >
          {reading && <Loader2 size={16} className="animate-spin" />}
          {reading ? "Working out the prices…" : unread ? "Try again" : "Show summary"}
        </button>
        <p className="text-center text-xs text-muted-foreground">
          Google AI processes what you say. Leave out anything private.
        </p>
      </div>
    </form>
  );
}

const field =
  "h-11 w-full min-w-0 rounded-xl border bg-background px-3 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 aria-[invalid=true]:border-destructive";

function CheckStep({
  rows,
  onRowsChange,
  said,
  withoutAi,
  categories,
  onBack,
  onSave,
}: {
  rows: Row[];
  onRowsChange: (rows: Row[]) => void;
  said: string;
  withoutAi: boolean;
  categories: string[];
  onBack: () => void;
  onSave: () => void;
}) {
  // Bumped on each refused save, which replays the shake on what is missing.
  const [attempts, setAttempts] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const total = rows.reduce((sum, { draft }) => sum + Number(draft.amount), 0);

  useEffect(() => {
    if (attempts > 0) formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [attempts]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (rows.some(({ draft }) => Object.keys(draftErrors(draft)).length > 0)) setAttempts((n) => n + 1);
    else onSave();
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain px-5 pb-4 pt-1">
        <p className="text-sm text-muted-foreground">
          {withoutAi
            ? "The AI couldn’t be reached, so this is a simple reading. Check each price."
            : "Check this summary. Nothing is saved until you add it."}
        </p>
        {said && (
          <p data-testid="text-voice-said" className="line-clamp-3 rounded-xl bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">You said: </span>
            {said}
          </p>
        )}
        <ul className="grid gap-3">
          {rows.map(({ key, draft }, index) => {
            const errors = attempts > 0 ? draftErrors(draft) : {};
            const problem = errors.amount ?? errors.category ?? errors.date;
            const name = draft.title || `item ${index + 1}`;
            const patch = (values: Partial<ExpenseDraft>) =>
              onRowsChange(rows.map((row) => (row.key === key ? { key, draft: { ...draft, ...values } } : row)));
            return (
              <li key={key} data-testid={`voice-item-${index}`} className="grid gap-2 rounded-2xl border p-3">
                <div className="flex gap-2">
                  <input
                    aria-label={`What item ${index + 1} was`}
                    value={draft.title}
                    onChange={(event) => patch({ title: event.target.value })}
                    maxLength={TITLE_MAX}
                    placeholder={draft.category || "What for?"}
                    data-testid={`input-voice-title-${index}`}
                    className={`${field} font-medium`}
                  />
                  <button
                    type="button"
                    onClick={() => onRowsChange(rows.filter((row) => row.key !== key))}
                    aria-label={`Leave out ${name}`}
                    data-testid={`button-voice-remove-${index}`}
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {problem && (
                  <p role="alert" className="text-sm font-medium text-destructive">
                    {problem}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label
                    key={errors.amount ? attempts : "amount"}
                    className={`relative ${errors.amount ? "shake" : ""}`}
                  >
                    <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-muted-foreground">৳</span>
                    <input
                      aria-label={`Price of ${name} in taka`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={draft.amount}
                      onChange={(event) => patch({ amount: cleanAmount(event.target.value) })}
                      placeholder="Price"
                      aria-invalid={!!errors.amount}
                      data-testid={`input-voice-amount-${index}`}
                      className={`${field} pl-7 font-mono`}
                    />
                  </label>
                  <select
                    aria-label={`Category of ${name}`}
                    value={draft.category}
                    onChange={(event) => patch({ category: event.target.value })}
                    aria-invalid={!!errors.category}
                    data-testid={`select-voice-category-${index}`}
                    className={field}
                  >
                    <option value="" disabled>
                      Category
                    </option>
                    {categories.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="date"
                  aria-label={`Date of ${name}`}
                  value={draft.date}
                  onChange={(event) => patch({ date: event.target.value })}
                  aria-invalid={!!errors.date}
                  data-testid={`input-voice-date-${index}`}
                  className={field}
                />
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid shrink-0 gap-3 border-t bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:rounded-b-2xl">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Total</span>
          <span data-testid="text-voice-total" className="font-mono text-xl font-medium">{money(total)}</span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onBack}
            data-testid="button-voice-back"
            className="flex h-12 shrink-0 items-center gap-2 rounded-xl border px-4 font-medium transition hover:bg-muted"
          >
            <ArrowLeft size={16} /> Back
          </button>
          <button
            disabled={rows.length === 0}
            data-testid="button-voice-save"
            className="flex h-12 flex-1 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
          >
            {rows.length === 1 ? "Add 1 expense" : `Add ${rows.length} expenses`}
          </button>
        </div>
      </div>
    </form>
  );
}
