import { Injectable } from '@nestjs/common';
import { ExportWarehouseReceiptItemsQueryDto } from './dto/export-warehouse-receipt-items.query.dto';
import { ExportWarehouseVerificationRecordsQueryDto } from './dto/export-warehouse-verification-records.query.dto';
import { ExportWarehouseTemperatureHumidityChecksQueryDto } from './dto/export-warehouse-temperature-humidity-checks.query.dto';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { ExportFinishedProductSummariesQueryDto } from './dto/export-finished-product-summaries.query.dto';
import { ExportItemsQueryDto } from './dto/export-items.query.dto';
import { ExportProductionOrderDeviationsQueryDto } from './dto/export-production-order-deviations.query.dto';
import { ExportPostSecondaryPackagingSummariesQueryDto } from './dto/export-post-secondary-packaging-summaries.query.dto';
import { ExportSemiFinishedProductSummariesQueryDto } from './dto/export-semi-finished-product-summaries.query.dto';
import { ExportSemiFinishedWeightChecksQueryDto } from './dto/export-semi-finished-weight-checks.query.dto';
import { ExportVolumeChecksQueryDto } from './dto/export-volume-checks.query.dto';
import { ExportShellWeightChecksQueryDto } from './dto/export-shell-weight-checks.query.dto';
import { ExportDensityChecksQueryDto } from './dto/export-density-checks.query.dto';
import { ExportCylinderCalibrationsQueryDto } from './dto/export-cylinder-calibrations.query.dto';
import { receiptDefectLabels } from '../warehouse-verification-records/verification-receipt-format';

