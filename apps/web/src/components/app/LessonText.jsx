// Lesson text: `backticks` become inline code
export function Rich({ text }) {
  return text.split("`").map((part, i) => (i % 2 ? <code key={i} className="inline-code">{part}</code> : part));
}

// Renders a lesson's body blocks (see packages/core/src/pineLessons.js)
export default function LessonText({ body, onRun, busy }) {
  return body.map((b, i) => {
    if (b.p) return <p key={i}><Rich text={b.p} /></p>;
    if (b.note) return <p key={i} className="note small"><Rich text={b.note} /></p>;
    if (b.list) return <ul key={i}>{b.list.map((x) => <li key={x}><Rich text={x} /></li>)}</ul>;
    return (
      <div key={i} className="lesson-code">
        <pre className="code" tabIndex={0}>{b.code}</pre>
        {b.run && <button className="btn btn-ghost btn-small" onClick={() => onRun(b.code)} disabled={busy}>Run this example</button>}
      </div>
    );
  });
}
