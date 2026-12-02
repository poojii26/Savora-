import { useState } from 'react';
import { Utensils } from 'lucide-react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
}

export function ImageWithFallback({ src, alt, title, className = '' }: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#EFECE4] to-[#E2DFD5] dark:from-[#1B1A18] dark:to-[#121210] text-[#52524E] dark:text-[#A5A39B] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Utensils className="w-7 h-7 mb-2 text-[#73736D] dark:text-[#8E8C84]" strokeWidth={1.5} />
        <span className="text-xs font-medium tracking-wide">{title || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
