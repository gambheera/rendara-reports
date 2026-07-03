import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/angular';
import {
  goldenInvoiceData,
  goldenInvoiceTemplate,
  type RendaraTemplate,
} from '@rendara/report-schema';
import type { Watermark } from '@rendara/report-engine';
import {
  buildDocumentViewModel,
  ReportRenderer,
  serializeDocumentToHtml,
} from '@rendara/report-renderer';

import { runPipeline } from './report-pipeline';

/**
 * Security — XSS neutralisation (E10-S4, brief §6/§7). The viewer renders
 * **untrusted** Data JSON (supplied by the host app's backend) through a
 * **template** that may itself have been authored by a less-trusted user. This
 * suite is the story's QA gate: *"XSS-attempt fixtures (in data and template) are
 * neutralised (tests)"*. It drives the **real** render path end-to-end
 * ({@link runPipeline} → {@link buildDocumentViewModel} → the headless
 * {@link serializeDocumentToHtml} used for PDF/visual output, and the live
 * {@link ReportRenderer} Angular component) with attack payloads planted in every
 * place a string reaches the output — bound text, static text, table headers and
 * cells, image sources (static + data-bound), and the watermark caption — and
 * proves each is emitted as **inert text**, never as executable markup.
 *
 * The assertions deliberately do **not** grep the raw HTML for substrings like
 * `onerror=` (the *escaped* payload legitimately still contains that text).
 * Instead each serialized document is re-parsed into a DOM ({@link parseHtml}) and
 * checked structurally: an escaped payload becomes a text node, so it yields no
 * `<script>`/`<iframe>` element, no inline `on*` handler attribute, and no
 * `javascript:`-scheme URL — while the payload survives verbatim as `textContent`,
 * proving it was treated as data, not code. This mirrors what actually happens
 * when the serialized page is injected into a real document.
 */

// --- Attack payloads --------------------------------------------------------

/** A classic script-tag injection. */
const SCRIPT_PAYLOAD = `<script>alert('xss')</script>`;
/** An image with an `onerror` handler — fires without any script tag. */
const IMG_HANDLER_PAYLOAD = `<img src=x onerror="alert('xss')">`;
/** An attribute-breakout SVG with an `onload` handler. */
const SVG_HANDLER_PAYLOAD = `"><svg/onload=alert('xss')>`;
/** An `<iframe>` navigating to a `javascript:` URL. */
const IFRAME_PAYLOAD = `<iframe src="javascript:alert('xss')"></iframe>`;
/** An anchor carrying a `javascript:` URL. */
const ANCHOR_PAYLOAD = `<a href="javascript:alert('xss')">click</a>`;
/** A dangerous image URL supplied through data or a template `src`. */
const JS_URL_PAYLOAD = `javascript:alert(document.cookie)`;

/** Invoice-shaped Data JSON whose every bound field is an XSS attempt. */
const evilInvoiceData = {
  invoice: {
    number: IFRAME_PAYLOAD,
    date: '2026-06-17',
    issuer: { name: 'Acme Corp', email: 'billing@acme.example' },
    customer: { name: SCRIPT_PAYLOAD, address: IMG_HANDLER_PAYLOAD },
    lineItems: [
      { description: SVG_HANDLER_PAYLOAD, quantity: 1, unitPrice: 10, amount: 10 },
      { description: ANCHOR_PAYLOAD, quantity: 2, unitPrice: 5, amount: 10 },
    ],
    subtotal: 20,
    tax: 0,
    total: 20,
  },
};

// --- Helpers ----------------------------------------------------------------

/** Deep-clones a golden template into a freely mutable copy (templates are plain JSON). */
function cloneTemplate(template: RendaraTemplate): RendaraTemplate {
  return JSON.parse(JSON.stringify(template)) as RendaraTemplate;
}

/** Finds an element across all bands and exposes it as a mutable record for the fixtures. */
function elementById(template: RendaraTemplate, id: string): Record<string, unknown> {
  const all = [...template.header.elements, ...template.body.elements, ...template.footer.elements];
  const found = all.find((element) => element.id === id);
  if (found === undefined) throw new Error(`no element "${id}" in template`);
  return found as unknown as Record<string, unknown>;
}

/**
 * Runs the viewer's real pipeline for `template` + `data` and serializes the whole
 * paginated document to the same static HTML the PDF/visual path emits. Throws if
 * the pipeline did not reach `rendered`, so a fixture that fails to validate/bind
 * fails the test loudly instead of silently asserting on nothing.
 */
async function renderDocumentHtml(
  template: RendaraTemplate,
  data: unknown,
  watermark?: Watermark,
): Promise<string> {
  const result = await runPipeline(template, data, watermark ? { watermark } : undefined);
  if (result.status !== 'rendered') {
    throw new Error(`expected a rendered pipeline result, got "${result.status}"`);
  }
  const vm = buildDocumentViewModel(result.document, {
    template: result.template,
    resolvedValues: result.resolvedValues,
  });
  return serializeDocumentToHtml(vm);
}

/** Parses a serialized HTML string into a detached DOM host for structural assertions. */
function parseHtml(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host;
}