const ITEM_EXPORT_SELECT = {
  item_code: true,
  item_name: true,
  unit: true,
  dk_code: true,
  registration_id: true,
  registration: true,
  productionSpecification: {
    select: {
      product_line_id: true,
      productLine: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
  created_at: true,
  update_at: true,
  deleted_at: true,
} satisfies Prisma.ItemsSelect;

const USER_EXPORT_SELECT = {
  id: true,
  username: true,
  name: true,
  email: true,
  department: true,
  position: true,
};

const POST_SECONDARY_PACKAGING_ITEM_EXPORT_SELECT = {
  item_code: true,
  item_name: true,
  unit: true,
  dk_code: true,
  registration_id: true,
  registration: true,
  productionSpecification: {
    select: {
      product_line_id: true,
      productLine: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
  created_at: true,
  update_at: true,
  deleted_at: true,
} satisfies Prisma.ItemsSelect;

const POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT = {
  id: true,
  item_code: true,
  status: true,
  type: true,
  planned_quatity: true,
  creation_date: true,
  origin: true,
  warehouse: true,
  unit: true,
  start_date: true,
  description: true,
  date_manufacture: true,
  expire_date: true,
  lot_no: true,
  packing_specification: true,
  production_order_code: true,
  remarks: true,
  internal_notes: true,
  change_content: true,
  item: { select: POST_SECONDARY_PACKAGING_ITEM_EXPORT_SELECT },
} satisfies Prisma.ProductionOrdersSelect;

const POST_SECONDARY_PACKAGING_SUMMARY_EXPORT_INCLUDE = {
  createdBy: { select: USER_EXPORT_SELECT },
  productionOrder: {
    select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
  },
  semiFinishedProductOrder: {
    select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
  },
  pendingProcessItems: {
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      summary_id: true,
      pending_quantity: true,
      unit: true,
      pending_reason: true,
      processing_plan: true,
      created_by_id: true,
      created_at: true,
      updated_at: true,
      createdBy: { select: USER_EXPORT_SELECT },
    },
  },
  pendingCancellationItems: {
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      summary_id: true,
      cancellation_quantity: true,
      unit: true,
      cancellation_reason: true,
      cancellation_plan: true,
      created_by_id: true,
      created_at: true,
      updated_at: true,
      createdBy: { select: USER_EXPORT_SELECT },
    },
  },
} satisfies Prisma.ProductionOrderPostSecondaryPackagingSummariesInclude;

const VOLUME_CHECK_EXPORT_INCLUDE = {
  createdBy: { select: USER_EXPORT_SELECT },
  productionOrder: {
    select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
  },
  images: {
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      volume_check_id: true,
      image_path: true,
      created_by_id: true,
      created_at: true,
      updated_at: true,
      createdBy: { select: USER_EXPORT_SELECT },
    },
  },
} satisfies Prisma.ProductionOrderVolumeChecksInclude;

const SEMI_FINISHED_WEIGHT_CHECK_EXPORT_INCLUDE = {
  createdBy: { select: USER_EXPORT_SELECT },
  productionOrder: {
    select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
  },
};

const SEMI_FINISHED_PRODUCT_SUMMARY_EXPORT_INCLUDE = {
  createdBy: { select: USER_EXPORT_SELECT },
  productionOrder: {
    select: {
      ...POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
      vialInspectionChecks: {
        select: {
          fiber_vial_count: true,
          particulate_count: true,
          damaged_count: true,
        },
      },
      registrationNumber: {
        select: {
          id: true,
          production_order_id: true,
          registration_id: true,
          registration_number: true,
          created_at: true,
          updated_at: true,
        },
      },
      hygieneChecks: {
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        take: 1,
        select: {
          created_at: true,
        },
      },
      deviations: {
        where: { deleted_at: null },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: {
          deviation_content: true,
          handling_plan: true,
          handling_result: true,
          cause: true,
        },
      },
      samplingRecords: {
        select: {
          quantity: true,
        },
      },
      samplingRequests: {
        orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          production_order_id: true,
          sender_id: true,
          location: true,
          google_doc_url: true,
          status: true,
          sent_at: true,
          created_at: true,
          updated_at: true,
          sender: { select: USER_EXPORT_SELECT },
        },
      },
      documentControl: {
        select: {
          id: true,
          production_order_id: true,
          batch_record_issued_by_id: true,
          batch_record_issued_at: true,
          batch_record_received_by_id: true,
          batch_record_received_at: true,
          test_certificate_received_by_id: true,
          test_certificate_received_at: true,
          warehouse_release_received_by_id: true,
          warehouse_release_received_at: true,
          created_at: true,
          updated_at: true,
          deleted_at: true,
          batchRecordIssuedBy: { select: USER_EXPORT_SELECT },
          batchRecordReceivedBy: { select: USER_EXPORT_SELECT },
          testCertificateReceivedBy: { select: USER_EXPORT_SELECT },
          warehouseReleaseReceivedBy: { select: USER_EXPORT_SELECT },
        },
      },
    },
  },
} satisfies Prisma.ProductionOrderSemiFinishedProductSummariesInclude;

