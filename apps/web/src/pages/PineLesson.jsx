import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import * as api from "../api.js";
import { runPine } from "../engine/pineRunner.js";
import { PINE_LESSONS, practiceCandles, checkPineTask } from "@gmb/core";
import { useAuth } from "../lib/auth.jsx";
import LessonText, { Rich } from "../components/app/LessonText.jsx";
import PineChart from "../components/app/PineChart.jsx";

const storage = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

export default function PineLesson() {
  const { lessonId } = useParams();
  const index = PINE_LESSONS.findIndex((l) => l.id === lessonId);
  if (index < 0) return <Navigate to="/app/pine/learn" replace />;
  return <Lesson key={lessonId} lesson={PINE_LESSONS[index]} index={index} />;
}

function Lesson({ lesson, index }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const { task } = lesson;
  const draftKey = `gmb_lesson_${user.id}_${lesson.id}`;
  const candles = useMemo(() => practiceCandles(), []);
  const [code, setCode] = useState(() => storage.get(draftKey) ?? task.starter);
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [help, setHelp] = useState(null); // null | "hint" | "solution"
  const done = (user.pineLessons || []).includes(lesson.id);
  const next = PINE_LESSONS[index + 1];

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const edit = (value) => {
    setCode(value);
    storage.set(draftKey, value === task.starter ? null : value);
  };

  const run = async (source, label) => {
    setBusy(true);
    setMsg(null);
    try {
      const result = await runPine(source, candles);
      setOut({ ...result, label });
      return result;
    } catch (e) {
      setOut(null);
      setMsg({ state: "error", text: `Your script has an error: ${e?.message || e}` });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    const got = await run(code, "Your script");
    if (!got) return;
    const verdict = checkPineTask(task, code, got, await runPine(task.solution, candles));
    setMsg({ state: verdict.pass ? "success" : "error", text: verdict.message });
    if (!verdict.pass || done) return;
    try {
      const d = await api.completePineLesson(lesson.id);
      setUser(d.user);
    } catch (e) {
      setMsg({ state: "success", text: `${verdict.message} Your progress couldn't be saved, so check it again later. (${e.message})` });
    }
  };

  const openInLab = () => navigate("/app/pine", { state: { code, name: lesson.title } });

  return (
    <div>
      <div className="page-head">
        <div>
          <Link to="/app/pine/learn" className="small">← All lessons</Link>
          <h1>{lesson.title}</h1>
          <p className="muted small">Lesson {index + 1} of {PINE_LESSONS.length} · {done ? "Done ✓" : `about ${lesson.minutes} min`} · {lesson.goal}</p>
        </div>
      </div>

      <div className="lesson-grid">
        <section className="panel lesson-text">
          <LessonText body={lesson.body} onRun={(c) => run(c, "Example")} busy={busy} />
        </section>

        <div className="lesson-work">
          <section className="panel">
            <h2 className="course-part">Your turn</h2>
            <p><Rich text={task.text} /></p>
            <textarea className="code-editor lesson-editor" spellCheck={false} autoCapitalize="off" autoCorrect="off"
              value={code} onChange={(e) => edit(e.target.value)} aria-label="Your Pine Script" />
            <div className="code-actions">
              <button className="btn" onClick={check} disabled={busy}>Check my script</button>
              <button className="btn btn-ghost btn-small" onClick={() => run(code, "Your script")} disabled={busy}>Just run it</button>
              <button className="btn btn-ghost btn-small" onClick={() => setHelp(help === "hint" ? null : "hint")} aria-expanded={help === "hint"}>Hint</button>
              <button className="btn btn-ghost btn-small" onClick={() => setHelp(help === "solution" ? null : "solution")} aria-expanded={help === "solution"}>Solution</button>
              {code !== task.starter && <button className="link-btn" onClick={() => { edit(task.starter); setMsg(null); }}>Start over</button>}
            </div>
            <div aria-live="polite">
              {msg && <p className={`form-msg ${msg.state}`}><Rich text={msg.text} /></p>}
            </div>
            {help === "hint" && <p className="note small"><Rich text={task.hint} /></p>}
            {help === "solution" && <pre className="code" tabIndex={0}>{task.solution}</pre>}
            {(done || msg?.state === "success") && (
              <div className="lesson-next">
                {next
                  ? <Link className="btn" to={`/app/pine/learn/${next.id}`}>Next: {next.title}</Link>
                  : <Link className="btn" to="/app/pine/learn">Finish the course</Link>}
                <button className="btn btn-ghost" onClick={openInLab}>Try it on real prices</button>
              </div>
            )}
          </section>

          <section className="panel">
            {out ? (
              <>
                <h3>{out.label}</h3>
                <PineChart candles={candles} out={out} />
              </>
            ) : (
              <p className="muted small lesson-empty">Run an example or your script to see it on the chart.</p>
            )}
            <p className="muted tiny">
              Lessons use made-up practice prices, so results here say nothing about real markets. Signal markers are drawn as dots.
              TradingView's editor is stricter in places, so it may flag something that runs here.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