/** True if any element under `root` carries an inline `on*` event-handler attribute. */
function hasInlineEventHandler(root: ParentNode): boolean {
  return Array.from(root.querySelectorAll('*')).some((element) =>
    Array.from(element.attributes).some((attr) => /^on/i.test(attr.name)),
  );
}

/** Dangerous URL schemes an `src`/`href` must never use in rendered output. */
const DANGEROUS_URL = /^(javascript|vbscript|file):|^data:text\/html/i;

/** True if any `src`/`href` under `root` uses a dangerous scheme. */
function hasDangerousUrlAttribute(root: ParentNode): boolean {
  return Array.from(root.querySelectorAll('[src], [href]')).some((element) => {
    const raw = (element.getAttribute('src') ?? element.getAttribute('href') ?? '').trim();
    return DANGEROUS_URL.test(raw);
  });
}

// --- Data-borne payloads (malicious Data JSON, trusted template) ------------

describe('Security — data-borne XSS is neutralised (E10-S4)', () => {
  it('renders script/handler payloads in bound text and table cells as inert text', async () => {
    const host = parseHtml(await renderDocumentHtml(goldenInvoiceTemplate, evilInvoiceData));

    // No executable markup survived parsing.
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('iframe')).toBeNull();
    expect(host.querySelectorAll('.rdr-table-cell img')).toHaveLength(0);
    expect(hasInlineEventHandler(host)).toBe(false);
    expect(hasDangerousUrlAttribute(host)).toBe(false);

    // The payloads survived verbatim as *text*, proving they were escaped, not parsed.
    expect(host.textContent).toContain(SCRIPT_PAYLOAD);
    expect(host.textContent).toContain(IMG_HANDLER_PAYLOAD);
    expect(host.textContent).toContain(SVG_HANDLER_PAYLOAD);
  });

  it('drops a javascript: image URL supplied through a data binding', async () => {
    const template = cloneTemplate(goldenInvoiceTemplate);
    // Replace the static logo with a data-bound image whose URL comes from the data.
    (template.header as { elements: unknown[] }).elements = [
      {
        id: 'el_inv_logo',
        type: 'image',
        frame: { xMm: 15, yMm: 12, wMm: 40, hMm: 14 },
        binding: { expr: 'invoice.logoUrl', format: null, fallback: '' },
        fit: 'contain',
        z: 1,
      },
    ];
    const data = {
      invoice: { ...evilInvoiceData.invoice, logoUrl: JS_URL_PAYLOAD },
    };

    const host = parseHtml(await renderDocumentHtml(template, data));

    // The blocked URL yields no <img> at all — the allow-list dropped it.
    expect(host.querySelector('[data-element-id="el_inv_logo"] img')).toBeNull();
    expect(hasDangerousUrlAttribute(host)).toBe(false);
  });

  it('paints a data-borne script payload as inert text in the live component DOM', async () => {
    const result = await runPipeline(goldenInvoiceTemplate, evilInvoiceData);
    if (result.status !== 'rendered') throw new Error(`unexpected status "${result.status}"`);

    const { container } = await render(ReportRenderer, {
      inputs: {
        page: result.document.pages[0],
        geometry: result.document.geometry,
        template: result.template,
        resolvedValues: result.resolvedValues,
      },
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(hasInlineEventHandler(container)).toBe(false);

    const customer = container.querySelector('[data-element-id="el_inv_customer"] .rdr-text');
    expect(customer?.textContent).toBe(SCRIPT_PAYLOAD);
  });
});

// --- Template-borne payloads (malicious Template JSON, trusted data) --------

describe('Security — template-borne XSS is neutralised (E10-S4)', () => {
  it('escapes markup in static text and table headers, and drops a javascript: image src', async () => {
    const template = cloneTemplate(goldenInvoiceTemplate);
    elementById(template, 'el_inv_title')['text'] = SCRIPT_PAYLOAD;
    const table = elementById(template, 'el_inv_table');
    (table['columns'] as Array<Record<string, unknown>>)[0]['header'] = IMG_HANDLER_PAYLOAD;
    elementById(template, 'el_inv_logo')['src'] = JS_URL_PAYLOAD;

    const host = parseHtml(await renderDocumentHtml(template, goldenInvoiceData));

    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelectorAll('.rdr-table-cell img')).toHaveLength(0);
    expect(host.querySelector('[data-element-id="el_inv_logo"] img')).toBeNull();
    expect(hasInlineEventHandler(host)).toBe(false);
    expect(hasDangerousUrlAttribute(host)).toBe(false);

    // The static literal is preserved verbatim as text.
    expect(host.textContent).toContain(SCRIPT_PAYLOAD);
    expect(host.textContent).toContain(IMG_HANDLER_PAYLOAD);
  });

  it('escapes a watermark caption supplied as markup', async () => {
    const html = await renderDocumentHtml(goldenInvoiceTemplate, goldenInvoiceData, {
      type: 'text',
      text: IMG_HANDLER_PAYLOAD,
      opacity: 0.15,
      angleDeg: -45,
    });
    const host = parseHtml(html);

    const caption = host.querySelector('.rdr-watermark-text');
    expect(caption).not.toBeNull();
    expect(caption?.querySelector('img')).toBeNull();
    expect(caption?.textContent).toBe(IMG_HANDLER_PAYLOAD);
    expect(hasInlineEventHandler(host)).toBe(false);
  });
});
