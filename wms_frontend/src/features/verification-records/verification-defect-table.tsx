"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type VerificationDefectDraft,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import VerificationDefectDialog from "./verification-defect-dialog";
import {
  previewVerificationDefectRate,
  type VerificationQuantityDefaults,
} from "./verification-defect-fields";

export type VerificationDefectRow = VerificationDefectDraft & { id: number };

type Editor = { row: VerificationDefectRow | null };

export default function VerificationDefectTable({
  rows,
  setRows,
  quantityDefaults,
  disabled,
}: {
  rows: VerificationDefectRow[];
  setRows: Dispatch<SetStateAction<VerificationDefectRow[]>>;
  quantityDefaults?: VerificationQuantityDefaults;
  disabled: boolean;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const nextId = useRef(1);

  function openEditor(
    button: HTMLButtonElement,
    row: VerificationDefectRow | null,
  ) {
    opener.current = button;
    setEditor({ row });
  }

  function saveDraft(draft: VerificationDefectDraft) {
    if (!editor) return;
    const row = editor.row;
    if (row) {
      setRows((current) =>
        current.map((entry) =>
          entry.id === row.id ? { id: row.id, ...draft } : entry,
        ),
      );
    } else {
      const id = nextId.current;
      nextId.current = id + 1;
      setRows((current) => [...current, { id, ...draft }]);
    }
    setEditor(null);
  }

  return (
    <section
      className="space-y-2"
      aria-labelledby="verification-create-defect-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id="verification-create-defect-title"
          className="text-sm font-semibold"
        >
          Chi tiết lỗi
        </h3>
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={(event) => openEditor(event.currentTarget, null)}
        >
          <Plus className="size-4" /> Thêm lỗi
        </Button>
      </div>
      <div className="rounded-md border">
        <Table aria-label="Chi tiết lỗi" className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-10">
                STT
              </TableHead>
              <TableHead scope="col">Lỗi phát hiện</TableHead>
              <TableHead scope="col" className="w-16 whitespace-normal">
                Tỉ lệ lỗi
              </TableHead>
              <TableHead scope="col" className="hidden w-32 sm:table-cell">
                Loại sai lỗi
              </TableHead>
              <TableHead scope="col" className="w-[76px] text-right">
                <span className="sr-only">Thao tác</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-center text-muted-foreground"
                >
                  Chưa có chi tiết lỗi.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row, index) => (
              <TableRow key={row.id}>
                <TableCell>{index + 1}</TableCell>
                <TableCell className="whitespace-normal wrap-anywhere">
                  <span className="line-clamp-2">
                    {row.detail.defect_description}
                  </span>
                </TableCell>
                <TableCell className="whitespace-normal wrap-anywhere">
                  {previewVerificationDefectRate(
                    row.detail.verified_quantity,
                    row.detail.defect_quantity,
                  )}
                </TableCell>
                <TableCell className="hidden whitespace-normal sm:table-cell">
                  {verificationDefectLabels[row.detail.defect_type]}
                </TableCell>
                <TableCell className="px-1 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sửa lỗi ${index + 1}`}
                    aria-haspopup="dialog"
                    disabled={disabled}
                    onClick={(event) => openEditor(event.currentTarget, row)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive"
                    aria-label={`Bỏ lỗi ${index + 1}`}
                    disabled={disabled}
                    onClick={() =>
                      setRows((current) =>
                        current.filter((entry) => entry.id !== row.id),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        {editor && (
          <VerificationDefectDialog
            initialDraft={editor.row ?? undefined}
            quantityDefaults={quantityDefaults}
            onClose={() => setEditor(null)}
            onSaveDraft={saveDraft}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          />
        )}
      </Dialog>
    </section>
  );
}
