import { describe, expect, it } from 'vitest';
import type { VirtualViewport } from '@rendara/report-renderer';

import { measureVirtualViewport, virtualViewportsEqual } from './viewer-virtualization';

/**
 * Unit tests for the viewer's page-virtualization measurement (E10-S3). jsdom has
 * no layout, so element geometry is stubbed — the point is the arithmetic that
 * turns raw DOM reads into the {@link VirtualViewport} the renderer's window maths
 * consumes, plus the value equality that keeps the metrics signal quiet.
 */

/** Builds a scroll container holding `count` `.rdr-page-slot`s with pinned geometry. */
function scrollContainer(opts: {
  count: number;
  scrollTop: number;
  clientHeight: number;
  containerTop: number;
  firstSlotTop: number;
  stride: number;
  slotHeight: number;
}): HTMLElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientHeight', {
    value: opts.clientHeight,
    configurable: true,
  });
  container.scrollTop = opts.scrollTop;
  container.getBoundingClientRect = () => ({ top: opts.containerTop }) as DOMRect;

  for (let i = 0; i < opts.count; i += 1) {
    const slot = document.createElement('div');
    slot.className = 'rdr-page-slot';
    const top = opts.firstSlotTop + i * opts.stride;
    slot.getBoundingClientRect = () => ({ top, height: opts.slotHeight }) as DOMRect;
    container.appendChild(slot);
  }
  return container;
}

describe('measureVirtualViewport', () => {
  it('returns null when the container has no page slots yet', () => {
    const container = document.createElement('div');
    expect(measureVirtualViewport(container)).toBeNull();
  });

  it('derives the stride from the offset between the first two slots', () => {
    // Container top at 100, first slot at 130 (visually), scrolled 400px → the
    // first slot sits 330px into the scrollable content; stride = 224.
    const container = scrollContainer({
      count: 5,
      scrollTop: 400,
      clientHeight: 800,
      containerTop: 100,
      firstSlotTop: 130,
      stride: 224,
      slotHeight: 200,
    });
    expect(measureVirtualViewport(container)).toEqual<VirtualViewport>({
      scrollTop: 400,
      viewportHeight: 800,
      contentTopPx: 130 - 100 + 400,
      pageStridePx: 224,
    });
  });

  it('falls back to the single slot height as the stride for a one-page document', () => {
    const container = scrollContainer({
      count: 1,
      scrollTop: 0,
      clientHeight: 600,
      containerTop: 0,
      firstSlotTop: 0,
      stride: 0,
      slotHeight: 297,
    });
    const metrics = measureVirtualViewport(container);
    expect(metrics?.pageStridePx).toBe(297);
  });
});

describe('virtualViewportsEqual', () => {
  const base: VirtualViewport = {
    scrollTop: 10,
    viewportHeight: 500,
    contentTopPx: 0,
    pageStridePx: 224,
  };

  it('treats two null viewports as equal', () => {
    expect(virtualViewportsEqual(null, null)).toBe(true);
  });

  it('treats null vs a measured viewport as different', () => {
    expect(virtualViewportsEqual(null, base)).toBe(false);
    expect(virtualViewportsEqual(base, null)).toBe(false);
  });

  it('is true when every metric matches (a remeasure to the same position)', () => {
    expect(virtualViewportsEqual(base, { ...base })).toBe(true);
  });

  it('is false when any metric differs', () => {
    expect(virtualViewportsEqual(base, { ...base, scrollTop: 11 })).toBe(false);
    expect(virtualViewportsEqual(base, { ...base, viewportHeight: 501 })).toBe(false);
    expect(virtualViewportsEqual(base, { ...base, contentTopPx: 1 })).toBe(false);
    expect(virtualViewportsEqual(base, { ...base, pageStridePx: 225 })).toBe(false);
  });
});
