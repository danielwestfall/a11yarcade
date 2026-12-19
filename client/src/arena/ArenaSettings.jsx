// Player settings shared by every arena game (saved once, used everywhere)
import { LAYOUTS } from './keymaps';

export default function ArenaSettings({ settings, setSettings, idPrefix = 'arena' }) {
  return (
    <fieldset className="arena-settings">
      <legend>Arena settings</legend>
      <label htmlFor={`${idPrefix}-sr`} className="arena-settings__row">
        <input id={`${idPrefix}-sr`} type="checkbox" checked={settings.srMode} onChange={(e) => setSettings({ srMode: e.target.checked })} />
        Screen reader mode: aim snaps to targets and every move is announced
      </label>
      <label htmlFor={`${idPrefix}-sonar`} className="arena-settings__row">
        <input id={`${idPrefix}-sonar`} type="checkbox" checked={settings.sonar} onChange={(e) => setSettings({ sonar: e.target.checked })} />
        Sonar beacon: pings toward the target you are aiming for
      </label>
      <label htmlFor={`${idPrefix}-voice`} className="arena-settings__row">
        <input id={`${idPrefix}-voice`} type="checkbox" checked={settings.voice} disabled={settings.srMode} onChange={(e) => setSettings({ voice: e.target.checked })} />
        Game voice reads announcements aloud{settings.srMode ? ' (off in screen reader mode)' : ''}
      </label>
      <label htmlFor={`${idPrefix}-layout`} className="arena-settings__row arena-settings__row--select">
        Keys
        <select id={`${idPrefix}-layout`} value={settings.layout} onChange={(e) => setSettings({ layout: e.target.value })}>
          {Object.entries(LAYOUTS).map(([id, l]) => <option key={id} value={id}>{l.label}</option>)}
        </select>
      </label>
    </fieldset>
  );
}
