"use client";

import * as React from "react";
import { DeviationVisibilitySelect } from "../deviation-visibility";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, ImageUp } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { mutate } from "swr";
import * as z from "zod";
import SelectedImagePreview from "@/components/selected-image-preview/selected-image-preview";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { API_ROUTES } from "@/lib/api-routes";
import { refreshItemCatalog } from "@/lib/item-catalog-refresh";
import { productionOrderDeviationsService } from "@/services/index.service";
import useUserStore from "@/store/user.store";
import { useUserDirectory } from "@/hooks/use-user-directory";
import DirectoryLoadStatus from "@/components/common/directory-load-status";

const MAX_DEVIATION_IMAGE_COUNT = 10;
const DEVIATION_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
const NO_APPROVER_VALUE = "none";

const formSchema = z.object({
  is_private: z.boolean(),
  deviation_content: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập nội dung sai lệch"),
  handling_plan: z.string().trim().optional(),
  approver_id: z.string().optional(),
  deviation_images: z
    .custom<File[]>((value) => Array.isArray(value), {
      message: "Hình ảnh không hợp lệ",
    })
    .refine((files) => files.length <= MAX_DEVIATION_IMAGE_COUNT, {
      message: `Chỉ được chọn tối đa ${MAX_DEVIATION_IMAGE_COUNT} hình ảnh`,
    }),
});

type FormValues = z.infer<typeof formSchema>;

const getProductionOrderId = (productionOrder: any) =>
  productionOrder?.id ??
  productionOrder?.production_order_id ??
  productionOrder?.DocumentAbsoluteEntry;

const getUserLabel = (user: any) =>
  [user?.name, user?.username ?? user?.email].filter(Boolean).join(" - ");

const getUserSearchValue = (user: any) =>
  [user?.name, user?.username, user?.email].filter(Boolean).join(" ");

