"use client";

import { X } from "lucide-react";
import type { RefObject } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { OptionListSkeleton } from "@/components/ui/option-list-skeleton";
import { API_ROUTES } from "@/lib/api-routes";
import service, {
  type VerificationParticipant,
} from "@/services/warehouse-verification-records.service";
import VerificationParticipantAvatar from "./verification-participant-avatar";
import { verificationError } from "./verification-record-format";

export default function VerificationParticipantPicker({
  value,
  onChange,
  open,
  onOpenChange,
  portalContainer,
  disabled,
  signedIds,
}: {
  value: VerificationParticipant[];
  onChange: (value: VerificationParticipant[]) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portalContainer: RefObject<HTMLFormElement | null>;
  disabled: boolean;
  signedIds?: ReadonlySet<number>;
}) {
  const { data, error, isLoading, mutate } = useSWR(
    open ? API_ROUTES.warehouseVerificationRecords.participantOptions : null,
    () => service.participantOptions(),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );

  return (
    <div className="space-y-2">
      <Label htmlFor="verification-participant-search">
        Người tham gia xác minh
      </Label>
      <Combobox
        multiple
        autoHighlight
        open={open}
        onOpenChange={onOpenChange}
        value={value}
        onValueChange={onChange}
        items={data ?? []}
        itemToStringLabel={({ name, username }) =>
          name && name !== username ? `${name} · ${username}` : username
        }
        itemToStringValue={({ id }) => String(id)}
        isItemEqualToValue={(item, selected) => item.id === selected.id}
        disabled={disabled}
      >
        <ComboboxInput
          id="verification-participant-search"
          className="w-full"
          placeholder="Tìm và chọn người tham gia xác minh"
          disabled={disabled}
        />
        {open && (
          <ComboboxContent portalContainer={portalContainer}>
            {error && !data ? (
              <div className="flex flex-wrap items-center gap-2 p-2 text-sm">
                <p role="alert">
                  {verificationError(
                    error,
                    "Không thể tải danh sách người tham gia.",
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void mutate().catch(() => {})}
                >
                  Thử lại
                </Button>
              </div>
            ) : isLoading && !data ? (
              <OptionListSkeleton
                label="Đang tải danh sách người tham gia"
                variant="participants"
              />
            ) : (
              <>
                <ComboboxEmpty>Không tìm thấy người tham gia.</ComboboxEmpty>
                <ComboboxList>
                  {(participant: VerificationParticipant) => (
                    <ComboboxItem
                      key={participant.id}
                      value={participant}
                      disabled={signedIds?.has(participant.id)}
                    >
                      <VerificationParticipantAvatar
                        participant={participant}
                      />
                      <span className="min-w-0 break-words">
                        {participant.name || participant.username}
                        {participant.name &&
                          participant.name !== participant.username && (
                            <span className="ml-2 text-muted-foreground">
                              {participant.username}
                            </span>
                          )}
                      </span>
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </>
            )}
          </ComboboxContent>
        )}
      </Combobox>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((participant) => (
            <span
              key={participant.id}
              title={participant.username}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-blue-50 py-1 pl-2 pr-1 text-sm text-blue-800"
            >
              <VerificationParticipantAvatar participant={participant} />
              <span className="min-w-0 break-words">
                {participant.name || participant.username}
              </span>
              {signedIds?.has(participant.id) ? (
                <span className="shrink-0 pr-1 text-xs text-emerald-700">
                  Đã ký
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Bỏ chọn ${participant.name || participant.username} (${participant.username})`}
                  className="shrink-0 rounded p-0.5 hover:bg-blue-100 focus-visible:ring-2 focus-visible:ring-blue-600"
                  disabled={disabled}
                  onClick={() =>
                    onChange(value.filter(({ id }) => id !== participant.id))
                  }
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
