import React from "react";
import { isSafeAvatarUrl } from "@/lib/security";

export function UserAvatar({
  name,
  avatarColor = "#81b64c",
  avatarUrl,
  className = "w-9 h-9 rounded-md",
  textClassName = "text-sm font-bold text-white",
}: {
  name: string;
  avatarColor?: string;
  avatarUrl?: string | null;
  className?: string;
  textClassName?: string;
}) {
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  const safeSrc = isSafeAvatarUrl(avatarUrl) ? avatarUrl : null;
  const safeBg = /^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : "#81b64c";

  return (
    <div
      className={`${className} flex items-center justify-center overflow-hidden shrink-0 ${textClassName}`}
      style={{ backgroundColor: safeBg }}
    >
      {safeSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeSrc}
          alt={name}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}
