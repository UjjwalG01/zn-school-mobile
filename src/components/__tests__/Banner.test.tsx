import { render, screen } from '@testing-library/react-native';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { palettes } from '../../theme/tokens';
import { Banner } from '../Banner';

const colors = palettes.light;

/** Every host node of the rendered tree, depth first. */
const nodes = (node: unknown, out: { props: Record<string, unknown> }[] = []) => {
  if (Array.isArray(node)) node.forEach((child) => nodes(child, out));
  else if (node && typeof node === 'object') {
    const element = node as { props?: Record<string, unknown>; children?: unknown };
    if (element.props) out.push(element as { props: Record<string, unknown> });
    nodes(element.children, out);
  }
  return out;
};

/** The green dot: a 12pt view painted in the success colour. */
const dots = (tree: unknown) =>
  nodes(tree).filter((node) => {
    const style = StyleSheet.flatten(node.props.style as never) as { backgroundColor?: string; width?: number } | undefined;
    return style?.width === 12 && style.backgroundColor === colors.success;
  });

describe('Banner', () => {
  it('success: shows the text, a green dot, and a 2pt border on the container', async () => {
    const { toJSON } = await render(<Banner tone="success">The position of the bus is being sent.</Banner>);

    expect(screen.getByText('The position of the bus is being sent.')).toBeTruthy();
    expect(dots(toJSON())).toHaveLength(1);
    expect(StyleSheet.flatten(toJSON()?.props.style as never)).toMatchObject({
      borderWidth: 2,
      borderColor: colors.success,
    });
  });

  it('info: no dot, and the container keeps the hairline border', async () => {
    const { toJSON } = await render(<Banner tone="info">Saved data</Banner>);

    expect(screen.getByText('Saved data')).toBeTruthy();
    expect(dots(toJSON())).toHaveLength(0);
    expect(StyleSheet.flatten(toJSON()?.props.style as StyleProp<ViewStyle>).borderWidth).toBe(StyleSheet.hairlineWidth);
  });
});
