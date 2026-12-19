"use client";

import { ImagePreviewDialog } from "@/components/authenticated-image/authenticated-image";
import { Button } from "@/components/ui/button";
import { API_ROUTES } from "@/lib/api-routes";
import productionOrderMixingRecordsService from "@/services/production-order-mixing-records.service";
import { isAxiosError } from "axios";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { ProductionOrderMixingRecordParameter } from "../types";

const MAX_IMAGE_SIZE = 20 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

const getErrorMessage = (error: unknown, fallback: string) => {
  if (!isAxiosError(error)) return fallback;
  const data = error.response?.data;
  return data?.message || data?.error || fallback;
};

const getFilename = (imagePath: string) => {
  const withoutQuery = imagePath.split("?")[0].split("#")[0];
  const filename = withoutQuery.split("/").filter(Boolean).pop() ?? "";
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
};

const isDirectExternalUrl = (imagePath: string) =>
  /^(https?:|data:|blob:)/i.test(imagePath) &&
  !imagePath.includes("/production-orders/mixing-record-parameters/images/");

export default function MixingRecordParameterImageCell({
  parameter,
  onChanged,
  readOnly = false,
}: {
  parameter: ProductionOrderMixingRecordParameter;
  onChanged: () => Promise<unknown>;
  readOnly?: boolean;
}) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedImagePath, setSelectedImagePath] = useState<string | null>(
    null,
  );
  const images: { id: number | null; path: string }[] = (
    parameter.images ?? []
  ).map((image) => ({
    id: image.id,
    path: image.image_path,
  }));
  const legacyPath = parameter.result_image_path?.trim();
  if (legacyPath) images.unshift({ id: null, path: legacyPath });
  const imageIndex = Math.max(
    0,
    images.findIndex((image) => image.path === selectedImagePath),
  );
  const image = images[imageIndex];
  const imagePath = image?.path ?? "";
  const filename = imagePath ? getFilename(imagePath) : "";
  const directImageUrl =
    imagePath && isDirectExternalUrl(imagePath) ? imagePath : "";
  const viewerSrc =
    directImageUrl ||
    (filename
      ? API_ROUTES.productionOrders.mixingRecordParameterImageFile(filename)
      : "");

  const uploadImage = async (file?: File) => {
    if (readOnly || !file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Ảnh phải có định dạng JPG, PNG, WEBP hoặc GIF.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      toast.error("Dung lượng ảnh tối đa là 20 MB.");
      return;
    }

    setIsUploading(true);
    try {
      await productionOrderMixingRecordsService.uploadParameterImage(
        parameter.id,
        file,
      );
      toast.success("Đã lưu ảnh kết quả.");
      await onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error, "Không thể tải ảnh kết quả lên."));
    } finally {
      setIsUploading(false);
    }
  };

  const deleteImage = async () => {
    if (readOnly || !image) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa ảnh kết quả này?")) return;

    setIsDeleting(true);
    try {
      await productionOrderMixingRecordsService.deleteParameterImage(
        parameter.id,
        image.id,
      );
      setSelectedImagePath(
        images[imageIndex + 1]?.path ?? images[imageIndex - 1]?.path ?? null,
      );
      toast.success("Đã xóa ảnh kết quả.");
      await onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error, "Không thể xóa ảnh kết quả."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="flex min-h-10 flex-wrap items-center justify-center p-1 font-sans">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void uploadImage(file);
          }}
        />
        {images.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-blue-700 hover:bg-blue-50"
            onClick={() => setSelectedImagePath(images[0].path)}
            title={`Xem ảnh (${images.length})`}
            aria-label={`Xem ${images.length} ảnh kết quả ${parameter.parameter_name}`}
          >
            <Eye className="size-4" />
            <span>{images.length}</span>
          </Button>
        ) : readOnly ? (
          <span className="text-sm text-slate-400">—</span>
        ) : null}
        {!readOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-slate-700 hover:bg-slate-100"
            disabled={isUploading || isDeleting}
            onClick={() => cameraInputRef.current?.click()}
            title="Chụp thêm ảnh"
            aria-label={`Chụp thêm ảnh ${parameter.parameter_name}`}
          >
            {isUploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Camera className="size-4" />
            )}
          </Button>
        ) : null}
      </div>

      {viewerSrc && selectedImagePath !== null ? (
        <ImagePreviewDialog
          key={viewerSrc}
          open
          onOpenChange={(open) => {
            if (!open) setSelectedImagePath(null);
          }}
          src={viewerSrc}
          direct={Boolean(directImageUrl)}
          alt={`Ảnh kết quả ${parameter.parameter_name}`}
          title={`Ảnh kết quả (${imageIndex + 1}/${images.length})`}
          description={parameter.parameter_name}
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {images.length > 1 ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Ảnh trước"
                      disabled={isDeleting || imageIndex === 0}
                      onClick={() =>
                        setSelectedImagePath(images[imageIndex - 1].path)
                      }
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Ảnh tiếp theo"
                      disabled={isDeleting || imageIndex === images.length - 1}
                      onClick={() =>
                        setSelectedImagePath(images[imageIndex + 1].path)
                      }
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </>
                ) : null}
              </div>
              {!readOnly ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isDeleting || isUploading}
                  onClick={() => void deleteImage()}
                >
                  {isDeleting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  {isDeleting ? "Đang xóa..." : "Xóa ảnh"}
                </Button>
              ) : null}
            </div>
          }
        />
      ) : null}
    </>
  );
}
