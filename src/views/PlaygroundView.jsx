import { useCallback, useState } from 'react';

import WebcamDetector from '../components/WebcamDetector';
import Controls from '../components/Controls';
import FacePanel from '../components/FacePanel';
import {
  DEFAULT_MATCH_THRESHOLD,
  deriveFaceId,
  formatFaceId,
  loadRegistry,
  makeEntry,
  matchFace,
  saveRegistry
} from '../lib/faceRegistry';

const DEFAULT_SETTINGS = {
  scoreThreshold: 0.5,
  inputSize: 416,
  showLandmarks: true,
  mirrored: true,
  recognise: true,
  matchThreshold: DEFAULT_MATCH_THRESHOLD
};

/**
 * The original local-only demo: enrol a face in this browser and get a stable
 * hex ID back. Kept alongside the authentication flow because it is the
 * quickest way to eyeball match distances without touching the database.
 */
export default function PlaygroundView({ models }) {
  const [active, setActive] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stats, setStats] = useState({ fps: 0, faces: 0 });
  const [registry, setRegistry] = useState(() => loadRegistry());
  const [visibleFaces, setVisibleFaces] = useState([]);
  const [enrolSignal, setEnrolSignal] = useState(0);
  const [enrolProgress, setEnrolProgress] = useState(null);
  const [notice, setNotice] = useState(null);

  const updateSetting = useCallback((key, value) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
  }, []);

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
      setRegistry((previous) => {
        const next = [...previous, makeEntry(id, descriptor, 10)];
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

  return (
    <>
      <div className="header__stats header__stats--row">
        <Stat label="FPS" value={active ? stats.fps : '—'} />
        <Stat label="Faces" value={active ? stats.faces : '—'} />
        <Stat label="Enrolled" value={registry.length} />
        <Stat label="Backend" value={models.backend || '—'} />
      </div>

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
            settings={settings}
            registry={registry}
            enrolSignal={enrolSignal}
            onStats={setStats}
            onFaces={setVisibleFaces}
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
          canEnrol={active && models.ready && settings.recognise && stats.faces > 0}
          enrolProgress={enrolProgress}
          registryCount={registry.length}
          onToggleCamera={() => setActive((value) => !value)}
          onEnrol={() => setEnrolSignal((value) => value + 1)}
          onForgetAll={handleForgetAll}
          onChange={updateSetting}
        />
      </main>
    </>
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
