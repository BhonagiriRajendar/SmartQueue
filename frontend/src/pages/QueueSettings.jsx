import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import PageWrapper from '../components/layout/PageWrapper';
import { doctorsAPI, settingsAPI } from '../services/api';

const defaults = {
  fallback_duration_minutes: 10,
  daily_reset: true,
  max_tokens_per_day: 50,
  recall_wait_minutes: 5,
  grace_period_minutes: 5,
  max_recall_count: 2,
  mandatory_check_in: true,
  priority_fairness_interval: 4,
  priority_escalation_minutes: 60,
};

export default function QueueSettings() {
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [settings, setSettings] = useState(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scheduleRows, setScheduleRows] = useState([]);
  const [scheduleDay, setScheduleDay] = useState('1');
  const [scheduleStart, setScheduleStart] = useState('09:00');
  const [scheduleEnd, setScheduleEnd] = useState('17:00');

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
        grace_period_minutes: Number(settings.grace_period_minutes),
        max_recall_count: Number(settings.max_recall_count),
        priority_fairness_interval: Number(settings.priority_fairness_interval),
        priority_escalation_minutes: Number(settings.priority_escalation_minutes),
      });
      setSettings({ ...defaults, ...response.data.data });
      toast.success('Queue settings saved.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Queue settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const saveSchedule = async () => {
    if (!doctorId || scheduleRows.length === 0) return;
    setSaving(true);
    try {
      await doctorsAPI.setSchedule(doctorId, { schedules: scheduleRows });
      toast.success('Doctor schedule saved.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Schedule could not be saved.');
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

          <label className="block text-sm font-semibold text-gray-700">
            Grace period before a called patient is considered absent (minutes)
            <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="60" required value={settings.grace_period_minutes} onChange={(event) => updateSetting('grace_period_minutes', event.target.value)} />
          </label>

          <label className="block text-sm font-semibold text-gray-700">
            Maximum recalls per token
            <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="0" max="10" required value={settings.max_recall_count} onChange={(event) => updateSetting('max_recall_count', event.target.value)} />
          </label>

          <label className="flex items-start gap-3 text-sm text-gray-700">
            <input className="mt-1 h-4 w-4" type="checkbox" checked={Boolean(settings.mandatory_check_in)} onChange={(event) => updateSetting('mandatory_check_in', event.target.checked)} />
            <span><strong>Require check-in</strong><span className="mt-1 block text-xs text-gray-500">Reception or the secure patient link can confirm arrival.</span></span>
          </label>

          <label className="block text-sm font-semibold text-gray-700">
            Priority fairness interval
            <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="20" required value={settings.priority_fairness_interval} onChange={(event) => updateSetting('priority_fairness_interval', event.target.value)} />
            <span className="mt-1 block text-xs font-normal text-gray-500">Maximum priority entries before a general patient is served.</span>
          </label>

          <label className="block text-sm font-semibold text-gray-700">
            General-patient escalation threshold (minutes)
            <input className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5" type="number" min="1" max="1440" required value={settings.priority_escalation_minutes} onChange={(event) => updateSetting('priority_escalation_minutes', event.target.value)} />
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
            {doctors.length > 0 && (
              <section className="card mt-6 max-w-2xl">
                <h2 className="text-lg font-bold">Doctor schedule</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <select className="input" value={scheduleDay} onChange={(event) => setScheduleDay(event.target.value)}>
                    {['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((day, index) => <option key={day} value={index}>{day}</option>)}
                  </select>
                  <input className="input" type="time" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} />
                  <input className="input" type="time" value={scheduleEnd} onChange={(event) => setScheduleEnd(event.target.value)} />
                  <button type="button" className="btn btn-secondary btn-md" onClick={() => setScheduleRows((rows) => [...rows, { weekday: Number(scheduleDay), start_time: scheduleStart, end_time: scheduleEnd }])}>Add</button>
                </div>
                {scheduleRows.length > 0 && (
                  <div className="mt-4">
                    <ul className="space-y-2">{scheduleRows.map((row, index) => <li key={`${row.weekday}-${row.start_time}-${index}`} className="text-sm">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][row.weekday]} {row.start_time}-{row.end_time}</li>)}</ul>
                    <button type="button" className="btn btn-primary btn-md mt-4" onClick={saveSchedule} disabled={saving}>Save schedule</button>
                  </div>
                )}
              </section>
            )}
        </form>
      )}
      {!loading && doctors.length === 0 && <div className="card text-sm text-gray-500">No doctor queues are available to configure.</div>}
    </PageWrapper>
  );
}
