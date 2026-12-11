/**
 * Danh sách icon (tên component lucide-react) và màu preset cho tile ứng dụng.
 * Frontend phải giữ cùng danh sách này trong lib/application-visuals.ts.
 */
export const APPLICATION_ICONS = [
  'Clock3',
  'ClipboardCheck',
  'Building2',
  'UserCog',
  'Wrench',
  'Package',
  'Users',
  'FileText',
  'Calendar',
  'CalendarClock',
  'Truck',
  'ShoppingCart',
  'Wallet',
  'Shield',
  'Settings',
  'Factory',
  'FlaskConical',
  'Boxes',
  'Briefcase',
  'GraduationCap',
  'Mail',
  'Folder',
  'Database',
  'Globe',
  'LayoutGrid',
] as const;

export const APPLICATION_COLORS = [
  'sky',
  'green',
  'orange',
  'blue',
  'purple',
  'red',
  'teal',
  'pink',
] as const;

/** Chỉ cho phép đường dẫn nội bộ ("/home") hoặc http(s). Chặn javascript:, data:... */
export const APPLICATION_URL_PATTERN = /^(\/(?!\/)|https?:\/\/)\S*$/i;
