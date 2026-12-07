import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import PageWrapper from '../components/layout/PageWrapper';
import { doctorsAPI, settingsAPI } from '../services/api';

const defaults = {
  fallback_duration_minutes: 10,
  daily_reset: true,
  max_tokens_per_day: 50,
  recall_wait_minutes: 5,
};

export default function QueueSettings() {
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [settings, setSettings] = useState(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    doctorsAPI.list()
      .then((response) => {
        if (!active) return;
        const rows = response.data.data;
        setDoctors(rows);
        if (rows.length) setDoctorId(String(rows[0].id));
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Doctor queues could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!doctorId) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    settingsAPI.get(doctorId)
      .then((response) => {
        if (active) setSettings({ ...defaults, ...response.data.data });
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Queue settings could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [doctorId]);

  const updateSetting = (key, value) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!doctorId) return;
    setSaving(true);
    setError('');
    try {
      const response = await settingsAPI.update(doctorId, {
        ...settings,
        fallback_duration_minutes: Number(settings.fallback_duration_minutes),
        max_tokens_per_day: Number(settings.max_tokens_per_day),
        recall_wait_minutes: Number(settings.recall_wait_minutes),
      });
      setSettings({ ...defaults, ...response.data.data });
      toast.success('Queue settings saved.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Queue settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageWrapper title="Queue settings" subtitle="Configure token numbering limits and the fallback consultation duration used for wait estimates.">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {doctors.length > 0 && (
        <form className="card max-w-2xl space-y-5" onSubmit={submit}>
          <label className="block text-sm font-semibold text-gray-700">
            Doctor queue
            <select className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5" value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
              {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
            </select>
          </label>

          {loading
            ? <p className="text-sm text-gray-500" role="status">Loading queue settings…</p>
            : (
              <>
                <label className="block text-sm font-semibold text-gray-700">
                  Fallback consultation duration (minutes)
                  <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="60" required value={settings.fallback_duration_minutes} onChange={(event) => updateSetting('fallback_duration_minutes', event.target.value)} />
                  <span className="mt-1 block text-xs font-normal text-gray-500">Used until enough completed consultations exist to estimate a typical duration.</span>
                </label>

                <label className="block text-sm font-semibold text-gray-700">
                  Maximum tokens issued per day
                  <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="500" required value={settings.max_tokens_per_day} onChange={(event) => updateSetting('max_tokens_per_day', event.target.value)} />
                </label>

                <label className="flex items-start gap-3 text-sm text-gray-700">
                  <input className="mt-1 h-4 w-4" type="checkbox" checked={Boolean(settings.daily_reset)} onChange={(event) => updateSetting('daily_reset', event.target.checked)} />
                  <span><strong>Reset token numbering daily</strong><span className="mt-1 block text-xs text-gray-500">When disabled, numbering continues across dates for this doctor.</span></span>
                </label>

                <label className="block text-sm font-semibold text-gray-700">
                  Recall wait policy (minutes)
                  <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="60" required value={settings.recall_wait_minutes} onChange={(event) => updateSetting('recall_wait_minutes', event.target.value)} />
                  <span className="mt-1 block text-xs font-normal text-gray-500">A recalled patient who remains waiting beyond this period is automatically marked skipped and can be recalled again by staff.</span>
                </label>

                <button className="btn btn-primary btn-md" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
              </>
            )}
        </form>
      )}
      {!loading && doctors.length === 0 && <div className="card text-sm text-gray-500">No doctor queues are available to configure.</div>}
    </PageWrapper>
  );
}
