import { Link } from "react-router-dom";
import { PINE_COURSE, PINE_LESSONS } from "@gmb/core";
import { useAuth } from "../lib/auth.jsx";

export default function PineCourse() {
  const { user } = useAuth();
  const done = new Set(user?.pineLessons || []);
  const count = PINE_LESSONS.filter((l) => done.has(l.id)).length;
  const next = PINE_LESSONS.find((l) => !done.has(l.id));

  return (
    <div className="course">
      <div className="page-head">
        <div>
          <h1>Learn Pine Script</h1>
          <p className="muted small">
            {PINE_LESSONS.length} short lessons, from your first line of code to a tested strategy with alerts. No experience needed.
          </p>
        </div>
        <Link to="/app/pine" className="btn btn-ghost btn-small">Open Pine Lab</Link>
      </div>

      <section className="panel course-progress">
        <div>
          <b>{count} of {PINE_LESSONS.length} lessons done</b>
          <progress value={count} max={PINE_LESSONS.length} aria-label="Lessons done" />
        </div>
        {next
          ? <Link to={`/app/pine/learn/${next.id}`} className="btn">{count ? "Continue" : "Start"}: {next.title}</Link>
          : <Link to="/app/pine" className="btn">Write your own in Pine Lab</Link>}
      </section>

      {PINE_COURSE.map((part) => (
        <section key={part.id} className="panel">
          <h2 className="course-part">{part.title}</h2>
          <p className="muted small">{part.text}</p>
          <ol className="lesson-list">
            {PINE_LESSONS.map((l, i) => l.part === part.id && (
              <li key={l.id}>
                <Link to={`/app/pine/learn/${l.id}`}>
                  <span className={`lesson-num ${done.has(l.id) ? "done" : ""}`} aria-hidden="true">{done.has(l.id) ? "✓" : i + 1}</span>
                  <span className="lesson-name">
                    <b>{l.title}</b>
                    <span className="muted small">{l.goal}</span>
                  </span>
                  <span className="muted tiny lesson-time">{done.has(l.id) ? "Done" : `${l.minutes} min`}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
