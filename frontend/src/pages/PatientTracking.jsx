import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QRScanner, extractQrSecret } from '../components/qr/QRScanner';
import StatusBadge from '../components/queue/StatusBadge';
import { queueAPI } from '../services/api';
import { useSocket } from '../contexts/SocketContext';

const isTrackingSecret = (value) => /^[a-f0-9]{64}$/i.test(value);

export default function PatientTracking() {
  const { qrSecret } = useParams();
  const navigate = useNavigate();
  const { socket, joinTokenRoom } = useSocket();
  const [manualValue, setManualValue] = useState(qrSecret || '');
  const [secret, setSecret] = useState(qrSecret || '');
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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

  return (
    <main className="min-h-screen bg-surface-secondary px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-600 text-lg font-black text-white">SQ</div>
          <h1 className="mt-4 text-2xl font-black">Your hospital queue</h1>
          <p className="mt-1 text-sm text-gray-500">Check your latest status without signing in.</p>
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
              <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">Your token</p>
              <p className="my-2 text-6xl font-black tracking-tight text-primary-700">#{status.token_number}</p>
              <StatusBadge status={status.status} size="lg" />
              <div className="mt-6 grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Department</p><p className="mt-1 font-semibold">{status.department_name}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Doctor</p><p className="mt-1 font-semibold">{status.doctor_name}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Currently serving</p><p className="mt-1 text-xl font-bold">{status.current_serving_token ? `#${status.current_serving_token}` : '—'}</p></div>
                <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Patients ahead</p><p className="mt-1 text-xl font-bold">{status.patients_ahead}</p></div>
              </div>
              <div className="mt-4 rounded-2xl bg-primary-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">Estimated wait · not a guarantee</p>
                <p className="mt-1 text-2xl font-bold text-primary-900">{status.estimated_wait.label}</p>
              </div>
              {status.queue_paused && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">The queue is temporarily paused. The estimate may change.</p>}
              <p className="mt-4 text-xs text-gray-400">Status updates automatically about every 15 seconds.</p>
            </section>
            {status.notifications?.length > 0 && (
              <section className="card">
                <h2 className="font-bold">Queue notifications</h2>
                <ul className="mt-3 space-y-3">{status.notifications.map((notification) => <li key={notification.id} className="border-l-4 border-primary-400 pl-3"><p className="text-sm">{notification.message}</p><time className="text-xs text-gray-400">{new Date(notification.created_at).toLocaleString()}</time></li>)}</ul>
              </section>
            )}
            <button type="button" className="btn btn-secondary btn-md w-full" onClick={() => { setStatus(null); setSecret(''); setManualValue(''); navigate('/track'); }}>Track another ticket</button>
          </div>
        )}
      </div>
    </main>
  );
}
