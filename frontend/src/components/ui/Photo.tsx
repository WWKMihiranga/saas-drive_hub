"use client";
import Image from "next/image";
import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { PHOTOS, PHOTO_FILES, photoSrc, type PhotoKey } from "@/lib/media";
import { cn } from "@/lib/format";

/**
 * Unsplash photo with a tinted placeholder that stays tasteful if the image
 * can't load (offline demos, strict networks). Lazy by default.
 */
export function Photo({
  name,
  className,
  sizes = "(min-width: 1024px) 50vw, 100vw",
  priority,
  duotone,
  rounded = true,
  position,
}: {
  name: PhotoKey;
  className?: string;
  sizes?: string;
  priority?: boolean;
  duotone?: boolean;
  rounded?: boolean;
  position?: string;
}) {
  const p = PHOTOS[name];
  const file = PHOTO_FILES[name];
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  return (
    <div
      className={cn("relative overflow-hidden", rounded && "rounded-[1.25rem]", duotone && "duotone", className)}
      style={{ background: `linear-gradient(135deg, ${p.tint}, #161a2b)` }}
    >
      {state !== "error" && (
        <Image
          src={photoSrc(name)}
          placeholder={file ? "blur" : "empty"}
          blurDataURL={file?.blur}
          alt={p.alt}
          fill
          sizes={sizes}
          priority={priority}
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
          className="object-cover"
          style={position ? { objectPosition: position } : undefined}
        />
      )}
      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70">
          <svg viewBox="0 0 200 120" className="absolute inset-0 size-full opacity-[0.18]" preserveAspectRatio="none" aria-hidden>
            <path d="M0 95 L60 55 L95 80 L140 35 L200 85 L200 120 L0 120Z" fill="#ffb800" />
            <circle cx="160" cy="25" r="10" fill="#ffb800" />
          </svg>
          <ImageIcon className="relative size-6" aria-hidden />
          <span className="relative max-w-[80%] text-center text-xs">{p.alt}</span>
        </div>
      )}
    </div>
  );
}
