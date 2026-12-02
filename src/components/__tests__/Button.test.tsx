import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MIN_TOUCH_TARGET } from '../../theme/tokens';
import { Button } from '../Button';

describe('Button', () => {
  it('large: 64pt tall, with 19pt title text', async () => {
    await render(<Button size="large" title="Complete trip" onPress={jest.fn()} />);

    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Complete trip' }).props.style)).toMatchObject({
      minHeight: 64,
    });
    expect(StyleSheet.flatten(screen.getByText('Complete trip').props.style)).toMatchObject({ fontSize: 19 });
  });

  it('without a size: at least the minimum touch target, and no 19pt title', async () => {
    await render(<Button title="Save" onPress={jest.fn()} />);

    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Save' }).props.style)).toMatchObject({
      minHeight: MIN_TOUCH_TARGET,
    });
    expect(StyleSheet.flatten(screen.getByText('Save').props.style).fontSize).not.toBe(19);
  });
});
