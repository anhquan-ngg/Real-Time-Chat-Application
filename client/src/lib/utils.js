import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const colors = ['bg-avatar-rose', 'bg-avatar-yellow', 'bg-avatar-mint', 'bg-avatar-blue'];
export const getColor = (color) => colors[color] ?? 'bg-muted';
