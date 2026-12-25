'use client';

import { useState } from 'react';

import { candidateInitials } from '@/lib/school-pipeline';
import { cn } from '@/lib/utils';

export function CandidateAvatar({
  fullName,
  photoUrl,
  size = 'md',
  className,
}: {
  fullName: string;
  photoUrl: string | null;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = photoUrl !== null && failedUrl !== photoUrl;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft font-semibold uppercase text-primary ring-1 ring-primary/10',
        size === 'lg' ? 'size-20 text-2xl' : 'size-14 text-base',
        className,
      )}
    >
      {showImage ? (
        <img
          alt=""
          className="size-full object-cover"
          src={photoUrl}
          onError={() => setFailedUrl(photoUrl)}
        />
      ) : (
        candidateInitials(fullName)
      )}
    </span>
  );
}
