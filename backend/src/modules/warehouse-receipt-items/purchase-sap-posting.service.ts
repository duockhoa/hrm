import {
  BadGatewayException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  type PurchaseGoodsReceiptDraftSelections,
} from '@prisma/client';
import { isAxiosError } from 'axios';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from 'src/prisma.service';
import { SapReceiptSessionRequired } from '../production-orders/sap-receipt-session';
import {
  SapB1ServiceLayerClient,
  type SapUserSession,
} from '../sap-b1-connector/sap-b1-service-layer.client';
import { PurchaseGoodsReceiptsService } from './purchase-goods-receipts.service';
import {
  checkOpen,
  matchesDocument,
  prepareLines,
  type PlanLines,
  type PurchaseSnapshot,
} from './purchase-sap-plan';

type Session = SapUserSession & { username: string };
type StoredPlan = PurchaseSnapshot & { plan: PlanLines };

function fingerprint(data: unknown) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

function status(error: unknown) {
  return isAxiosError(error) ? error.response?.status : undefined;
}

function fail(error: unknown): never {
  if (error instanceof HttpException) throw error;
  if (status(error) === 401) throw new SapReceiptSessionRequired();
  if (
    isAxiosError<{ error?: { message?: string | { value?: string } } }>(
      error,
    ) &&
    [400, 403, 404, 412, 422].includes(status(error) ?? 0)
  ) {
    const detail = error.response?.data?.error?.message;
    const message = typeof detail === 'string' ? detail : detail?.value;
    throw new UnprocessableEntityException(
      typeof message === 'string'
        ? message.slice(0, 400)
        : 'SAP từ chối yêu cầu. Hãy kiểm tra quyền và tải lại phiếu.',
    );
  }
  throw new BadGatewayException(
    'Chưa xác minh được kết quả từ SAP. Hãy tải lại phiếu để kiểm tra.',
  );
}

