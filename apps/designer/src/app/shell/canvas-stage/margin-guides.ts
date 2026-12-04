import { Component, ElementRef, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import type { MarginsMm } from '@rendara/report-schema';
import { DesignerStore } from '../../state/designer-store';
import { clientPointToPageMm } from './canvas-stage';
import {
  MARGIN_SIDES,
  type MarginSide,
  marginFromPagePointMm,
  marginGuidePositionsPx,
  marginSideLabel,
  maxMarginMm,
  nudgeMarginByKey,
} from '../../state/margin-ops';

/** View-model for one interactive margin guide + ruler-edge slider handle. */
export interface MarginGuideVm {
  readonly side: MarginSide;
  readonly label: string;
  readonly horizontalAxis: boolean;
  readonly valueMm: number;
  readonly maxMm: number;
  readonly offsetPx: number;
}

/**
 * Interactive page-margin guides overlaid on the first page sheet in Design mode.
 *
 * Exposes four margin guides (`top`, `right`, `bottom`, `left`), each consisting of:
 *  - a `24×24px` accessible `role="slider"` marker tab in the gutter next to the
 *    rulers (`tabindex="0"`, `aria-valuemin/now/max/valuetext`, keyboard Arrow keys
 *    for `±1 mm` or `Shift+Arrow` for `±5 mm`);
 *  - a full-length `6px` drag rail along the dashed margin boundary on the page so
 *    authors can drag the margin line directly anywhere on the sheet (yielding when a
 *    report element sits directly underneath so element selection is never blocked);
 *  - a live floating millimetre readout pill (`Top margin · 20 mm`) shown while
 *    hovering, focusing, or dragging.
 *
 * Continuous pointer drags coalesce into a single Undo/Redo step via
 * {@link DesignerStore.beginInteraction} / {@link DesignerStore.endInteraction}.
 */
@Component({
  selector: 'rdr-margin-guides',
  templateUrl: './margin-guides.html',
  styleUrl: './margin-guides.css',
  encapsulation: ViewEncapsulation.Emulated,
  host: { class: 'rdr-margin-guides' },
})
export class MarginGuides {
  private readonly store = inject(DesignerStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Margin currently being dragged (`pointermove`), or `null`. */
  protected readonly draggingSide = signal<MarginSide | null>(null);
  /** Margin currently hovered or keyboard-focused, driving the readout pill. */
  protected readonly activeSide = signal<MarginSide | null>(null);

  /** Resolved sheet dimensions in millimetres (orientation-aware). */
  private readonly pageMm = computed(() => this.store.paginatedDocument().geometry.pageMm);

  /** All four margin guide view-models derived from `store.page().marginsMm` and `zoom`. */
  protected readonly guides = computed<readonly MarginGuideVm[]>(() => {
    const margins = this.store.page().marginsMm;
    const pageMm = this.pageMm();
    const pos = marginGuidePositionsPx(margins, pageMm, this.store.zoom());
    return MARGIN_SIDES.map((side) => ({
      side,
      label: marginSideLabel(side),
      horizontalAxis: side === 'left' || side === 'right',
      valueMm: margins[side],
      maxMm: maxMarginMm(side, margins, pageMm),
      offsetPx:
        side === 'top'
          ? pos.topPx
          : side === 'right'
            ? pos.rightXpx
            : side === 'bottom'
              ? pos.bottomYpx
              : pos.leftPx,
    }));
  });

  /** The currently highlighted guide (drag takes precedence over hover/focus), for the badge. */
  protected readonly activeGuide = computed<MarginGuideVm | null>(() => {
    const side = this.draggingSide() ?? this.activeSide();
    if (side === null) return null;
    return this.guides().find((g) => g.side === side) ?? null;
  });

  protected onEnter(side: MarginSide): void {
    this.activeSide.set(side);
  }

  protected onLeave(side: MarginSide): void {
    if (this.activeSide() === side) {
      this.activeSide.set(null);
    }
  }

  /** Starts resizing `side` from its dedicated `24×24px` gutter handle. */
  protected onHandlePointerDown(event: PointerEvent, side: MarginSide): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    this.startDrag(side);
  }

  /**
   * Starts resizing `side` when pressing directly on the margin line across the page.
   * If a report element (`[data-rdr-hit]`) sits underneath the pointer, yields cleanly
   * so clicking an element whose edge aligns with a margin still selects the element.
   */
  protected onRailPointerDown(event: PointerEvent, side: MarginSide, yieldOnElement = true): void {
    if (event.button !== 0) return;
    if (
      yieldOnElement &&
      typeof document !== 'undefined' &&
      typeof document.elementsFromPoint === 'function'
    ) {
      const elementsUnder = document.elementsFromPoint(event.clientX, event.clientY);
      const overReportElement = elementsUnder.some((el) => el.closest('[data-rdr-hit]') !== null);
      if (overReportElement) {
        return;
      }
    }
    event.stopPropagation();
    event.preventDefault();
    this.startDrag(side);
  }

  /** Keyboard operability (WCAG 2.2 AA): Arrow keys nudge `±1 mm`, `Shift+Arrow` `±5 mm`. */
  protected onHandleKeyDown(event: KeyboardEvent, side: MarginSide): void {
    const page = this.store.page();
    const nextMargins = nudgeMarginByKey(
      side,
      event.key,
      event.shiftKey,
      page.marginsMm,
      this.pageMm(),
    );
    if (nextMargins === null) return;
    event.preventDefault();
    event.stopPropagation();
    this.applyMargins(nextMargins);
  }

  private startDrag(side: MarginSide): void {
    const sheetRect = this.host.nativeElement.getBoundingClientRect();
    const zoom = this.store.zoom();
    this.draggingSide.set(side);
    this.activeSide.set(side);
    this.store.beginInteraction();

    const onMove = (move: PointerEvent): void => {
      const ptMm = clientPointToPageMm(move.clientX, move.clientY, sheetRect, zoom);
      const snap = this.store.snapEnabled() && !move.altKey;
      const current = this.store.page().marginsMm;
      const updated = marginFromPagePointMm(side, ptMm, current, this.pageMm(), snap);
      if (updated !== current) {
        this.applyMargins(updated);
      }
    };

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.draggingSide.set(null);
      this.store.endInteraction();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  private applyMargins(marginsMm: MarginsMm): void {
    const page = this.store.page();
    this.store.setPage({ ...page, marginsMm });
  }
}
