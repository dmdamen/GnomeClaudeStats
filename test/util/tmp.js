import GLib from 'gi://GLib';

export function makeTempDir() {
    return GLib.dir_make_tmp('claude-usage-XXXXXX');
}

export function writeFile(dir, name, content) {
    const path = GLib.build_filenamev([dir, name]);
    GLib.file_set_contents(path, content);
    return path;
}

export function removeDir(dir) {
    const d = GLib.Dir.open(dir, 0);
    let name;
    while ((name = d.read_name()))
        GLib.unlink(GLib.build_filenamev([dir, name]));
    d.close();
    GLib.rmdir(dir);
}
