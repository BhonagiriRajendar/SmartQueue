import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { QRScanner, extractQrSecret } from '../components/qr/QRScanner';
import StatusBadge from '../components/queue/StatusBadge';
import { queueAPI, trackingAPI } from '../services/api';
import { useSocket } from '../contexts/SocketContext';

const isTrackingSecret = (value) => /^[a-f0-9]{64}$/i.test(value);

function applicationKey(key) {
  const padding = '='.repeat((4 - (key.length % 4)) % 4);
  const base64 = (key + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

export default function PatientTracking() {
  const { t, i18n } = useTranslation();
  const { qrSecret } = useParams();
  const navigate = useNavigate();
  const { socket, joinTokenRoom } = useSocket();
  const [manualValue, setManualValue] = useState(qrSecret || '');
  const [secret, setSecret] = useState(qrSecret || '');
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [preferences, setPreferences] = useState({
    in_app: true,
    web_push: false,
    fcm: false,
    sms: false,
    phone_number: '',
  });

  const loadStatus = useCallback(async () => {
    if (!isTrackingSecret(secret)) {
      setStatus(null);
      setError(secret ? 'Enter a valid SmartQueue tracking link or QR token.' : '');
      return;
    }
    setLoading(true);
    try {
      const response = await queueAPI.getTokenByQR(secret);
      setStatus(response.data.data);
      setError('');
    } catch (requestError) {
      setStatus(null);
      setError(requestError.response?.data?.message || 'Queue status could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [secret]);

  useEffect(() => {
    setSecret(qrSecret || '');
    setManualValue(qrSecret || '');
  }, [qrSecret]);

  useEffect(() => {
    if (!secret) return undefined;
    loadStatus();
    const timer = window.setInterval(loadStatus, 15000);
    return () => window.clearInterval(timer);
  }, [secret, loadStatus]);

  useEffect(() => {
    if (!secret || !socket) return undefined;
    joinTokenRoom(secret);
    const refresh = () => loadStatus();
    socket.on('token:status', refresh);
    return () => socket.off('token:status', refresh);
  }, [secret, socket, joinTokenRoom, loadStatus]);

  function openTracking(value) {
    const parsedSecret = extractQrSecret(value);
    if (!isTrackingSecret(parsedSecret)) {
      setError('That does not look like a SmartQueue QR link or token.');
      return;
    }
    navigate(`/track/${parsedSecret}`);
  }

  async function changeLanguage(language) {
    await i18n.changeLanguage(language);
    localStorage.setItem('sq_preferred_lang', language);
    if (secret) {
      try {
        await trackingAPI.setLanguage(secret, language);
      } catch {
        // Keep the local language usable if the server is unavailable.
      }
    }
  }

  async function checkIn() {
    if (!secret) return;
    setCheckingIn(true);
    try {
      await queueAPI.checkIn(secret);
      await loadStatus();
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Arrival could not be confirmed.');
    } finally {
      setCheckingIn(false);
    }
  }

  async function saveNotificationPreferences() {
    if (!secret) return;
    try {
      await trackingAPI.updatePreferences(secret, preferences);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Notification preferences could not be saved.');
    }
  }

  async function subscribeWebPush() {
    if (!secret || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setError('Browser Web Push is not supported on this device.');
      return;
    }
    try {
      const keyResponse = await trackingAPI.getVapidKey(secret);
      const publicKey = keyResponse.data.data.public_key;
      if (!publicKey) throw new Error('Web Push is not configured');
      const registration = await navigator.serviceWorker.register('/sw.js');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationKey(publicKey),
      });
      const json = subscription.toJSON();
      await trackingAPI.subscribeDevice(secret, {
        channel: 'web_push',
        endpoint_or_token: subscription.endpoint,
        keys: json.keys,
      });
      setPreferences((current) => ({ ...current, web_push: true }));
    } catch (requestError) {
      setError(requestError.message || 'Browser Web Push could not be enabled.');
    }
  }

  return (
    <main className="min-h-screen bg-surface-secondary px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-600 text-lg font-black text-white">SQ</div>
          <h1 className="mt-4 text-2xl font-black">{t('patient_queue')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('tracking_subtitle')}</p>
          <label className="mt-4 inline-flex items-center gap-2 text-sm text-gray-600">
            {t('language')}
            <select className="input py-1" value={i18n.resolvedLanguage || 'en'} onChange={(event) => changeLanguage(event.target.value)}>
              <option value="en">English</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>
          </label>
        </header>

        {!secret && (
          <section className="card space-y-4">
            <form onSubmit={(event) => { event.preventDefault(); openTracking(manualValue); }}>
              <label className="label" htmlFor="tracking-link">Enter or paste your secure ticket link</label>
              <div className="mt-1 flex gap-2">
                <input id="tracking-link" className="input min-w-0" value={manualValue} onChange={(event) => setManualValue(event.target.value)} placeholder="Paste the link printed on your ticket" />
                <button className="btn btn-primary btn-md shrink-0" type="submit">Track</button>
              </div>
            </form>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-primary-700">Scan QR code with this phone</summary>
              <div className="mt-4"><QRScanner autoStart={false} onScanSuccess={(value) => openTracking(value)} /></div>
            </details>
          </section>
        )}

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading && !status && <div className="card mt-4 animate-pulse text-center text-gray-500">Loading your queue status…</div>}
        {status && (
          <div className="mt-4 space-y-4">
            <section className="card text-center">
              <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">{t('your_token')}</p>
              <p className="my-2 text-6xl font-black tracking-tight text-primary-700">#{status.token_number}</p>
              <StatusBadge status={status.status} size="lg" />
              <div className="mt-6 grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">{t('department')}</p><p className="mt-1 font-semibold">{status.department_name}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">{t('doctor')}</p><p className="mt-1 font-semibold">{status.doctor_name}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">{t('currently_serving')}</p><p className="mt-1 text-xl font-bold">{status.current_serving_token ? `#${status.current_serving_token}` : '—'}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">{t('patients_ahead')}</p><p className="mt-1 text-xl font-bold">{status.patients_ahead}</p></div>
              </div>
              <div className="mt-4 rounded-2xl bg-primary-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">{t('estimated_wait')} · {t('not_guarantee')}</p>
                <p className="mt-1 text-2xl font-bold text-primary-900">{status.estimated_wait.range_label || status.estimated_wait.label}</p>
                {status.estimated_wait.updated_at && (
                  <p className="mt-1 text-xs text-primary-700">{t('updated')} {new Date(status.estimated_wait.updated_at).toLocaleString(i18n.resolvedLanguage)}</p>
                )}
                <p className="mt-2 text-xs text-primary-800">{status.estimated_wait.disclaimer || t('delay_disclaimer')}</p>
              </div>
              {status.presence_status === 'NOT_CHECKED_IN' && (
                <button type="button" className="btn btn-primary btn-md w-full" onClick={checkIn} disabled={checkingIn}>
                  {checkingIn ? 'Confirming…' : t('check_in')}
                </button>
              )}
              {status.queue_paused && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">The queue is temporarily paused. The estimate may change.</p>}
              <p className="mt-4 text-xs text-gray-400">Status updates automatically about every 15 seconds.</p>
            </section>
            {status.notifications?.length > 0 && (
              <section className="card">
                <h2 className="font-bold">{t('notifications')}</h2>
                <ul className="mt-3 space-y-3">
                  {status.notifications.map((notification) => (
                    <li key={notification.id} className="border-l-4 border-primary-400 pl-3">
                      <p className="text-sm">{notification.message}</p>
                      <time className="text-xs text-gray-400">{new Date(notification.created_at).toLocaleString()}</time>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="card">
              <h2 className="font-bold">Notification preferences</h2>
              <div className="mt-3 space-y-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={preferences.in_app} onChange={(event) => setPreferences((current) => ({ ...current, in_app: event.target.checked }))} />In-app notifications</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={preferences.web_push} onChange={(event) => setPreferences((current) => ({ ...current, web_push: event.target.checked }))} />Browser Web Push</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={preferences.fcm} onChange={(event) => setPreferences((current) => ({ ...current, fcm: event.target.checked }))} />Firebase Cloud Messaging</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={preferences.sms} onChange={(event) => setPreferences((current) => ({ ...current, sms: event.target.checked }))} />SMS</label>
                {preferences.sms && <input className="input" type="tel" value={preferences.phone_number} onChange={(event) => setPreferences((current) => ({ ...current, phone_number: event.target.value }))} placeholder="Mobile number" />}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary btn-md" onClick={saveNotificationPreferences}>Save preferences</button>
                <button type="button" className="btn btn-primary btn-md" onClick={subscribeWebPush}>Enable browser push</button>
              </div>
            </section>
            <button type="button" className="btn btn-secondary btn-md w-full" onClick={() => { setStatus(null); setSecret(''); setManualValue(''); navigate('/track'); }}>{t('track_another')}</button>
          </div>
        )}
      </div>
    </main>
  );
}
