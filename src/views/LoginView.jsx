import { useCallback, useState } from 'react';

import FaceCapture from '../components/FaceCapture';
import { api } from '../auth/api';

/** Averaging a few frames before sending cancels per-frame jitter. */
const LOGIN_SAMPLES = 3;

export default function LoginView({ modelsReady, onAuthenticated, onSwitchToRegister }) {
  const [username, setUsername] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [captureSignal, setCaptureSignal] = useState(0);
  const [quality, setQuality] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const usernameValid = /^[a-zA-Z0-9_.-]{3,64}$/.test(username.trim());

  const handleCaptured = useCallback(
    async (descriptors) => {
      setBusy(true);
      setError(null);
      try {
        const name = username.trim();

        // A fresh single-use challenge is claimed by the server as part of the
        // login, so a captured request cannot be replayed.
        const challenge = await api.challenge(name);
        const averaged = average(descriptors);
        const result = await api.login(name, challenge.challengeId, averaged);

        onAuthenticated(result);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    },
    [username, onAuthenticated]
  );

  return (
    <div className="auth-grid">
      <FaceCapture
        active={cameraOn}
        modelsReady={modelsReady}
        samples={LOGIN_SAMPLES}
        captureSignal={captureSignal}
        onCaptured={handleCaptured}
        onQualityChange={setQuality}
      />

      <div className="card">
        <h2 className="card__title">Sign in with your face</h2>
        <p className="card__text">
          Enter your username, then look at the camera. Your face is checked against
          your own stored template only.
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
            {busy ? 'Verifying…' : 'Sign in'}
          </button>
        )}

        <p className="card__hint">
          No account yet?{' '}
          <button type="button" className="linkbutton" onClick={onSwitchToRegister}>
            Register
          </button>
        </p>
      </div>
    </div>
  );
}

function average(descriptors) {
  const total = new Float32Array(descriptors[0].length);
  descriptors.forEach((descriptor) => {
    for (let i = 0; i < descriptor.length; i += 1) total[i] += descriptor[i];
  });
  for (let i = 0; i < total.length; i += 1) total[i] /= descriptors.length;
  return total;
}
