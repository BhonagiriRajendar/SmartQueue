import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import PageWrapper from '../components/layout/PageWrapper';
import StatusBadge from '../components/queue/StatusBadge';
import { doctorsAPI, queueAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';

export default function DoctorDashboard() {
  const { user } = useAuth();
  const { socket, joinDoctorRoom } = useSocket();
  const [doctor, setDoctor] = useState(null);
  const [queue, setQueue] = useState([]);
  const [paused, setPaused] = useState(false);
  const [availabilityStatus, setAvailabilityStatus] = useState('AVAILABLE');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const response = await doctorsAPI.list();
      const doctors = response.data.data;
      const assigned = user.role === 'admin' ? doctors[0] : doctors.find((item) => Number(item.user_id) === Number(user.id));
      if (!assigned) throw new Error('No doctor profile is assigned to this account.');
      setDoctor(assigned);
      setPaused(Boolean(assigned.queue_paused));
      setAvailabilityStatus(assigned.availability_status || 'AVAILABLE');
      const queueResponse = await doctorsAPI.getQueue(assigned.id);
      setQueue(queueResponse.data.data.tokens);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [user.id, user.role]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!doctor || !socket) return undefined;
    joinDoctorRoom(doctor.id);
    const refresh = (event) => {
      if (Number(event.doctorId) === Number(doctor.id)) load();
    };
    socket.on('queue:updated', refresh);
    return () => socket.off('queue:updated', refresh);
  }, [doctor, socket, joinDoctorRoom, load]);
  useEffect(() => {
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function perform(action, tokenId) {
    try {
      if (action === 'call') await queueAPI.callNext({ doctor_id: doctor.id });
      if (action === 'start') await queueAPI.startConsultation({ token_id: tokenId });
      if (action === 'complete') await queueAPI.completeConsultation({ token_id: tokenId });
      if (action === 'skip') await queueAPI.skipToken({ token_id: tokenId });
      if (action === 'recall') await queueAPI.recallToken(tokenId);
      if (action === 'pause') await queueAPI.pauseQueue({ doctor_id: doctor.id });
      if (action === 'resume') await queueAPI.resumeQueue({ doctor_id: doctor.id });
      if (action === 'availability') {
        await doctorsAPI.setAvailability(doctor.id, {
          status: availabilityStatus,
          reason: 'Updated by the assigned doctor',
        });
      }
      await load();
      toast.success(action === 'call' ? 'Next patient called.' : 'Queue updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Queue action failed.');
    }
  }

  const active = queue.find((token) => ['CALLED', 'IN_CONSULTATION'].includes(token.status));
  const next = queue.some((token) => ['WAITING', 'APPROACHING'].includes(token.status));

  return (
    <PageWrapper title="Doctor queue" subtitle={doctor ? `${doctor.name} · ${doctor.specialization}` : 'Your assigned consultation queue'}>
      <div className="flex flex-wrap gap-3">
        <button className="btn btn-primary btn-lg" disabled={!doctor || !next || Boolean(active) || paused} onClick={() => perform('call')}>Call next patient</button>
        <button className="btn btn-secondary btn-lg" disabled={!doctor} onClick={() => perform(paused ? 'resume' : 'pause')}>{paused ? 'Resume queue' : 'Pause queue'}</button>
        <label className="flex items-center gap-2 text-sm font-semibold">
          Availability
          <select className="input" value={availabilityStatus} onChange={(event) => setAvailabilityStatus(event.target.value)}>
            <option value="AVAILABLE">Available</option>
            <option value="BUSY">Busy</option>
            <option value="ON_BREAK">On break</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>
        </label>
        <button className="btn btn-secondary btn-md" disabled={!doctor} onClick={() => perform('availability')}>Update availability</button>
      </div>
      {loading ? <div className="card animate-pulse">Loading today’s queue…</div> : queue.length === 0 ? (
        <div className="card text-center"><h2 className="font-bold">No patients waiting</h2><p className="mt-1 text-sm text-gray-500">New check-ins will appear here automatically.</p></div>
      ) : (
        <div className="space-y-3">
          {queue.map((token) => (
            <article key={token.id} className="card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-3"><span className="text-2xl font-black text-primary-700">#{token.token_number}</span><StatusBadge status={token.status} />{token.priority === 1 && <span className="badge-purple">{token.priority_category?.replace('_', ' ')}</span>}</div>
                <p className="mt-2 text-base font-semibold">{token.full_name}</p>
                <p className="mt-1 text-sm text-gray-500">Presence: {token.presence_status || 'NOT_CHECKED_IN'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {token.status === 'CALLED' && <button className="btn btn-primary btn-md" onClick={() => perform('start', token.id)}>Start consultation</button>}
                {token.status === 'IN_CONSULTATION' && <button className="btn btn-success btn-md" onClick={() => perform('complete', token.id)}>Complete</button>}
                {['CALLED', 'APPROACHING'].includes(token.status) && <button className="btn btn-outline btn-md" onClick={() => perform('skip', token.id)}>Skip</button>}
                {token.status === 'SKIPPED' && <button className="btn btn-secondary btn-md" onClick={() => perform('recall', token.id)}>Recall to queue</button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </PageWrapper>
  );
}
