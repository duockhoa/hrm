import {
  BadGatewayException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import axios, { AxiosError } from 'axios';
import { PrismaService } from 'src/prisma.service';
import type { RecordListQueryDto } from '../../common/dto/record-list-query.dto';
import {
  literalContains,
  recordPagination,
  recordSearchTerms,
  searchLotFields,
  searchUserFields,
} from '../../common/utils/record-list-query';
import { EmailSettingsService } from '../email-settings/email-settings.service';
import { EMAIL_TYPE_CODES } from '../email-settings/constants/email-settings.constants';
import { CreateProductionOrderSamplingRequestDto } from './dto/create-production-order-sampling-request.dto';
import { FeaturesService } from '../features/features.service';
import {
  persistProductionOrderSamplingRequest,
  samplingRequestInclude,
} from './production-order-sampling-request-persistence';

type AppsScriptPyclmResponse = {
  status?: string;
  url?: string;
  message?: string;
  [key: string]: unknown;
};

type AuthenticatedUser = {
  id?: number | string | null;
  name?: string | null;
  username?: string | null;
  email?: string | null;
};

const DEFAULT_PYCLM_API_TIMEOUT_MS = 30000;

type PyclmSubjectPrefix =
  'PYCLM THÀNH PHẨM' | 'PYCLM BÁN THÀNH PHẨM' | 'PYCLM NGUYÊN LIỆU';

const padTwoDigits = (value: number) => String(value).padStart(2, '0');

const formatShortDateParts = (day: string, month: string, year: string) => {
  const dayNumber = Number(day);
  const monthNumber = Number(month);
  const yearNumber = Number(year);

  if (
    !Number.isInteger(dayNumber) ||
    !Number.isInteger(monthNumber) ||
    !Number.isInteger(yearNumber) ||
    dayNumber < 1 ||
    dayNumber > 31 ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    return null;
  }

  return `${padTwoDigits(dayNumber)}${padTwoDigits(monthNumber)}${String(
    yearNumber,
  )
    .padStart(2, '0')
    .slice(-2)}`;
};

const formatPyclmExpiryDate = (value?: string | null) => {
  const normalizedValue = typeof value === 'string' ? value.trim() : '';

  if (!normalizedValue) {
    return '';
  }

  if (/^\d{6}$/.test(normalizedValue)) {
    return normalizedValue;
  }

  const isoDateMatch = normalizedValue.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);

  if (isoDateMatch) {
    return (
      formatShortDateParts(isoDateMatch[3], isoDateMatch[2], isoDateMatch[1]) ??
      normalizedValue
    );
  }

  const compactIsoDateMatch = normalizedValue.match(/^(\d{4})(\d{2})(\d{2})$/);

  if (compactIsoDateMatch) {
    return (
      formatShortDateParts(
        compactIsoDateMatch[3],
        compactIsoDateMatch[2],
        compactIsoDateMatch[1],
      ) ?? normalizedValue
    );
  }

  const vietnameseDateMatch = normalizedValue.match(
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/,
  );

  if (vietnameseDateMatch) {
    return (
      formatShortDateParts(
        vietnameseDateMatch[1],
        vietnameseDateMatch[2],
        vietnameseDateMatch[3],
      ) ?? normalizedValue
    );
  }

  const parsedDate = new Date(normalizedValue);

  if (!Number.isNaN(parsedDate.getTime())) {
    return (
      formatShortDateParts(
        String(parsedDate.getUTCDate()),
        String(parsedDate.getUTCMonth() + 1),
        String(parsedDate.getUTCFullYear()),
      ) ?? normalizedValue
    );
  }

  return normalizedValue;
};

