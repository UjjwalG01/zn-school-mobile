import { render, screen, userEvent } from '@testing-library/react-native';

import { getSession, resetSessionForTests, selectTenant, setShells, startSession } from '../../auth/session';
import { ShellSwitcher } from '../ShellSwitcher';

beforeEach(() => {
  resetSessionForTests();
  startSession();
  selectTenant('t1');
});

describe('ShellSwitcher (F1: every shell in reach)', () => {
  it('cycles teacher → guardian → driver → teacher with three shells', async () => {
    setShells(['teacher', 'guardian', 'driver'], 'teacher');
    await render(<ShellSwitcher />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Switch to Guardian' }));
    expect(getSession().shell).toBe('guardian');

    await userEvent.setup().press(screen.getByRole('button', { name: 'Switch to Driver' }));
    expect(getSession().shell).toBe('driver');

    await userEvent.setup().press(screen.getByRole('button', { name: 'Switch to Teacher' }));
    expect(getSession().shell).toBe('teacher');
  });

  it('toggles between the two shells a user holds', async () => {
    setShells(['teacher', 'driver'], 'driver');
    await render(<ShellSwitcher />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Switch to Teacher' }));
    expect(getSession().shell).toBe('teacher');
  });

  it('renders nothing with one shell', async () => {
    setShells(['driver'], 'driver');
    await render(<ShellSwitcher />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
