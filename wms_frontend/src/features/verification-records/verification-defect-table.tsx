"use client";

import { ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";
import { Fragment, useRef, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type VerificationDefectInput,
  verificationDefectLabels,
} from "@/services/warehouse-verification-records.service";
import VerificationDefectFields, {
  readVerificationDefect,
} from "./verification-defect-fields";

export type VerificationDefectRow = {
  id: number;
  files: File[];
  preview?: VerificationDefectInput;
};

export const verificationDefectRowPrefix = (id: number) => `defect-${id}.`;

export default function VerificationDefectTable({
  rows,
  setRows,
  expandedId,
  onExpandedChange,
  disabled,
}: {
  rows: VerificationDefectRow[];
  setRows: Dispatch<SetStateAction<VerificationDefectRow[]>>;
  expandedId: number | null;
  onExpandedChange: (id: number | null) => void;
  disabled: boolean;
}) {
  const nextId = useRef(1);

  function addRow() {
    const id = nextId.current;
    nextId.current = id + 1;
    setRows((current) => [...current, { id, files: [] }]);
    onExpandedChange(id);
  }

  function updateRow(
    id: number,
    changes: Partial<Omit<VerificationDefectRow, "id">>,
  ) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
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
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={addRow}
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
              <TableHead scope="col" className="hidden w-16 sm:table-cell">
                SL lỗi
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
            {rows.map(({ id, files, preview }, index) => {
              const expanded = expandedId === id;
              const number = index + 1;
              const editorId = `verification-create-defect-${id}`;
              const namePrefix = verificationDefectRowPrefix(id);
              return (
                <Fragment key={id}>
                  <TableRow>
                    <TableCell>{number}</TableCell>
                    <TableCell className="whitespace-normal wrap-anywhere">
                      <span className="line-clamp-2">
                        {preview?.defect_description || "—"}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {preview?.defect_quantity || "—"}
                    </TableCell>
                    <TableCell className="hidden whitespace-normal sm:table-cell">
                      {preview?.defect_type
                        ? verificationDefectLabels[preview.defect_type]
                        : "—"}
                    </TableCell>
                    <TableCell className="px-1 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={
                          expanded
                            ? `Thu gọn lỗi ${number}`
                            : `Nhập chi tiết lỗi ${number}`
                        }
                        aria-controls={editorId}
                        aria-expanded={expanded}
                        disabled={disabled}
                        onClick={() => onExpandedChange(expanded ? null : id)}
                      >
                        {expanded ? <ChevronUp /> : <Pencil />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-destructive"
                        aria-label={`Bỏ lỗi ${number}`}
                        disabled={disabled}
                        onClick={() => {
                          setRows((current) =>
                            current.filter((row) => row.id !== id),
                          );
                          if (expanded) onExpandedChange(null);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                  <TableRow
                    id={editorId}
                    hidden={!expanded}
                    onChange={(event) => {
                      const form = event.currentTarget.closest("form");
                      if (form) {
                        updateRow(id, {
                          preview: readVerificationDefect(
                            new FormData(form),
                            namePrefix,
                          ),
                        });
                      }
                    }}
                  >
                    <TableCell
                      colSpan={5}
                      className="bg-muted/30 p-3 whitespace-normal"
                    >
                      <VerificationDefectFields
                        idPrefix={editorId}
                        namePrefix={namePrefix}
                        files={files}
                        disabled={disabled}
                        required={false}
                        onFilesChange={(nextFiles) =>
                          updateRow(id, { files: nextFiles })
                        }
                      />
                    </TableCell>
                  </TableRow>
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
