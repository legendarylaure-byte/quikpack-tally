export const DATE_PRESETS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "thisWeek", label: "This week" },
  { value: "lastWeek", label: "Last week" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "last3Months", label: "Last 3 months" },
  { value: "last6Months", label: "Last 6 months" },
  { value: "last12Months", label: "Last 12 months" },
  { value: "thisYear", label: "This year" },
  { value: "lastYear", label: "Last year" },
  { value: "custom", label: "Custom range" },
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number]["value"];

export interface DateRange {
  from?: string;
  to?: string;
}

export function isDatePreset(value: string | null | undefined): value is DatePreset {
  return DATE_PRESETS.some((preset) => preset.value === value);
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const targetMonth = result.getMonth() + months;
  const firstOfTarget = new Date(result.getFullYear(), targetMonth, 1);
  const lastDay = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0,
  ).getDate();
  firstOfTarget.setDate(Math.min(result.getDate(), lastDay));
  return firstOfTarget;
}

function startOfWeek(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset);
  return result;
}

export function resolveDatePreset(
  preset: DatePreset | string | null | undefined,
  now = new Date(),
): DateRange {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case "today":
      return { from: toIsoDate(today), to: toIsoDate(today) };
    case "yesterday": {
      const yesterday = addDays(today, -1);
      return { from: toIsoDate(yesterday), to: toIsoDate(yesterday) };
    }
    case "last7":
      return { from: toIsoDate(addDays(today, -6)), to: toIsoDate(today) };
    case "thisWeek":
      return { from: toIsoDate(startOfWeek(today)), to: toIsoDate(today) };
    case "lastWeek": {
      const start = addDays(startOfWeek(today), -7);
      return { from: toIsoDate(start), to: toIsoDate(addDays(start, 6)) };
    }
    case "thisMonth":
      return {
        from: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)),
        to: toIsoDate(today),
      };
    case "lastMonth": {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: toIsoDate(start), to: toIsoDate(end) };
    }
    case "last3Months":
      return { from: toIsoDate(addMonths(today, -3)), to: toIsoDate(today) };
    case "last6Months":
      return { from: toIsoDate(addMonths(today, -6)), to: toIsoDate(today) };
    case "last12Months":
      return { from: toIsoDate(addMonths(today, -12)), to: toIsoDate(today) };
    case "thisYear":
      return {
        from: toIsoDate(new Date(today.getFullYear(), 0, 1)),
        to: toIsoDate(today),
      };
    case "lastYear":
      return {
        from: toIsoDate(new Date(today.getFullYear() - 1, 0, 1)),
        to: toIsoDate(new Date(today.getFullYear() - 1, 11, 31)),
      };
    default:
      return {};
  }
}

export function resolveReportDateRange(
  preset: DatePreset | string | null | undefined,
  customFrom?: string | null,
  customTo?: string | null,
  now = new Date(),
): DateRange {
  if (preset === "custom") {
    return {
      ...(customFrom ? { from: customFrom } : {}),
      ...(customTo ? { to: customTo } : {}),
    };
  }
  return resolveDatePreset(preset, now);
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function recordDateInRange(
  value: unknown,
  range: DateRange,
): boolean {
  const date = isIsoDate(value) ? value : "";
  if (!date) {
    return false;
  }
  if (range.from && date < range.from) {
    return false;
  }
  if (range.to && date > range.to) {
    return false;
  }
  return true;
}
