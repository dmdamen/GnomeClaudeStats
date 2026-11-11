import GLib from 'gi://GLib';

const dir = GLib.build_filenamev([GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]), '..', 'fixtures']);

export function loadFixture(name) {
    const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([dir, name]));
    return JSON.parse(new TextDecoder().decode(bytes));
}