@Injectable()
export class PurchaseSapPostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sap: SapB1ServiceLayerClient,
    private readonly receipts: PurchaseGoodsReceiptsService,
  ) {}

  async login(username: string, password: string) {
    try {
      return await this.sap.loginPersonal(username, password);
    } catch (error) {
      if ([400, 401, 403].includes(status(error) ?? 0))
        throw new UnprocessableEntityException(
          'SAP từ chối đăng nhập. Hãy kiểm tra tài khoản và mật khẩu.',
        );
      throw new BadGatewayException('Không thể kết nối tới SAP.');
    }
  }

  private async selection(docEntry: number) {
    if (
      !Number.isSafeInteger(docEntry) ||
      docEntry <= 0 ||
      docEntry > 2147483647
    )
      throw new NotFoundException('Mã phiếu không hợp lệ.');
    const row =
      await this.prisma.purchaseGoodsReceiptDraftSelections.findUnique({
        where: { doc_entry: docEntry },
      });
    if (!row)
      throw new ConflictException('Hãy lưu phân bổ trước khi ghi nhận.');
    return row;
  }

  private async prepare(
    row: PurchaseGoodsReceiptDraftSelections,
    session: Session,
  ) {
    const draft = await this.sap.getPurchaseGoodsReceiptDraft(
      row.doc_entry,
      session,
    );
    if (!draft)
      throw new NotFoundException(
        'Không tìm thấy phiếu nháp nhập kho hàng mua.',
      );
    checkOpen(draft);
    if (draft.reference && draft.reference !== row.sap_reference)
      throw new ConflictException(
        'Reference2 đã được sử dụng. Hãy kiểm tra mã đối soát trên SAP.',
      );
    const snapshot = await this.receipts.withSelection(draft);
    if (snapshot.receiptSelection.revision !== row.revision)
      throw new ConflictException('Phân bổ đã thay đổi. Hãy tải lại phiếu.');
    const plan = await prepareLines(snapshot, this.sap, session);
    return {
      draft,
      snapshot,
      plan,
      token: fingerprint([session.username, snapshot, plan]),
    };
  }

  async preview(docEntry: number, session: Session) {
    const row = await this.selection(docEntry);
    if (row.sap_state)
      throw new ConflictException(
        'Phiếu đã được gửi. Hãy tải lại để xem trạng thái.',
      );
    try {
      const { snapshot, plan, token } = await this.prepare(row, session);
      return {
        token,
        revision: row.revision,
        lines: plan,
        supplierCode: snapshot.supplierCode,
        postingDate: snapshot.postingDate,
        docNum: snapshot.docNum,
      };
    } catch (error) {
      fail(error);
    }
  }

  async post(
    docEntry: number,
    token: string,
    userId: number,
    session: Session,
  ) {
    const row = await this.selection(docEntry);
    if (row.sap_state) return this.reconcile(docEntry, session);
    const {
      draft,
      snapshot,
      plan,
      token: current,
    } = await this.prepare(row, session).catch(fail);
    if (token !== current)
      throw new ConflictException(
        'Dữ liệu đã thay đổi. Hãy xem lại lô trước khi xác nhận.',
      );
    const reference =
      row.sap_reference ?? 'P' + randomBytes(5).toString('hex').toUpperCase();
    const where = { doc_entry: docEntry, revision: row.revision };
    const stored = JSON.parse(
      JSON.stringify({ ...snapshot, plan }),
    ) as Prisma.InputJsonValue;
    await this.prisma.$transaction(
      async (tx) => {
        const claim = await tx.purchaseGoodsReceiptDraftSelections.updateMany({
          where: { ...where, sap_state: null, updated_at: row.updated_at },
          data: {
            sap_state: 'patching',
            sap_reference: reference,
            sap_snapshot: stored,
            posted_by: userId,
            sap_user: session.username,
          },
        });
        if (!claim.count)
          throw new ConflictException(
            'Phiếu đang được xử lý hoặc phân bổ đã thay đổi.',
          );
        const ids = snapshot.receiptSelection.items.map(
          (item) => item.receiptId,
        );
        await tx.$queryRaw`SELECT id FROM warehouse_receipt_items WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
        if (
          fingerprint(await this.receipts.withSelection(draft, tx)) !==
          fingerprint(snapshot)
        )
          throw new ConflictException(
            'Dữ liệu lô vừa thay đổi. Hãy tải lại phiếu.',
          );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    const selections = this.prisma.purchaseGoodsReceiptDraftSelections;
    const locked = { ...where, sap_reference: reference };
    try {
      // Check the lookup before changing the draft, including retries after a rejected conversion.
      const existing = await this.sap.findPurchaseReceiptEntries(
        reference,
        session,
      );
      if (existing.length)
        throw new ConflictException(
          'Mã đối soát đã có trên SAP. Hãy kiểm tra phiếu chính thức.',
        );
      await this.sap.patchPurchaseDraft(
        docEntry,
        {
          Reference2: reference,
          DocumentLines: plan.map((line) => line.patch),
        },
        session,
        draft.etag!,
      );
      const updated = await this.sap.getPurchaseGoodsReceiptDraft(
        docEntry,
        session,
      );
      if (!updated || !matchesDocument(snapshot, plan, updated, reference))
        throw new ConflictException(
          'Lô, số lượng hoặc thông tin phiếu sau cập nhật trên SAP chưa khớp. Hãy kiểm tra lại phiếu nháp.',
        );
      checkOpen(updated);
    } catch (error) {
      await selections.updateMany({
        where: { ...locked, sap_state: 'patching' },
        data: { sap_state: null },
      });
      fail(error);
    }

    // Commit the barrier before the irreversible call. Uncertain outcomes can only be reconciled.
    const claimed = await selections.updateMany({
      where: { ...locked, sap_state: 'patching' },
      data: { sap_state: 'posting' },
    });
    if (!claimed.count)
      throw new ConflictException('Phiếu đã chuyển trạng thái. Hãy tải lại.');
    try {
      await this.sap.convertPurchaseDraft(docEntry, session);
    } catch (error) {
      if ([400, 401, 403, 422].includes(status(error) ?? 0)) {
        await selections.updateMany({
          where: { ...locked, sap_state: 'posting' },
          data: { sap_state: null },
        });
        fail(error);
      }
    }
    return this.reconcile(docEntry, session);
  }

  async reconcile(docEntry: number, session: Session) {
    const row = await this.selection(docEntry);
    if (row.sap_state === 'posted')
      return {
        state: 'posted',
        docEntry: row.sap_doc_entry,
        docNum: row.sap_doc_num,
      };
    if (!row.sap_state || !row.sap_reference)
      throw new ConflictException('Phiếu chưa được gửi. Hãy tải lại phân bổ.');
    const reference = row.sap_reference;
    const pending = { state: row.sap_state, reference };
    if (row.sap_state === 'patching') {
      // A crashed worker cannot submit after this compare-and-set releases its claim.
      if (Date.now() - row.updated_at.getTime() > 5 * 60_000) {
        const reset =
          await this.prisma.purchaseGoodsReceiptDraftSelections.updateMany({
            where: {
              doc_entry: docEntry,
              sap_state: 'patching',
              updated_at: row.updated_at,
            },
            data: { sap_state: null, revision: { increment: 1 } },
          });
        if (reset.count) return { state: 'reset' };
      }
      return pending;
    }
    const matches = await this.sap
      .findPurchaseReceiptEntries(reference, session)
      .catch(fail);
    const snapshot = row.sap_snapshot as unknown as StoredPlan;
    if (
      matches.length !== 1 ||
      !Number.isSafeInteger(matches[0].DocEntry) ||
      matches[0].DocEntry <= 0
    )
      return pending;
    const result = await this.sap
      .getPurchaseReceipt(matches[0].DocEntry, session)
      .catch(fail);
    if (
      result.docEntry !== matches[0].DocEntry ||
      !Number.isSafeInteger(result.docNum) ||
      result.docNum <= 0 ||
      !matchesDocument(snapshot, snapshot.plan, result, reference)
    )
      return pending;
    await this.prisma.purchaseGoodsReceiptDraftSelections.updateMany({
      where: {
        doc_entry: docEntry,
        sap_state: 'posting',
        sap_reference: reference,
      },
      data: {
        sap_state: 'posted',
        sap_doc_entry: result.docEntry,
        sap_doc_num: result.docNum,
        posted_at: new Date(),
      },
    });
    return {
      state: 'posted',
      docEntry: result.docEntry,
      docNum: result.docNum,
    };
  }
}
