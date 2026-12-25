import { z } from "zod";
import { localDate } from "@/shared/time/zone";

export const INSIGHT_PERIODS = ["week", "day"] as const;
/** Kỳ có ngày `date`; không gửi thì là hôm nay. */
export const insightsQuery = z.strictObject({ period: z.enum(INSIGHT_PERIODS, "Chọn tuần hoặc ngày.").default("week"), date: localDate.optional() });
export type InsightsQuery = z.output<typeof insightsQuery>;
