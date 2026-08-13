import { useCallback, useEffect, useMemo, useState } from 'react';

import WebcamDetector from './components/WebcamDetector';
import Controls from './components/Controls';
import FacePanel from './components/FacePanel';
import { loadModels } from './lib/faceapi';
import {
  DEFAULT_MATCH_THRESHOLD,
  deriveFaceId,
  formatFaceId,
  loadRegistry,
  makeEntry,
  matchFace,
  saveRegistry
} from './lib/faceRegistry';

const DEFAULT_SETTINGS = {
  scoreThreshold: 0.5,
  inputSize: 416,
  showLandmarks: true,
  mirrored: true,
  recognise: true,
  matchThreshold: DEFAULT_MATCH_THRESHOLD
};

export default function App() {
  const [models, setModels] = useState({ ready: false, backend: null, error: null });
  const [active, setActive] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stats, setStats] = useState({ fps: 0, faces: 0 });

  const [registry, setRegistry] = useState(() => loadRegistry());
  const [visibleFaces, setVisibleFaces] = useState([]);
  const [enrolSignal, setEnrolSignal] = useState(0);
  const [enrolProgress, setEnrolProgress] = useState(null);
  const [notice, setNotice] = useState(null);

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
  const handleFaces = useCallback((next) => setVisibleFaces(next), []);

  /**
   * Turns an averaged descriptor into a stored identity.
   *
   * Matching first is what guarantees one hex code per person: re-enrolling an
   * already-known face returns the existing code instead of minting a second
   * one for the same human.
   */
  const handleEnrolComplete = useCallback(
    async (descriptor) => {
      const existing = matchFace(registry, descriptor, settings.matchThreshold);

      if (existing.entry) {
        setNotice({
          tone: 'info',
          text: `Already enrolled as ${formatFaceId(existing.entry.id)} — distance ${existing.distance.toFixed(3)}.`
        });
        return;
      }

      const id = await deriveFaceId(descriptor);
      const entry = makeEntry(id, descriptor, 10);

      setRegistry((previous) => {
        const next = [...previous, entry];
        saveRegistry(next);
        return next;
      });
      setNotice({ tone: 'success', text: `Enrolled new face ${formatFaceId(id)}.` });
    },
    [registry, settings.matchThreshold]
  );

  const handleRename = useCallback((id, label) => {
    setRegistry((previous) => {
      const next = previous.map((entry) => (entry.id === id ? { ...entry, label } : entry));
      saveRegistry(next);
      return next;
    });
  }, []);

  const handleForget = useCallback((id) => {
    setRegistry((previous) => {
      const next = previous.filter((entry) => entry.id !== id);
      saveRegistry(next);
      return next;
    });
  }, []);

  const handleForgetAll = useCallback(() => {
    setRegistry([]);
    saveRegistry([]);
    setNotice({ tone: 'info', text: 'All enrolled faces removed.' });
  }, []);

  const canEnrol = active && models.ready && settings.recognise && stats.faces > 0;

  const detectorSettings = useMemo(() => settings, [settings]);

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
          <Stat label="Enrolled" value={registry.length} />
          <Stat label="Backend" value={models.backend || '—'} />
        </div>
      </header>

      {models.error && (
        <p className="banner banner--error">
          Could not load the face models: {models.error.message}. Check that{' '}
          <code>/models</code> is being served.
        </p>
      )}

      {notice && (
        <p className={`banner banner--${notice.tone}`} onAnimationEnd={() => setNotice(null)}>
          {notice.text}
        </p>
      )}

      <main className="main">
        <div className="column">
          <WebcamDetector
            active={active}
            modelsReady={models.ready}
            settings={detectorSettings}
            registry={registry}
            enrolSignal={enrolSignal}
            onStats={handleStats}
            onFaces={handleFaces}
            onEnrolProgress={setEnrolProgress}
            onEnrolComplete={handleEnrolComplete}
          />

          <FacePanel
            visibleFaces={visibleFaces}
            registry={registry}
            recognising={settings.recognise}
            onRename={handleRename}
            onForget={handleForget}
          />
        </div>

        <Controls
          active={active}
          modelsReady={models.ready}
          settings={settings}
          canEnrol={canEnrol}
          enrolProgress={enrolProgress}
          registryCount={registry.length}
          onToggleCamera={() => setActive((value) => !value)}
          onEnrol={() => setEnrolSignal((value) => value + 1)}
          onForgetAll={handleForgetAll}
          onChange={updateSetting}
        />
      </main>

      <footer className="footer">
        Face data never leaves this machine — descriptors are stored in this
        browser's localStorage only.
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
