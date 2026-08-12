import { useCallback, useEffect, useState } from 'react';

import WebcamDetector from './components/WebcamDetector';
import Controls from './components/Controls';
import { loadModels } from './lib/faceapi';

const DEFAULT_SETTINGS = {
  scoreThreshold: 0.5,
  inputSize: 416,
  showLandmarks: true,
  mirrored: true
};

export default function App() {
  const [models, setModels] = useState({ ready: false, backend: null, error: null });
  const [active, setActive] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stats, setStats] = useState({ fps: 0, faces: 0 });

  useEffect(() => {
    let cancelled = false;

    loadModels().then(
      (backend) => {
        if (!cancelled) setModels({ ready: true, backend, error: null });
      },
      (error) => {
        if (!cancelled) setModels({ ready: false, backend: null, error });
      }
    );

    return () => {
      cancelled = true;
    };
  }, []);

  const updateSetting = useCallback((key, value) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
  }, []);

  const handleStats = useCallback((next) => setStats(next), []);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1 className="header__title">Face Recognition</h1>
          <p className="header__subtitle">
            React 18 · face-api.js · runs entirely in your browser
          </p>
        </div>
        <div className="header__stats">
          <Stat label="FPS" value={active ? stats.fps : '—'} />
          <Stat label="Faces" value={active ? stats.faces : '—'} />
          <Stat label="Backend" value={models.backend || '—'} />
        </div>
      </header>

      {models.error && (
        <p className="banner banner--error">
          Could not load the face models: {models.error.message}. Check that{' '}
          <code>/models</code> is being served.
        </p>
      )}

      <main className="main">
        <WebcamDetector
          active={active}
          modelsReady={models.ready}
          settings={settings}
          onStats={handleStats}
        />

        <Controls
          active={active}
          modelsReady={models.ready}
          settings={settings}
          onToggleCamera={() => setActive((value) => !value)}
          onChange={updateSetting}
        />
      </main>

      <footer className="footer">
        No video ever leaves this machine — detection runs locally via WebGL.
      </footer>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}
