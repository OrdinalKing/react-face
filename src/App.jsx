import { useCallback, useEffect, useState } from 'react';

import LoginView from './views/LoginView';
import RegisterView from './views/RegisterView';
import DashboardView from './views/DashboardView';
import FacesView from './views/FacesView';
import PlaygroundView from './views/PlaygroundView';
import { api, getToken, setToken } from './auth/api';
import { loadModels } from './lib/faceapi';

export default function App() {
  const [models, setModels] = useState({ ready: false, backend: null, error: null });
  const [session, setSession] = useState(null);
  const [view, setView] = useState('login');
  const [tab, setTab] = useState('auth');
  const [restoring, setRestoring] = useState(Boolean(getToken()));

  useEffect(() => {
    let cancelled = false;
    loadModels().then(
      (backend) => !cancelled && setModels({ ready: true, backend, error: null }),
      (error) => !cancelled && setModels({ ready: false, backend: null, error })
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // A token in localStorage survives a reload; confirm it is still valid.
  useEffect(() => {
    if (!getToken()) return undefined;
    let cancelled = false;

    api.me().then(
      (result) => {
        if (cancelled) return;
        setSession({ user: result.user, match: null });
        setRestoring(false);
      },
      () => {
        if (cancelled) return;
        setToken(null);
        setRestoring(false);
      }
    );

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthenticated = useCallback((result) => {
    setToken(result.token);
    setSession({ user: result.user, match: result.match });
  }, []);

  const handleLogout = useCallback(() => {
    setToken(null);
    setSession(null);
    setView('login');
  }, []);

  const showDashboard = useCallback(() => setView('dashboard'), []);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1 className="header__title">Face Authentication</h1>
          <p className="header__subtitle">
            React 18 · Node 12 · MySQL · 1:1 verification
          </p>
        </div>
        <nav className="tabs">
          <button
            type="button"
            className={`tabs__item${tab === 'auth' ? ' is-active' : ''}`}
            onClick={() => setTab('auth')}
          >
            Authentication
          </button>
          <button
            type="button"
            className={`tabs__item${tab === 'playground' ? ' is-active' : ''}`}
            onClick={() => setTab('playground')}
          >
            Playground
          </button>
        </nav>
      </header>

      {models.error && (
        <p className="banner banner--error">
          Could not load the face models: {models.error.message}
        </p>
      )}

      {tab === 'playground' ? (
        <PlaygroundView models={models} />
      ) : restoring ? (
        <p className="card card--centered">Restoring your session…</p>
      ) : session ? (
        view === 'faces' ? (
          <FacesView modelsReady={models.ready} onBack={showDashboard} />
        ) : (
          <DashboardView
            session={session}
            onLogout={handleLogout}
            onManageFaces={() => setView('faces')}
          />
        )
      ) : view === 'register' ? (
        <RegisterView
          modelsReady={models.ready}
          onSwitchToLogin={() => setView('login')}
        />
      ) : (
        <LoginView
          modelsReady={models.ready}
          onAuthenticated={handleAuthenticated}
          onSwitchToRegister={() => setView('register')}
        />
      )}

      <footer className="footer">
        Face descriptors are computed in your browser and compared on the server.
        Images are never uploaded. Backend: {models.backend || '—'}
      </footer>
    </div>
  );
}
