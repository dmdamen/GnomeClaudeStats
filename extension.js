// GNOME Shell glue: renders the view model from lib/ into the top bar.
// Keep logic out of this file; it is not unit tested (see lib/ and test/).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {UsageClient} from './lib/api.js';
import {resolveCredentialsPath} from './lib/credentials.js';
import {Poller} from './lib/poller.js';
import {makeFetcher} from './lib/source.js';
import {buildViewModel} from './lib/viewmodel.js';

const SEVERITIES = ['normal', 'warn', 'crit', 'unknown'];
const BAR_WIDTH = 260;
const TICK_SECONDS = 30;

function setSeverity(actor, sev) {
    for (const s of SEVERITIES)
        actor.remove_style_class_name(`claude-stats-${s}`);
    actor.add_style_class_name(`claude-stats-${sev}`);
}

// GNOME 48 replaced St.BoxLayout:vertical with :orientation (51 removed it).
function vbox(params) {
    const box = new St.BoxLayout(params);
    if ('orientation' in box)
        box.orientation = Clutter.Orientation.VERTICAL;
    else
        box.vertical = true;
    return box;
}

const LimitRow = GObject.registerClass(
class LimitRow extends PopupMenu.PopupBaseMenuItem {
    _init() {
        super._init({reactive: false, can_focus: false});
        const box = vbox({x_expand: true, style_class: 'claude-stats-row'});
        const header = new St.BoxLayout({x_expand: true});
        this._title = new St.Label({style_class: 'claude-stats-row-title', x_expand: true});
        this._value = new St.Label();
        header.add_child(this._title);
        header.add_child(this._value);
        const trough = new St.Widget({style_class: 'claude-stats-trough'});
        this._fill = new St.Widget({style_class: 'claude-stats-fill'});
        trough.add_child(this._fill);
        this._reset = new St.Label({style_class: 'claude-stats-row-reset'});
        box.add_child(header);
        box.add_child(trough);
        box.add_child(this._reset);
        this.add_child(box);
    }

    update(row) {
        this._title.text = row.label;
        this._value.text = row.valueText;
        this._fill.width = Math.round(row.fraction * BAR_WIDTH);
        setSeverity(this._fill, row.severity);
        this._reset.text = row.resetText ?? '';
        this._reset.visible = Boolean(row.resetText);
    }
});

const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    _init(ext, {onRefresh, onOpen}) {
        super._init(0.5, 'Claude Stats');

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        box.add_child(new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${ext.path}/icons/claude-stats-symbolic.svg`)),
            style_class: 'system-status-icon claude-stats-icon',
        }));
        this._label = new St.Label({text: '—', y_align: Clutter.ActorAlign.CENTER, style_class: 'claude-stats-label'});
        box.add_child(this._label);
        this.add_child(box);

        this._rows = new Map();
        this._rowSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._rowSection);

        this._extra = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._status = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._status.label.add_style_class_name('claude-stats-status');
        this._status.label.clutter_text.line_wrap = true;
        this.menu.addMenuItem(this._extra);
        this.menu.addMenuItem(this._status);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._footer = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._footer.label.add_style_class_name('claude-stats-footer');
        this.menu.addMenuItem(this._footer);
        this.menu.addAction('Refresh now', onRefresh);
        this.menu.addAction('Settings', () => ext.openPreferences());

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                onOpen();
        });
    }

    render(vm) {
        this._label.text = vm.panel.text;
        setSeverity(this._label, vm.panel.severity);

        const keys = new Set(vm.rows.map(r => r.key));
        for (const [key, item] of this._rows) {
            if (!keys.has(key)) {
                item.destroy();
                this._rows.delete(key);
            }
        }
        vm.rows.forEach((row, i) => {
            let item = this._rows.get(row.key);
            if (!item) {
                item = new LimitRow();
                this._rows.set(row.key, item);
                this._rowSection.addMenuItem(item, i);
            }
            item.update(row);
        });

        this._extra.label.text = vm.extraText ?? '';
        this._extra.visible = Boolean(vm.extraText);
        this._status.label.text = vm.status ?? '';
        this._status.visible = Boolean(vm.status);
        this._footer.label.text = vm.footer;
    }
});

export default class ClaudeUsageExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._client = new UsageClient();
        this._poller = new Poller({
            fetch: makeFetcher({
                client: this._client,
                credentialsPath: () => resolveCredentialsPath(this._settings.get_string('credentials-path')),
            }),
            onUpdate: () => this._render(),
            interval: this._settings.get_uint('refresh-interval'),
        });

        this._indicator = new Indicator(this, {
            onRefresh: () => this._poller.refresh(),
            onOpen: () => this._poller.refreshIfStale(),
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._settingsIds = [
            this._settings.connect('changed::refresh-interval',
                () => this._poller.setInterval(this._settings.get_uint('refresh-interval'))),
            this._settings.connect('changed::credentials-path', () => this._poller.refresh()),
            ...['warn-threshold', 'crit-threshold', 'show-countdown'].map(
                k => this._settings.connect(`changed::${k}`, () => this._render())),
        ];

        this._tickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._render();
            return GLib.SOURCE_CONTINUE;
        });

        this._render();
        this._poller.start();
    }

    disable() {
        GLib.source_remove(this._tickId);
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        this._poller.destroy();
        this._client.destroy();
        this._indicator.destroy();
        this._tickId = 0;
        this._settingsIds = null;
        this._poller = null;
        this._client = null;
        this._indicator = null;
        this._settings = null;
    }

    _render() {
        this._indicator?.render(buildViewModel(this._poller.state, {
            now: new Date(),
            thresholds: {
                warn: this._settings.get_uint('warn-threshold'),
                crit: this._settings.get_uint('crit-threshold'),
            },
            countdown: this._settings.get_boolean('show-countdown'),
        }));
    }
}
