"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import type { VerificationParticipant } from "@/services/warehouse-verification-records.service";

export default function VerificationParticipantAvatar({
  participant,
}: {
  participant: VerificationParticipant;
}) {
  const [failedSource, setFailedSource] = useState("");
  const source = participant.avatar;
  const name = participant.name?.trim() || participant.username;

  return (
    <Avatar
      size="sm"
      aria-hidden="true"
      className="items-center justify-center bg-muted text-xs font-medium text-muted-foreground"
    >
      {name.charAt(0).toLocaleUpperCase("vi-VN")}
      {source && source !== failedSource && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={source}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full bg-muted object-cover"
          onError={() => setFailedSource(source)}
        />
      )}
    </Avatar>
  );
}
