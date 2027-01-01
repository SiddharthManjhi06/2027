import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import { ACCENT_OPTIONS, type AccentKey, type GrowthProfile, type PlannerSettings } from '../types';
import { STORAGE_KEY, defaultSettings } from '../stateSchema';
import { buildBackup, csvFor, mergeStates, parseBackup, syncFocusToday, type BackupSummary, type CsvKind } from '../dataTransfer';
import { dueReminders } from '../reminders';
import { formatClock, formatDateKey } from '../utils';

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function notifSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function SettingsPage() {
  const { state, update, reset, toggleTheme } = usePlanner();
  const todayK = useTodayKey();
  const settings = state.settings;
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() => (notifSupported() ? Notification.permission : 'unsupported'));
  const [status, setStatus] = useState('');
  const [importInfo, setImportInfo] = useState<{ summary: BackupSummary; text: string } | null>(null);
  const [importError, setImportError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!('Notification' in window)) return;
    setPerm(Notification.permission);
  }, []);

  const setSettings = (patch: Partial<PlannerSettings>) => update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  const setPrefs = (patch: Partial<PlannerSettings['reminders']>) =>
    update((s) => ({ ...s, settings: { ...s.settings, reminders: { ...s.settings.reminders, ...patch } } }));
  const setProfile = (patch: Partial<GrowthProfile>) => update((s) => ({ ...s, profile: { ...s.profile, ...patch } }));
  const accent: AccentKey = settings.accent ?? 'teal';

  const flash = (message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus(''), 3500);
  };

  const setThemeMode = (mode: PlannerSettings['themeMode']) => {
    update((s) => ({
      ...s,
      theme: mode === 'system' ? s.theme : mode,
      settings: { ...s.settings, themeMode: mode },
    }));
  };

  const requestPermission = async () => {
    if (!notifSupported()) {
      flash('This browser does not support notifications.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
      flash(result === 'granted' ? 'Notifications are allowed for this site.' : result === 'denied' ? 'Notifications are blocked. You can change this in your browser site settings.' : 'No answer yet.');
    } catch {
      flash('Could not ask for notification permission.');
    }
  };

  const enableReminders = async (enabled: boolean) => {
    setPrefs({ enabled });
    if (enabled && notifSupported() && Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        setPerm(result);
      } catch {
        setPerm(Notification.permission);
      }
    }
  };

  const sendTest = () => {
    if (!notifSupported() || Notification.permission !== 'granted') {
      flash('Allow notifications first.');
      return;
    }
    try {
      new Notification('Northlight', { body: 'Reminders work while Northlight is open in this browser.' });
    } catch {
      flash('This browser blocked the test notification.');
    }
  };

  const exportJson = () => {
    download(`northlight-backup-${todayK}.json`, JSON.stringify(buildBackup(state), null, 2), 'application/json');
    flash('Backup file downloaded. Keep it somewhere safe.');
  };

  const exportCsv = (kind: CsvKind, label: string) => {
    const { filename, csv } = csvFor(kind, state, todayK);
    download(filename, csv, 'text/csv;charset=utf-8');
    flash(`${label} CSV downloaded.`);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    setImportInfo(null);
    if (file.size > 8 * 1024 * 1024) {
      setImportError('That file is larger than 8 MB. Is it a Northlight backup?');
      return;
    }
    let text = '';
    try {
      text = await file.text();
    } catch {
      setImportError('Could not read the file.');
      return;
    }
    const res = parseBackup(text);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    setImportInfo({ summary: res.summary, text });
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!importInfo) return;
    const res = parseBackup(importInfo.text);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    if (mode === 'replace') {
      const ok = window.confirm(
        `Replace your whole planner with this backup?\n\n${res.summary.habits} habits, ${res.summary.goals} goals and ${res.summary.journal} journal entries from the file will replace what is in this browser now.`,
      );
      if (!ok) return;
      update(() => syncFocusToday(res.state, todayK));
      flash('Planner replaced from the backup.');
    } else {
      update((s) => syncFocusToday(mergeStates(s, res.state), todayK));
      flash('Backup merged. Your existing records were kept.');
    }
    setImportInfo(null);
  };

  const resetAll = () => {
    if (!window.confirm('Reset everything back to the sample planner? Your habits, logs, goals, journal and routines in this browser will be replaced.')) return;
    if (!window.confirm('This cannot be undone. Do you want to export a backup first? Choose Cancel, then use “Download JSON backup”.')) return;
    reset();
    flash('Planner reset to the sample data.');
  };

  const deleteJournal = () => {
    if (state.journal.length === 0) return;
    if (!window.confirm(`Delete all ${state.journal.length} journal entries? This cannot be undone.`)) return;
    update((s) => ({ ...s, journal: [] }));
    flash('All journal entries deleted from this browser.');
  };

  const resetSettings = () => {
    update((s) => ({ ...s, settings: { ...defaultSettings(), themeMode: s.settings.themeMode } }));
    flash('Settings reset to defaults.');
  };

  const previewCues = dueReminders(state, new Date());
  const now = new Date();
  const previewClock = formatClock(now.getHours() * 60 + now.getMinutes(), settings.timeFormat);
  const previewDate = formatDateKey(todayK, settings.dateFormat);

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Settings
          </p>
          <h1>
            Make Northlight <em>yours.</em>
          </h1>
          <p className="page-sub">
            Appearance, formats, reminders and your data. Everything is stored in this browser only.
            There is no account and no cloud sync.
          </p>
        </div>
      </header>

      {status && (
        <p className="inline-hint" role="status">
          {status}
        </p>
      )}

      <div className="set-grid">
        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Appearance</p>
              <h2 className="card-title small">Theme</h2>
            </div>
          </header>
          <div className="seg set-seg" role="radiogroup" aria-label="Theme">
            {(
              [
                ['light', 'Light', 'sun'],
                ['dark', 'Dark', 'moon'],
                ['system', 'System', 'settings'],
              ] as [PlannerSettings['themeMode'], string, 'sun' | 'moon' | 'settings'][]
            ).map(([mode, label, icon]) => (
              <button key={mode} type="button" role="radio" aria-checked={settings.themeMode === mode} className={settings.themeMode === mode ? 'on' : ''} onClick={() => setThemeMode(mode)}>
                <Icon name={icon} size={13} /> {label}
              </button>
            ))}
          </div>
          <p className="field-hint">System follows the light or dark setting of your device. The sun and moon button in the sidebar switches between light and dark.</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={toggleTheme}>
            Quick switch: now {state.theme}
          </button>
          <div className="field v4-field v4-accent-field">
            <span>Accent colour</span>
            <div className="v4-accent-row" role="radiogroup" aria-label="Accent colour">
              {ACCENT_OPTIONS.map((opt) => (
                <button key={opt.value} type="button" role="radio" aria-checked={accent === opt.value} className={`v4-accent-swatch ${accent === opt.value ? 'on' : ''}`} data-swatch={opt.value} onClick={() => setSettings({ accent: opt.value })} title={opt.label}>
                  <i aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
            <p className="field-hint">Accent is used for active progress, the focus timer, selected controls and chart highlights.</p>
          </div>
          <label className="set-toggle">
            <input type="checkbox" checked={Boolean(settings.reducedMotion)} onChange={(e) => setSettings({ reducedMotion: e.target.checked })} />
            <span>
              <b>Reduced motion</b>
              <em>Turns off chart drawing, page rise and hover depth. Your device’s own reduced-motion setting is always respected too.</em>
            </span>
          </label>
        </section>

        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Personal profile</p>
              <h2 className="card-title small">How you work best</h2>
              <p className="card-sub">Used for workload checks and your focus target. You set it; Northlight does not guess.</p>
            </div>
          </header>
          <div className="field-row">
            <div className="field">
              <label htmlFor="set-working">Preferred working hours</label>
              <select id="set-working" className="select" value={state.profile.workingHours} onChange={(e) => setProfile({ workingHours: e.target.value as GrowthProfile['workingHours'] })}>
                <option value="early">Early (before 9)</option>
                <option value="standard">Standard (9 to 5)</option>
                <option value="late">Late (after 5)</option>
                <option value="flexible">Flexible</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="set-energy">Energy pattern</label>
              <select id="set-energy" className="select" value={state.profile.energyPattern} onChange={(e) => setProfile({ energyPattern: e.target.value as GrowthProfile['energyPattern'] })}>
                <option value="morning">Morning person</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
          </div>
          <div className="field-row three">
            <div className="field">
              <label htmlFor="set-avail">Free minutes for tasks a day</label>
              <input id="set-avail" className="input" type="number" min="30" max="900" step="15" value={state.profile.availableMinutes} onChange={(e) => setProfile({ availableMinutes: Math.min(900, Math.max(30, Number(e.target.value) || 240)) })} />
            </div>
            <div className="field">
              <label htmlFor="set-style">Planning style</label>
              <select id="set-style" className="select" value={state.profile.planningStyle} onChange={(e) => setProfile({ planningStyle: e.target.value as GrowthProfile['planningStyle'] })}>
                <option value="gentle">Gentle</option>
                <option value="balanced">Balanced</option>
                <option value="ambitious">Ambitious</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="set-focus-target">Focus sessions a week</label>
              <input id="set-focus-target" className="input" type="number" min="0" max="60" step="1" value={state.profile.weeklyFocusTarget} onChange={(e) => setProfile({ weeklyFocusTarget: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })} />
            </div>
          </div>
          <p className="field-hint">Today and the Plan week show open task minutes against your free minutes a day. The focus target is compared with real focus sessions on Insights → Consistency. Nothing leaves this device.</p>
        </section>

        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Formats</p>
              <h2 className="card-title small">Date, time and week</h2>
            </div>
          </header>
          <div className="field-row three">
            <div className="field">
              <label htmlFor="set-week">Calendar week starts on</label>
              <select id="set-week" className="select" value={settings.weekStart} onChange={(e) => setSettings({ weekStart: Number(e.target.value) === 0 ? 0 : 1 })}>
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="set-time">Time format</label>
              <select id="set-time" className="select" value={settings.timeFormat} onChange={(e) => setSettings({ timeFormat: e.target.value === '12h' ? '12h' : '24h' })}>
                <option value="24h">24-hour (18:30)</option>
                <option value="12h">12-hour (6:30 pm)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="set-date">Date format</label>
              <select id="set-date" className="select" value={settings.dateFormat} onChange={(e) => setSettings({ dateFormat: e.target.value === 'mdy' ? 'mdy' : e.target.value === 'ymd' ? 'ymd' : 'dmy' })}>
                <option value="dmy">Day / month / year</option>
                <option value="mdy">Month / day / year</option>
                <option value="ymd">Year-month-day</option>
              </select>
            </div>
          </div>
          <p className="field-hint">
            Preview: <b>{previewDate}</b> at <b>{previewClock}</b>. The week start changes the Calendar grid. Time and date formats show in the journal, today’s upcoming list and new reminders.
          </p>
        </section>

        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Calendar</p>
              <h2 className="card-title small">What shows on the calendar</h2>
            </div>
          </header>
          <div className="set-toggles">
            {(
              [
                ['habits', 'Scheduled habits', 'A small count in the day cell and a list in the selected day panel.'],
                ['routines', 'Routines', 'Routines due on that day.'],
                ['goals', 'Goal deadlines', 'Goals whose deadline falls on that day.'],
              ] as [keyof PlannerSettings['calendarShow'], string, string][]
            ).map(([key, label, hint]) => (
              <label key={key} className="set-toggle">
                <input
                  type="checkbox"
                  checked={settings.calendarShow[key]}
                  onChange={(e) => setSettings({ calendarShow: { ...settings.calendarShow, [key]: e.target.checked } })}
                />
                <span>
                  <b>{label}</b>
                  <em>{hint}</em>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Reminders</p>
              <h2 className="card-title small">Gentle in-app notifications</h2>
            </div>
            <span className="soft-pill">{notifSupported() ? `Browser permission: ${perm}` : 'Not supported in this browser'}</span>
          </header>
          <div className="set-note">
            <Icon name="bell" size={15} />
            <p>
              Reminders use your browser’s notification system. They fire only while Northlight is open in a tab or window.
              There is no background service and no push server, so a closed browser will not send reminders.
            </p>
          </div>
          <label className="set-toggle">
            <input type="checkbox" checked={settings.reminders.enabled} onChange={(e) => void enableReminders(e.target.checked)} />
            <span>
              <b>Enable reminders</b>
              <em>Habit and routine times, goal deadlines, daily and weekly review cues.</em>
            </span>
          </label>
          <div className="set-reminder-btns">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void requestPermission()}>
              <Icon name="bell" size={14} /> {perm === 'granted' ? 'Permission granted' : perm === 'denied' ? 'Blocked — change in browser site settings' : 'Allow notifications'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={sendTest} disabled={perm !== 'granted'}>
              Send a test
            </button>
          </div>
          {perm === 'denied' && <p className="field-hint set-warn">Your browser is blocking notifications for this site. Allow them in the site settings next to the address bar. In-app reminders will not appear until then.</p>}
          <div className="set-toggles">
            {(
              [
                ['habits', 'Habit times', 'A reminder at the preferred time of each habit that is still open.'],
                ['routines', 'Routine times', 'A reminder when a routine is due and not complete.'],
                ['goals', 'Goal deadlines', 'A reminder on each of the last three days before a deadline.'],
                ['dailyReview', 'Daily review', 'One quiet nudge at 21:30.'],
                ['weeklyReview', 'Weekly review', 'One cue on Sunday at 18:00.'],
              ] as [keyof PlannerSettings['reminders'], string, string][]
            ).map(([key, label, hint]) => (
              <label key={key} className="set-toggle">
                <input type="checkbox" checked={Boolean(settings.reminders[key])} onChange={(e) => setPrefs({ [key]: e.target.checked })} />
                <span>
                  <b>{label}</b>
                  <em>{hint}</em>
                </span>
              </label>
            ))}
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="set-quiet-start">Quiet hours start</label>
              <input id="set-quiet-start" className="input" type="time" value={settings.reminders.quietStart} onChange={(e) => setPrefs({ quietStart: e.target.value || '22:00' })} />
            </div>
            <div className="field">
              <label htmlFor="set-quiet-end">Quiet hours end</label>
              <input id="set-quiet-end" className="input" type="time" value={settings.reminders.quietEnd} onChange={(e) => setPrefs({ quietEnd: e.target.value || '07:00' })} />
            </div>
          </div>
          <p className="field-hint">Quiet hours can cross midnight. No reminder fires between these times. Due now: {previewCues.length === 0 ? 'nothing' : previewCues.map((c) => c.title).join(', ')}.</p>
        </section>

        <section className="card set-card set-data">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Data safety</p>
              <h2 className="card-title small">Backup, export and import</h2>
            </div>
            <span className="soft-pill">Stored in this browser</span>
          </header>
          <div className="set-note">
            <Icon name="archive" size={15} />
            <p>
              Northlight keeps your planner in this browser’s local storage under <code>{STORAGE_KEY}</code>.
              Clearing site data or using another browser or device will not carry your planner over.
              Download a backup from time to time. Nothing is uploaded anywhere.
            </p>
          </div>
          <div className="set-actions">
            <button type="button" className="btn btn-primary" onClick={exportJson}>
              <Icon name="download" size={15} /> Download JSON backup
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={15} /> Import a backup…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void onFile(e)} aria-label="Choose a Northlight backup file" />
          </div>

          {importError && <p className="form-error" role="alert">{importError}</p>}

          {importInfo && (
            <div className="set-import">
              <h3>Check this file before importing</h3>
              <ul>
                <li><b>{importInfo.summary.habits}</b> habits · <b>{importInfo.summary.habitLogDays}</b> days of habit log</li>
                <li><b>{importInfo.summary.goals}</b> goals · <b>{importInfo.summary.tasks}</b> tasks · <b>{importInfo.summary.calendarEntries}</b> calendar entries</li>
                <li><b>{importInfo.summary.routines}</b> routines · <b>{importInfo.summary.journal}</b> journal entries · <b>{importInfo.summary.experiments}</b> experiments</li>
                <li><b>{importInfo.summary.focusDays}</b> days of focus history · planner version {importInfo.summary.version}</li>
                {importInfo.summary.letters != null && <li><b>{importInfo.summary.letters}</b> future-self letters · <b>{importInfo.summary.shutdowns ?? 0}</b> daily shutdowns</li>}
              </ul>
              <p className="field-hint">
                <b>Merge</b> keeps your current records and adds the file’s records. When the same record exists in both, the file wins.
                <b> Replace</b> removes what is in this browser now and uses the file only.
              </p>
              <div className="set-actions">
                <button type="button" className="btn btn-primary" onClick={() => applyImport('merge')}>
                  Merge into my planner
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => applyImport('replace')}>
                  Replace everything with this file
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setImportInfo(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <h3 className="in-sub">Spreadsheet export (CSV)</h3>
          <p className="field-hint">CSV files download to your device. Journal CSV includes your private journal text, so keep that file private.</p>
          <div className="set-csv-grid">
            {(
              [
                ['habits', 'Habits'],
                ['habit-log', 'Habit log'],
                ['goals', 'Goals'],
                ['tasks', 'Tasks'],
                ['calendar', 'Calendar'],
                ['focus', 'Focus sessions'],
                ['journal', 'Journal'],
              ] as [CsvKind, string][]
            ).map(([kind, label]) => (
              <button key={kind} type="button" className="btn btn-ghost btn-sm" onClick={() => exportCsv(kind, label)}>
                <Icon name="download" size={13} /> {label}
              </button>
            ))}
          </div>

          <h3 className="in-sub">Reset</h3>
          <div className="set-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetSettings}>
              Reset settings to defaults
            </button>
            <button type="button" className="btn btn-ghost btn-sm set-danger" onClick={deleteJournal} disabled={state.journal.length === 0}>
              <Icon name="trash" size={14} /> Delete all journal entries ({state.journal.length})
            </button>
            <button type="button" className="btn btn-ghost btn-sm set-danger" onClick={resetAll}>
              <Icon name="reset" size={14} /> Reset the whole planner
            </button>
          </div>
        </section>

        <section className="card set-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Privacy</p>
              <h2 className="card-title small">What leaves this device</h2>
            </div>
          </header>
          <ul className="set-privacy-list">
            <li><Icon name="check" size={13} /> No account, no login, no analytics and no tracking.</li>
            <li><Icon name="check" size={13} /> No network requests for your planner data. It stays in this browser.</li>
            <li><Icon name="check" size={13} /> Journal text is never sent anywhere and is not used by any AI feature.</li>
            <li><Icon name="check" size={13} /> Backups and CSV files are created on your device and saved where you choose.</li>
            <li><Icon name="check" size={13} /> Two tabs on the same browser stay in sync. Other devices do not.</li>
          </ul>
          <p className="field-hint">
            Cloud sync is not built. The documented next step is a local-first sync layer with an optional
            Supabase backend and row-level security. See <code>docs/cloud-and-ai-architecture.md</code>.
          </p>
        </section>
      </div>
    </div>
  );
}
