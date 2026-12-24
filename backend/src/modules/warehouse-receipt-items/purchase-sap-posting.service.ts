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
import type { PurchaseLineDto } from './dto/purchase-sap-edits.dto';
import {
  applyPurchaseEdits,
  checkOpen,
  matchesDocument,
  prepareLines,
  type PlanLines,
  type PurchaseSnapshot,
} from './purchase-sap-plan';

type Session = SapUserSession & { username: string };
type QuantityChange = {
  receiptId: number;
  lineNumber?: number; // Older pending SAP snapshots predate line-level allocation.
  before: number;
  after: number;
};
type StoredPlan = PurchaseSnapshot & {
  plan: PlanLines;
  changes?: QuantityChange[];
};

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
    edits?: PurchaseLineDto[],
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
    const original = await this.receipts.withSelection(draft);
    const snapshot = edits ? applyPurchaseEdits(original, edits) : original;
    if (snapshot.receiptSelection.revision !== row.revision)
      throw new ConflictException('Phân bổ đã thay đổi. Hãy tải lại phiếu.');
    const changes: QuantityChange[] = [];
    for (const item of snapshot.receiptSelection.items) {
      const before = original.receiptSelection.items.find(
        (entry) =>
          entry.receiptId === item.receiptId &&
          entry.lineNumber === item.lineNumber,
      )?.allocatedQuantity;
      if (before && item.allocatedQuantity && before !== item.allocatedQuantity)
        changes.push({
          receiptId: item.receiptId,
          lineNumber: item.lineNumber,
          before,
          after: item.allocatedQuantity,
        });
    }
    await this.checkAvailability(this.prisma, snapshot, changes);
    const plan = await prepareLines(
      snapshot,
      this.sap,
      session,
      edits ? original : undefined,
    );
    return {
      draft,
      original,
      changes,
      snapshot,
      plan,
      token: fingerprint([session.username, original, snapshot, plan]),
    };
  }

  private async checkAvailability(
    db: Prisma.TransactionClient,
    snapshot: PurchaseSnapshot,
    changes: QuantityChange[],
  ) {
    const increases = changes.filter((change) => change.after > change.before);
    if (!increases.length) return;
    const used = await this.receipts.getUsedAmounts(
      db,
      increases.map((change) => change.receiptId),
      snapshot.docEntry,
    );
    const reserved = new Map<number, Prisma.Decimal>();
    // Decreases are released only after SAP confirms the posting.
    for (const change of changes) {
      if (change.before > change.after) {
        const held = new Prisma.Decimal(change.before).minus(change.after);
        reserved.set(
          change.receiptId,
          held.plus(reserved.get(change.receiptId) ?? 0),
        );
      }
    }
    for (const item of snapshot.receiptSelection.items) {
      const total = new Prisma.Decimal(item.allocatedQuantity ?? 0).plus(
        reserved.get(item.receiptId) ?? 0,
      );
      reserved.set(item.receiptId, total);
      const available = new Prisma.Decimal(item.quantity ?? 0).minus(
        used.get(item.receiptId) ?? 0,
      );
      if (available.lt(total))
        throw new ConflictException(
          `Lô ${item.lotNumber} chỉ còn ${available.toString()} ${item.unit} để nhập.`,
        );
    }
  }

  private async setQuantities(
    db: Prisma.TransactionClient,
    docEntry: number,
    changes: QuantityChange[],
    stage: 'reserve' | 'restore' | 'posted',
  ) {
    for (const change of changes) {
      // Keep the larger reservation until SAP confirms or rejects the posting.
      const reducing = change.after < change.before;
      if (stage === 'posted' ? !reducing : reducing) continue;
      const data = {
        quantity: stage === 'restore' ? change.before : change.after,
      };
      if (change.lineNumber === undefined) {
        const result = await db.purchaseGoodsReceiptDraftAllocations.updateMany(
          {
            where: { doc_entry: docEntry, receipt_id: change.receiptId },
            data,
          },
        );
        if (result.count !== 1)
          throw new ConflictException('Không xác định được dòng phân bổ cũ.');
        continue;
      }
      await db.purchaseGoodsReceiptDraftAllocations.update({
        where: {
          doc_entry_receipt_id_line_number: {
            doc_entry: docEntry,
            receipt_id: change.receiptId,
            line_number: change.lineNumber,
          },
        },
        data,
      });
    }
  }

  private async release(
    where: Prisma.PurchaseGoodsReceiptDraftSelectionsWhereInput & {
      doc_entry: number;
    },
    changes: QuantityChange[],
    reset = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.purchaseGoodsReceiptDraftSelections.updateMany({
        where,
        data: { sap_state: null, ...(reset && { revision: { increment: 1 } }) },
      });
      if (result.count)
        await this.setQuantities(tx, where.doc_entry, changes, 'restore');
      return result;
    });
  }

  async preview(
    docEntry: number,
    session: Session,
    edits?: PurchaseLineDto[],
    etag?: string,
  ) {
    const row = await this.selection(docEntry);
    if (row.sap_state)
      throw new ConflictException(
        'Phiếu đã được gửi. Hãy tải lại để xem trạng thái.',
      );
    try {
      const { snapshot, plan, token } = await this.prepare(row, session, edits);
      if (etag && snapshot.etag !== etag)
        throw new ConflictException(
          'Phiếu nháp trên SAP vừa thay đổi. Hãy mở lại phiếu và kiểm tra trước khi nhập.',
        );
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
    edits?: PurchaseLineDto[],
    postingDate?: string,
  ) {
    const row = await this.selection(docEntry);
    if (row.sap_state) return this.reconcile(docEntry, session);
    const {
      draft,
      original,
      changes,
      snapshot: prepared,
      plan,
      token: current,
    } = await this.prepare(row, session, edits).catch(fail);
    if (token !== current)
      throw new ConflictException(
        'Dữ liệu đã thay đổi. Hãy xem lại lô trước khi xác nhận.',
      );
    const changeDate =
      postingDate && postingDate !== prepared.postingDate?.slice(0, 10);
    const snapshot = changeDate ? { ...prepared, postingDate } : prepared;
    const reference =
      row.sap_reference ?? 'P' + randomBytes(5).toString('hex').toUpperCase();
    const where = { doc_entry: docEntry, revision: row.revision };
    const stored = JSON.parse(
      JSON.stringify({ ...snapshot, plan, changes }),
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
          fingerprint(original)
        )
          throw new ConflictException(
            'Dữ liệu lô vừa thay đổi. Hãy tải lại phiếu.',
          );
        await this.checkAvailability(tx, snapshot, changes);
        await this.setQuantities(tx, docEntry, changes, 'reserve');
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    const selections = this.prisma.purchaseGoodsReceiptDraftSelections;
    const locked = { ...where, sap_reference: reference };
    let verified: Prisma.InputJsonValue = stored;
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
          ...(changeDate && { DocDate: postingDate }),
          DocumentLines: plan.map((line) => line.patch),
        },
        session,
        draft.etag!,
        plan.some(
          (line, index) =>
            !!line.patch.BatchNumbers && draft.lines[index].batches.length > 0,
        ),
      );
      const updated = await this.sap.getPurchaseGoodsReceiptDraft(
        docEntry,
        session,
      );
      const changedQuantity = draft.lines.some(
        (line, index) => line.quantity !== snapshot.lines[index].quantity,
      );
      if (
        !updated ||
        !matchesDocument(snapshot, plan, updated, reference, {
          posted: false,
          recalculateTotals: changedQuantity,
        })
      )
        throw new ConflictException(
          'Lô, số lượng hoặc thông tin phiếu sau cập nhật trên SAP chưa khớp. Hãy kiểm tra lại phiếu nháp.',
        );
      checkOpen(updated);
      verified = JSON.parse(
        JSON.stringify({
          ...updated,
          receiptSelection: snapshot.receiptSelection,
          plan,
          changes,
        }),
      ) as Prisma.InputJsonValue;
    } catch (error) {
      await this.release({ ...locked, sap_state: 'patching' }, changes);
      fail(error);
    }

    // Commit the barrier before the irreversible call. Uncertain outcomes can only be reconciled.
    const claimed = await selections.updateMany({
      where: { ...locked, sap_state: 'patching' },
      data: { sap_state: 'posting', sap_snapshot: verified },
    });
    if (!claimed.count)
      throw new ConflictException('Phiếu đã chuyển trạng thái. Hãy tải lại.');
    try {
      await this.sap.convertPurchaseDraft(docEntry, session);
    } catch (error) {
      if ([400, 401, 403, 422].includes(status(error) ?? 0)) {
        await this.release({ ...locked, sap_state: 'posting' }, changes);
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
    const snapshot = row.sap_snapshot as unknown as StoredPlan;
    const pending = { state: row.sap_state, reference };
    if (row.sap_state === 'patching') {
      // A crashed worker cannot submit after this compare-and-set releases its claim.
      if (Date.now() - row.updated_at.getTime() > 5 * 60_000) {
        const reset = await this.release(
          {
            doc_entry: docEntry,
            sap_state: 'patching',
            updated_at: row.updated_at,
          },
          snapshot.changes ?? [],
          true,
        );
        if (reset.count) return { state: 'reset' };
      }
      return pending;
    }
    const matches = await this.sap
      .findPurchaseReceiptEntries(reference, session)
      .catch(fail);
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
      !matchesDocument(snapshot, snapshot.plan, result, reference, {
        posted: true,
      })
    )
      return pending;
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseGoodsReceiptDraftSelections.updateMany({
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
      if (saved.count)
        await this.setQuantities(
          tx,
          docEntry,
          snapshot.changes ?? [],
          'posted',
        );
    });
    return {
      state: 'posted',
      docEntry: result.docEntry,
      docNum: result.docNum,
    };
  }
}
