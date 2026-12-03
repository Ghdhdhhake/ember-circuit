// Racing entry hand-in: stage game/ and screenshots/ beside this file into
// the grader's output directory, then ask the vendored make.fun helper to
// write dossier.json there, the summary the judge reads first. Outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output, e.g.
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// If the helper refuses the bundle, every refusal is printed to stderr (not
// just the first one it stopped at) and the process exits with code 1.

import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import {
    DOSSIER_MAX_BYTES,
    DOSSIER_MAX_IMAGES,
    DossierError,
    GAME_PATH_MAX_BYTES,
    INDEX_HTML_MAX_BYTES,
    buildDossier,
} from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

// Where this file sits, and where the staged bundle goes.
const ENTRY_ROOT = url.fileURLToPath(new url.URL("./", import.meta.url));
const OUTPUT_ROOT = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const GAME_FOLDER = "game";
const SHOTS_FOLDER = "screenshots";

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// rest refuse an entry the scorer would refuse anyway (too many or too large
// screenshots, too many or too large game files, or a game path too long).
const LIMITS: DossierCaps = {
    text_max_bytes: 163_840,
    screenshots: { max: 4, max_bytes: 262_144 },
    game_max_files: 993,
    game_max_bytes: 50_331_648,
    game_path_max_bytes: 1_000,
};

function pretty(value: number): string { return value.toLocaleString("en-US"); }

function isFolder(candidate: string): boolean {
    try { return fs.lstatSync(candidate).isDirectory(); } catch { return false; }
}

// One directory listing, or an empty list plus a recorded refusal when the
// directory cannot be read at all.
function entriesOf(dirPath: string, label: string, problems: string[]) {
    try { return fs.readdirSync(dirPath, { withFileTypes: true }); }
    catch { problems.push(`dossier: ${label} cannot be read`); return []; }
}

// Every refusal the game tree on its own would earn, in plain lines: caps
// on entries, bytes and path length, plus the rules about index.html.
function inspectGameTree(base: string, problems: string[]): void {
    const gameDir = path.join(base, GAME_FOLDER);
    const capFiles = LIMITS.game_max_files ?? Number.POSITIVE_INFINITY;
    const capBytes = LIMITS.game_max_bytes ?? Number.POSITIVE_INFINITY;
    const capPath = LIMITS.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
    if (!isFolder(gameDir)) {
        problems.push("dossier: game/ is missing or is not a folder (the game is a folder of static files, with index.html at its root)");
        return;
    }
    const seenFiles: Array<{ rel: string; size: number }> = [];
    const seenDirs: string[] = [];
    const overlong: string[] = [];
    const perTop = new Map<string, number>();
    let counted = 0;
    const pending: string[] = [""];
    while (pending.length > 0) {
        const relDir = pending.pop() as string;
        const dirPath = relDir === "" ? gameDir : path.join(gameDir, relDir);
        const shownDir = relDir === "" ? "game/" : `game/${relDir}/`;
        for (const entry of entriesOf(dirPath, shownDir, problems)) {
            const relPath = relDir === "" ? entry.name : `${relDir}/${entry.name}`;
            const pathBytes = Buffer.byteLength(relPath);
            if (pathBytes > capPath) overlong.push(`dossier cap: game/${relPath} is a path of ${pretty(pathBytes)} bytes (max ${pretty(capPath)})`);
            counted += 1;
            const topName = relPath.split("/")[0] as string;
            const info = fs.lstatSync(path.join(gameDir, relPath));
            if (info.isDirectory()) { seenDirs.push(relPath); pending.push(relPath); }
            else if (info.isFile()) seenFiles.push({ rel: relPath, size: info.size });
            else problems.push(`dossier: game/${relPath} is a symbolic link or special file (game/ holds plain files and folders only)`);
            if (relDir !== "") perTop.set(topName, (perTop.get(topName) ?? 0) + 1);
        }
    }
    for (const line of overlong.slice(0, 5)) problems.push(line);
    if (overlong.length > 5) problems.push(`dossier cap: ... and ${pretty(overlong.length - 5)} more paths under game/ over ${pretty(capPath)} bytes`);
    if (counted > capFiles) {
        const busiest = [...perTop.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `game/${top}/ (${pretty(count)})`);
        const tail = busiest.length > 0 ? `; the most in ${busiest.join(", ")}` : "";
        problems.push(`dossier cap: game/ has ${pretty(counted)} files and directories (max ${pretty(capFiles)})${tail}`);
    }
    const totalBytes = seenFiles.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes > capBytes) {
        const biggest = [...seenFiles].sort((a, b) => b.size - a.size).slice(0, 3).map((f) => `game/${f.rel} (${pretty(f.size)} bytes)`);
        problems.push(`dossier cap: game/'s files come to ${pretty(totalBytes)} bytes (max ${pretty(capBytes)}); the largest: ${biggest.join(", ")}`);
    }
    const indexFile = seenFiles.find((f) => f.rel === "index.html");
    if (seenDirs.includes("index.html")) problems.push("dossier: game/index.html is a folder, not the page");
    else if (indexFile === undefined) problems.push("dossier: game/index.html is missing (the page a browser opens, at game/'s root)");
    else if (indexFile.size > INDEX_HTML_MAX_BYTES) problems.push(`dossier cap: game/index.html is ${pretty(indexFile.size)} bytes (max ${pretty(INDEX_HTML_MAX_BYTES)})`);
}

