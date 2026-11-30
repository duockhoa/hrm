import {
  BadGatewayException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { EmailService } from '../email/email.service';
import { EMAIL_TYPE_CODES } from '../email-settings/constants/email-settings.constants';
import { EmailSettingsService } from '../email-settings/email-settings.service';
import {
  formatReceiptDefectRate,
  receiptDefectLabels,
} from './verification-receipt-format';
import { VerificationReceiptPdfService } from './verification-receipt-pdf.service';
import {
  WarehouseVerificationRecordsService,
  type VerificationUser,
} from './warehouse-verification-records.service';

@Injectable()
export class VerificationReceiptEmailService {
  private readonly pending = new Set<number>();

  constructor(
    private readonly records: WarehouseVerificationRecordsService,
    private readonly receiptPdf: VerificationReceiptPdfService,
    private readonly emailSettings: EmailSettingsService,
    private readonly email: EmailService,
  ) {}

  async send(id: number, user: VerificationUser) {
    if (this.pending.has(id)) {
      throw new ConflictException('Biên bản này đang được gửi email.');
    }
    this.pending.add(id);
    try {
      const record = await this.records.detailForReceiptPdf(id, user);
      if (!record.qa_approved_at) {
        throw new ConflictException('Chỉ gửi email sau khi ĐBCL đã ký biên bản.');
      }
      const recipients = await this.emailSettings.resolveRecipients(
        EMAIL_TYPE_CODES.WAREHOUSE_VERIFICATION_RECORD,
        user.id,
      );
      const { buffer, filename } = await this.receiptPdf.render(record);
      const receipt = record.warehouseReceiptItem;
      const types = new Set(
        record.details.map((detail) => receiptDefectLabels[detail.defect_type]),
      );
      const classification = [...types].join(', ') || 'Chưa ghi nhận sai lỗi';
      const goods = [
        receipt.item.item_name,
        receipt.lot_number,
        classification,
      ].join(' - ');
      const details = record.details.map((detail, index) => {
        const order = record.details.length > 1 ? `${index + 1}. ` : '';
        return [
          `${order}${detail.defect_description}: ${formatReceiptDefectRate(Number(detail.defect_rate))}`,
          `Yêu cầu: ${detail.proposed_action?.trim() || 'Chưa có đề nghị xử lý.'}`,
        ].join('\n');
      });
      const message = [
        'Gửi anh chị,',
        `Phòng KHKV gửi biên bản ${goods} như sau:`,
        ...(details.length ? details : ['Chưa có chi tiết sai lỗi.']),
        'Trân trọng!',
      ].join('\n');
      const result = await this.email.sendEmail({
        recipients,
        subject: `BBXM - ${record.record_code} - ${goods}`.replace(
          /[\r\n]+/g,
          ' ',
        ),
        message,
        attachments: [
          {
            filename,
            contentType: 'application/pdf',
            contentBase64: buffer.toString('base64'),
          },
        ],
      });
      if (result.provider?.status !== 'success') {
        throw new BadGatewayException(
          'Dịch vụ email chưa xác nhận đã gửi thư.',
        );
      }
      const { email_sent_at } = await this.records.recordEmailSent(id, user.id);
      return { recipients, email_sent_at };
    } finally {
      this.pending.delete(id);
    }
  }
}
