import React, { useEffect, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import PageWrapper from '../components/layout/PageWrapper';
import { analyticsAPI } from '../services/api';

const initialData = { summary: null, doctors: [], weekly: [], peakHours: [] };

export default function AdminAnalytics() {
  const [data, setData] = useState(initialData);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      analyticsAPI.getSummary(),
      analyticsAPI.getDoctorStats(),
      analyticsAPI.getWeekly(),
      analyticsAPI.getPeakHours(),
    ])
      .then(([summary, doctors, weekly, peakHours]) => {
        if (!active) return;
        setData({
          summary: summary.data.data,
          doctors: doctors.data.data,
          weekly: weekly.data.data.map((row) => ({
            ...row,
            total_tokens: Number(row.total_tokens),
            completed_tokens: Number(row.completed_tokens),
          })),
          peakHours: peakHours.data.data.map((row) => ({
            ...row,
            hour: Number(row.hour),
            total_tokens: Number(row.total_tokens),
          })),
        });
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Analytics could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const summary = data.summary || {};
  return (
    <PageWrapper title="Queue analytics" subtitle="Operational totals and trends from persisted queue and consultation records.">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {loading && <p className="text-sm text-gray-500" role="status">Loading analytics…</p>}
      {!loading && !error && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="stat-card"><span className="stat-label">Tokens issued</span><strong className="stat-value">{summary.total_tokens ?? 0}</strong></div>
            <div className="stat-card"><span className="stat-label">Consultations completed</span><strong className="stat-value">{summary.completed_tokens ?? 0}</strong></div>
            <div className="stat-card"><span className="stat-label">Average wait (minutes)</span><strong className="stat-value">{summary.average_wait_minutes ?? '—'}</strong></div>
            <div className="stat-card"><span className="stat-label">Average consultation (minutes)</span><strong className="stat-value">{summary.average_consultation_minutes ?? '—'}</strong></div>
          </section>

          <section className="grid gap-6 xl:grid-cols-2">
            <div className="card">
              <h2 className="mb-4 text-lg font-bold text-gray-900">Daily queue volume</h2>
              {data.weekly.length === 0
                ? <p className="text-sm text-gray-500">No queue data for the last seven days.</p>
                : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.weekly}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="queue_date" tickFormatter={(value) => String(value).slice(5)} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Line type="monotone" dataKey="total_tokens" name="Tokens" stroke="#0f766e" strokeWidth={3} />
                        <Line type="monotone" dataKey="completed_tokens" name="Completed" stroke="#2563eb" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
            </div>

            <div className="card">
              <h2 className="mb-4 text-lg font-bold text-gray-900">Visits by hour</h2>
              {data.peakHours.length === 0
                ? <p className="text-sm text-gray-500">No hourly queue data for the last seven days.</p>
                : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="hour" tickFormatter={(hour) => `${String(hour).padStart(2, '0')}:00`} />
                        <YAxis allowDecimals={false} />
                        <Tooltip labelFormatter={(hour) => `${String(hour).padStart(2, '0')}:00`} />
                        <Bar dataKey="total_tokens" name="Tokens" fill="#0f766e" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
            </div>
          </section>

          <section className="card">
            <h2 className="mb-4 text-lg font-bold text-gray-900">Doctor workload</h2>
            {data.doctors.length === 0
              ? <p className="text-sm text-gray-500">No doctor records are available.</p>
              : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead><tr className="border-b text-xs uppercase text-gray-500"><th className="py-3">Doctor</th><th>Total tokens</th><th>Completed</th><th>Average wait</th></tr></thead>
                    <tbody>
                      {data.doctors.map((doctor) => (
                        <tr className="border-b last:border-0" key={doctor.doctor_id}>
                          <td className="py-3 font-medium text-gray-900">{doctor.doctor_name}</td>
                          <td>{doctor.total_tokens}</td>
                          <td>{doctor.completed_tokens}</td>
                          <td>{doctor.average_wait_minutes == null ? '—' : `${doctor.average_wait_minutes} min`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </section>
          <p className="text-xs text-gray-500">Reporting window: {summary.from} to {summary.to}. Waiting times are calculated from server timestamps and are historical averages.</p>
        </>
      )}
    </PageWrapper>
  );
}
