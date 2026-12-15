import { Module } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { EmailModule } from '../email/email.module';
import { EmailSettingsModule } from '../email-settings/email-settings.module';
import { NetworkPoliciesModule } from '../network-policies/network-policies.module';
import { ProductionOrderPdfRendererModule } from '../production-orders/exports/production-order-pdf-renderer.module';
import { VerificationReceiptEmailService } from './verification-receipt-email.service';
import { VerificationReceiptPdfService } from './verification-receipt-pdf.service';
import {
  VerificationRecordsWmsGuard,
  WarehouseVerificationRecordsController,
} from './warehouse-verification-records.controller';
import { WarehouseVerificationRecordsService } from './warehouse-verification-records.service';

@Module({
  imports: [
    AuditLogsModule,
    NetworkPoliciesModule,
    ProductionOrderPdfRendererModule,
    EmailModule,
    EmailSettingsModule,
  ],
  controllers: [WarehouseVerificationRecordsController],
  providers: [
    WarehouseVerificationRecordsService,
    VerificationReceiptEmailService,
    VerificationReceiptPdfService,
    VerificationRecordsWmsGuard,
    PrismaService,
  ],
  exports: [WarehouseVerificationRecordsService],
})
export class WarehouseVerificationRecordsModule {}
