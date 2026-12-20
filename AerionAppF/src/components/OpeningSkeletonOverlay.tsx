import React from 'react';

interface DashboardSkeletonOverlayProps {
  visible: boolean;
  topPadding: number;
  variant?: 'patient' | 'caretaker';
  testID?: string;
}

/**
 * Skeletons removed per design direction in favor of clean, fast,
 * premium ambient fades directly into live content.
 */
export function DashboardSkeletonOverlay(_props: DashboardSkeletonOverlayProps) {
  return null;
}

interface RoleSkeletonOverlayProps {
  visible: boolean;
  testID?: string;
}

export function RoleSkeletonOverlay(_props: RoleSkeletonOverlayProps) {
  return null;
}
