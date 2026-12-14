'use client';
import { useEffect, useState } from 'react';
import type { Status, ProjectType, Worker, Package } from '@/lib/types';
import { useApp } from '@/context/AppContext';
import { saveSettings, updateWorkerNames, deleteWorker } from '@/lib/settings';

// Team mailboxes — matched to a worker by her name (first match wins)
const TEAM_EMAILS: { name: string; email: string }[] = [
  { name: 'חיה רבקה', email: 'hello@patriotit.co.il' },
  { name: 'טובי', email: 'office@patriotit.co.il' },
  { name: 'שולמית', email: 'projects@patriotit.co.il' },
  { name: 'נחמה', email: 'studio@patriotit.co.il' },
];

type EmailStatus = { state: 'idle' | 'loading' | 'success' | 'error'; message?: string };

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function SettingsModal({ open, onClose }: Props) {
  const { settings, setSettings, refresh } = useApp();
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [types, setTypes] = useState<ProjectType[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);

  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteStatus, setInviteStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [inviteError, setInviteError] = useState('');

  const [emailDrafts, setEmailDrafts] = useState<Record<number, string>>({});
  const [emailStatus, setEmailStatus] = useState<Record<number, EmailStatus>>({});

  useEffect(() => {
    if (!open) return;
    setStatuses([...settings.statuses]);
    setTypes([...settings.types]);
    setWorkers([...settings.workers]);
    setPackages([...settings.packages]);
    setInviteName('');
    setInviteEmail('');
    setInviteStatus('idle');
    setInviteError('');
    setEmailDrafts(Object.fromEntries(settings.workers.map(w => [w.id, w.email ?? ''])));
    setEmailStatus({});
  }, [open, settings]);

  function fillTeamEmails() {
    setEmailDrafts(prev => {
      const next = { ...prev };
      for (const w of workers) {
        const match = TEAM_EMAILS.find(t => w.name.includes(t.name));
        if (match) next[w.id] = match.email;
      }
      return next;
    });
  }

  async function handleUpdateEmail(worker: Worker) {
    const email = (emailDrafts[worker.id] ?? '').trim();
    if (!email || email === (worker.email ?? '')) return;
    setEmailStatus(prev => ({ ...prev, [worker.id]: { state: 'loading' } }));
    try {
      const res = await fetch('/api/update-worker-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workerId: worker.id, email }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmailStatus(prev => ({ ...prev, [worker.id]: { state: 'error', message: json.error ?? 'שגיאה' } }));
        return;
      }
      const saved = email.toLowerCase();
      setWorkers(prev => prev.map(w => w.id === worker.id ? { ...w, email: saved } : w));
      setEmailDrafts(prev => ({ ...prev, [worker.id]: saved }));
      setEmailStatus(prev => ({
        ...prev,
        [worker.id]: {
          state: 'success',
          message: json.invited
            ? 'נשלחה הזמנה למייל החדש להגדרת סיסמה'
            : 'עודכן — מעכשיו נכנסים עם המייל החדש ואותה סיסמה',
        },
      }));
    } catch {
      setEmailStatus(prev => ({ ...prev, [worker.id]: { state: 'error', message: 'שגיאת רשת' } }));
    }
  }

  async function handleSave() {
    const namedWorkers = workers.filter(w => w.name.trim());
    const newSettings = {
      statuses: statuses.filter(s => s.name.trim()),
      types: types.filter(t => t.name.trim()),
      packages: packages.filter(p => p.name.trim()),
    };
    await Promise.all([
      saveSettings(newSettings),
      updateWorkerNames(namedWorkers),
    ]);
    setSettings({ ...newSettings, workers: namedWorkers });
    onClose();
  }

  async function handleRemoveWorker(worker: Worker, idx: number) {
    if (!confirm(`למחוק את ${worker.name}?`)) return;
    if (worker.id) await deleteWorker(worker.id);
    setWorkers(prev => prev.filter((_, i) => i !== idx));
  }

  async function handleInvite() {
    if (!inviteName.trim() || !inviteEmail.trim()) return;
    setInviteStatus('loading');
    setInviteError('');
    try {
      const res = await fetch('/api/invite-worker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: inviteName.trim(), email: inviteEmail.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setInviteError(json.error ?? 'שגיאה');
        setInviteStatus('error');
      } else {
        setInviteStatus('success');
        setInviteName('');
        setInviteEmail('');
        await refresh();
      }
    } catch {
      setInviteError('שגיאת רשת');
      setInviteStatus('error');
    }
  }

  type LookupItem = { id?: number; name: string; sort_order: number };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type LookupSetter = React.Dispatch<React.SetStateAction<any[]>>;

  function addItem(setter: LookupSetter, sort_order: number) {
    setter((prev: LookupItem[]) => [...prev, { name: '', sort_order }]);
  }

  function removeItem(setter: LookupSetter, idx: number) {
    setter((prev: LookupItem[]) => prev.filter((_, i) => i !== idx));
  }

  function updateName(setter: LookupSetter, idx: number, name: string) {
    setter((prev: LookupItem[]) => prev.map((item, i) => i === idx ? { ...item, name } : item));
  }

  function renderList(
    items: LookupItem[],
    setter: LookupSetter,
    title: string,
    addLabel: string
  ) {
    return (
      <div className="settings-section">
        <h3>{title}</h3>
        <div className="tag-list">
          {items.map((item, i) => (
            <div key={item.id ?? `new-${i}`} className="tag-row">
              <input
                type="text"
                value={item.name}
                onChange={e => updateName(setter, i, e.target.value)}
              />
              <button className="btn-remove" onClick={() => removeItem(setter, i)}>×</button>
            </div>
          ))}
        </div>
        <button className="btn-add-item" onClick={() => addItem(setter, items.length)}>{addLabel}</button>
      </div>
    );
  }

  if (!open) return null;

  return (
    <div className="modal-overlay open" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal settings-modal">
        <h2>⚙️ הגדרות</h2>
        {renderList(statuses, setStatuses, 'סטטוסים', '+ הוספת סטטוס')}
        {renderList(types, setTypes, 'סוגי פרויקטים', '+ הוספת סוג')}
        {renderList(packages, setPackages, 'סוגי חבילות', '+ הוספת חבילה')}

        <div className="settings-section">
          <h3>עובדות</h3>
          <div className="tag-list">
            {workers.map((worker, i) => {
              const draft = emailDrafts[worker.id] ?? worker.email ?? '';
              const changed = draft.trim() !== '' && draft.trim().toLowerCase() !== (worker.email ?? '').toLowerCase();
              const status = emailStatus[worker.id];
              return (
                <div key={worker.id ?? `new-${i}`} className="worker-row">
                  <div className="tag-row">
                    <input
                      type="text"
                      value={worker.name}
                      onChange={e => updateName(setWorkers, i, e.target.value)}
                    />
                    <input
                      type="email"
                      className="worker-email-input"
                      placeholder="מייל כניסה"
                      value={draft}
                      onChange={e => setEmailDrafts(prev => ({ ...prev, [worker.id]: e.target.value }))}
                      onKeyDown={e => e.key === 'Enter' && changed && handleUpdateEmail(worker)}
                      dir="ltr"
                    />
                    {changed && (
                      <button
                        className="btn-update-email"
                        onClick={() => handleUpdateEmail(worker)}
                        disabled={status?.state === 'loading'}
                      >
                        {status?.state === 'loading' ? '...' : 'עדכון מייל'}
                      </button>
                    )}
                    <button className="btn-remove" onClick={() => handleRemoveWorker(worker, i)}>×</button>
                  </div>
                  {status?.message && (
                    <span className={status.state === 'error' ? 'invite-error' : 'invite-success'}>
                      {worker.name}: {status.message}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <button className="btn-add-item" onClick={fillTeamEmails}>
            ✉️ מילוי מיילי הצוות החדשים (patriotit.co.il)
          </button>

          <div className="invite-worker-form">
            <input
              type="text"
              placeholder="שם העובדת"
              value={inviteName}
              onChange={e => setInviteName(e.target.value)}
            />
            <input
              type="email"
              placeholder="כתובת מייל"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              dir="ltr"
            />
            <button
              className="btn-invite"
              onClick={handleInvite}
              disabled={inviteStatus === 'loading' || !inviteName.trim() || !inviteEmail.trim()}
            >
              {inviteStatus === 'loading' ? 'שולחת...' : '✉️ הזמן עובדת'}
            </button>
            {inviteStatus === 'success' && (
              <span className="invite-success">ההזמנה נשלחה! העובדת תקבל מייל להגדרת סיסמה.</span>
            )}
            {inviteStatus === 'error' && (
              <span className="invite-error">{inviteError}</span>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn-cancel" onClick={onClose}>ביטול</button>
          <button className="btn-save" onClick={handleSave}>שמור</button>
        </div>
      </div>
    </div>
  );
}
