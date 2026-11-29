"use client";

import { ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import FieldDisplay from "@/components/field-display/field-display";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReceiptImageGallery } from "@/features/warehouse-receipt-items/receipt-image-picker";
import { API_ROUTES } from "@/lib/api-routes";
import service, {
  type VerificationDefect,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import useUserStore from "@/store/user.store";
import VerificationDefectDialog, {
  type DefectAction,
} from "./verification-defect-dialog";
import VerificationParticipantAvatar from "./verification-participant-avatar";
import {
  formatVerificationDate,
  verificationError,
  verificationImageGallery,
} from "./verification-record-format";

const fieldPanelClass =
  "flex flex-col gap-3 rounded border bg-white p-3 text-sm shadow-md md:gap-4 md:p-4 [--field-label-width:112px] sm:[--field-label-width:140px] md:[--field-label-width:170px] [&_p]:whitespace-pre-wrap";

const quantityFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 3,
});

export default function VerificationRecordDetail({ id }: { id: number }) {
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
  const currentUserId = useUserStore((state) => Number(state.user?.id));
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const receipt = record?.warehouseReceiptItem;
  const order = record?.productionOrder;
  const defects = record?.details ?? [];
  const subjectFields = [
    ["Mã hàng", receipt?.item_code ?? order?.item_code],
    ["Tên hàng", receipt?.item.item_name ?? order?.item.item_name],
    ["Số lô", receipt?.lot_number ?? order?.lot_no],
  ] as const;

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
        { revalidate: false },
      );
      toast.success("Đã phê duyệt biên bản.");
    } catch (error) {
      setApprovalError(verificationError(error, "Không thể phê duyệt biên bản."));
    } finally {
      setApproving(false);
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
            <Button
              type="button"
              className="h-9 bg-gray-950 px-2 text-white hover:bg-gray-800 sm:px-3"
              aria-label="Thêm chi tiết lỗi"
              onClick={() => setAction({ type: "add" })}
            >
              <Plus className="size-4" />
              <span className="hidden sm:inline">Thêm chi tiết lỗi</span>
            </Button>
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
            </div>

            <section
              aria-label="Thông tin biên bản"
              className={fieldPanelClass}
            >
              <FieldDisplay lable="Mã biên bản" value={record.record_code} />
              <FieldDisplay lable="Địa điểm lập" value={record.location} />
              <FieldDisplay
                lable="Người lập"
                value={record.createdBy.name || record.createdBy.username}
              />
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
                            ) : user.id === currentUserId ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={approving}
                                onClick={() => void approveParticipant()}
                              >
                                {approving ? "Đang duyệt…" : "Phê duyệt"}
                              </Button>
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
              {approvalError && (
                <p role="alert" className="text-sm text-red-700">
                  {approvalError}
                </p>
              )}
              <FieldDisplay
                lable="Thời điểm tạo"
                value={formatVerificationDate(record.created_at)}
              />
              {receipt || order ? (
                <div className="flex flex-col gap-3 border-t pt-3 md:gap-4 md:pt-4">
                  {order && (
                    <FieldDisplay
                      lable="Mã lệnh sản xuất"
                      value={order.production_order_code || `#${order.id}`}
                    />
                  )}
                  {subjectFields.map(([label, value]) => (
                    <FieldDisplay
                      key={label}
                      lable={label}
                      value={value || "—"}
                    />
                  ))}
                  {order && (
                    <FieldDisplay
                      lable="Thời điểm tạo lệnh"
                      value={formatVerificationDate(order.creation_date)}
                    />
                  )}
                </div>
              ) : (
                <FieldDisplay lable="Đối tượng xác minh" value="—" />
              )}
            </section>

            <div className={fieldPanelClass}>
              <h2 className="border-b pb-2 font-semibold">
                Chi tiết lỗi
              </h2>
              {defects.length === 0 ? (
                <p className="text-gray-600">Chưa có chi tiết lỗi.</p>
              ) : (
                defects.map((defect) => (
                  <article
                    key={defect.id}
                    className="flex flex-col gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 flex-1 break-words font-semibold">
                        {defect.defect_description}
                      </h3>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Sửa lỗi ${defect.defect_description}`}
                          title="Sửa chi tiết lỗi"
                          onClick={() => setAction({ type: "edit", defect })}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-red-600"
                          aria-label={`Xóa lỗi ${defect.defect_description}`}
                          title="Xóa chi tiết lỗi"
                          onClick={() => setAction({ type: "delete", defect })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                    <FieldDisplay
                      lable="Số lượng xác minh"
                      value={quantityFormatter.format(
                        Number(defect.verified_quantity),
                      )}
                    />
                    <FieldDisplay
                      lable="Số lượng lỗi"
                      value={quantityFormatter.format(
                        Number(defect.defect_quantity),
                      )}
                    />
                    <FieldDisplay
                      lable="Loại sai lỗi"
                      value={verificationDefectLabels[defect.defect_type]}
                    />
                    <FieldDisplay
                      lable="Đề nghị xử lý"
                      value={defect.proposed_action || "—"}
                    />
                    <FieldDisplay lable="Ghi chú" value={defect.note || "—"} />
                    {!!defect.images?.length && (
                      <div className="space-y-2">
                        <h4 className="font-medium">Ảnh minh chứng</h4>
                        <ReceiptImageGallery
                          images={verificationImageGallery(id, defect)}
                        />
                      </div>
                    )}
                    <FieldDisplay
                      lable="Người nhập"
                      value={defect.createdBy.name || defect.createdBy.username}
                    />
                    <FieldDisplay
                      lable="Thời điểm nhập"
                      value={formatVerificationDate(defect.created_at)}
                    />
                  </article>
                ))
              )}
            </div>
          </>
        )}
      </div>

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        {action && (
          <VerificationDefectDialog
            recordId={id}
            action={action}
            onClose={() => setAction(null)}
            onSaved={updateDefects}
          />
        )}
      </Dialog>
    </section>
  );
}
