import {
  Component,
  ElementRef,
  ViewEncapsulation,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { CdkDrag, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';
import { ElementCreator } from '../../state/element-creator';
import { CANVAS_DROP_LIST_ID, type PaletteKind } from '../../state/drag-create';
import { LayersPanel } from '../layers-panel/layers-panel';
import { DataPanel } from '../data-panel/data-panel';

/** Left-panel tabs, canonical per brief §12.3.3. */
export type PaletteTab = 'insert' | 'layers' | 'data';

interface PaletteItem {
  readonly label: string;
  /** Decorative glyph; real icons arrive with the icon set. */
  readonly glyph: string;
  /** The element kind this tile creates when dragged or clicked. */
  readonly kind: PaletteKind;
}

/**
 * Left palette panel. Hosts the accessible Insert / Layers / Data tablist; the
 * Insert tab lists the v1 palette (brief §12.3.4) as **drag-to-create** tiles
 * (E5-S5) — each a `cdkDrag` whose `cdkDropList` connects to the canvas, so a tile
 * dropped on the sheet becomes an element at the drop point.
 *
 * Dragging is pointer-only, so each tile is also a real `<button>`: clicking it
 * (or activating it from the keyboard) adds the element at a default position —
 * the single-pointer alternative required by WCAG 2.2 SC 2.5.7. A {@link dragging}
 * guard stops the click that may trail a genuine drag from adding a second element.
 *
 * The Layers tab hosts the {@link LayersPanel} (E5-S7); the Data tab hosts the
 * {@link DataPanel} (E6-S6) — sample-data import and the bindable field tree.
 */
@Component({
  selector: 'rdr-palette-panel',
  imports: [CdkDropList, CdkDrag, CdkDragPlaceholder, LayersPanel, DataPanel],
  templateUrl: './palette-panel.html',
  styleUrl: './palette-panel.css',
  encapsulation: ViewEncapsulation.Emulated,
  host: { class: 'rdr-palette-panel' },
})
export class PalettePanel {
  private readonly creator = inject(ElementCreator);

  /** Id of the canvas drop list the palette tiles connect to (drag target). */
  protected readonly canvasDropListId = CANVAS_DROP_LIST_ID;

  protected readonly activeTab = signal<PaletteTab>('insert');

  protected readonly tabs: readonly { id: PaletteTab; label: string }[] = [
    { id: 'insert', label: 'Insert' },
    { id: 'layers', label: 'Layers' },
    { id: 'data', label: 'Data' },
  ];

  /** Core Basic primitives — Text, Image, Line, Rectangle, Ellipse. */
  protected readonly basicItems: readonly PaletteItem[] = [
    { label: 'Text', glyph: 'T', kind: 'text' },
    { label: 'Image', glyph: '\u{1F5BC}', kind: 'image' },
    { label: 'Line', glyph: '—', kind: 'line' },
    { label: 'Rectangle', glyph: '▭', kind: 'rect' },
    { label: 'Ellipse', glyph: '○', kind: 'ellipse' },
  ];

  /** Pre-styled Typography & Document blocks built on `@rendara/report-schema@1.0.0`. */
  protected readonly typographyItems: readonly PaletteItem[] = [
    { label: 'Heading', glyph: 'H1', kind: 'heading' },
    { label: 'Subheading', glyph: 'H2', kind: 'subheading' },
    { label: 'Callout Note', glyph: 'ℹ', kind: 'callout' },
    { label: 'Status Badge', glyph: '✦', kind: 'badge' },
    { label: 'Quote', glyph: '❝', kind: 'quote' },
    { label: 'Page Number', glyph: '#', kind: 'pageNumber' },
  ];

  protected readonly dataItems: readonly PaletteItem[] = [
    { label: 'Data Table', glyph: '☷', kind: 'dataTable' },
  ];

  protected readonly chartItems: readonly PaletteItem[] = [
    { label: 'Bar Chart', glyph: '📊', kind: 'barChart' },
    { label: 'Line Chart', glyph: '📈', kind: 'lineChart' },
    { label: 'Pie Chart', glyph: '◔', kind: 'pieChart' },
    { label: 'Donut Chart', glyph: '◎', kind: 'donutChart' },
  ];

  /** True while a real drag is in flight, so the trailing click does not also add. */
  private dragging = false;

  /** The tab buttons, in declared order, so keyboard navigation can move focus. */
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected select(tab: PaletteTab): void {
    this.activeTab.set(tab);
  }

  /**
   * Roving keyboard navigation for the tablist (E10-S1, WAI-ARIA tabs pattern):
   * `ArrowLeft`/`ArrowRight` move to the previous/next tab (wrapping) and `Home`/
   * `End` to the first/last, activating the target and moving focus to it
   * (automatic activation). Other keys fall through. The roving `tabindex` on the
   * template keeps the tablist a single Tab stop.
   */
  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs.map((t) => t.id);
    const current = ids.indexOf(this.activeTab());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % ids.length;
        break;
      case 'ArrowLeft':
        next = (current - 1 + ids.length) % ids.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = ids.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.select(ids[next]);
    this.tabButtons()[next]?.nativeElement.focus();
  }

  /** Each fresh pointer interaction starts clean; only a drag sets the guard. */
  protected onPointerDown(): void {
    this.dragging = false;
  }

  /** Movement past CDK's threshold became a drag — suppress the click it ends with. */
  protected onDragStarted(): void {
    this.dragging = true;
  }

  /**
   * Click / Enter / Space on a tile adds the element at a default position. A
   * click that merely concludes a real drag (the canvas drop already created the
   * element) is swallowed by the {@link dragging} guard.
   */
  protected addOnClick(kind: PaletteKind): void {
    if (this.dragging) {
      this.dragging = false;
      return;
    }
    this.creator.addAtDefault(kind);
  }
}