@Injectable()
export class ProductionOrderSamplingRequestsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly emailSettingsService: EmailSettingsService,
    private readonly featuresService: FeaturesService,
  ) {}

  async findSent(query: RecordListQueryDto) {
    const { page, limit, args } = recordPagination({ page: 1, ...query });
    const where: Prisma.ProductionOrderSamplingRequestsWhereInput = {
      status: 'sent',
      AND: recordSearchTerms(query.search).map((term) => ({
        OR: [
          { productionOrder: { is: searchLotFields(term) } },
          { sender: { is: searchUserFields(term) } },
          { location: literalContains(term) },
        ],
      })),
    };
    const requests = this.prismaService.productionOrderSamplingRequests;
    const [rows, total] = await Promise.all([
      requests.findMany({
        where,
        ...args,
        orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          sent_at: true,
          location: true,
          google_doc_url: true,
          sender: { select: { name: true, username: true } },
          productionOrder: {
            select: {
              production_order_code: true,
              item_code: true,
              item: { select: { item_name: true } },
              description: true,
              planned_quatity: true,
              unit: true,
              lot_no: true,
              expire_date: true,
            },
          },
        },
      }),
      requests.count({ where }),
    ]);
    const data = rows.map(({ productionOrder: order, sender, ...request }) => ({
      ...request,
      requester: sender?.name?.trim() || sender?.username || null,
      orderCode: order.production_order_code,
      itemCode: order.item_code,
      itemName: order.item.item_name || order.description,
      quantity: order.planned_quatity,
      unit: order.unit,
      lotNumber: order.lot_no,
      expiryDate: formatPyclmExpiryDate(order.expire_date),
    }));
    return { data, total, page, limit };
  }

  async findAllByProductionOrder(productionOrderId: number) {
    await this.ensureProductionOrderExists(productionOrderId);

    return this.prismaService.productionOrderSamplingRequests.findMany({
      where: {
        production_order_id: productionOrderId,
      },
      include: samplingRequestInclude,
      orderBy: {
        sent_at: 'desc',
      },
    });
  }

  async create(
    productionOrderId: number,
    dto: CreateProductionOrderSamplingRequestDto = {},
    user?: AuthenticatedUser,
  ) {
    const productionOrder =
      await this.prismaService.productionOrders.findUnique({
        where: {
          id: productionOrderId,
        },
        include: {
          item: {
            include: {
              registration: true,
            },
          },
        },
      });

    if (!productionOrder) {
      throw new NotFoundException('Production order not found');
    }

    // const existingSentRequest =
    //   await this.prismaService.productionOrderSamplingRequests.findFirst({
    //     where: {
    //       production_order_id: productionOrderId,
    //       status: 'sent',
    //     },
    //     include: samplingRequestInclude,
    //     orderBy: {
    //       sent_at: 'desc',
    //     },
    //   });

    // if (existingSentRequest && !this.shouldResend(dto.resend)) {
    //   return {
    //     status: 'already_sent',
    //     samplingRequest: existingSentRequest,
    //   };
    // }

    const recipients = await this.emailSettingsService.resolveRecipients(
      EMAIL_TYPE_CODES.SAMPLING_REQUEST,
      this.normalizeUserId(user),
    );
    const payload = this.buildPyclmPayload(
      productionOrder,
      dto,
      user,
      recipients,
    );
    const providerResponse = await this.sendPyclmRequest(payload);
    const sentAt = new Date();

    const samplingRequest = await this.prismaService.$transaction((tx) =>
      persistProductionOrderSamplingRequest(
        tx,
        this.featuresService,
        productionOrder,
        this.normalizeUserId(user),
        payload.location,
        providerResponse.url,
        sentAt,
      ),
    );

    return {
      status: 'success',
      samplingRequest,
    };
  }

  private async ensureProductionOrderExists(productionOrderId: number) {
    const productionOrder =
      await this.prismaService.productionOrders.findUnique({
        where: {
          id: productionOrderId,
        },
        select: {
          id: true,
        },
      });

    if (!productionOrder) {
      throw new NotFoundException('Production order not found');
    }
  }

  private buildPyclmPayload(
    productionOrder: Prisma.ProductionOrdersGetPayload<{
      include: { item: { include: { registration: true } } };
    }>,
    dto: CreateProductionOrderSamplingRequestDto,
    user?: AuthenticatedUser,
    recipients: string[] = [],
  ) {
    const registrationNumber =
      this.getProductionOrderRegistrationNumber(productionOrder);

    return {
      itemCode: productionOrder.item_code,
      itemName: productionOrder.item?.item_name ?? productionOrder.description,
      registrationNum: registrationNumber,
      quantity: this.formatQuantity(
        productionOrder.planned_quatity,
        productionOrder.unit,
      ),
      batchNumber: productionOrder.lot_no,
      expiryDate: formatPyclmExpiryDate(productionOrder.expire_date),
      sender: this.getSenderName(user),
      location:
        this.normalizeOptionalString(dto.location) ??
        productionOrder.warehouse ??
        '',
      emailRecipients: recipients.join(','),
      subjectPrefix: this.getPyclmSubjectPrefix(productionOrder.item_code),
    };
  }

  private async sendPyclmRequest(payload: {
    itemCode: string;
    itemName: string;
    registrationNum: string;
    quantity: string;
    batchNumber: string;
    expiryDate: string;
    sender: string;
    location: string;
    emailRecipients: string;
    subjectPrefix?: PyclmSubjectPrefix;
  }): Promise<Required<Pick<AppsScriptPyclmResponse, 'url'>>> {
    try {
      const response = await axios.post<AppsScriptPyclmResponse>(
        this.pyclmApiUrl,
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: this.pyclmApiTimeoutMs,
        },
      );

      if (response.data?.status === 'error') {
        throw new BadGatewayException(
          response.data.message || 'PYCLM provider returned an error',
        );
      }

      const url =
        typeof response.data?.url === 'string' ? response.data.url.trim() : '';

      if (!url) {
        throw new BadGatewayException(
          'PYCLM provider did not return a file URL',
        );
      }

      return {
        url,
      };
    } catch (error) {
      this.handlePyclmApiError(error);
    }
  }

  private getProductionOrderRegistrationNumber(
    productionOrder: Prisma.ProductionOrdersGetPayload<{
      include: { item: { include: { registration: true } } };
    }>,
  ) {
    return (
      this.normalizeOptionalString(
        productionOrder.item?.registration?.registration_number,
      ) ?? ''
    );
  }

  private formatQuantity(quantity: number, unit?: string | null) {
    return [quantity, unit]
      .filter((part) => part !== null && part !== undefined && part !== '')
      .join(' ');
  }

  private normalizeOptionalString(value?: string | null) {
    if (typeof value !== 'string') {
      return null;
    }

    const normalizedValue = value.trim();

    return normalizedValue || null;
  }

  private normalizeUserId(user?: AuthenticatedUser) {
    const userId = Number(user?.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      return null;
    }

    return userId;
  }

  private getSenderName(user?: AuthenticatedUser) {
    return (
      this.normalizeOptionalString(user?.name) ??
      this.normalizeOptionalString(user?.username) ??
      this.normalizeOptionalString(user?.email) ??
      ''
    );
  }

  private getPyclmSubjectPrefix(
    itemCode?: string | null,
  ): PyclmSubjectPrefix | undefined {
    const normalizedItemCode = itemCode?.trim().toUpperCase() ?? '';

    if (normalizedItemCode.startsWith('TP')) {
      return 'PYCLM THÀNH PHẨM';
    }

    if (normalizedItemCode.startsWith('BTP')) {
      return 'PYCLM BÁN THÀNH PHẨM';
    }

    if (normalizedItemCode.startsWith('NL')) {
      return 'PYCLM NGUYÊN LIỆU';
    }

    return undefined;
  }

  private shouldResend(value?: boolean | string | null) {
    return value === true || value === 'true' || value === '1';
  }

  private get pyclmApiUrl() {
    const apiUrl = process.env.APPS_SCRIPT_PYCLM_API_URL?.trim();

    if (!apiUrl) {
      throw new InternalServerErrorException(
        'APPS_SCRIPT_PYCLM_API_URL is not configured',
      );
    }

    return apiUrl;
  }

  private get pyclmApiTimeoutMs() {
    const timeout = Number(process.env.APPS_SCRIPT_PYCLM_TIMEOUT_MS);

    if (Number.isNaN(timeout) || timeout <= 0) {
      return DEFAULT_PYCLM_API_TIMEOUT_MS;
    }

    return timeout;
  }

  private handlePyclmApiError(error: unknown): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<AppsScriptPyclmResponse>;
      const message =
        axiosError.response?.data?.message ||
        axiosError.message ||
        'PYCLM API request failed';

      throw new BadGatewayException(message);
    }

    throw new InternalServerErrorException('PYCLM API request failed');
  }
}
