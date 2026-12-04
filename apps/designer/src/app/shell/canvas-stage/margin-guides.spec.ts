import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { mmToPx } from '@rendara/report-engine';
import { MarginGuides } from './margin-guides';
import { DesignerStore } from '../../state/designer-store';

function stubHostRect(el: HTMLElement, left = 0, top = 0): void {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: left,
    y: top,
    left,
    top,
    right: left + mmToPx(210),
    bottom: top + mmToPx(297),
    width: mmToPx(210),
    height: mmToPx(297),
    toJSON: () => ({}),
  });
}

describe('MarginGuides', () => {
  it('renders four accessible slider handles reflecting default A4 margins', async () => {
    await render(MarginGuides);

    const top = screen.getByRole('slider', { name: 'Top margin' });
    const right = screen.getByRole('slider', { name: 'Right margin' });
    const bottom = screen.getByRole('slider', { name: 'Bottom margin' });
    const left = screen.getByRole('slider', { name: 'Left margin' });

    expect(top.getAttribute('aria-valuenow')).toBe('20');
    expect(bottom.getAttribute('aria-valuenow')).toBe('20');
    expect(left.getAttribute('aria-valuenow')).toBe('15');
    expect(right.getAttribute('aria-valuenow')).toBe('15');
  });

  it('resizes a page margin by dragging its handle and coalesces into one undo step', async () => {
    const view = await render(MarginGuides);
    const store = TestBed.inject(DesignerStore);
    const host = view.fixture.nativeElement as HTMLElement;
    stubHostRect(host, 0, 0);

    const topHandle = screen.getByRole('slider', { name: 'Top margin' });
    topHandle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: mmToPx(28) }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: mmToPx(35) }));
    window.dispatchEvent(new MouseEvent('pointerup', {}));
    view.detectChanges();

    expect(store.page().marginsMm.top).toBe(35);
    expect(store.dirty()).toBe(true);

    // One undo reverts the entire drag back to 20 mm.
    store.undo();
    expect(store.page().marginsMm.top).toBe(20);
  });

  it('resizes via the margin rail when clear, and yields if a report element is underneath', async () => {
    const view = await render(MarginGuides);
    const store = TestBed.inject(DesignerStore);
    const host = view.fixture.nativeElement as HTMLElement;
    stubHostRect(host, 0, 0);

    const leftRail = view.container.querySelector<HTMLElement>('[data-margin-rail="left"]');
    if (!leftRail) throw new Error('expected left rail');

    // Simulate a report element sitting underneath -> rail yields without dragging.
    const hitEl = document.createElement('div');
    hitEl.setAttribute('data-rdr-hit', 'element');
    const origElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [hitEl]);
    try {
      leftRail.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 20, clientY: 20 }),
      );
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: mmToPx(30), clientY: 20 }));
      window.dispatchEvent(new MouseEvent('pointerup', {}));
      expect(store.page().marginsMm.left).toBe(15);

      // Now simulate empty sheet underneath -> rail resizes left margin cleanly.
      document.elementsFromPoint = vi.fn(() => []);
      leftRail.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 20, clientY: 20 }),
      );
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: mmToPx(26), clientY: 20 }));
      window.dispatchEvent(new MouseEvent('pointerup', {}));
      expect(store.page().marginsMm.left).toBe(26);
    } finally {
      document.elementsFromPoint = origElementsFromPoint;
    }
  });

  it('nudges margins with keyboard Arrow keys and shows the readout badge on focus/hover', async () => {
    const view = await render(MarginGuides);
    const store = TestBed.inject(DesignerStore);

    const rightHandle = screen.getByRole('slider', { name: 'Right margin' });
    await fireEvent.focus(rightHandle);
    expect(view.container.textContent).toContain('Right margin · 15 mm');

    await fireEvent.keyDown(rightHandle, { key: 'ArrowLeft' });
    expect(store.page().marginsMm.right).toBe(16);

    await fireEvent.keyDown(rightHandle, { key: 'ArrowLeft', shiftKey: true });
    expect(store.page().marginsMm.right).toBe(21);

    await fireEvent.blur(rightHandle);
    expect(view.container.textContent).not.toContain('Right margin ·');
  });
});