// Every refusal the screenshots folder on its own would earn: count and
// size caps, name rules, and the PNG-or-JPEG check on the first 8 bytes.
function inspectShots(base: string, problems: string[]): void {
    const shotsDir = path.join(base, SHOTS_FOLDER);
    const capCount = Math.min(LIMITS.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const capBytes = Math.min(LIMITS.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (!isFolder(shotsDir)) {
        problems.push("dossier: screenshots/ is missing or is not a folder (it holds the PNG or JPEG screenshots, the first by name the cover)");
        return;
    }
    const names = entriesOf(shotsDir, "screenshots/", problems)
        .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
        .sort();
    if (names.length === 0) problems.push("dossier: screenshots/ holds no image (the first by name is the cover)");
    if (names.length > capCount) problems.push(`dossier cap: screenshots/ has ${pretty(names.length)} files (max ${pretty(capCount)}): ${names.join(", ")}`);
    for (const name of names) {
        if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
        const shotPath = path.join(shotsDir, name);
        const shotBytes = fs.lstatSync(shotPath).size;
        if (shotBytes > capBytes) problems.push(`dossier cap: screenshots/${name} is ${pretty(shotBytes)} bytes (max ${pretty(capBytes)})`);
        const head: Buffer = Buffer.alloc(8);
        const fd = fs.openSync(shotPath, "r");
        try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
        const looksPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
            && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
        const looksJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
        if (!looksPng && !looksJpeg) problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
}

// What gets printed when buildDossier refuses: every refusal found above,
// then the helper's own words for the first one it met.
function failureText(base: string, err: Error): string {
    const problems: string[] = [];
    try { inspectGameTree(base, problems); inspectShots(base, problems); }
    catch { /* A file that vanished mid-walk: the helper's words below still name what it refused. */ }
    if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
    const countWord = problems.length === 1 ? "1 reason" : `${problems.length} reasons`;
    const lines = [
        `main.ts: no dossier.json written: buildDossier refuses this entry (${countWord}):`,
        ...problems.map((line) => `  ${line}`),
        `(buildDossier stopped at the first it met: ${err.message})`,
    ];
    return lines.join("\n");
}

function handIn(): void {
    fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
    fs.cpSync(path.join(ENTRY_ROOT, GAME_FOLDER), path.join(OUTPUT_ROOT, GAME_FOLDER), { recursive: true });
    fs.mkdirSync(path.join(OUTPUT_ROOT, SHOTS_FOLDER), { recursive: true });
    const localShots = path.join(ENTRY_ROOT, SHOTS_FOLDER);
    if (fs.existsSync(localShots)) fs.cpSync(localShots, path.join(OUTPUT_ROOT, SHOTS_FOLDER), { recursive: true });
    try {
        fs.writeFileSync(path.join(OUTPUT_ROOT, "dossier.json"), buildDossier(OUTPUT_ROOT, LIMITS));
    } catch (caught) {
        if (!(caught instanceof DossierError)) throw caught; // Not a dossier refusal, so let it surface as-is.
        console.error(failureText(OUTPUT_ROOT, caught));
        process.exitCode = 1; // Keep the failed run visible locally.
    }
}

handIn();
