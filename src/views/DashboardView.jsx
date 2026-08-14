import { useEffect, useState } from 'react';

import { api } from '../auth/api';

export default function DashboardView({ session, onLogout, onManageFaces }) {
  const [profile, setProfile] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([api.me(), api.events()]).then(
      ([me, log]) => {
        if (cancelled) return;
        setProfile(me.user);
        setEvents(log.events);
      },
      (err) => {
        if (cancelled) return;
        // an expired or tampered token lands here
        if (err.status === 401) onLogout();
        else setError(err.message);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [onLogout]);

  return (
    <div className="dashboard">
      <div className="card">
        <h2 className="card__title">
          Signed in as {profile ? profile.username : session.user.username}
        </h2>

        {session.match && (
          <p className="card__text">
            Verified at distance <strong>{session.match.distance}</strong> against a
            threshold of {session.match.threshold}.{' '}
            {session.match.distance < session.match.threshold * 0.6
              ? 'Comfortable margin.'
              : 'Close to the limit — consider re-registering in better light.'}
          </p>
        )}

        {error && <p className="banner banner--error">{error}</p>}

        <dl className="facts">
          <Fact label="User ID" value={profile ? profile.id : '—'} />
          <Fact label="Display name" value={(profile && profile.displayName) || '—'} />
          <Fact label="Face templates" value={profile ? profile.templates : '—'} />
          <Fact
            label="Registered"
            value={profile ? new Date(profile.createdAt).toLocaleString() : '—'}
          />
        </dl>

        <button type="button" className="button button--enrol" onClick={onManageFaces}>
          Manage my faces
        </button>

        <button type="button" className="button button--stop" onClick={onLogout}>
          Sign out
        </button>
      </div>

      <div className="card">
        <h2 className="card__title">Recent authentication activity</h2>
        {events.length === 0 ? (
          <p className="card__text">No events yet.</p>
        ) : (
          <table className="events">
            <thead>
              <tr>
                <th>Event</th>
                <th>Distance</th>
                <th>Reason</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event, index) => (
                <tr key={index}>
                  <td>
                    <span className={`tag tag--${event.event}`}>
                      {event.event.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="events__num">{event.distance === null ? '—' : event.distance}</td>
                  <td className="events__reason">{event.reason || '—'}</td>
                  <td>{new Date(event.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="facts__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