const FINISHED_PRODUCT_SUMMARY_EXPORT_INCLUDE = {
  createdBy: {
    select: USER_EXPORT_SELECT,
  },
  productionOrder: {
    select: {
      id: true,
      item_code: true,
      status: true,
      type: true,
      planned_quatity: true,
      creation_date: true,
      origin: true,
      warehouse: true,
      unit: true,
      start_date: true,
      description: true,
      date_manufacture: true,
      expire_date: true,
      lot_no: true,
      packing_specification: true,
      production_order_code: true,
      remarks: true,
      internal_notes: true,
      change_content: true,
      registrationNumber: {
        select: {
          registration_number: true,
        },
      },
      productionGuide: {
        select: {
          id: true,
          production_order_id: true,
          original_filename: true,
          mime_type: true,
          file_size: true,
          created_at: true,
          updated_at: true,
        },
      },
      item: {
        select: ITEM_EXPORT_SELECT,
      },
      samplingRequests: {
        orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
        take: 1,
        where: { status: 'sent' },
        select: {
          id: true,
          production_order_id: true,
          sender_id: true,
          location: true,
          google_doc_url: true,
          status: true,
          sent_at: true,
          created_at: true,
          updated_at: true,
          sender: {
            select: USER_EXPORT_SELECT,
          },
        },
      },
      samplingRecords: {
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          production_order_id: true,
          sampling_type: true,
          quantity: true,
          unit: true,
          created_by_id: true,
          created_at: true,
          updated_at: true,
          createdBy: {
            select: USER_EXPORT_SELECT,
          },
        },
      },
      lineClearanceChecks: {
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        take: 1,
        select: {
          id: true,
          created_at: true,
        },
      },
      factoryReleaseReviews: {
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        take: 1,
        select: {
          id: true,
          created_at: true,
        },
      },
      documentControl: {
        select: {
          id: true,
          production_order_id: true,
          batch_record_issued_by_id: true,
          batch_record_issued_at: true,
          batch_record_received_by_id: true,
          batch_record_received_at: true,
          test_certificate_received_by_id: true,
          test_certificate_received_at: true,
          warehouse_release_received_by_id: true,
          warehouse_release_received_at: true,
          created_at: true,
          updated_at: true,
          deleted_at: true,
          batchRecordIssuedBy: { select: USER_EXPORT_SELECT },
          batchRecordReceivedBy: { select: USER_EXPORT_SELECT },
          testCertificateReceivedBy: { select: USER_EXPORT_SELECT },
          warehouseReleaseReceivedBy: { select: USER_EXPORT_SELECT },
        },
      },
      deviations: {
        where: { deleted_at: null },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          production_order_id: true,
          deviation_content: true,
          handling_plan: true,
          handling_result: true,
          cause: true,
          cause_classification: true,
          affected_quantity: true,
          affected_quantity_unit: true,
          handled_quantity: true,
          handled_quantity_unit: true,
          destroyed_quantity: true,
          destroyed_quantity_unit: true,
          approver_id: true,
          reporter_id: true,
          created_at: true,
          updated_at: true,
          deleted_at: true,
          approver: { select: USER_EXPORT_SELECT },
          reporter: { select: USER_EXPORT_SELECT },
          images: {
            where: { deleted_at: null },
            orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              deviation_id: true,
              image_path: true,
              created_at: true,
              updated_at: true,
              deleted_at: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductionOrderFinishedProductSummariesInclude;

@Injectable()
export class DataExportService {
  constructor(private readonly prisma: PrismaService) {}

  async exportCylinderCalibrations(query: ExportCylinderCalibrationsQueryDto) {
    const where: Prisma.ProductionOrderCylinderCalibrationsWhereInput = {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, calibrations] = await this.prisma.$transaction([
      this.prisma.productionOrderCylinderCalibrations.count({ where }),
      this.prisma.productionOrderCylinderCalibrations.findMany({
        where,
        include: {
          createdBy: { select: USER_EXPORT_SELECT },
          productionOrder: {
            select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
          },
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    const data = calibrations.map((calibration) => ({
      ...calibration,
      calibration_number: Number(calibration.calibration_number),
    }));

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportDensityChecks(query: ExportDensityChecksQueryDto) {
    const where: Prisma.ProductionOrderDensityChecksWhereInput = {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, checks] = await this.prisma.$transaction([
      this.prisma.productionOrderDensityChecks.count({ where }),
      this.prisma.productionOrderDensityChecks.findMany({
        where,
        include: {
          createdBy: { select: USER_EXPORT_SELECT },
          productionOrder: {
            select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
          },
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    const data = checks.map((check) => ({
      ...check,
      empty_pycnometer_mass_g: Number(check.empty_pycnometer_mass_g),
      solution_pycnometer_mass_g: Number(check.solution_pycnometer_mass_g),
      water_pycnometer_mass_g: Number(check.water_pycnometer_mass_g),
      density: Number(check.density),
      apparent_density:
        check.apparent_density === null ? null : Number(check.apparent_density),
    }));

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportShellWeightChecks(query: ExportShellWeightChecksQueryDto) {
    const where: Prisma.ProductionOrderShellWeightChecksWhereInput = {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, checks] = await this.prisma.$transaction([
      this.prisma.productionOrderShellWeightChecks.count({ where }),
      this.prisma.productionOrderShellWeightChecks.findMany({
        where,
        include: {
          createdBy: { select: USER_EXPORT_SELECT },
          productionOrder: {
            select: POST_SECONDARY_PACKAGING_PRODUCTION_ORDER_SELECT,
          },
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    const data = checks.map((check) => ({
      ...check,
      shell_1_weight: Number(check.shell_1_weight),
      shell_2_weight: Number(check.shell_2_weight),
      shell_3_weight: Number(check.shell_3_weight),
      shell_4_weight: Number(check.shell_4_weight),
      shell_5_weight: Number(check.shell_5_weight),
      shell_6_weight: Number(check.shell_6_weight),
      shell_7_weight: Number(check.shell_7_weight),
      shell_8_weight: Number(check.shell_8_weight),
      shell_9_weight: Number(check.shell_9_weight),
      shell_10_weight: Number(check.shell_10_weight),
    }));

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportProductionOrderDeviations(
    query: ExportProductionOrderDeviationsQueryDto,
  ) {
    const where: Prisma.ProductionOrderDeviationsWhereInput = {
      deleted_at: null,
    };

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, deviations] = await this.prisma.$transaction([
      this.prisma.productionOrderDeviations.count({ where }),
      this.prisma.productionOrderDeviations.findMany({
        where,
        select: {
          id: true,
          deviation_content: true,
          handling_plan: true,
          handling_result: true,
          cause: true,
          created_at: true,
          updated_at: true,
          productionOrder: {
            select: {
              item_code: true,
              lot_no: true,
              description: true,
              item: {
                select: {
                  item_code: true,
                  item_name: true,
                },
              },
            },
          },
          reporter: {
            select: {
              name: true,
              username: true,
            },
          },
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    const data = deviations.map((deviation) => {
      const productionOrder = deviation.productionOrder;
      const item = productionOrder?.item;
      const productCode = item?.item_code || productionOrder?.item_code || '';
      const lotNo = productionOrder?.lot_no || '';

      return {
        id: deviation.id,
        created_at: deviation.created_at,
        deviation_content: deviation.deviation_content,
        product_name: item?.item_name || productionOrder?.description || '',
        product_code: productCode,
        lot_no: lotNo,
        product_code_lot: [productCode, lotNo].filter(Boolean).join('-'),
        handling_plan: deviation.handling_plan || '',
        handling_result: deviation.handling_result || '',
        cause: deviation.cause || '',
        reporter_name:
          deviation.reporter?.name || deviation.reporter?.username || '',
      };
    });

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportItems(query: ExportItemsQueryDto) {
    const where: Prisma.ItemsWhereInput = {};

    if (query.updated_from) {
      where.update_at = { gte: new Date(query.updated_from) };
    }

    if (query.include_deleted !== 'true') {
      where.deleted_at = null;
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.items.count({ where }),
      this.prisma.items.findMany({
        where,
        select: ITEM_EXPORT_SELECT,
        orderBy: [{ created_at: 'asc' }, { item_code: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportFinishedProductSummaries(
    query: ExportFinishedProductSummariesQueryDto,
  ) {
    const where: Prisma.ProductionOrderFinishedProductSummariesWhereInput = {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, summaries] = await this.prisma.$transaction([
      this.prisma.productionOrderFinishedProductSummaries.count({ where }),
      this.prisma.productionOrderFinishedProductSummaries.findMany({
        where,
        include: FINISHED_PRODUCT_SUMMARY_EXPORT_INCLUDE,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    const data = summaries.map((summary) => {
      const productionOrder = summary.productionOrder;
      const hasSentSamplingRequest = productionOrder.samplingRequests.some(
        (request) => request.status === 'sent',
      );

      return {
        ...summary,
        productionOrder: {
          ...productionOrder,
          // Use the saved number after sending PYCLM, even if the item changes.
          registration_number: hasSentSamplingRequest
            ? (productionOrder.registrationNumber?.registration_number ?? '')
            : (productionOrder.item?.registration?.registration_number ?? ''),
        },
      };
    });

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportPostSecondaryPackagingSummaries(
    query: ExportPostSecondaryPackagingSummariesQueryDto,
  ) {
    const where: Prisma.ProductionOrderPostSecondaryPackagingSummariesWhereInput =
      {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.productionOrderPostSecondaryPackagingSummaries.count({
        where,
      }),
      this.prisma.productionOrderPostSecondaryPackagingSummaries.findMany({
        where,
        include: POST_SECONDARY_PACKAGING_SUMMARY_EXPORT_INCLUDE,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportVolumeChecks(query: ExportVolumeChecksQueryDto) {
    const where: Prisma.ProductionOrderVolumeChecksWhereInput = {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.productionOrderVolumeChecks.count({ where }),
      this.prisma.productionOrderVolumeChecks.findMany({
        where,
        include: VOLUME_CHECK_EXPORT_INCLUDE,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportSemiFinishedProductSummaries(
    query: ExportSemiFinishedProductSummariesQueryDto,
  ) {
    const where: Prisma.ProductionOrderSemiFinishedProductSummariesWhereInput =
      {};

    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.productionOrderSemiFinishedProductSummaries.count({ where }),
      this.prisma.productionOrderSemiFinishedProductSummaries.findMany({
        where,
        include: SEMI_FINISHED_PRODUCT_SUMMARY_EXPORT_INCLUDE,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: data.map(({ productionOrder, ...summary }) => {
        const {
          hygieneChecks,
          deviations,
          samplingRecords,
          vialInspectionChecks,
          ...productionOrderData
        } = productionOrder;

        return {
          ...summary,
          productionOrder: {
            ...productionOrderData,
            total_fiber_vial_count: vialInspectionChecks.reduce(
              (total, { fiber_vial_count }) => total + fiber_vial_count,
              0,
            ),
            total_particulate_count: vialInspectionChecks.reduce(
              (total, { particulate_count }) => total + particulate_count,
              0,
            ),
            total_damaged_count: vialInspectionChecks.reduce(
              (total, { damaged_count }) => total + damaged_count,
              0,
            ),
            first_hygiene_check_at: hygieneChecks[0]?.created_at ?? null,
            deviation_contents: deviations
              .map(({ deviation_content }) => deviation_content.trim())
              .filter(Boolean)
              .join(', '),
            deviation_handling_plans: deviations
              .map(({ handling_plan }) => handling_plan?.trim())
              .filter(Boolean)
              .join('-'),
            deviation_handling_results: deviations
              .map(({ handling_result }) => handling_result?.trim())
              .filter(Boolean)
              .join('-'),
            deviation_causes: deviations
              .map(({ cause }) => cause?.trim())
              .filter(Boolean)
              .join('-'),
            total_sampling_quantity: samplingRecords.reduce(
              (total, { quantity }) => total + Number(quantity),
              0,
            ),
          },
        };
      }),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportSemiFinishedWeightChecks(
    query: ExportSemiFinishedWeightChecksQueryDto,
  ) {
    const netWhere: Prisma.ProductionOrderSemiFinishedProductNetWeightChecksWhereInput =
      {};
    const grossWhere: Prisma.ProductionOrderSemiFinishedProductGrossWeightChecksWhereInput =
      {};

    if (query.updated_from) {
      const updatedAt = { gte: new Date(query.updated_from) };
      netWhere.updated_at = updatedAt;
      grossWhere.updated_at = updatedAt;
    }

    const skip = (query.page - 1) * query.limit;
    // To form one consistently paginated, time-ordered list, each source only
    // needs its first (skip + limit) rows before the merged list is sliced.
    const sourceTake = skip + query.limit;

    const [netTotal, grossTotal, netChecks, grossChecks] =
      await this.prisma.$transaction([
        this.prisma.productionOrderSemiFinishedProductNetWeightChecks.count({
          where: netWhere,
        }),
        this.prisma.productionOrderSemiFinishedProductGrossWeightChecks.count({
          where: grossWhere,
        }),
        this.prisma.productionOrderSemiFinishedProductNetWeightChecks.findMany({
          where: netWhere,
          include: SEMI_FINISHED_WEIGHT_CHECK_EXPORT_INCLUDE,
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
          take: sourceTake,
        }),
        this.prisma.productionOrderSemiFinishedProductGrossWeightChecks.findMany(
          {
            where: grossWhere,
            include: SEMI_FINISHED_WEIGHT_CHECK_EXPORT_INCLUDE,
            orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            take: sourceTake,
          },
        ),
      ]);

    const merged = [
      ...netChecks.map((check) => this.normalizeWeightCheck(check, 'net')),
      ...grossChecks.map((check) => this.normalizeWeightCheck(check, 'gross')),
    ].sort((left, right) => {
      const dateDifference =
        new Date(left.created_at).getTime() -
        new Date(right.created_at).getTime();

      if (dateDifference !== 0) return dateDifference;
      if (left.id !== right.id) return left.id - right.id;
      return left.check_type.localeCompare(right.check_type);
    });

    const total = netTotal + grossTotal;
    const data = merged.slice(skip, skip + query.limit);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportWarehouseTemperatureHumidityChecks(
    query: ExportWarehouseTemperatureHumidityChecksQueryDto,
  ) {
    const where: Prisma.WarehouseTemperatureHumidityChecksWhereInput = {};
    if (query.updated_from) {
      where.updated_at = { gte: new Date(query.updated_from) };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.warehouseTemperatureHumidityChecks.count({ where }),
      this.prisma.warehouseTemperatureHumidityChecks.findMany({
        where,
        select: {
          id: true,
          location: true,
          temperature: true,
          humidity: true,
          is_passed: true,
          created_at: true,
          updated_at: true,
          checkedBy: { select: { id: true, username: true, name: true } },
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: data.map((check) => ({
        ...check,
        temperature: Number(check.temperature),
        humidity: Number(check.humidity),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportWarehouseReceiptItems(
    query: ExportWarehouseReceiptItemsQueryDto,
  ) {
    const where: Prisma.WarehouseReceiptItemsWhereInput = {};
    if (query.updated_from) {
      const updatedAt = { gte: new Date(query.updated_from) };
      where.OR = [
        { updated_at: updatedAt },
        { samplingRequest: { is: { updated_at: updatedAt } } },
        { sapConfirmation: { is: { updated_at: updatedAt } } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.warehouseReceiptItems.count({ where }),
      this.prisma.warehouseReceiptItems.findMany({
        where,
        select: {
          id: true,
          received_at: true,
          item_code: true,
          lot_number: true,
          manufacturer_lot_number: true,
          expiry_date: true,
          quantity: true,
          actual_quantity: true,
          unit: true,
          counting_method: true,
          sensory_passed: true,
          packaging_specification: true,
          manufacturer_name: true,
          supplier_name: true,
          note: true,
          updated_at: true,
          item: { select: { item_name: true } },
          manufacturer: {
            select: { manufacturer_name: true, manufacturer_code: true },
          },
          supplier: { select: { card_name: true } },
          enteredBy: { select: { name: true, username: true } },
          samplingRequest: {
            select: {
              sent_at: true,
	      location: true,
              sender: { select: { name: true, username: true } },
            },
          },
          sapConfirmation: {
            select: {
              confirmed_at: true,
              confirmedBy: { select: { name: true, username: true } },
            },
          },
        },
        orderBy: [{ received_at: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: data.map((receipt) => ({
        ...receipt,
        quantity: receipt.quantity === null ? null : Number(receipt.quantity),
        actual_quantity:
          receipt.actual_quantity === null
            ? null
            : Number(receipt.actual_quantity),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
        has_next_page: skip + data.length < total,
      },
    };
  }

  async exportWarehouseVerificationRecords({
    page,
    limit,
  }: ExportWarehouseVerificationRecordsQueryDto) {
    const skip = (page - 1) * limit;
    const item = { select: { item_name: true, unit: true } } as const;
    const [total, records] = await this.prisma.$transaction(
      [
        this.prisma.warehouseVerificationRecords.count(),
        this.prisma.warehouseVerificationRecords.findMany({
          orderBy: { id: 'asc' },
          skip,
          take: limit,
          select: {
            id: true,
            record_code: true,
            location: true,
            email_sent_at: true,
            emailSentBy: { select: { name: true, username: true } },
            warehouseReceiptItem: {
              select: {
                item_code: true,
                lot_number: true,
                unit: true,
                supplier_name: true,
                supplier: { select: { card_name: true } },
                item,
              },
            },
            productionOrder: {
              select: { item_code: true, lot_no: true, unit: true, item },
            },
            details: {
              orderBy: { id: 'asc' },
              select: {
                defect_description: true,
                defect_type: true,
                defect_quantity: true,
                verified_quantity: true,
                unit: true,
                defect_rate: true,
                proposed_action: true,
                note: true,
              },
            },
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      data: records.map((record) => {
        const receipt = record.warehouseReceiptItem;
        const order = record.productionOrder;
        const subject = receipt ?? order;
        return {
          id: record.id,
          record_code: record.record_code,
          location: record.location,
          email_sent_at: record.email_sent_at,
          sender_name:
            record.emailSentBy?.name?.trim() ||
            record.emailSentBy?.username ||
            null,
          item_code: subject?.item_code ?? null,
          item_name: subject?.item.item_name ?? null,
          item_unit: subject?.unit?.trim() || subject?.item.unit?.trim() || null,
          lot_number: receipt?.lot_number ?? order?.lot_no ?? null,
          supplier_name:
            receipt?.supplier?.card_name?.trim() ||
            receipt?.supplier_name ||
            null,
          details: record.details.map((detail) => ({
            ...detail,
            defect_type_label: receiptDefectLabels[detail.defect_type],
            defect_quantity: detail.defect_quantity?.toNumber() ?? null,
            verified_quantity: detail.verified_quantity.toNumber(),
            defect_rate: detail.defect_rate.toNumber(),
          })),
        };
      }),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
        has_next_page: skip + records.length < total,
      },
    };
  }

  private normalizeWeightCheck(
    check: Record<string, any>,
    checkType: 'net' | 'gross',
  ) {
    const weightSuffix = `${checkType}_weight`;

    return {
      id: check.id,
      check_type: checkType,
      production_order_id: check.production_order_id,
      lower_limit: this.toExportNumber(check.lower_limit),
      upper_limit: this.toExportNumber(check.upper_limit),
      requirement: check.requirement,
      dosage_form_stage: check.dosage_form_stage,
      unit: check.unit,
      created_by_id: check.created_by_id,
      created_at: check.created_at,
      updated_at: check.updated_at,
      createdBy: check.createdBy,
      productionOrder: check.productionOrder,
      unit_1_weight: this.toExportNumber(check[`unit_1_${weightSuffix}`]),
      unit_2_weight: this.toExportNumber(check[`unit_2_${weightSuffix}`]),
      unit_3_weight: this.toExportNumber(check[`unit_3_${weightSuffix}`]),
      unit_4_weight: this.toExportNumber(check[`unit_4_${weightSuffix}`]),
      unit_5_weight: this.toExportNumber(check[`unit_5_${weightSuffix}`]),
      unit_6_weight: this.toExportNumber(check[`unit_6_${weightSuffix}`]),
      unit_7_weight: this.toExportNumber(check[`unit_7_${weightSuffix}`]),
      unit_8_weight: this.toExportNumber(check[`unit_8_${weightSuffix}`]),
      unit_9_weight: this.toExportNumber(check[`unit_9_${weightSuffix}`]),
      unit_10_weight: this.toExportNumber(check[`unit_10_${weightSuffix}`]),
    };
  }

  private toExportNumber(value: unknown): number | null | undefined | unknown {
    if (value === null || value === undefined) return value;

    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : value;
  }
}
