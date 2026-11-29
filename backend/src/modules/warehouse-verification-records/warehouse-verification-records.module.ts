import { Module } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import { NetworkPoliciesModule } from '../network-policies/network-policies.module';
import { ProductionOrderPdfRendererModule } from '../production-orders/exports/production-order-pdf-renderer.module';
import { VerificationReceiptPdfService } from './verification-receipt-pdf.service';
import {
  VerificationRecordsWmsGuard,
  WarehouseVerificationRecordsController,
} from './warehouse-verification-records.controller';
import { WarehouseVerificationRecordsService } from './warehouse-verification-records.service';

@Module({
  imports: [NetworkPoliciesModule, ProductionOrderPdfRendererModule],
  controllers: [WarehouseVerificationRecordsController],
  providers: [
    WarehouseVerificationRecordsService,
    VerificationReceiptPdfService,
    VerificationRecordsWmsGuard,
    PrismaService,
  ],
})
export class WarehouseVerificationRecordsModule {}
