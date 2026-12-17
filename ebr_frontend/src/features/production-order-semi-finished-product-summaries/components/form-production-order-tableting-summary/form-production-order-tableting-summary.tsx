"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";
import * as z from "zod";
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
import productionOrdersService from "@/services/product-orders.service";
import type {
  ProductionOrderSemiFinishedProductSummary,
  SemiFinishedInputOrder,
} from "../../types";

const optionalDecimal = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" ||
        /^\d{1,9}([.,]\d{1,3})?$/.test(value),
      {
        message: `${label} phải là số không âm, tối đa 3 chữ số thập phân`,
      },
    );

const optionalText = (label: string, max: number) =>
  z.string().trim().max(max, `${label} tối đa ${max} ký tự`);

const formSchema = z.object({
  stage: optionalText("Giai đoạn", 100),
  input_production_order_id: z.string(),
  input_quantity: optionalDecimal("Lượng đầu vào"),
  load_quantity: optionalDecimal("Số tải bán thành phẩm"),
  packed_quantity: optionalDecimal("Lượng đã đóng"),
  leftover_quantity: optionalDecimal("Lượng còn lại"),
  waste_quantity: optionalDecimal("Lượng hao hụt"),
  note: z.string(),
});

type FormValues = z.infer<typeof formSchema>;

function toLotOption(order: SemiFinishedInputOrder, current = false) {
  return {
    id: String(order.id),
    label: [
      current && "Lô hiện tại",
      order.lot_no,
      order.item?.item_name,
      order.item_code,
      order.production_order_code,
    ].filter(Boolean).join(" · ") || "Lô đã chọn",
  };
}

