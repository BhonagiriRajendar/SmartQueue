import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { queueAPI } from '../services/api';
import { useSocket } from '../contexts/SocketContext';

export default function WaitingRoom() {
  const { doctorId } = useParams();
  const { socket, joinDisplayRoom } = useSocket();
  const [display, setDisplay] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await queueAPI.getDisplay(doctorId);
      setDisplay(response.data.data);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Waiting-room display is unavailable.');
    }
  }, [doctorId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return undefined;
    joinDisplayRoom(doctorId);
    const update = (data) => setDisplay((current) => ({ ...current, ...data }));
    socket.on('display:updated', update);
    return () => socket.off('display:updated', update);
  }, [socket, doctorId, joinDisplayRoom]);
  useEffect(() => {
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white sm:p-10">
      <div className="mx-auto flex min-h-[80vh] max-w-6xl flex-col justify-center">
        <header className="text-center">
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-teal-300">SmartQueue · Live waiting room</p>
          <h1 className="mt-3 text-3xl font-bold sm:text-5xl">{display?.doctor_name || 'Consultation queue'}</h1>
        </header>
        {error && <p role="alert" className="mt-8 text-center text-red-300">{error}</p>}
        {display?.queue_paused && <p className="mt-6 rounded-xl bg-amber-400/10 p-4 text-center text-amber-200">Queue temporarily paused</p>}
        <section className="mt-10 grid gap-8 md:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-slate-300">Now serving</p>
            <p className="mt-5 text-8xl font-black text-teal-300 sm:text-9xl">{display?.current_token ? `#${display.current_token}` : '—'}</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/5 p-8">
            <p className="text-center text-sm font-semibold uppercase tracking-widest text-slate-300">Up next</p>
            <div className="mt-5 space-y-3">
              {(display?.next_tokens || []).length === 0 && <p className="py-8 text-center text-slate-400">No patients waiting</p>}
              {(display?.next_tokens || []).map((token, index) => <div key={`${token.token_number}-${index}`} className="flex items-center justify-between rounded-2xl bg-white/5 px-5 py-4"><span className="text-3xl font-bold">#{token.token_number}</span><span className="text-sm text-slate-300">{token.status === 'APPROACHING' ? 'Approaching' : 'Waiting'}</span></div>)}
            </div>
          </div>
        </section>
        <p className="mt-8 text-center text-sm text-slate-400">For your privacy, this display does not show patient names or personal information.</p>
      </div>
    </main>
  );
}
