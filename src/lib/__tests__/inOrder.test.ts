import { createOrder } from '../inOrder';

const later = (ms: number, value: string) => new Promise<string>((resolve) => setTimeout(() => resolve(value), ms));

describe('createOrder', () => {
  it('runs the jobs one after another in the order given, whatever their delays', async () => {
    const order = createOrder();
    const log: string[] = [];

    const a = order(async () => {
      log.push('a start');
      await later(30, 'a');
      log.push('a end');
      return 'A';
    });
    const b = order(async () => {
      log.push('b start');
      await later(0, 'b');
      log.push('b end');
      return 'B';
    });
    const c = order(async () => {
      log.push('c');
      return 'C';
    });

    await expect(Promise.all([a, b, c])).resolves.toEqual(['A', 'B', 'C']);
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end', 'c']);
  });

  it('a rejected job rejects its own caller and does not stop the next one', async () => {
    const order = createOrder();

    const failing = order(async () => {
      throw new Error('boom');
    });
    const next = order(async () => 'ok');

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ok');
  });
});