export default function FormAddProductionOrderDeviation({
  productionOrder,
  onClose,
}: {
  productionOrder: any;
  onClose?: () => void;
}) {
  const { user } = useUserStore();
  const {
    data: users = [],
    isLoading: usersLoading,
    error: usersError,
    mutate: retryUsers,
  } = useUserDirectory();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const productionOrderId = getProductionOrderId(productionOrder);
  const approverOptions = users
    .filter((item) => item?.id !== user?.id)
    .map((item) => ({
      value: String(item.id),
      label: getUserLabel(item),
      searchValue: getUserSearchValue(item),
    }));

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      deviation_content: "",
      is_private: false,
      handling_plan: "",
      approver_id: NO_APPROVER_VALUE,
      deviation_images: [],
    },
  });

  const refreshData = async () => {
    await Promise.all([
      mutate(API_ROUTES.productionOrderDeviations.base),
      refreshItemCatalog(API_ROUTES.productionOrderDeviations.base),
      productionOrderId
        ? mutate(
            `${API_ROUTES.productionOrderDeviations.base}?production_order_id=${productionOrderId}`,
          )
        : Promise.resolve(),
    ]);
  };

  const addImages = (files: FileList | null) => {
    const selectedImages = Array.from(files ?? []);

    if (selectedImages.length === 0) {
      return;
    }

    const nextImages = [
      ...form.getValues("deviation_images"),
      ...selectedImages,
    ];

    if (nextImages.length > MAX_DEVIATION_IMAGE_COUNT) {
      toast.error(
        `Chỉ được chọn tối đa ${MAX_DEVIATION_IMAGE_COUNT} hình ảnh.`,
      );
      return;
    }
    for (const file of selectedImages) {
      if (!DEVIATION_IMAGE_ACCEPT.split(",").includes(file.type)) {
        toast.error(`Ảnh "${file.name}" phải là JPG, PNG, WEBP hoặc GIF.`);
        return;
      }
      if (!file.size || file.size > 20 * 1024 * 1024) {
        toast.error(
          `Ảnh "${file.name}" phải có dữ liệu và không vượt quá 20 MB.`,
        );
        return;
      }
    }

    form.setValue("deviation_images", nextImages, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const onSubmit = async (values: FormValues) => {
    if (!productionOrderId) {
      toast.error("Không tìm thấy lệnh sản xuất.");
      return;
    }

    if (!user?.id) {
      toast.error("Không tìm thấy người báo cáo.");
      return;
    }

    try {
      await productionOrderDeviationsService.createProductionOrderDeviation({
        production_order_id: productionOrderId,
        deviation_content: values.deviation_content,
        is_private: values.is_private,
        handling_plan: values.handling_plan?.trim() || null,
        reporter_id: user.id,
        approver_id:
          values.approver_id && values.approver_id !== NO_APPROVER_VALUE
            ? values.approver_id
            : undefined,
        deviation_images: values.deviation_images,
      });

      toast.success("Đã thêm sai lệch.");
      form.reset();
      await refreshData();
      onClose?.();
    } catch (error: any) {
      toast.error(error?.message || "Không thể thêm sai lệch.");
      console.error("Error creating production order deviation:", error);
    }
  };

  return (
    <div className="h-[100%] min-h-[420px] rounded-md bg-white p-4 shadow-md">
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-[388px] flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <p className="text-center text-xl font-semibold uppercase text-gray-900">
              Thêm sai lệch
            </p>

            <FormField
              control={form.control}
              name="deviation_content"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nội dung sai lệch</FormLabel>
                  <FormControl>
                    <Textarea
                      className="min-h-24 resize-y"
                      placeholder="Nhập nội dung sai lệch"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="handling_plan"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phương án xử lý</FormLabel>
                  <FormControl>
                    <Textarea
                      className="min-h-24 resize-y"
                      placeholder="Nhập phương án xử lý"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="is_private"
              render={({ field }) => (
                <DeviationVisibilitySelect
                  value={field.value}
                  onChange={field.onChange}
                  disabled={form.formState.isSubmitting}
                />
              )}
            />

            <FormField
              control={form.control}
              name="approver_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Người phê duyệt</FormLabel>
                  <FormControl>
                    <Combobox
                      disabled={usersLoading || Boolean(usersError)}
                      autoHighlight
                      items={approverOptions}
                      value={
                        approverOptions.find(
                          (option) => option.value === field.value,
                        ) ?? null
                      }
                      onValueChange={(option) => {
                        field.onChange(option?.value ?? NO_APPROVER_VALUE);
                      }}
                      itemToStringLabel={(item) => item.label}
                      itemToStringValue={(item) => item.searchValue}
                      isItemEqualToValue={(item, value) =>
                        item.value === value.value
                      }
                    >
                      <ComboboxInput
                        className="w-full"
                        placeholder="Tìm và chọn người phê duyệt"
                        showClear
                      />
                      <ComboboxContent>
                        <ComboboxEmpty>
                          Không tìm thấy người phê duyệt.
                        </ComboboxEmpty>
                        <ComboboxList>
                          {(item) => (
                            <ComboboxItem key={item.value} value={item}>
                              {item.label}
                            </ComboboxItem>
                          )}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                  </FormControl>
                  <DirectoryLoadStatus
                    loading={usersLoading}
                    error={usersError}
                    label="danh sách người phê duyệt"
                    onRetry={() => void retryUsers().catch(() => {})}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="deviation_images"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Hình ảnh</FormLabel>
                  <Input
                    ref={fileInputRef}
                    type="file"
                    accept={DEVIATION_IMAGE_ACCEPT}
                    multiple
                    disabled={
                      form.formState.isSubmitting ||
                      field.value.length >= MAX_DEVIATION_IMAGE_COUNT
                    }
                    className="sr-only"
                    aria-label="Chọn file ảnh sai lệch"
                    onChange={(event) => {
                      addImages(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <Input
                    ref={cameraInputRef}
                    type="file"
                    accept={DEVIATION_IMAGE_ACCEPT}
                    capture="environment"
                    disabled={
                      form.formState.isSubmitting ||
                      field.value.length >= MAX_DEVIATION_IMAGE_COUNT
                    }
                    className="sr-only"
                    aria-label="Chụp ảnh sai lệch"
                    onChange={(event) => {
                      addImages(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        form.formState.isSubmitting ||
                        field.value.length >= MAX_DEVIATION_IMAGE_COUNT
                      }
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImageUp className="size-4" />
                      Chọn file
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        form.formState.isSubmitting ||
                        field.value.length >= MAX_DEVIATION_IMAGE_COUNT
                      }
                      onClick={() => cameraInputRef.current?.click()}
                    >
                      <Camera className="size-4" />
                      Chụp ảnh
                    </Button>
                  </div>
                  {field.value.length > 0 ? (
                    <div
                      className="rounded border bg-gray-50 p-2 text-xs text-gray-600"
                      aria-live="polite"
                    >
                      <p className="font-medium text-gray-700">
                        Đã chọn {field.value.length} ảnh mới
                      </p>
                    </div>
                  ) : null}
                  {field.value.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {field.value.map((file, index) => (
                        <SelectedImagePreview
                          key={`${file.name}-${file.lastModified}-${index}`}
                          file={file}
                          disabled={form.formState.isSubmitting}
                          onRemove={() =>
                            field.onChange(
                              field.value.filter(
                                (_, fileIndex) => fileIndex !== index,
                              ),
                            )
                          }
                        />
                      ))}
                    </div>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={form.formState.isSubmitting}
              onClick={() => form.reset()}
            >
              Đặt lại
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Đang lưu..." : "Lưu"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
