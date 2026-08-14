import { useCallback, useState } from 'react';

import FaceCapture from '../components/FaceCapture';
import { api } from '../auth/api';

const SAMPLES = 5;

export default function RegisterView({ modelsReady, onRegistered, onSwitchToLogin }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [captureSignal, setCaptureSignal] = useState(0);
  const [quality, setQuality] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  const usernameValid = /^[a-zA-Z0-9_.-]{3,64}$/.test(username.trim());

  const handleCaptured = useCallback(
    async (descriptors) => {
      setBusy(true);
      setError(null);
      try {
        const result = await api.register(username.trim(), displayName.trim(), descriptors);
        setDone(result);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    },
    [username, displayName]
  );

  if (done) {
    return (
      <div className="card">
        <h2 className="card__title">Registered</h2>
        <p className="card__text">
          <strong>{done.user.username}</strong> is enrolled from {done.samples} samples
          (spread {done.spread}). You can now sign in with your face.
        </p>
        <button type="button" className="button" onClick={onSwitchToLogin}>
          Go to sign in
        </button>
      </div>
    );
  }

  return (
    <div className="auth-grid">
      <FaceCapture
        active={cameraOn}
        modelsReady={modelsReady}
        samples={SAMPLES}
        captureSignal={captureSignal}
        onCaptured={handleCaptured}
        onQualityChange={setQuality}
      />

      <div className="card">
        <h2 className="card__title">Create an account</h2>
        <p className="card__text">
          Your face is turned into a 128-number descriptor in this browser. The photo
          itself is never uploaded or stored.
        </p>

        <label className="input">
          <span className="input__label">Username</span>
          <input
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="jane.doe"
            autoComplete="username"
          />
          {username && !usernameValid && (
            <span className="input__error">3–64 characters: letters, digits, . _ -</span>
          )}
        </label>

        <label className="input">
          <span className="input__label">Display name (optional)</span>
          <input
            type="text"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder="Jane Doe"
          />
        </label>

        {error && <p className="banner banner--error">{error}</p>}

        {!cameraOn ? (
          <button
            type="button"
            className="button"
            disabled={!usernameValid || !modelsReady}
            onClick={() => setCameraOn(true)}
          >
            {modelsReady ? 'Start camera' : 'Loading models…'}
          </button>
        ) : (
          <button
            type="button"
            className="button"
            disabled={quality !== 'ready' || busy}
            onClick={() => setCaptureSignal((value) => value + 1)}
          >
            {busy ? 'Registering…' : `Capture ${SAMPLES} samples & register`}
          </button>
        )}

        <p className="card__hint">
          Already registered?{' '}
          <button type="button" className="linkbutton" onClick={onSwitchToLogin}>
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
}
