// Preferences window. Thin binding of GSettings keys to Adw widgets.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function spinRow(settings, key, title, subtitle, lower, upper, step) {
    const row = new Adw.SpinRow({
        title, subtitle,
        adjustment: new Gtk.Adjustment({lower, upper, step_increment: step, page_increment: step * 10}),
    });
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

export default class ClaudeUsagePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: 'Claude Stats'});
        window.add(page);

        const general = new Adw.PreferencesGroup({title: 'General'});
        page.add(general);
        general.add(spinRow(settings, 'refresh-interval', 'Refresh interval', 'Seconds between usage checks', 60, 3600, 30));
        const countdown = new Adw.SwitchRow({title: 'Show reset countdown', subtitle: 'Show time until the session resets in the top bar'});
        settings.bind('show-countdown', countdown, 'active', Gio.SettingsBindFlags.DEFAULT);
        general.add(countdown);

        const colors = new Adw.PreferencesGroup({title: 'Colours', description: 'When the session usage indicator changes colour'});
        page.add(colors);
        colors.add(spinRow(settings, 'warn-threshold', 'Warning at', 'Percentage', 1, 100, 1));
        colors.add(spinRow(settings, 'crit-threshold', 'Critical at', 'Percentage', 1, 100, 1));

        const advanced = new Adw.PreferencesGroup({title: 'Advanced'});
        page.add(advanced);
        const path = new Adw.EntryRow({title: 'Credentials file (empty: ~/.claude/.credentials.json)'});
        settings.bind('credentials-path', path, 'text', Gio.SettingsBindFlags.DEFAULT);
        advanced.add(path);
    }
}
