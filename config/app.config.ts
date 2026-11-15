export const APP_CONFIG = {
  // Open ride/parcel requests auto-expire after this many minutes (server-enforced).
  requestExpiryMinutes: 10,
  // Moments expire 24h after creation.
  momentExpiryHours: 24,
  // Story viewer timing.
  momentPhotoSeconds: 5,
  momentVideoMaxSeconds: 15,
  // Notification fan-out categories (backend trigger mirrors these).
  notifyCategories: ["ride", "parcel", "moment", "post"] as const,
  // Realtime / map.
  locationPublishIntervalMs: 2500,
  markerAnimationIntervalMs: 1200,
  // Media compression targets.
  imageMaxDimension: 1280,
  imageQuality: 0.7,
  videoMaxSeconds: 15,
} as const;

export type NotifyCategory = (typeof APP_CONFIG.notifyCategories)[number];