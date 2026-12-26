import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRDisplay } from '../components/qr/QRDisplay';
import PageWrapper from '../components/layout/PageWrapper';
import StatusBadge from '../components/queue/StatusBadge';
import { departmentsAPI, doctorsAPI, patientsAPI, queueAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';

const emptyPatient = { full_name: '', age: '', gender: 'female', contact_number: '', address: '' };

export default function ReceptionDesk({ queueOnly = false }) {
  const { user } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [patient, setPatient] = useState(emptyPatient);
  const [registeredPatient, setRegisteredPatient] = useState(null);
  const [priorityCategory, setPriorityCategory] = useState('');
  const [priorityReason, setPriorityReason] = useState('');
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const title = queueOnly ? 'Queue management' : 'Register a patient';

  useEffect(() => {
    let active = true;
    Promise.all([departmentsAPI.list(), doctorsAPI.list()])
      .then(([departmentResponse, doctorResponse]) => {
        if (!active) return;
        const departmentRows = departmentResponse.data.data;
        setDepartments(departmentRows);
        setDoctors(doctorResponse.data.data);
        if (departmentRows.length) setDepartmentId(String(departmentRows[0].id));
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Departments and doctors could not be loaded.');
      });
    return () => { active = false; };
  }, []);

  const doctorsForDepartment = useMemo(() => doctors.filter((doctor) => (
    doctor.is_available
    && String(doctor.department_ids || '').split(',').includes(String(departmentId))
  )), [doctors, departmentId]);

  function updatePatient(field, value) {
    setPatient((current) => ({ ...current, [field]: value }));
    setRegisteredPatient(null);
  }

  useEffect(() => {
    if (queueOnly) {
      if (!doctorId && doctors.length) setDoctorId(String(doctors[0].id));
      return;
    }
    if (!doctorsForDepartment.length) {
      setDoctorId('');
      return;
    }
    if (doctorsForDepartment.length && !doctorsForDepartment.some((doctor) => String(doctor.id) === doctorId)) {
      setDoctorId(String(doctorsForDepartment[0].id));
    }
  }, [doctorsForDepartment, doctorId, doctors, queueOnly]);

  const loadQueue = useCallback(async () => {
    if (!doctorId) {
      setTokens([]);
      return;
    }
    try {
      const response = await doctorsAPI.getQueue(doctorId);
      setTokens(response.data.data.tokens);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Queue could not be loaded.');
    }
  }, [doctorId]);

  useEffect(() => { loadQueue(); }, [loadQueue]);

  async function submitRegistration(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      let patientId = registeredPatient?.id;
      if (!patientId) {
        const patientResponse = await patientsAPI.create({
          ...patient,
          age: Number(patient.age),
        });
        patientId = patientResponse.data.data.id;
        setRegisteredPatient(patientResponse.data.data);
      }
      const tokenResponse = await queueAPI.createToken({
        patient_id: patientId,
        doctor_id: Number(doctorId),
        department_id: Number(departmentId),
        priority_category: priorityCategory || null,
        priority_reason: priorityReason || null,
      });
      setTicket({ ...tokenResponse.data.data, patientName: patient.full_name });
      setRegisteredPatient(null);
      setPatient(emptyPatient);
      setPriorityCategory('');
      setPriorityReason('');
      toast.success(`Token #${tokenResponse.data.data.token_number} created.`);
      await loadQueue();
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Patient registration failed.';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function cancelToken(tokenId) {
    try {
      await queueAPI.cancelToken(tokenId);
      toast.success('Token cancelled.');
      await loadQueue();
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || 'Token could not be cancelled.');
    }
  }

  async function updatePresence(tokenId, presenceStatus) {
    try {
      await queueAPI.updatePresence({
        token_id: tokenId,
        presence_status: presenceStatus,
        reason: presenceStatus === 'ABSENT' ? 'Marked absent by reception' : 'Checked in by reception',
      });
      toast.success(presenceStatus === 'ABSENT' ? 'Patient marked absent.' : 'Patient checked in.');
      await loadQueue();
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || 'Presence could not be updated.');
    }
  }

  return (
    <PageWrapper title={title} subtitle="Create a visit-specific token. The QR contains only a random tracking link, never patient details.">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {!queueOnly && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <form onSubmit={submitRegistration} className="card space-y-5">
            <h2 className="text-lg font-bold">Patient details</h2>
            <label className="block"><span className="label">Full name</span><input required maxLength="150" className="input" value={patient.full_name} onChange={(event) => updatePatient('full_name', event.target.value)} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className="label">Age</span><input required type="number" min="0" max="120" className="input" value={patient.age} onChange={(event) => updatePatient('age', event.target.value)} /></label>
              <label className="block"><span className="label">Gender</span><select className="input" value={patient.gender} onChange={(event) => updatePatient('gender', event.target.value)}><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label>
            </div>
            <label className="block"><span className="label">Contact number</span><input required type="tel" maxLength="15" className="input" value={patient.contact_number} onChange={(event) => updatePatient('contact_number', event.target.value)} /></label>
            <label className="block"><span className="label">Address (optional)</span><input maxLength="500" className="input" value={patient.address} onChange={(event) => updatePatient('address', event.target.value)} /></label>
            <div className="border-t border-gray-100 pt-4">
              <h3 className="font-semibold">Visit and queue</h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="block"><span className="label">Department</span><select required className="input" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
                <label className="block"><span className="label">Doctor</span><select required className="input" value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>{doctorsForDepartment.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialization}</option>)}</select></label>
              </div>
              <label className="mt-4 block"><span className="label">Authorized priority category (optional)</span><select className="input" value={priorityCategory} onChange={(event) => setPriorityCategory(event.target.value)}><option value="">Standard queue</option><option value="senior_citizen">Senior citizen</option><option value="pregnant">Pregnant patient</option><option value="disability">Person with disability</option><option value="other">Other policy-approved accommodation</option></select></label>
              {priorityCategory && <label className="mt-4 block"><span className="label">Reason / policy note</span><input className="input" maxLength="500" value={priorityReason} onChange={(event) => setPriorityReason(event.target.value)} /></label>}
            </div>
            {registeredPatient && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Patient record created. Submit again to retry issuing the queue ticket without registering a duplicate.</p>}
            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading || !doctorId || !departmentId}>{loading ? 'Creating token…' : 'Register and issue QR ticket'}</button>
          </form>
          <aside className="space-y-4">
            {ticket ? (
              <QRDisplay
                qrDataUrl={ticket.qr_data_url}
                tokenNumber={ticket.token_number}
                patientName={ticket.patientName}
                doctorName={ticket.doctor_name}
                departmentName={ticket.department_name}
                hospitalName={import.meta.env.VITE_HOSPITAL_NAME || 'SmartQueue Hospital'}
              />
            ) : (
              <div className="card text-center">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-50 text-2xl text-primary-700">QR</div>
                <h2 className="mt-4 font-bold">Digital or printed ticket</h2>
                <p className="mt-2 text-sm text-gray-500">After registration, show the QR ticket or print it for patients without a smartphone.</p>
              </div>
            )}
          </aside>
        </div>
      )}
      {(queueOnly || user?.role === 'admin') && (
        <section className="card">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-lg font-bold">Today’s queue</h2><p className="text-sm text-gray-500">Names are visible to authorized staff only.</p></div>
            <label className="w-full max-w-sm"><span className="label">Doctor queue</span><select className="input" value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialization}</option>)}</select></label>
          </div>
          {tokens.length === 0 ? <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500">No tokens in this queue today.</p> : (
            <div className="table-wrapper"><table className="table"><thead><tr><th>Token</th><th>Patient</th><th>Status</th><th>Presence</th><th>Priority</th><th /></tr></thead><tbody>{tokens.map((token) => <tr key={token.id}><td className="font-bold">#{token.token_number}</td><td>{token.full_name}</td><td><StatusBadge status={token.status} /></td><td>{token.presence_status || 'NOT_CHECKED_IN'}</td><td>{token.priority ? token.priority_category?.replace('_', ' ') : 'Standard'}</td><td className="space-x-3">{token.presence_status === 'NOT_CHECKED_IN' && <button className="text-sm font-medium text-green-700 underline" onClick={() => updatePresence(token.id, 'PRESENT')}>Check in</button>}<button className="text-sm font-medium text-amber-700 underline" onClick={() => updatePresence(token.id, 'ABSENT')}>Absent</button>{['WAITING', 'APPROACHING', 'SKIPPED'].includes(token.status) && <button className="text-sm font-medium text-red-700 underline" onClick={() => cancelToken(token.id)}>Cancel</button>}</td></tr>)}</tbody></table></div>
          )}
        </section>
      )}
    </PageWrapper>
  );
}
