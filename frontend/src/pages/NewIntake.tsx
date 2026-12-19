// frontend/src/pages/NewIntake.tsx
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Health, type Sample } from "../api";
import { go } from "../router";

export default function NewIntake({ health, onDone }: { health: Health | null; onDone: () => void }) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [text, setText] = useState("");
  const [sampleId, setSampleId] = useState<string | undefined>();
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { api.samples().then(setSamples).catch(() => {}); }, []);

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const t = setInterval(() => setElapsed((Date.now() - t0) / 1000), 100);
    return () => clearInterval(t);
  }, [running]);

  const max = health?.max_transcript_chars ?? 20000;
  const tooShort = text.trim().length < 200;
  const tooLong = text.length > max;

  const load = (s: Sample) => {
    setText(s.transcript);
    setSampleId(s.id);
    setError(null);
    area.current?.focus();
  };

  const run = async () => {
    setRunning(true);
    setError(null);
    setElapsed(0);
    try {
      const res = await api.create(text, sampleId);
      onDone();
      go(`/intakes/${res.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong while generating the plan.");
      setRunning(false);
    }
  };

  return (
    <>
      <header>
        <h1 className="display display-lg">New intake</h1>
        <p className="mt-2 max-w-[62ch] text-graphite">
          Paste the transcript of a sales or onboarding call. The agent returns the client profile, the funnel to
          build, the access to request and the open questions.
        </p>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_300px]">
        <section>
          <label htmlFor="transcript" className="text-sm font-semibold">Call transcript</label>
          <textarea
            id="transcript" ref={area} value={text} disabled={running}
            onChange={(e) => { setText(e.target.value); setSampleId(undefined); }}
            placeholder={"Account manager: Thanks for joining. Tell me about the business…\nOwner: We're a roofing company in…"}
            className="mt-2 block h-[440px] w-full resize-y border border-rule-strong bg-sheet p-4 text-[14px] leading-relaxed outline-none placeholder:text-graphite/70 focus:border-blueprint disabled:opacity-60"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-graphite">
            <span className={tooLong ? "text-stop" : ""}>
              {text.length.toLocaleString()} / {max.toLocaleString()} characters
              {text.length > 0 && tooShort && ", at least 200 needed"}
            </span>
            <span>Fictional data only. Transcripts are stored for the demo and never written to logs.</span>
          </div>

          {running ? (
            <div className="mt-6 border border-rule bg-sheet p-5" aria-live="polite">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">Generating the onboarding plan</span>
                <span className="text-sm text-graphite">{elapsed.toFixed(1)} s</span>
              </div>
              <div className="relative mt-3 h-1 overflow-hidden bg-blueprint-tint">
                <div className="scanbar absolute h-full w-1/4 bg-blueprint" />
              </div>
              <p className="mt-3 text-sm text-graphite">
                {health ? `${health.model} is reading the call.` : "The model is reading the call."} This usually takes
                10 to 40 seconds.
              </p>
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button className="btn btn-primary" onClick={run} disabled={tooShort || tooLong}>
                Generate plan
              </button>
              {text && <button className="btn btn-line" onClick={() => { setText(""); setSampleId(undefined); }}>Clear</button>}
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 border-l-4 border-stop bg-stop-tint px-4 py-3 text-sm">
              {error}
            </div>
          )}
        </section>

        <aside>
          <h2 className="text-sm font-semibold">Sample calls</h2>
          <p className="mt-1 text-sm text-graphite">Fictional clients for trying the agent.</p>
          <ul className="mt-3 border-t border-rule">
            {samples.map((s) => (
              <li key={s.id} className="border-b border-rule">
                <button onClick={() => load(s)} disabled={running}
                        className={`block w-full px-3 py-3 text-left hover:bg-sheet ${sampleId === s.id ? "bg-sheet shadow-[inset_3px_0_0_var(--color-amber)]" : ""}`}>
                  <span className="block font-semibold">{s.title}</span>
                  <span className="block text-sm text-graphite">{s.subtitle.replaceAll(" · ", ", ")}</span>
                </button>
              </li>
            ))}
          </ul>

          <h2 className="mt-8 text-sm font-semibold">What you get</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-graphite">
            <li>Client profile from what was said in the call</li>
            <li>Funnel steps from first ad to review request</li>
            <li>Access checklist with how-to steps for the client</li>
            <li>Integration feasibility, risks and open questions</li>
            <li>Approval request in Slack</li>
          </ul>
        </aside>
      </div>
    </>
  );
}
