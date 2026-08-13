import { useState } from 'react';

import { formatFaceId } from '../lib/faceRegistry';

export default function FacePanel({ visibleFaces, registry, recognising, onRename, onForget }) {
  if (!recognising) {
    return (
      <section className="panel">
        <p className="panel__empty">Recognition is off — turn it on to read face IDs.</p>
      </section>
    );
  }

  const known = visibleFaces.filter((face) => face.id);
  const unknown = visibleFaces.length - known.length;

  return (
    <section className="panel">
      <h2 className="panel__heading">In view now</h2>

      {visibleFaces.length === 0 && (
        <p className="panel__empty">No face in view.</p>
      )}

      {known.map((face) => (
        <LiveFace key={face.id} face={face} />
      ))}

      {unknown > 0 && (
        <p className="live live--unknown">
          <span className="live__code">UNKNOWN</span>
          <span className="live__meta">
            {unknown} face{unknown > 1 ? 's' : ''} not enrolled — press{' '}
            <strong>Enrol this face</strong> to issue a code.
          </span>
        </p>
      )}

      <h2 className="panel__heading panel__heading--spaced">
        Enrolled faces <span className="panel__count">{registry.length}</span>
      </h2>

      {registry.length === 0 && <p className="panel__empty">Nothing enrolled yet.</p>}

      <ul className="registry">
        {registry.map((entry) => (
          <RegistryRow
            key={entry.id}
            entry={entry}
            inView={known.some((face) => face.id === entry.id)}
            onRename={onRename}
            onForget={onForget}
          />
        ))}
      </ul>
    </section>
  );
}

function LiveFace({ face }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    // navigator.clipboard needs a secure context; localhost qualifies.
    navigator.clipboard.writeText(face.id).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      },
      () => setCopied(false)
    );
  };

  return (
    <div className="live live--known">
      <button type="button" className="live__code live__code--button" onClick={copy} title="Copy face ID">
        {face.display}
        <span className="live__copy">{copied ? 'copied' : 'copy'}</span>
      </button>
      <span className="live__meta">
        {face.label ? <strong>{face.label} · </strong> : null}
        match distance {Number.isFinite(face.distance) ? face.distance.toFixed(3) : '—'}
      </span>
    </div>
  );
}

function RegistryRow({ entry, inView, onRename, onForget }) {
  return (
    <li className={`registry__row${inView ? ' is-inview' : ''}`}>
      <div className="registry__main">
        <code className="registry__id">{formatFaceId(entry.id)}</code>
        <input
          className="registry__label"
          type="text"
          value={entry.label}
          placeholder="Add a name…"
          onChange={(event) => onRename(entry.id, event.target.value)}
        />
      </div>
      <div className="registry__side">
        {inView && <span className="registry__badge">in view</span>}
        <button
          type="button"
          className="registry__forget"
          onClick={() => onForget(entry.id)}
          title="Forget this face"
        >
          ✕
        </button>
      </div>
    </li>
  );
}
