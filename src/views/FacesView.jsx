import { useCallback, useEffect, useState } from 'react';

import FaceCapture from '../components/FaceCapture';
import { api } from '../auth/api';

const SAMPLES = 5;

/**
 * Lets a signed-in user enrol additional face templates and remove old ones.
 *
 * Several templates per account is what makes recognition robust in practice —
 * one enrolled in office light will not always match the same person outdoors
 * or wearing glasses.
 */
export default function FacesView({ modelsReady, onBack }) {
  const [templates, setTemplates] = useState(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [captureSignal, setCaptureSignal] = useState(0);
  const [quality, setQuality] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const refresh = useCallback(
    () =>
      api.templates().then(
        (result) => setTemplates(result.templates),
        (err) => setError(err.message)
      ),
    []
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleCaptured = useCallback(
    async (descriptors) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const result = await api.addTemplate(descriptors);
        setNotice(
          result.distance === null
            ? `Face registered. You now have ${result.total} template(s).`
            : `Face registered at distance ${result.distance} from your existing template. You now have ${result.total}.`
        );
        setCameraOn(false);
        await refresh();
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  const handleRemove = useCallback(
    async (id) => {
      setError(null);
      setNotice(null);
      try {
        const result = await api.removeTemplate(id);
        setNotice(`Template removed. ${result.remaining} remaining.`);
        await refresh();
      } catch (err) {
        setError(err.message);
      }
    },
    [refresh]
  );

  return (
    <div className="auth-grid">
      <div className="column">
        <FaceCapture
          active={cameraOn}
          modelsReady={modelsReady}
          samples={SAMPLES}
          captureSignal={captureSignal}
          onCaptured={handleCaptured}
          onQualityChange={setQuality}
        />

        {cameraOn && (
          <button
            type="button"
            className="button"
            disabled={quality !== 'ready' || busy}
            onClick={() => setCaptureSignal((value) => value + 1)}
          >
            {busy ? 'Registering…' : `Capture ${SAMPLES} samples & register face`}
          </button>
        )}
      </div>

      <div className="card">
        <h2 className="card__title">
          My faces{' '}
          <span className="panel__count">{templates === null ? '…' : templates.length}</span>
        </h2>
        <p className="card__text">
          Register your face again under different conditions — with glasses, or in
          different lighting — and any of them will let you sign in.
        </p>

        {error && <p className="banner banner--error">{error}</p>}
        {notice && <p className="banner banner--success">{notice}</p>}

        {templates === null ? (
          <p className="card__text">Loading…</p>
        ) : (
          <ul className="registry">
            {templates.map((template, index) => (
              <li key={template.id} className="registry__row">
                <div className="registry__main">
                  <code className="registry__id">Template #{index + 1}</code>
                  <span className="live__meta">
                    {template.sample_count} samples ·{' '}
                    {new Date(template.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="registry__side">
                  <button
                    type="button"
                    className="registry__forget"
                    onClick={() => handleRemove(template.id)}
                    disabled={templates.length <= 1}
                    title={
                      templates.length <= 1
                        ? 'You must keep at least one template'
                        : 'Remove this template'
                    }
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!cameraOn && (
          <button
            type="button"
            className="button button--enrol"
            disabled={!modelsReady}
            onClick={() => setCameraOn(true)}
          >
            {modelsReady ? 'Register another face' : 'Loading models…'}
          </button>
        )}

        <p className="card__hint">
          A new face must match one already on the account, so a stolen session
          cannot be used to enrol someone else.{' '}
          <button type="button" className="linkbutton" onClick={onBack}>
            Back to dashboard
          </button>
        </p>
      </div>
    </div>
  );
}
