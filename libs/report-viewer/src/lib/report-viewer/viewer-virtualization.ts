import type { VirtualViewport } from '@rendara/report-renderer';

/**
 * Page-virtualization measurement for the viewer (E10-S3).
 *
 * The shared {@link ReportDocument} virtualizes its continuous scroll view — it
 * keeps every (cheap, correctly-sized) page slot but mounts the expensive per-page
 * renderer only for the pages near the viewport. The *decision* (the window maths)
 * lives in the renderer's pure `visiblePageWindow`; the viewer owns the scroll
 * container, so it measures the live {@link VirtualViewport} the window is computed
 * from and feeds it down.
 *
 * Both functions here keep that measurement small and testable: {@link
 * measureVirtualViewport} reads the four metrics the window needs from the scroll
 * container and its rendered page slots, and {@link virtualViewportsEqual} lets the
 * viewer hold the metrics in a value-equal signal so re-measuring to the same
 * position is a no-op (no render churn, and no feedback loop when measurement runs
 * after every render).
 */

/**
 * Measures the live scroll metrics for the virtualization window from a scroll
 * `container` that holds a stack of `.rdr-page-slot` elements (the main
 * {@link ReportDocument}'s pages). Returns `null` when there are no slots yet — the
 * renderer treats that as "render every page", so nothing is ever hidden on an
 * unmeasured container.
 *
 * The page stride (slot height + inter-page gap) is read from the offset between
 * the first two slots, so it needs no assumptions about the gap or zoom; with a
 * single page it falls back to that slot's own height. `contentTopPx` is the first
 * slot's top within the container's scrollable content, so the window maths is
 * correct even when the pages sit below other scrolling content.
 */
export function measureVirtualViewport(container: HTMLElement): VirtualViewport | null {
  const slots = container.querySelectorAll<HTMLElement>('.rdr-page-slot');
  const first = slots[0];
  if (!first) {
    return null;
  }
  const containerRect = container.getBoundingClientRect();
  const firstRect = first.getBoundingClientRect();
  const contentTopPx = firstRect.top - containerRect.top + container.scrollTop;

  const second = slots[1];
  const pageStridePx = second
    ? second.getBoundingClientRect().top - firstRect.top
    : firstRect.height;

  return {
    scrollTop: container.scrollTop,
    viewportHeight: container.clientHeight,
    contentTopPx,
    pageStridePx,
  };
}

/** Value equality for two {@link VirtualViewport}s (or `null`s), so the metrics signal only fires on real movement. */
export function virtualViewportsEqual(
  a: VirtualViewport | null,
  b: VirtualViewport | null,
): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return (
    a.scrollTop === b.scrollTop &&
    a.viewportHeight === b.viewportHeight &&
    a.contentTopPx === b.contentTopPx &&
    a.pageStridePx === b.pageStridePx
  );
}
