import { Module, RequestMethod } from '@nestjs/common';
import { AppController } from './app.controller';
import { GlobalSearchController } from './modules/global-search/global-search.controller';
import { AppService } from './app.service';
import { UsersModule } from './modules/users/users.module';
import { MiddlewareConsumer } from '@nestjs/common';
import { AuthenticationMiddleware } from './middleware/authentication/authentication.middleware';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './modules/auth/auth.module';
import { RolesModule } from './modules/roles/roles.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { MulterModule } from '@nestjs/platform-express';
import { DepartmentsModule } from './modules/departments/departments.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { EmailModule } from './modules/email/email.module';
import { ExternalSyncModule } from './modules/external-sync/external-sync.module';
import { ScheduleModule } from '@nestjs/schedule';
import { SapB1ConnectorModule } from './modules/sap-b1-connector/sap-b1-connector.module';
import { ItemsModule } from './modules/items/items.module';
import { BusinessPartnersModule } from './modules/business-partners/business-partners.module';
import { ManufacturersModule } from './modules/manufacturers/manufacturers.module';
import { ProductionOrdersModule } from './modules/production-orders/production-orders.module';
import { ProductionSpecificationsModule } from './modules/production-specifications/production-specifications.module';
import { ProductionOrderDeviationsModule } from './modules/production-order-deviations/production-order-deviations.module';
import { FeaturesModule } from './modules/features/features.module';
import { ProductLinesModule } from './modules/product-lines/product-lines.module';
import { ProductionWorkshopsModule } from './modules/production-workshops/production-workshops.module';
import { EquipmentModule } from './modules/equipment/equipment.module';
import { EquipmentSyncModule } from './modules/equipment-sync/equipment-sync.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { RegistrationNumbersSyncModule } from './modules/registration-numbers-sync/registration-numbers-sync.module';
import { RegistrationNumbersModule } from './modules/registration-numbers/registration-numbers.module';
import { FilterCatalogsModule } from './modules/filter-catalogs/filter-catalogs.module';
import { CleaningObjectsModule } from './modules/cleaning-objects/cleaning-objects.module';
import { CleaningRequirementsModule } from './modules/cleaning-requirements/cleaning-requirements.module';
import { SecondaryPackagingStageRequirementsModule } from './modules/secondary-packaging-stage-requirements/secondary-packaging-stage-requirements.module';
import { DosageFormsModule } from './modules/dosage-forms/dosage-forms.module';
import { UserLoginSessionsModule } from './modules/user-login-sessions/user-login-sessions.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DataExportModule } from './modules/data-export/data-export.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { WarehouseReceiptItemsModule } from './modules/warehouse-receipt-items/warehouse-receipt-items.module';
import { WarehouseTemperatureHumidityChecksModule } from './modules/warehouse-temperature-humidity-checks/warehouse-temperature-humidity-checks.module';
import { WarehouseStocktakesModule } from './modules/warehouse-stocktakes/warehouse-stocktakes.module';
import { WarehouseVerificationRecordsModule } from './modules/warehouse-verification-records/warehouse-verification-records.module';
import { McpModule } from './modules/mcp/mcp.module';
import { NetworkPoliciesModule } from './modules/network-policies/network-policies.module';
import { AppConnectionSessionsModule } from './modules/app-connection-sessions/app-connection-sessions.module';
import { ThumbnailProcessingModule } from './common/thumbnails/thumbnail-processing.module';

@Module({
  imports: [
    ConfigModule.forRoot({}),
    ThumbnailProcessingModule,
    EventEmitterModule.forRoot(),
    UsersModule,
    AuthModule,
    RolesModule,
    PermissionsModule,
    MulterModule.register({
      dest: './uploads',
    }),
    DepartmentsModule,
    CompaniesModule,
    EmailModule,
    ExternalSyncModule,
    ScheduleModule.forRoot(),
    SapB1ConnectorModule,
    ItemsModule,
    BusinessPartnersModule,
    ManufacturersModule,
    ProductionOrdersModule,
    ProductionOrderDeviationsModule,
    ProductionSpecificationsModule,
    FeaturesModule,
    ProductLinesModule,
    ProductionWorkshopsModule,
    EquipmentModule,
    EquipmentSyncModule,
    ApplicationsModule,
    RegistrationNumbersSyncModule,
    RegistrationNumbersModule,
    FilterCatalogsModule,
    CleaningObjectsModule,
    CleaningRequirementsModule,
    SecondaryPackagingStageRequirementsModule,
    DosageFormsModule,
    UserLoginSessionsModule,
    AppConnectionSessionsModule,
    NotificationsModule,
    DataExportModule,
    AuditLogsModule,
    WarehouseReceiptItemsModule,
    WarehouseTemperatureHumidityChecksModule,
    WarehouseStocktakesModule,
    WarehouseVerificationRecordsModule,
    McpModule,
    NetworkPoliciesModule,
  ],
  controllers: [AppController, GlobalSearchController],
  providers: [AppService],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthenticationMiddleware).forRoutes({
      path: '*',
      method: RequestMethod.ALL,
    });
  }
}
