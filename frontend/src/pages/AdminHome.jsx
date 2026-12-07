import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doctorsAPI, patientsAPI } from '../services/api';
import PageWrapper from '../components/layout/PageWrapper';

export default function AdminHome() {
  const [summary, setSummary] = useState({ doctors: 0, patients: 0 });
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([doctorsAPI.list(), patientsAPI.list()])
      .then(([doctors, patients]) => {
        if (active) {
          setSummary({
            doctors: doctors.data.data.length,
            patients: patients.data.data.length,
          });
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Dashboard data could not be loaded.');
      });
    return () => { active = false; };
  }, []);

  return (
    <PageWrapper title="Hospital overview" subtitle="Live operational overview. Queue numbers refresh from the hospital database.">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="stat-card"><span className="stat-label">Doctors</span><strong className="stat-value">{summary.doctors}</strong></div>
        <div className="stat-card"><span className="stat-label">Patients in latest 100 records</span><strong className="stat-value">{summary.patients}</strong></div>
      </section>
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="card">
          <h2 className="text-lg font-bold">Queue operations</h2>
          <p className="mt-1 text-sm text-gray-500">Register a visit, issue its QR ticket, or review the active queues.</p>
          <Link className="btn btn-primary btn-md mt-5" to="/admin/queue">Open queue desk</Link>
        </div>
        <div className="card">
          <h2 className="text-lg font-bold">Analytics</h2>
          <p className="mt-1 text-sm text-gray-500">Review consultation totals, wait time averages, workload, and busy hours.</p>
          <Link className="btn btn-secondary btn-md mt-5" to="/admin/analytics">View analytics</Link>
        </div>
        <div className="card">
          <h2 className="text-lg font-bold">Queue settings</h2>
          <p className="mt-1 text-sm text-gray-500">Set token caps, numbering behavior, and fallback duration by doctor.</p>
          <Link className="btn btn-secondary btn-md mt-5" to="/admin/settings">Configure queues</Link>
        </div>
      </section>
    </PageWrapper>
  );
}
