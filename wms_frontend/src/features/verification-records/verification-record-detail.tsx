"use client";

import {
  Check,
  ChevronRight,
  Download,
  Ellipsis,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import AuthenticatedImage from "@/components/authenticated-image/authenticated-image";
import FieldDisplay from "@/components/field-display/field-display";
import EditHistoryButton from "@/features/edit-history/edit-history-button";
import { VERIFICATION_HISTORY_FIELDS } from "@/features/edit-history/warehouse-history-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { API_ROUTES } from "@/lib/api-routes";
import { refreshItemCatalog } from "@/lib/item-catalog-refresh";
import service, {
  type VerificationDefect,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import useUserStore from "@/store/user.store";
import VerificationDefectDialog, {
  type DefectAction,
} from "./verification-defect-dialog";
import VerificationParticipantAvatar from "./verification-participant-avatar";
import VerificationReceiptEmailButton from "./verification-receipt-email-button";
import VerificationRecordDeleteDialog from "./verification-record-delete-dialog";
import VerificationRecordEditDialog from "./verification-record-edit-dialog";
import {
  formatVerificationDate,
  formatVerificationDefectRate,
  verificationError,
  verificationImageGallery,
} from "./verification-record-format";

const fieldPanelClass =
  "flex flex-col gap-3 rounded border bg-white p-3 text-sm shadow-md md:gap-4 md:p-4 [--field-label-width:112px] sm:[--field-label-width:140px] md:[--field-label-width:170px] [&_p]:whitespace-pre-wrap";

const quantityFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 3,
});

