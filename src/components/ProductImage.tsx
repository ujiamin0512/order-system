/* eslint-disable @next/next/no-img-element */
"use client";

import { ImageSquare } from "@phosphor-icons/react";

export function ProductImage({
  src,
  alt,
  className = "",
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
}) {
  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-sand-200 text-ink-300 ${className}`}
        aria-hidden
      >
        <ImageSquare size={26} weight="light" />
      </div>
    );
  }
  return <img src={src} alt={alt} className={`object-cover ${className}`} loading="lazy" />;
}
