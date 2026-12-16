import { isAxiosError } from "axios";
import axiosClient from "@/lib/axios-client";
import { API_ROUTES } from "@/lib/api-routes";
import type { RecordListPage } from "@/hooks/use-infinite-record-list";

const routes = API_ROUTES.warehouseVerificationRecords;
export const MAX_VERIFICATION_IMAGES_PER_UPLOAD = 50;

export type VerificationSubjectType = "receipt" | "production_order";

export type VerificationParticipant = {
  id: number;
  name: string;
  username: string;
  avatar?: string | null;
};

type VerificationSubjectRow = {
  id: number;
  item_code: string;
  item_name: string;
  unit: string | null;
  suggested_quantity: string | number | null;
  lot_number: string;
  reference: string | null;
  date: string;
};

export type VerificationSubject = VerificationSubjectRow & {
  type: VerificationSubjectType;
};

export type VerificationRecord = {
  id: number;
  record_code: string;
  location: string;
  created_at: string;
  updated_at: string;
  warehouse_approved_at: string | null;
  email_sent_at: string | null;
  createdBy: { name: string | null; username: string };
  warehouseReceiptItem: {
    id: number;
    item_code: string;
    item: { item_name: string; unit: string | null };
    quantity: string | number | null;
    lot_number: string;
    received_at: string;
  } | null;
  productionOrder: {
    id: number;
    item_code: string;
    item: { item_name: string; unit: string | null };
    planned_quatity: number;
    lot_no: string;
    production_order_code: string | null;
    creation_date: string;
  } | null;
};

type CreateVerificationRecord = {
  location: string;
  participant_user_ids?: number[];
} & ({ warehouse_receipt_item_id: number } | { production_order_id: number });

export const verificationDefectLabels = {
  QUALITY: "Sai lỗi chất lượng",
  QUANTITY: "Sai lỗi số lượng",
  DOCUMENTATION: "Sai lỗi chứng từ",
  DELIVERY: "Sai lỗi giao hàng",
  OTHER: "Khác",
} as const;

export type VerificationRecordListRow = VerificationRecord & {
  defect_types: (keyof typeof verificationDefectLabels)[];
};

export type VerificationDefectInput = {
  verified_quantity: string;
  defect_quantity: string;
  unit: string;
  defect_description: string;
  defect_type: keyof typeof verificationDefectLabels;
  proposed_action: string | null;
  note: string | null;
};

export type VerificationDefectDraft = {
  detail: VerificationDefectInput;
  files: File[];
};

export type VerificationDefect = Omit<
  VerificationDefectInput,
  "defect_quantity" | "unit"
> & {
  id: number;
  defect_quantity: string | null;
  unit: string | null;
  defect_rate: string;
  created_at: string;
  createdBy: VerificationParticipant;
  images?: { id: number; original_filename: string }[];
};

export type VerificationRecordDetail = VerificationRecord & {
  warehouseApprovedBy: VerificationParticipant | null;
  can_approve_warehouse: boolean;
  can_manage: boolean;
  participants: { user: VerificationParticipant; approved_at: string | null }[];
  details: VerificationDefect[];
};

type VerificationWarehouseApproval = Pick<
  VerificationRecordDetail,
  "warehouse_approved_at" | "warehouseApprovedBy"
>;

function defectRequest(
  payload: Partial<VerificationDefectInput> & { remove_image_ids?: string },
  files: File[],
) {
  if (!files.length) return { body: payload };
  const body = new FormData();
  for (const [name, value] of Object.entries(payload)) {
    if (value !== undefined) body.append(name, value ?? "");
  }
  for (const file of files) body.append("files", file);
  return {
    body,
    config: { headers: { "Content-Type": "multipart/form-data" } },
  };
}

