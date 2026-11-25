// Static isolation checks for the driver code (TRANSPORT_DRIVER_PLAN §4). They read the source, so a driver screen that imports
// teacher or guardian code, names a staff or guardian route, or a driver API call outside /portal/driver/ fails here. The Node
// modules Jest runs this file with are declared here, as in the guardian isolation check (no new package).
declare const require: (name: string) => unknown;
declare const __dirname: string;
interface NodeFs {
  readdirSync: (dir: string) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
  statSync: (path: string) => { isDirectory: () => boolean };
}
const { readdirSync, readFileSync, statSync } = require('fs') as NodeFs;
const { join } = require('path') as { join: (...parts: string[]) => string };

const ROOT = join(__dirname, '..', '..', '..', '..');

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : filesUnder(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const DRIVER_SOURCES = [
  ...filesUnder(join(ROOT, 'src', 'features', 'driver')),
  ...filesUnder(join(ROOT, 'app', 'driver')),
];
const OTHER_SHELL_SOURCES = [
  ...filesUnder(join(ROOT, 'src', 'features', 'teacher')),
  ...filesUnder(join(ROOT, 'src', 'features', 'guardian')),
  ...filesUnder(join(ROOT, 'app', 'teacher')),
  ...filesUnder(join(ROOT, 'app', 'guardian')),
];

const read = (path: string) => readFileSync(path, 'utf8');

describe('driver isolation', () => {
  it('imports no teacher or guardian code', () => {
    const offending = DRIVER_SOURCES.filter((path) => /from ['"][^'"]*\/(teacher|guardian)\//.test(read(path)));
    expect(offending).toEqual([]);
  });

  it('names no staff or guardian route', () => {
    const otherRoutes =
      /['"`]\/(finance|academic|attendance|students|staff|guardians|reports|transport|portal\/guardian|portal\/teacher)\b/;
    expect(DRIVER_SOURCES.filter((path) => otherRoutes.test(read(path)))).toEqual([]);
  });

  it('calls only /portal/driver/ paths from the API module', () => {
    const paths = read(join(ROOT, 'src', 'api', 'driver.ts')).match(/['"`]\/[^'"`]*/g) ?? [];
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((path) => !/^['"`]\/portal\/driver\//.test(path))).toEqual([]);
  });

  it('teacher and guardian code import nothing from the driver feature', () => {
    const offending = OTHER_SHELL_SOURCES.filter((path) => /from ['"][^'"]*\/driver\//.test(read(path)));
    expect(offending).toEqual([]);
  });
});
