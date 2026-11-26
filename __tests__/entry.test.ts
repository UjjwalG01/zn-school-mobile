// Node modules are declared here, as in src/features/driver/__tests__/isolation.test.ts (no @types/node in this project).
declare const require: (name: string) => unknown;
declare const __dirname: string;

const { readFileSync } = require('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const { join } = require('path') as { join: (...parts: string[]) => string };

// The task must be registered before the router loads (Android may start the app without a screen).
describe('app entry order', () => {
  it('imports the location task before expo-router/entry', () => {
    const source = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const task = source.indexOf("import './src/features/driver/gps/task';");
    const router = source.indexOf("import 'expo-router/entry';");

    expect(task).toBeGreaterThanOrEqual(0);
    expect(router).toBeGreaterThanOrEqual(0);
    expect(task).toBeLessThan(router);
  });
});
