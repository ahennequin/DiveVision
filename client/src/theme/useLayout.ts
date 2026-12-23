import { useWindowDimensions } from 'react-native';

import { breakpoints, layout, sizes, type Breakpoint } from './tokens';

export function breakpointFor(width: number): Breakpoint {
  if (width >= breakpoints.expanded) return 'expanded';
  if (width >= breakpoints.medium) return 'medium';
  return 'compact';
}

export function galleryColumnsFor(width: number): number {
  const breakpoint = breakpointFor(width);
  if (breakpoint === 'compact') return layout.galleryColumns.compact;
  if (breakpoint === 'expanded') return layout.galleryColumns.expanded;
  return width >= layout.mediumWide ? layout.galleryColumns.medium : layout.galleryColumns.mediumNarrow;
}

/** The responsive numbers of design report 5.5 for the current window width. */
export function useLayout() {
  const { width } = useWindowDimensions();
  const breakpoint = breakpointFor(width);
  const margin = layout.margin[breakpoint];
  const contentWidth = Math.min(width, sizes.page.content + 2 * margin);
  return {
    width,
    breakpoint,
    /** Side margin of pages. */
    margin,
    /** The width of the content column including its margins. */
    contentWidth,
    galleryColumns: galleryColumnsFor(width),
    galleryGap: layout.galleryGap[breakpoint],
  };
}
