import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { ProductionOrderPdfRendererService } from '../production-orders/exports/production-order-pdf-renderer.service';
import { readUploadFile } from '../../common/storage/upload-storage';
import { findVerificationImage, VERIFICATION_IMAGE_DIR } from './verification-image-files';
import {
  formatReceiptDefectRate,
  receiptDefectLabels,
} from './verification-receipt-format';
import {
  WarehouseVerificationRecordsService,
  type VerificationUser,
} from './warehouse-verification-records.service';

const dateOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
} as const;
const date = new Intl.DateTimeFormat('vi-VN', dateOptions);
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  ...dateOptions,
  hour: '2-digit',
  minute: '2-digit',
});
const exportTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: dateOptions.timeZone,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const imagesPerPage = 2;

type ReceiptPdfRecord = Awaited<
  ReturnType<WarehouseVerificationRecordsService['detailForReceiptPdf']>
>;

function escapeHtml(value: string) {
  return value.replace(
    /[&<>]/g,
    (character: keyof typeof entities) => entities[character],
  );
}

function quantity(value: { toString(): string } | null, unit: string) {
  return value === null
    ? ''
    : escapeHtml(
        [number.format(Number(value.toString())), unit]
          .filter(Boolean)
          .join(' '),
      );
}

async function evidenceImage(storageKey: string) {
  const file =
    (await findVerificationImage(storageKey, false)) ??
    (await findVerificationImage(storageKey, true));
  if (!file) return '';
  try {
    const image = await sharp(await readUploadFile(file, VERIFICATION_IMAGE_DIR))
      .rotate()
      .resize({
        width: 1400,
        height: 1400,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    return `<img src="data:image/jpeg;base64,${image.toString('base64')}" alt="">`;
  } catch {
    return '';
  }
}

async function renderEvidencePages(record: ReceiptPdfRecord) {
  const pages: string[] = [];
  const code = escapeHtml(record.record_code);
  for (const [detailIndex, detail] of record.details.entries()) {
    for (let start = 0; start < detail.images.length; start += imagesPerPage) {
      const figures: string[] = [];
      for (const [offset, image] of detail.images
        .slice(start, start + imagesPerPage)
        .entries()) {
        const photo = await evidenceImage(image.storage_key);
        figures.push(`<figure>
          ${photo || '<div class="missing-photo">Không thể hiển thị ảnh đính kèm.</div>'}
          <figcaption>Ảnh ${start + offset + 1} - ${escapeHtml(image.original_filename)}</figcaption>
        </figure>`);
      }
      pages.push(`<section class="evidence-page">
        <header>
          <h2>PHỤ LỤC HÌNH ẢNH</h2>
          <p>Biên bản xác minh ${code}</p>
        </header>
        <h3>Lỗi số ${detailIndex + 1}: ${escapeHtml(detail.defect_description)}</h3>
        ${figures.join('')}
      </section>`);
    }
  }
  return pages.join('');
}

@Injectable()
export class VerificationReceiptPdfService {
  constructor(
    private readonly records: WarehouseVerificationRecordsService,
    private readonly renderer: ProductionOrderPdfRendererService,
  ) {}

  async export(id: number, user: VerificationUser) {
    const record = await this.records.detailForReceiptPdf(id, user);
    return this.render(record);
  }

  async render(record: ReceiptPdfRecord) {
    const exportedAt = new Date();
    const exportTimestamp = `${date.format(exportedAt)} ${exportTime.format(exportedAt).replaceAll(':', '/')}`;
    const assets = join(process.cwd(), 'templates', 'batch-report');
    const [logo, watermark, evidencePages] = await Promise.all([
      readFile(join(assets, 'logo.png'), 'base64'),
      readFile(join(assets, 'logo-removebg.png'), 'base64'),
      renderEvidencePages(record),
    ]);
    const receipt = record.warehouseReceiptItem;
    const unit = receipt.unit?.trim() || receipt.item.unit?.trim() || '';
    const memberName = (member: { name: string; username: string }) =>
      escapeHtml(member.name || member.username);
    const members = new Map([[record.createdBy.id, record.createdBy]]);
    for (const { user: participant } of record.participants) {
      members.set(participant.id, participant);
    }
    const memberRows = Array.from(
      members.values(),
      (member) => `
      <tr><td>${memberName(member)}</td>
      <td>${escapeHtml(member.department?.trim() || member.position?.trim() || '')}</td></tr>`,
    );
    const activeTypes = new Set<string>(
      record.details.map((detail) => detail.defect_type),
    );
    const categories = Object.entries(receiptDefectLabels)
      .filter(([type]) => type !== 'OTHER' || activeTypes.has(type))
      .map(
        ([type, label]) =>
          `<span>${label} <b class="box">${activeTypes.has(type) ? '✓' : ''}</b></span>`,
      )
      .join('');
    const defectRows = record.details.map(
      (detail, index) => `
      <tr><td class="center">${index + 1}</td>
      <td class="multiline">${escapeHtml(detail.defect_description)}</td>
      <td class="center">${escapeHtml(formatReceiptDefectRate(Number(detail.defect_rate)))}<br>
        (${quantity(detail.defect_quantity, '') || '-'}/${quantity(detail.verified_quantity, detail.unit?.trim() || unit)})</td>
      <td class="multiline">${escapeHtml(detail.proposed_action ?? '')}</td></tr>`,
    );
    const notes = record.details.flatMap(({ note }, index) => {
      const content = note?.trim();
      return content
        ? [`<p class="multiline">${index + 1}. ${escapeHtml(content)}</p>`]
        : [];
    });
    const participantSignatures = record.participants.flatMap(
      ({ user: member, approved_at }) =>
        approved_at
          ? [
              `<p>${memberName(member)} <small>(${dateTime.format(approved_at)})</small></p>`,
            ]
          : [],
    );
    const warehouseSignature =
      record.warehouse_approved_at && record.warehouseApprovedBy
        ? `<p>${memberName(record.warehouseApprovedBy)}<br><small>${dateTime.format(record.warehouse_approved_at)}</small></p>`
        : '';
    const recordCode = escapeHtml(record.record_code);
    const html = `<!doctype html>
      <html lang="vi">
      <head>
        <meta charset="utf-8">
        <title>Biên bản xác minh ${recordCode}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm 17mm 14mm;
            @bottom-left { content: "${exportTimestamp}"; font: 9pt serif; color: #666; }
            @bottom-center { content: "GMP compliance"; font: 9pt serif; color: #666; }
            @bottom-right { content: counter(page) "/" counter(pages); font: 9pt serif; color: #666; }
          }
          * { box-sizing: border-box; }
          html { font: 11pt/1.24 "Times New Roman", "Liberation Serif", "Noto Serif", serif; color: #111; }
          body { margin: 0; }
          main { position: relative; }
          .watermark { position: fixed; left: 50%; width: 122mm;
            transform: translate(-50%, -50%) rotate(-28deg); opacity: .12; }
          .watermark-top { top: 27%; }
          .watermark-bottom { top: 73%; }
          table { width: 100%; border-collapse: collapse; table-layout: fixed; }
          td, th { border: 1px solid #333; padding: 1mm 1.8mm; vertical-align: top; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
          p, td, th { overflow-wrap: anywhere; }
          p { margin: 0 0 1.2mm; }
          /* Inset the collapsed borders from Chromium's print clipping edge. */
          .form-header, .defects { width: calc(100% - 2mm); margin-inline: auto; }
          .form-header { margin-bottom: 6mm; }
          .form-header td { padding: .6mm 1.5mm; vertical-align: middle; }
          .form-header .logo { width: 31mm; text-align: center; }
          .logo img { width: 25mm; display: block; margin: auto; }
          .form-header .form-title { text-align: center; font-weight: bold; font-size: 13pt; line-height: 1.45; }
          .form-header .meta { width: 46mm; color: #444; font-size: 9pt; }
          .section-caption { font-weight: bold; margin-top: 2mm; break-after: avoid; }
          .members, .goods { width: 96%; margin: 0 auto 2mm; }
          .members col:first-child, .goods th { width: 30%; }
          .goods th { text-align: left; }
          .center { text-align: center; }
          .multiline { white-space: pre-wrap; }
          .categories { display: flex; flex-wrap: wrap; justify-content: space-evenly; gap: 2mm 4mm;
            margin: 3mm 0; font-size: 10pt; font-weight: bold; font-style: italic; }
          .categories span { white-space: nowrap; }
          .box { display: inline-block; width: 2.7mm; height: 2.7mm; border: 1px solid #333;
            font: 8pt/2.4mm "Arial", sans-serif; text-align: center; vertical-align: middle; }
          .defects { margin-bottom: 5mm; }
          .defects td { height: 8mm; }
          .note-line { border-bottom: 1px dotted #555; min-height: 6mm; }
          .note-line + p { margin-top: 2mm; }
          .signature-headings, .signature-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; text-align: center; }
          .signature-headings { break-after: avoid; margin: 2mm 0; }
          .signature-row { break-inside: avoid; min-height: 12mm; }
          .evidence-page { break-before: page; }
          .evidence-page header { text-align: center; margin-bottom: 5mm; }
          .evidence-page h2 { font-size: 15pt; margin: 0 0 1.5mm; }
          .evidence-page h3 { font-size: 11pt; margin: 0 0 3mm;
            overflow-wrap: anywhere; max-height: 2.48em; overflow: hidden; }
          .evidence-page figure { margin: 0 0 5mm; break-inside: avoid; text-align: center; }
          .evidence-page img { display: block; max-width: 100%; max-height: 106mm; margin: 0 auto;
            border: 2px solid #555; }
          .evidence-page figcaption { margin-top: 1.5mm; font-size: 10pt;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .missing-photo { border: 1px solid #aaa; padding: 8mm; color: #555; }
        </style>
      </head>
      <body>
        <img class="watermark watermark-top" src="data:image/png;base64,${watermark}" alt="">
        <img class="watermark watermark-bottom" src="data:image/png;base64,${watermark}" alt="">
        <main class="report-page">
          <table class="form-header" aria-label="Thông tin biểu mẫu"><tbody>
            <tr>
              <td rowspan="3" class="logo"><img src="data:image/png;base64,${logo}" alt="DKPharma"></td>
              <td rowspan="3" class="form-title">BIÊN BẢN XÁC MINH<br>TÌNH TRẠNG HÀNG HÓA</td>
              <td class="meta">Mã số: BMSX301.02</td>
            </tr>
            <tr><td class="meta">Ngày hiệu lực: 29/11/2026</td></tr>
            <tr><td class="meta">Lần ban hành: 02</td></tr>
          </tbody></table>
          <p><strong>Mã biên bản:</strong> ${recordCode}</p>
          <p><strong>Hôm nay ngày:</strong> ${date.format(record.created_at)}</p>
          <p><strong>Tại địa điểm:</strong> ${escapeHtml(record.location)}</p>
          <p class="section-caption">Chúng tôi, thành viên tham gia xác minh gồm:</p>
          <table class="members">
            <colgroup><col><col></colgroup>
            <thead><tr><th>Họ và tên</th><th>Bộ phận</th></tr></thead>
            <tbody>${memberRows.join('')}</tbody>
          </table>
          <p class="section-caption">Tiến hành xác minh tình trạng hàng hóa sau:</p>
          <table class="goods"><tbody>
            <tr><th scope="row">Tên hàng hóa</th><td>${escapeHtml(receipt.item.item_name)} (${escapeHtml(receipt.item_code)})</td></tr>
            <tr><th scope="row">Số lô</th><td>${escapeHtml(receipt.lot_number)}</td></tr>
            <tr><th scope="row">Ngày giao nhận</th><td>${date.format(receipt.received_at)}</td></tr>
            <tr><th scope="row">Số lượng thực tế</th><td>${quantity(receipt.actual_quantity, unit)}</td></tr>
            <tr><th scope="row">Chứng từ</th><td>${quantity(receipt.quantity, unit)}</td></tr>
          </tbody></table>
          <p>Sau khi kiểm tra cảm quan hàng nhập kho, xác định các sai lỗi</p>
          <div class="categories">${categories}</div>
          <p>Các sai lỗi cụ thể và đề nghị phía nhà cung ứng khắc phục như sau:</p>
          <table class="defects">
            <colgroup><col style="width:8%"><col style="width:35%"><col style="width:21%"><col style="width:36%"></colgroup>
            <thead><tr><th>STT</th><th>Sai lỗi phát hiện</th><th>Tỷ lệ sai lỗi</th><th>Đề nghị xử lý</th></tr></thead>
            <tbody>${defectRows.length ? defectRows.join('') : '<tr><td colspan="4" class="center">Không có chi tiết lỗi.</td></tr>'}</tbody>
          </table>
          <p>Ghi chú khác:</p>
          ${notes.length ? notes.join('') : '<div class="note-line"></div>'}
          <p>Đề nghị nhà cung ứng xác minh và khắc phục các sai lỗi trên, và xem xét việc khắc phục cho các đơn hàng tiếp theo.</p>
          <div class="signature-headings"><strong>CÁC THÀNH VIÊN</strong><strong>Phê duyệt của thủ kho hoặc TP KHKV</strong></div>
          ${Array.from(
            { length: Math.max(1, participantSignatures.length) },
            (_, index) =>
              `<div class="signature-row"><div>${participantSignatures[index] ?? ''}</div><div>${index === 0 ? warehouseSignature : ''}</div></div>`,
          ).join('')}
          ${evidencePages}
        </main>
      </body></html>`;
    const filename = `bien-ban-xac-minh-${record.record_code.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    return {
      filename,
      buffer: await this.renderer.render(html),
    };
  }
}
