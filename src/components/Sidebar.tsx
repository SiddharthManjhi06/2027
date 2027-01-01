import { Icon, type IconName } from '../icons';
import type { PageKey } from '../types';
import { usePlanner } from '../store';

const NAV: { key: PageKey; label: string; icon: IconName; short?: string }[] = [
  { key: 'today', label: 'Today', icon: 'today' },
  { key: 'plan', label: 'Plan', icon: 'target' },
  { key: 'goals', label: 'Goals', icon: 'goals' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'habits', label: 'Habits', icon: 'habits' },
  { key: 'routines', label: 'Routines', icon: 'routine', short: 'Routines' },
  { key: 'journal', label: 'Journal', icon: 'pen' },
  { key: 'insights', label: 'Insights', icon: 'insights' },
  { key: 'year', label: 'Year', icon: 'year' },
];

interface SidebarProps {
  page: PageKey;
  onNavigate: (page: PageKey) => void;
}

export function Sidebar({ page, onNavigate }: SidebarProps) {
  const { state, toggleTheme, reset } = usePlanner();

  const handleReset = () => {
    if (window.confirm('Reset everything back to the sample planner?')) reset();
  };

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <button className="brand-mark" onClick={() => onNavigate('today')} aria-label="Northlight, go to Today">
        <span>N</span>
        <i aria-hidden="true" />
      </button>

      <nav className="nav">
        {NAV.map((item) => (
          <button
            key={item.key}
            className={`nav-btn ${page === item.key ? 'active' : ''}`}
            onClick={() => onNavigate(item.key)}
            aria-current={page === item.key ? 'page' : undefined}
            title={item.label}
          >
            <Icon name={item.icon} size={19} />
            <span className="nav-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="side-foot">
        <span className="side-year">2027</span>
        <button
          className={`round-btn ${page === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
          aria-label="Open settings"
          title="Settings and data"
        >
          <Icon name="settings" size={17} />
        </button>
        <button
          className="round-btn"
          onClick={toggleTheme}
          aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title="Light or dark"
        >
          <Icon name={state.theme === 'dark' ? 'sun' : 'moon'} size={17} />
        </button>
        <button className="round-btn" onClick={handleReset} aria-label="Reset to sample data" title="Reset sample data">
          <Icon name="reset" size={16} />
        </button>
      </div>
    </aside>
  );
}