function VerificationSignatureCard({
  title,
  action = "Xác nhận",
  signedAt,
  signedBy,
  signing,
  onSign,
}: {
  title?: string;
  action?: "Xác nhận" | "Phê duyệt";
  signedAt?: string | null;
  signedBy?: string;
  signing: boolean;
  onSign?: () => void;
}) {
  const actionText = action.toLowerCase();

  return (
    <div className="flex min-w-0 flex-col items-center rounded-md border p-4 text-center">
      {title && <h4 className="font-semibold wrap-anywhere">{title}</h4>}
      <div className="my-3 flex min-h-9 items-center">
        {signedAt ? (
          <span className="inline-flex items-center gap-2 font-medium text-emerald-700">
            <span className="flex size-4 items-center justify-center rounded-sm bg-emerald-700 text-white">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
            Đã {actionText}
          </span>
        ) : onSign ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signing}
            onClick={onSign}
          >
            {signing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <span
                className="size-4 rounded-sm border border-current"
                aria-hidden="true"
              />
            )}
            {signing ? `Đang ${actionText}…` : action}
          </Button>
        ) : (
          <span className="text-muted-foreground">Chưa {actionText}</span>
        )}
      </div>
      <dl className="mt-auto space-y-2">
        {signedBy && (
          <div>
            <dt className="text-muted-foreground">Người {actionText}</dt>
            <dd className="font-medium wrap-anywhere">{signedBy}</dd>
          </div>
        )}
        <div>
          <dt className="text-muted-foreground">Thời điểm {actionText}</dt>
          <dd className="mt-1 font-medium">
            {signedAt ? (
              <time dateTime={signedAt}>{formatVerificationDate(signedAt)}</time>
            ) : (
              "—"
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function VerificationRecordDetail({ id }: { id: number }) {
  const router = useRouter();
  const {
    data: record,
    error,
    mutate,
  } = useSWR(
    API_ROUTES.warehouseVerificationRecords.detail(id),
    () => service.read(id),
    { shouldRetryOnError: false },
  );
  const [action, setAction] = useState<DefectAction | null>(null);
  const [editing, setEditing] = useState(false);
  const currentUserId = useUserStore((state) => Number(state.user?.id));
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const [warehouseApproving, setWarehouseApproving] = useState(false);
  const [warehouseApprovalError, setWarehouseApprovalError] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const receipt = record?.warehouseReceiptItem;
  const order = record?.productionOrder;
  const subject = receipt ?? order;
  const itemName = subject?.item.item_name;
  const itemCode = subject?.item_code;
  const canEdit = Boolean(
    record?.can_manage && !error && !record.warehouse_approved_at,
  );
  const canDelete = Boolean(
    record?.can_manage &&
      !error &&
      (record.warehouse_approved_at ||
        !record.participants.some(({ approved_at }) => approved_at)),
  );
  const canShareReceipt = Boolean(receipt && record?.can_manage && !error);
  const unit = receipt?.item.unit ?? order?.item.unit;
  const defects = record?.details ?? [];

  function updateDefects(saved: VerificationDefect | null, removedId?: number) {
    setAction(null);
    void mutate(
      (current) => {
        if (!current) return current;
        const details = (current.details ?? []).filter(
          (defect) => defect.id !== (saved?.id ?? removedId),
        );
        if (saved) details.push(saved);
        return {
          ...current,
          details: details.sort((first, second) => first.id - second.id),
        };
      },
      { revalidate: false },
    );
    void refreshItemCatalog(API_ROUTES.warehouseVerificationRecords.base).catch(
      () => {},
    );
  }

  async function approveParticipant() {
    if (approving) return;
    setApproving(true);
    setApprovalError("");
    try {
      const { approved_at } = await service.approveParticipant(id);
      await mutate(
        (current) =>
          current && {
            ...current,
            participants: current.participants.map((participant) =>
              participant.user.id === currentUserId
                ? { ...participant, approved_at }
                : participant,
            ),
          },
      );
      toast.success("Đã xác nhận tham gia.");
    } catch (error) {
      setApprovalError(verificationError(error, "Không thể xác nhận tham gia."));
    } finally {
      setApproving(false);
    }
  }

  async function approveWarehouse() {
    if (
      warehouseApproving ||
      !record?.can_approve_warehouse ||
      record.warehouse_approved_at
    ) {
      return;
    }
    setWarehouseApproving(true);
    setWarehouseApprovalError("");
    try {
      const approval = await service.approveWarehouse(id);
      await mutate(
        (current) =>
          current && { ...current, ...approval, can_approve_warehouse: false },
        { revalidate: false },
      );
      toast.success("Đã phê duyệt biên bản.");
    } catch (error) {
      setWarehouseApprovalError(
        verificationError(error, "Không thể phê duyệt biên bản."),
      );
    } finally {
      setWarehouseApproving(false);
    }
  }

  async function exportPdf() {
    if (!record || !receipt || exportingPdf) return;
    setExportingPdf(true);
    try {
      const pdf = await service.exportPdf(id);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bien-ban-xac-minh-${record.record_code}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error("Không thể xuất biên bản PDF. Vui lòng thử lại.");
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <section aria-label="Chi tiết biên bản xác minh">
      <header className="flex w-full items-center justify-between gap-2 border-b border-gray-200 pb-2">
        <div className="flex min-w-0 items-center gap-2 text-sm sm:text-base">
          <Link
            href="/verification-records"
            scroll={false}
            className="shrink-0 hover:underline"
          >
            Biên bản xác minh
          </Link>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate" title={record?.record_code}>
            {record?.record_code ?? "Chi tiết"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {record && !error && (
            <EditHistoryButton
              key={record.id}
              historyUrl={API_ROUTES.warehouseVerificationRecords.history(
                record.id,
              )}
              title={`Biên bản xác minh ${record.record_code}`}
              fields={VERIFICATION_HISTORY_FIELDS}
              entityLabels={{
                warehouse_verification_records: "Biên bản xác minh",
                warehouse_verification_record_details: "Chi tiết lỗi",
              }}
            />
          )}
          {record && (canEdit || canDelete) && (
            <div className="flex items-center gap-1">
              {canEdit && (
                <Dialog open={editing} onOpenChange={setEditing}>
                  <DialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Chỉnh sửa biên bản xác minh"
                      title="Chỉnh sửa biên bản xác minh"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  </DialogTrigger>
                  {editing && (
                    <VerificationRecordEditDialog
                      record={record}
                      onClose={() => setEditing(false)}
                      onSaved={(saved) => {
                        setEditing(false);
                        void mutate(saved, { revalidate: false });
                        void refreshItemCatalog(
                          API_ROUTES.warehouseVerificationRecords.base,
                        ).catch(() => {});
                      }}
                    />
                  )}
                </Dialog>
              )}
              {canDelete && (
                <VerificationRecordDeleteDialog
                  id={record.id}
                  recordCode={record.record_code}
                  onDeleted={() => {
                    void mutate(undefined, { revalidate: false });
                    void refreshItemCatalog(
                      API_ROUTES.warehouseVerificationRecords.base,
                    ).catch(() => {});
                    router.replace("/verification-records", { scroll: false });
                  }}
                />
              )}
            </div>
          )}
          <Button asChild variant="ghost" size="icon" className="size-9">
            <Link
              href="/verification-records"
              scroll={false}
              aria-label="Đóng chi tiết"
              title="Đóng chi tiết"
            >
              <X className="size-5" />
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto mt-2 flex w-full max-w-4xl flex-col gap-2 md:mt-4 md:gap-4">
        {error ? (
          <div className="flex flex-wrap items-center gap-3 rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p role="alert">
              {verificationError(error, "Không thể tải biên bản.")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void mutate()}
            >
              Thử lại
            </Button>
          </div>
        ) : !record ? (
          <div
            role="status"
            aria-label="Đang tải biên bản"
            className="space-y-4 rounded border bg-white p-4 shadow-md"
          >
            <Skeleton className="mx-auto h-9 w-2/3" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
          </div>
        ) : (
          <>
            <div className="rounded border bg-white p-3 text-center shadow-md md:p-4">
              <h1 className="break-words text-2xl font-bold leading-tight text-blue-500 md:text-3xl">
                Biên bản xác minh - {record.record_code}
              </h1>
              {(canShareReceipt || canEdit) && (
                <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2 pt-3">
                  {canShareReceipt && (
                    <>
                      <button
                        type="button"
                        className="group inline-flex cursor-pointer flex-col items-center rounded-md p-0.5 disabled:cursor-wait disabled:opacity-60 md:p-1"
                        aria-busy={exportingPdf}
                        disabled={exportingPdf}
                        onClick={() => void exportPdf()}
                      >
                        <span className="flex size-9 items-center justify-center rounded-full bg-blue-500 text-white group-hover:bg-blue-600 md:size-10">
                          {exportingPdf ? (
                            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="size-5" aria-hidden="true" />
                          )}
                        </span>
                        <span className="mt-1 w-[90px] text-center text-xs font-semibold leading-tight text-gray-700 md:text-sm">
                          Xuất PDF
                        </span>
                      </button>
                      <VerificationReceiptEmailButton
                        id={id}
                        recordCode={record.record_code}
                        approved={Boolean(record.warehouse_approved_at)}
                        sent={Boolean(record.email_sent_at)}
                        onSent={(email_sent_at) => {
                          void mutate(
                            (current) => current && { ...current, email_sent_at },
                            { revalidate: false },
                          );
                          void refreshItemCatalog(
                            API_ROUTES.warehouseVerificationRecords.base,
                          ).catch(() => {});
                        }}
                      />
                    </>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      className="group inline-flex cursor-pointer flex-col items-center rounded-md p-0.5 md:p-1"
                      onClick={() => setAction({ type: "add" })}
                    >
                      <span className="flex size-9 items-center justify-center rounded-full bg-blue-500 text-white group-hover:bg-blue-600 md:size-10">
                        <Plus className="size-5" aria-hidden="true" />
                      </span>
                      <span className="mt-1 w-[90px] text-center text-xs font-semibold leading-tight text-gray-700 md:text-sm">
                        Thêm chi tiết lỗi
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <section
              aria-label="Thông tin biên bản"
              className={fieldPanelClass}
            >
              <FieldDisplay lable="Mã biên bản" value={record.record_code} />
              {subject && (
                <>
                  <FieldDisplay
                    lable="Hàng hoá"
                    value={itemName && itemCode ? `${itemName} (${itemCode})` : itemName || itemCode || "—"}
                  />
                  <FieldDisplay
                    lable="Số lô"
                    value={(receipt?.lot_number ?? order?.lot_no) || "—"}
                  />
                </>
              )}
              <FieldDisplay lable="Địa điểm xác minh" value={record.location} />
              <FieldDisplay
                lable="Người lập phiếu"
                value={record.createdBy.name || record.createdBy.username}
              />
              <FieldDisplay
                lable="Thời điểm xác minh"
                value={formatVerificationDate(record.created_at)}
              />
              {order && (
                <div className="flex flex-col gap-3 border-t pt-3 md:gap-4 md:pt-4">
                  <FieldDisplay
                    lable="Mã lệnh sản xuất"
                    value={order.production_order_code || `#${order.id}`}
                  />
                  <FieldDisplay
                    lable="Thời điểm tạo lệnh"
                    value={formatVerificationDate(order.creation_date)}
                  />
                </div>
              )}
              {!subject && (
                <FieldDisplay lable="Đối tượng xác minh" value="—" />
              )}
            </section>

            <section
              aria-labelledby="verification-defects-heading"
              className={fieldPanelClass}
            >
              <h2 id="verification-defects-heading" className="font-semibold">
                Chi tiết lỗi
              </h2>
              <div className="rounded-md border">
                <Table
                  aria-labelledby="verification-defects-heading"
                  className={
                    canEdit ? "min-w-[764px] table-fixed" : "min-w-[724px] table-fixed"
                  }
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Lỗi phát hiện</TableHead>
                      <TableHead
                        scope="col"
                        className="w-20 text-right whitespace-normal"
                      >
                        SL kiểm tra
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="w-20 text-right whitespace-normal"
                      >
                        SL lỗi
                      </TableHead>
                      <TableHead scope="col" className="w-16 whitespace-normal">
                        Đơn vị tính
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="w-16 text-right whitespace-normal"
                      >
                        Tỉ lệ lỗi
                      </TableHead>
                      <TableHead scope="col" className="w-24">Loại sai lỗi</TableHead>
                      <TableHead scope="col" className="w-28">Đề nghị xử lý</TableHead>
                      <TableHead scope="col" className="w-24">Ghi chú</TableHead>
                      <TableHead scope="col" className="w-24 whitespace-normal">
                        Ảnh minh chứng
                      </TableHead>
                      {canEdit && (
                        <TableHead scope="col" className="w-10">
                          <span className="sr-only">Thao tác</span>
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {defects.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={canEdit ? 10 : 9}
                          className="text-muted-foreground"
                        >
                          Chưa có chi tiết lỗi.
                        </TableCell>
                      </TableRow>
                    )}
                    {defects.map((defect) => {
                      const verified = Number(defect.verified_quantity);
                      const images = verificationImageGallery(id, defect);
                      return (
                        <TableRow key={defect.id}>
                          <TableCell className="align-top whitespace-pre-wrap wrap-anywhere">
                            {defect.defect_description}
                          </TableCell>
                          <TableCell className="text-right align-top whitespace-normal wrap-anywhere tabular-nums">
                            {quantityFormatter.format(verified)}
                          </TableCell>
                          <TableCell className="text-right align-top whitespace-normal wrap-anywhere tabular-nums">
                            {defect.defect_quantity == null
                              ? "—"
                              : quantityFormatter.format(Number(defect.defect_quantity))}
                          </TableCell>
                          <TableCell className="align-top whitespace-normal wrap-anywhere">
                            {defect.unit ?? (unit?.trim() || "—")}
                          </TableCell>
                          <TableCell className="text-right align-top tabular-nums">
                            {formatVerificationDefectRate(defect.defect_rate)}
                          </TableCell>
                          <TableCell className="align-top whitespace-normal">
                            {verificationDefectLabels[defect.defect_type]}
                          </TableCell>
                          <TableCell className="align-top whitespace-pre-wrap wrap-anywhere">
                            {defect.proposed_action || "—"}
                          </TableCell>
                          <TableCell className="align-top whitespace-pre-wrap wrap-anywhere">
                            {defect.note || "—"}
                          </TableCell>
                          <TableCell className="align-top">
                            {images.length ? (
                              <div className="flex flex-wrap gap-1">
                                {images.map((image) => (
                                  <AuthenticatedImage
                                    key={image.id}
                                    src={`${image.file_path}?thumbnail=true`}
                                    alt={image.original_name}
                                    width={36}
                                    height={36}
                                    className="size-9"
                                  />
                                ))}
                              </div>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          {canEdit && (
                            <TableCell className="px-1 text-right align-top">
                              <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Thao tác lỗi ${defect.defect_description}`}
                                    title="Thao tác chi tiết lỗi"
                                  >
                                    <Ellipsis aria-hidden="true" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onSelect={() => setAction({ type: "edit", defect })}
                                  >
                                    <Pencil aria-hidden="true" />
                                    Sửa
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onSelect={() => setAction({ type: "delete", defect })}
                                  >
                                    <Trash2 aria-hidden="true" />
                                    Xóa
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>
            <section
              aria-label="Phê duyệt biên bản xác minh"
              className={fieldPanelClass}
            >
              <div className="rounded-md border">
                <Table aria-label="Người tham gia xác minh">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col" className="whitespace-normal">
                        Người tham gia xác minh
                      </TableHead>
                      <TableHead scope="col" className="whitespace-normal">
                        Phê duyệt
                      </TableHead>
                      <TableHead scope="col" className="whitespace-normal">
                        Thời điểm duyệt
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {record.participants?.length ? (
                      record.participants.map(({ user, approved_at }) => (
                        <TableRow key={user.id}>
                          <TableCell className="whitespace-normal">
                            <span className="flex items-center gap-1.5">
                              <VerificationParticipantAvatar participant={user} />
                              <span className="min-w-0 wrap-anywhere">
                                {user.name || user.username}
                              </span>
                            </span>
                          </TableCell>
                          <TableCell>
                            {approved_at ? (
                              <span className="font-medium text-green-700">
                                Đã duyệt
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Chưa duyệt
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            {approved_at ? (
                              <time dateTime={approved_at}>
                                {formatVerificationDate(approved_at)}
                              </time>
                            ) : "—"}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={3} className="text-muted-foreground">
                          Chưa có người tham gia.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </section>
            <section
              aria-labelledby="verification-signatures-heading"
              className={fieldPanelClass}
            >
              <h2 id="verification-signatures-heading" className="font-semibold">
                Ký biên bản xác minh
              </h2>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 text-center md:gap-6">
                <section
                  aria-labelledby="verification-participant-signatures-heading"
                  className="min-w-0 space-y-2"
                >
                  <h3
                    id="verification-participant-signatures-heading"
                    className="font-semibold"
                  >
                    Người tham gia xác nhận
                  </h3>
                  {record.participants?.length ? (
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
                      {record.participants.map(({ user, approved_at }) => (
                        <VerificationSignatureCard
                          key={user.id}
                          title={user.name || user.username}
                          signedAt={approved_at}
                          signing={approving && user.id === currentUserId}
                          onSign={
                            user.id === currentUserId
                              ? () => void approveParticipant()
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      Chưa có người tham gia.
                    </p>
                  )}
                  {approvalError && (
                    <p role="alert" className="text-sm text-red-700">
                      {approvalError}
                    </p>
                  )}
                </section>
                <section
                  aria-labelledby="verification-warehouse-approval-heading"
                  className="min-w-0 space-y-2"
                >
                  <h3
                    id="verification-warehouse-approval-heading"
                    className="font-semibold"
                  >
                    Phê duyệt của thủ kho hoặc TP KHKV
                  </h3>
                  <VerificationSignatureCard
                    action="Phê duyệt"
                    signedAt={record.warehouse_approved_at}
                    signedBy={
                      record.warehouseApprovedBy?.name ||
                      record.warehouseApprovedBy?.username
                    }
                    signing={warehouseApproving}
                    onSign={
                      record.can_approve_warehouse
                        ? () => void approveWarehouse()
                        : undefined
                    }
                  />
                  {record.can_manage &&
                    !record.warehouse_approved_at &&
                    !record.can_approve_warehouse && (
                      <p className="text-sm text-muted-foreground">
                        {!record.participants.length
                          ? "Thêm người tham gia và hoàn tất chữ ký trước khi phê duyệt."
                          : record.participants.some(({ approved_at }) => !approved_at)
                            ? "Chỉ phê duyệt sau khi tất cả người tham gia đã ký."
                            : "Chờ thủ kho hoặc TP KHKV phê duyệt."}
                      </p>
                    )}
                  {warehouseApprovalError && (
                    <p role="alert" className="text-sm text-red-700">
                      {warehouseApprovalError}
                    </p>
                  )}
                </section>
              </div>
            </section>
          </>
        )}
      </div>

      <Dialog
        open={canEdit && action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        {canEdit && action && (
          <VerificationDefectDialog
            recordId={id}
            action={action}
            quantityDefaults={{
              unit,
              suggestedQuantity: receipt
                ? receipt.quantity
                : order?.planned_quatity,
            }}
            onClose={() => setAction(null)}
            onSaved={updateDefects}
          />
        )}
      </Dialog>
    </section>
  );
}