const warehouseVerificationRecordsService = {
  async read(id: number) {
    return (await axiosClient.get<VerificationRecordDetail>(routes.detail(id)))
      .data;
  },
  async deleteRecord(id: number) {
    await axiosClient.delete(routes.detail(id));
  },
  async update(
    id: number,
    payload: Pick<CreateVerificationRecord, "location" | "participant_user_ids">,
  ) {
    return (
      await axiosClient.patch<VerificationRecordDetail>(routes.detail(id), payload)
    ).data;
  },
  async approveParticipant(id: number) {
    return (
      await axiosClient.post<{ approved_at: string }>(
        routes.approveParticipant(id),
      )
    ).data;
  },
  async approveWarehouse(id: number) {
    return (
      await axiosClient.post<VerificationWarehouseApproval>(routes.approveWarehouse(id))
    ).data;
  },
  async participantOptions() {
    const readPage = async (page: number) =>
      (
        await axiosClient.get<RecordListPage<VerificationParticipant>>(
          routes.participantOptions,
          { params: { page, limit: 300 } },
        )
      ).data;
    const firstPage = await readPage(1);
    const participants = new Map(
      firstPage.data.map((participant) => [participant.id, participant]),
    );
    const pageCount = Math.ceil(firstPage.total / firstPage.limit);
    for (let page = 2; page <= pageCount; page += 1) {
      const { data } = await readPage(page);
      for (const participant of data) {
        participants.set(participant.id, participant);
      }
    }
    return Array.from(participants.values());
  },
  async subjects(
    search: string,
    page: number,
  ): Promise<RecordListPage<VerificationSubject>> {
    const types = ["receipt", "production_order"] as const;
    const results = await Promise.allSettled(
      types.map(async (type) => {
        const { data } = await axiosClient.get<
          RecordListPage<VerificationSubjectRow>
        >(routes.subjects, { params: { type, search, page } });
        return {
          ...data,
          data: data.data.map((subject) => ({ ...subject, type })),
        };
      }),
    );
    const pages = results.flatMap((result) => {
      if (result.status === "fulfilled") return [result.value];
      if (isAxiosError(result.reason) && result.reason.response?.status === 403) {
        return [];
      }
      throw result.reason;
    });
    if (!pages.length) {
      const denied = results.find((result) => result.status === "rejected");
      throw denied?.reason;
    }
    // Both types advance together, so the longer list sets the last page.
    const pagination = pages.reduce((longest, current) =>
      current.total / current.limit > longest.total / longest.limit
        ? current
        : longest,
    );
    const subjects: VerificationSubject[] = [];
    const rows = Math.max(...pages.map((result) => result.data.length));
    for (let index = 0; index < rows; index += 1) {
      for (const result of pages) {
        const subject = result.data[index];
        if (subject) subjects.push(subject);
      }
    }
    return {
      data: subjects,
      page,
      total: pagination.total,
      limit: pagination.limit,
    };
  },
  async create(
    payload: CreateVerificationRecord,
    drafts: VerificationDefectDraft[] = [],
  ) {
    const files = drafts.flatMap((draft) => draft.files);
    const record = {
      ...payload,
      ...(drafts.length && {
        defects: drafts.map(({ detail, files }) => ({
          ...detail,
          ...(files.length && { image_count: files.length }),
        })),
      }),
    };
    if (!files.length) {
      return (await axiosClient.post<VerificationRecord>(routes.base, record))
        .data;
    }
    const body = new FormData();
    body.append("payload", JSON.stringify(record));
    for (const file of files) body.append("files", file);
    return (
      await axiosClient.post<VerificationRecord>(routes.base, body, {
        headers: { "Content-Type": "multipart/form-data" },
      })
    ).data;
  },
  async createDefect(
    id: number,
    payload: VerificationDefectInput,
    files: File[] = [],
  ) {
    const { body, config } = defectRequest(payload, files);
    return (
      await axiosClient.post<VerificationDefect>(routes.defectDetails(id), body, config)
    ).data;
  },
  async updateDefect(
    id: number,
    detailId: number,
    payload: Partial<VerificationDefectInput>,
    files: File[] = [],
    removedImageIds: number[] = [],
  ) {
    const { body, config } = defectRequest(
      {
        ...payload,
        ...(removedImageIds.length && {
          remove_image_ids: removedImageIds.join(","),
        }),
      },
      files,
    );
    return (
      await axiosClient.patch<VerificationDefect>(
        routes.defectDetail(id, detailId),
        body,
        config,
      )
    ).data;
  },
  async deleteDefect(id: number, detailId: number) {
    await axiosClient.delete(routes.defectDetail(id, detailId));
  },
  async exportPdf(id: number) {
    const { data } = await axiosClient.get<Blob>(routes.pdf(id), {
      responseType: "blob",
    });
    return data;
  },
  async sendPdfEmail(id: number) {
    const { data } = await axiosClient.post<{
      recipients: string[];
      email_sent_at: string;
    }>(routes.email(id));
    return data;
  },
};

export default warehouseVerificationRecordsService;