const toFormText = (value: string | number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

const emptyValues = (
  stage: string,
  currentOrderId: string,
  data?: ProductionOrderSemiFinishedProductSummary | null,
): FormValues => ({
  stage: toFormText(data?.stage) || stage,
  input_production_order_id: data
    ? toFormText(data.input_production_order_id)
    : currentOrderId,
  input_quantity: toFormText(data?.input_quantity),
  load_quantity: toFormText(data?.load_quantity),
  packed_quantity: toFormText(data?.packed_quantity),
  leftover_quantity: toFormText(data?.leftover_quantity),
  waste_quantity: toFormText(data?.waste_quantity),
  note: toFormText(data?.note),
});

const getErrorMessage = (error: any, fallback: string) =>
  error?.response?.data?.message ?? error?.message ?? fallback;

const toNullable = (value: string) => {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};

export default function FormProductionOrderTabletingSummary({
  productionOrderId,
  stage = "Dập viên",
  title = "Tổng kết dập viên",
  inputQuantityLabel = "Khối lượng cốm ban đầu",
  inputQuantityUnit = "kg",
  packedQuantityLabel = "Khối lượng viên đóng được",
  packedQuantityUnit = "kg",
  leftoverQuantityLabel = "Khối lượng cốm dư",
  leftoverQuantityUnit = "kg",
  wasteQuantityLabel = "Khối lượng cốm hỏng",
  wasteQuantityUnit = "kg",
  loadQuantityLabel = "Số tải bán thành phẩm",
  loadQuantityUnit = "tải",
  showLoadQuantity = true,
  data,
  onClose,
  onSaved,
}: {
  productionOrderId: string | number;
  stage?: string;
  title?: string;
  inputQuantityLabel?: string;
  inputQuantityUnit?: string;
  packedQuantityLabel?: string;
  packedQuantityUnit?: string;
  leftoverQuantityLabel?: string;
  leftoverQuantityUnit?: string;
  wasteQuantityLabel?: string;
  wasteQuantityUnit?: string;
  loadQuantityLabel?: string;
  loadQuantityUnit?: string;
  showLoadQuantity?: boolean;
  data?: ProductionOrderSemiFinishedProductSummary | null;
  onClose?: () => void;
  onSaved?: () => void;
}) {
  const summaryId = data?.id;
  const currentOrderId = String(productionOrderId);
  const { data: currentLot } = useSWR<SemiFinishedInputOrder>(
    currentOrderId ? `${API_ROUTES.productionOrders.base}/${currentOrderId}` : null,
    () => productionOrdersService.fetchProductionOrderById(productionOrderId),
  );
  const { data: lots, isLoading: isLoadingLots, error: lotsError } = useSWR(
    API_ROUTES.productionOrders.semiFinishedProducts,
    productionOrdersService.fetchSemiFinishedProducts,
  );
  const options = useMemo(() => {
    const current = currentLot ?? lots?.find((lot) => String(lot.id) === currentOrderId);
    return [
      toLotOption(current ?? { id: currentOrderId }, true),
      ...(lots ?? [])
        .filter((lot) => String(lot.id) !== currentOrderId)
        .map((lot) => toLotOption(lot)),
    ];
  }, [currentLot, currentOrderId, lots]);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const setFormContainer = useCallback((node: HTMLFormElement | null) => {
    setPortalContainer(node?.closest<HTMLElement>('[data-slot="dialog-content"]') ?? null);
  }, []);
  const summariesKey = productionOrderId
    ? API_ROUTES.productionOrders.semiFinishedProductSummaries(
        productionOrderId,
      )
    : null;
  const detailKey = summaryId
    ? API_ROUTES.productionOrders.semiFinishedProductSummaryDetail(summaryId)
    : null;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: emptyValues(stage, currentOrderId, data),
  });

  const onSubmit = async (values: FormValues) => {
    if (!productionOrderId) {
      toast.error("Không tìm thấy lệnh sản xuất.");
      return;
    }

    try {
      const payload = {
        stage: toNullable(values.stage),
        ...((!summaryId ||
          values.input_production_order_id !== toFormText(data?.input_production_order_id)) && {
          input_production_order_id: toNullable(values.input_production_order_id),
        }),
        input_quantity: toNullable(values.input_quantity),
        input_unit: inputQuantityUnit,
        load_quantity: toNullable(values.load_quantity),
        load_unit: loadQuantityUnit,
        packed_quantity: toNullable(values.packed_quantity),
        packed_unit: packedQuantityUnit,
        leftover_quantity: toNullable(values.leftover_quantity),
        leftover_unit: leftoverQuantityUnit,
        waste_quantity: toNullable(values.waste_quantity),
        waste_unit: wasteQuantityUnit,
        note: toNullable(values.note),
      };

      if (summaryId) {
        await productionOrdersService.updateSemiFinishedProductSummary(
          summaryId,
          payload,
        );
      } else {
        await productionOrdersService.createSemiFinishedProductSummary(
          productionOrderId,
          payload,
        );
      }

      toast.success(`Đã lưu ${title.toLocaleLowerCase("vi-VN")}.`);
      form.reset();
      if (summariesKey) {
        await mutate(summariesKey);
      }
      if (detailKey) {
        await mutate(detailKey);
      }
      onSaved?.();
      onClose?.();
    } catch (error: any) {
      toast.error(getErrorMessage(error, `Không thể lưu ${title.toLocaleLowerCase("vi-VN")}.`));
    }
  };

  const quantityFields: Array<{
    quantity: Exclude<keyof FormValues, "stage" | "note" | "input_production_order_id">;
    label: string;
    unit: string;
  }> = [
    {
      quantity: "input_quantity",
      label: inputQuantityLabel,
      unit: inputQuantityUnit,
    },
    {
      quantity: "packed_quantity",
      label: packedQuantityLabel,
      unit: packedQuantityUnit,
    },
    {
      quantity: "leftover_quantity",
      label: leftoverQuantityLabel,
      unit: leftoverQuantityUnit,
    },
    {
      quantity: "waste_quantity",
      label: wasteQuantityLabel,
      unit: wasteQuantityUnit,
    },
    ...(showLoadQuantity
      ? [
          {
            quantity: "load_quantity" as const,
            label: loadQuantityLabel,
            unit: loadQuantityUnit,
          },
        ]
      : []),
  ];

  return (
    <div className="rounded-md bg-white p-4 shadow-md">
      <Form {...form}>
        <form ref={setFormContainer} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <p className="text-center text-xl font-semibold uppercase text-gray-900">
            {title}
          </p>

          <FormField
            control={form.control}
            name="stage"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Giai đoạn</FormLabel>
                <FormControl>
                  <Input
                    readOnly
                    disabled={form.formState.isSubmitting}
                    maxLength={100}
                    className="bg-gray-100"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="input_production_order_id"
            render={({ field }) => {
              const savedLot = data?.inputProductionOrder;
              const savedOption = savedLot && String(savedLot.id) === field.value
                ? toLotOption(savedLot)
                : null;
              const selected = options.find((option) => option.id === field.value) ??
                savedOption ?? (field.value ? toLotOption({ id: field.value }) : null);
              return (
                <FormItem>
                  <FormLabel>Đầu vào lấy từ</FormLabel>
                  <Combobox
                    items={options}
                    value={selected}
                    onValueChange={(option) => field.onChange(option?.id ?? "")}
                    itemToStringLabel={(option) => option.label}
                    itemToStringValue={(option) => option.label}
                    isItemEqualToValue={(option, value) => option.id === value.id}
                  >
                    <FormControl>
                      <ComboboxInput
                        className="w-full"
                        disabled={form.formState.isSubmitting}
                        placeholder="Chọn lô bán thành phẩm"
                        showClear
                      />
                    </FormControl>
                    <ComboboxContent portalContainer={portalContainer}>
                      <ComboboxEmpty>
                        {isLoadingLots
                          ? "Đang tải danh sách lô..."
                          : lotsError
                            ? "Không tải được danh sách lô."
                            : "Không tìm thấy lô phù hợp."}
                      </ComboboxEmpty>
                      <ComboboxList>
                        {(option) => (
                          <ComboboxItem key={option.id} value={option}>
                            {option.label}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                  <FormMessage />
                </FormItem>
              );
            }}
          />

          {quantityFields.map((item) => (
            <div key={item.quantity}>
              <FormField
                control={form.control}
                name={item.quantity}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {item.label} ({item.unit})
                    </FormLabel>
                    <FormControl>
                      <Input
                        inputMode="decimal"
                        disabled={form.formState.isSubmitting}
                        placeholder="0,000"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          ))}

          <FormField
            control={form.control}
            name="note"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Ghi chú</FormLabel>
                <FormControl>
                  <Textarea disabled={form.formState.isSubmitting} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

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
