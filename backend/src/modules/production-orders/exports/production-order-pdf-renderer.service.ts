import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { chromium } from 'playwright';
import type { Browser } from 'playwright';

// Keep rows close to the footer so a single normal-height row is not pushed
// onto an otherwise empty final page. This still leaves a small visual gap.
const FOOTER_ROW_CLEARANCE_PX = 2;

/** Only local, server-generated HTML templates are accepted by this renderer. */
@Injectable()
export class ProductionOrderPdfRendererService {
  private readonly logger = new Logger(ProductionOrderPdfRendererService.name);
  private rendering = false;

  async render(html: string, renderTimeoutMs = 30_000): Promise<Buffer> {
    // Bound memory usage on this API process; callers can retry a busy export.
    if (this.rendering) {
      throw new ServiceUnavailableException(
        'Đang xuất báo cáo khác. Vui lòng thử lại sau.',
      );
    }
    this.rendering = true;
    let browser: Browser | undefined;
    let timer: NodeJS.Timeout | undefined;
    try {
      browser = await chromium.launch({ headless: true, timeout: 60_000 });
      const page = await browser.newPage({ javaScriptEnabled: false });
      page.setDefaultTimeout(Math.max(60_000, renderTimeoutMs));
      // No URLs from document contents may access the network or local files, except for web fonts.
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('https://fonts.cdnfonts.com/')) {
          return route.continue();
        }
        return route.abort();
      });
      const task = async () => {
        await page.emulateMedia({ media: 'print' });
        await page.setContent(html, { waitUntil: 'load' });
        const layout = await page.evaluate(async (footerRowClearancePx) => {
          await document.fonts.ready;
          await Promise.all(
            Array.from(document.images).map((image) => image.decode()),
          );
          // Measure rows after fonts load so long room/user names also paginate.
          for (const sheet of Array.from(
            document.querySelectorAll<HTMLElement>('.deviation-detail-page'),
          )) {
            const footerTop =
              sheet
                .querySelector<HTMLElement>('.page-footer')!
                .getBoundingClientRect().top - footerRowClearancePx;
            const gallery = sheet.querySelector<HTMLElement>(
              '.deviation-image-gallery',
            );
            if (gallery) {
              const available = footerTop - gallery.getBoundingClientRect().top;
              const imageRows = Math.ceil(
                gallery.children.length / Math.min(gallery.children.length, 3),
              );
              if (available < imageRows * 60) return { overflow: true };
              gallery.style.height = `${Math.min(available, 360)}px`;
            }
            if (
              sheet
                .querySelector<HTMLElement>('.deviation-detail-content')!
                .getBoundingClientRect().bottom > footerTop
            )
              return { overflow: true };
          }
          for (const sheet of Array.from(
            document.querySelectorAll<HTMLElement>('.date-print-page'),
          )) {
            const illustration =
              sheet.querySelector<HTMLElement>('.illustration');
            const footer = sheet.querySelector<HTMLElement>('.footer');
            if (
              illustration &&
              footer &&
              illustration.getBoundingClientRect().bottom >
                footer.getBoundingClientRect().top - footerRowClearancePx
            ) {
              return { overflow: true };
            }
          }
          for (const firstPage of Array.from(
            document.querySelectorAll<HTMLElement>(
              '.additional-report-page, .environment-check-page, .hygiene-check-page, .volume-check-page, .semi-finished-net-weight-check-page, .semi-finished-gross-weight-check-page, .leak-tightness-check-page, .warehouse-release-page, .taste-check-page',
            ),
          )) {
            let currentPage = firstPage;
            let body = currentPage.querySelector('tbody');
            if (!body) continue;
            const rows = Array.from(body.rows);
            // Keep a taste-check record together with its following image row.
            const groups: HTMLTableRowElement[][] = [];
            for (const row of rows) {
              const previous = groups[groups.length - 1];
              if (
                row.dataset.tasteCheckId &&
                previous?.[0].dataset.tasteCheckId === row.dataset.tasteCheckId
              )
                previous.push(row);
              else groups.push([row]);
            }
            body.replaceChildren();
            for (const group of groups) {
              const row = group[group.length - 1];
              body.append(...group);
              const exceedsFooter = () => {
                const footer =
                  currentPage.querySelector<HTMLElement>('.page-footer')!;
                return (
                  row.getBoundingClientRect().bottom >
                  footer.getBoundingClientRect().top - footerRowClearancePx
                );
              };
              if (exceedsFooter() && body.rows.length > group.length) {
                for (const member of group) member.remove();
                const nextPage = currentPage.cloneNode(true) as HTMLElement;
                body = nextPage.querySelector('tbody')!;
                body.replaceChildren();
                currentPage.after(nextPage);
                currentPage = nextPage;
                body.append(...group);
              }
              if (exceedsFooter()) return { overflow: true };
            }
          }
          // Mixing forms have a separate header/info table and six-column body.
          // Paginate before merging step cells so a step may safely span pages.
          for (const firstPage of Array.from(
            document.querySelectorAll<HTMLElement>('.mixing-record-page'),
          )) {
            let currentPage = firstPage;
            let body = currentPage.querySelector<HTMLTableSectionElement>(
              '.mixing-content > tbody',
            );
            if (!body) continue;
            const rows = Array.from(body.rows);
            const stageHeaders = new Map(
              rows
                .filter((row) => row.dataset.stageHeader)
                .map((row) => [row.dataset.stageHeader!, row.cloneNode(true)]),
            );
            body.replaceChildren();
            const exceedsFooter = (row: HTMLElement) =>
              row.getBoundingClientRect().bottom >
              currentPage
                .querySelector<HTMLElement>('.page-footer')!
                .getBoundingClientRect().top -
                footerRowClearancePx;
            for (const row of rows) {
              body.appendChild(row);
              if (exceedsFooter(row) && body.rows.length > 1) {
                row.remove();
                // Move an orphaned stage heading together with its first step.
                if (
                  row.dataset.stageId &&
                  body.lastElementChild instanceof HTMLElement &&
                  body.lastElementChild.dataset.stageHeader ===
                    row.dataset.stageId
                )
                  body.lastElementChild.remove();
                if (!body.rows.length) return { overflow: true };
                const nextPage = currentPage.cloneNode(true) as HTMLElement;
                // Show record details only on the first page of each form.
                nextPage.querySelector('.mixing-info')?.remove();
                body = nextPage.querySelector<HTMLTableSectionElement>(
                  '.mixing-content > tbody',
                )!;
                body.replaceChildren();
                currentPage.after(nextPage);
                currentPage = nextPage;
                const stageHeader =
                  row.dataset.stageId && stageHeaders.get(row.dataset.stageId);
                if (stageHeader) body.appendChild(stageHeader.cloneNode(true));
                body.appendChild(row);
              }
              if (exceedsFooter(row)) return { overflow: true };
            }
          }
          for (const body of Array.from(
            document.querySelectorAll<HTMLTableSectionElement>(
              '.mixing-content > tbody',
            ),
          )) {
            let firstCell: HTMLTableCellElement | undefined;
            let stepId: string | undefined;
            for (const row of Array.from(body.rows)) {
              const cell =
                row.querySelector<HTMLTableCellElement>('[data-step-cell]');
              if (!cell) {
                firstCell = undefined;
                stepId = undefined;
                continue;
              }
              if (firstCell && stepId === row.dataset.stepId) {
                firstCell.rowSpan += 1;
                cell.remove();
              } else {
                firstCell = cell;
                stepId = row.dataset.stepId;
              }
            }
          }
          // Keep each weighing form's headers and column widths on continuation
          // pages. Merge totals only after pagination, so rowspans never cross pages.
          for (const firstPage of Array.from(
            document.querySelectorAll<HTMLElement>('.weighing-record-page'),
          )) {
            let currentPage = firstPage;
            let body = currentPage.querySelector<HTMLTableSectionElement>(
              '.weighing-content > tbody',
            );
            if (!body) continue;
            const rows = Array.from(body.rows);
            const groups: HTMLTableRowElement[][] = [];
            const summaryRows: HTMLTableRowElement[] = [];
            for (const row of rows) {
              if (row.matches('.weighing-summary, .weighing-approvals'))
                summaryRows.push(row);
              else groups.push([row]);
            }
            if (summaryRows.length) groups.push(summaryRows);
            body.replaceChildren();
            const exceedsFooter = (row: HTMLElement) =>
              row.getBoundingClientRect().bottom >
              currentPage
                .querySelector<HTMLElement>('.page-footer')!
                .getBoundingClientRect().top -
                footerRowClearancePx;
            for (const group of groups) {
              const row = group[group.length - 1];
              body.append(...group);
              if (exceedsFooter(row) && body.rows.length > group.length) {
                group.forEach((member) => member.remove());
                const nextPage = currentPage.cloneNode(true) as HTMLElement;
                nextPage.querySelector('.weighing-info')?.remove();
                if (row.classList.contains('weighing-approvals')) {
                  nextPage.querySelector('.weighing-material-title')?.remove();
                  nextPage.querySelector('.weighing-content > thead')?.remove();
                }
                body = nextPage.querySelector<HTMLTableSectionElement>(
                  '.weighing-content > tbody',
                )!;
                body.replaceChildren();
                currentPage.after(nextPage);
                currentPage = nextPage;
                body.append(...group);
              }
              if (exceedsFooter(row)) return { overflow: true };
            }
          }
          for (const body of Array.from(
            document.querySelectorAll<HTMLTableSectionElement>(
              '.weighing-content > tbody',
            ),
          )) {
            let group: string | undefined;
            let totals: HTMLTableCellElement[] = [];
            for (const row of Array.from(body.rows)) {
              const cells = Array.from(
                row.querySelectorAll<HTMLTableCellElement>(
                  '[data-weighing-total]',
                ),
              );
              if (cells.length && group === row.dataset.weighingGroup) {
                totals.forEach((cell) => (cell.rowSpan += 1));
                cells.forEach((cell) => cell.remove());
              } else {
                group = row.dataset.weighingGroup;
                totals = cells;
              }
            }
          }
          const sections = Array.from(
            document.querySelectorAll<HTMLElement>('.report-page'),
          );
          if (sections.length === 0) return null;

          // Inject dynamic page numbers
          sections.forEach((section, index) => {
            const footer = section.querySelector<HTMLElement>('.page-footer');
            if (footer) {
              const pageNum = document.createElement('span');
              pageNum.style.flex = '1';
              pageNum.style.textAlign = 'right';
              pageNum.textContent = `Trang ${index + 1} / ${sections.length}`;
              footer.appendChild(pageNum);
              footer.style.display = 'flex';
              footer.style.justifyContent = 'space-between';
              footer.style.width = 'calc(100% - 25.4mm)';
            }
          });

          return { ok: true };
        }, FOOTER_ROW_CLEARANCE_PX);
        if (!layout) {
          throw new UnprocessableEntityException(
            'Không thể tải nội dung trang báo cáo.',
          );
        }
        if ('overflow' in layout) {
          throw new UnprocessableEntityException(
            'Một bản ghi kiểm tra quá dài để hiển thị trên một trang báo cáo.',
          );
        }
        return page.pdf({ printBackground: true, preferCSSPageSize: true });
      };
      return await Promise.race([
        task(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('PDF rendering timed out')),
            renderTimeoutMs,
          );
        }),
      ]);
    } catch (error) {
      if (error instanceof UnprocessableEntityException) throw error;
      this.logger.error(
        'Không thể tạo PDF báo cáo lô',
        error instanceof Error ? error.stack : undefined,
      );
      throw new ServiceUnavailableException(
        'Không thể tạo PDF báo cáo lô. Vui lòng kiểm tra Chromium trên máy chủ hoặc thử lại sau.',
      );
    } finally {
      if (timer) clearTimeout(timer);
      try {
        await browser?.close();
      } finally {
        this.rendering = false;
      }
    }
  }
}
