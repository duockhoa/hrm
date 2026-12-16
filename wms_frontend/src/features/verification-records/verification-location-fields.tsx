"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const locationOptions = [
  "Nhà máy CTy CP Dược Khoa Bắc Ninh",
  "Kho I -Nhà máy Cty CP Dược Khoa",
  "Kho II -Nhà máy Cty CP Dược Khoa",
  "Kho III -Nhà máy Cty CP Dược Khoa",
  "Kho TP -Nhà máy Cty CP Dược Khoa",
  "Kho BBC1 -Nhà máy Cty CP Dược Khoa",
  "Kho BBC2 Nhà máy Cty Cổ phần Dược Khoa",
  "Phòng ĐBCL - Cty CP Dược Khoa",
];
const customLocationOption = "other";

export function readVerificationLocation(form: FormData) {
  const option = String(form.get("location") ?? "");
  return option === customLocationOption
    ? String(form.get("custom_location") ?? "").trim()
    : option;
}

export default function VerificationLocationFields({
  initialLocation = "",
}: {
  initialLocation?: string;
}) {
  const custom =
    initialLocation !== "" && !locationOptions.includes(initialLocation);
  const [location, setLocation] = useState(
    custom ? customLocationOption : initialLocation,
  );
  const [customLocation, setCustomLocation] = useState(
    custom ? initialLocation : "",
  );

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="verification-location">Địa điểm lập</Label>
        <select
          id="verification-location"
          name="location"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          required
        >
          <option value="" disabled>
            Chọn địa điểm lập
          </option>
          {locationOptions.map((option) => (
            <option key={option}>{option}</option>
          ))}
          <option value={customLocationOption}>Khác</option>
        </select>
      </div>
      {location === customLocationOption && (
        <div className="space-y-2">
          <Label htmlFor="verification-custom-location">
            Nhập địa điểm lập
          </Label>
          <Input
            id="verification-custom-location"
            name="custom_location"
            value={customLocation}
            onChange={(event) => setCustomLocation(event.target.value)}
            maxLength={255}
            required
          />
        </div>
      )}
    </>
  );
}
