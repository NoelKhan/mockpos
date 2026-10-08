import { useWindowDimensions } from 'react-native';

export const BREAKPOINTS = { tablet: 700, desktop: 1000 } as const;

/** Width of the left navigation rail on tablet/desktop; layouts subtract it when sizing grids. */
export const RAIL_WIDTH = 88;

export type FormFactor = 'phone' | 'tablet' | 'desktop';

/** One place to decide phone vs tablet vs desktop behaviour. */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const formFactor: FormFactor =
    width >= BREAKPOINTS.desktop ? 'desktop' : width >= BREAKPOINTS.tablet ? 'tablet' : 'phone';
  return {
    width,
    height,
    formFactor,
    isPhone: formFactor === 'phone',
    /** Tablet and desktop get the split register + side navigation. */
    isWide: formFactor !== 'phone',
    isDesktop: formFactor === 'desktop',
  };
}
