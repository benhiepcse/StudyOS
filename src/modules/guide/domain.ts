import { plain } from "@/shared/text";
import { ARTICLES } from "./definitions";

/** Một chỗ trên màn hình mà "Chỉ cho tôi" dừng lại. `target` là `data-guide-id` của phần được khoanh sáng. */
export interface TourStep {
  page?: string;
  target?: string;
  title: string;
  /** Phần này là gì, dùng khi nào. */
  text: string;
  /** Từng cách dùng và điều cần để ý. Không ghi thì lấy của cùng phần đó trong pages.ts. */
  more?: string[];
}

/** Một bước của bài. Tên nút đặt giữa hai dấu ** thì in đậm, trừ trong `title`. */
export interface Step {
  /** Việc phải làm. */
  title: string;
  /** Làm ở đâu, nhập gì, vì sao. */
  how: string;
  /** Làm đúng thì màn hình có gì. */
  see?: string;
  /** Không giống vậy, hay lỡ làm sai thì sao. */
  stuck?: string;
}

export type GroupId = "start" | "plan" | "study" | "hub" | "timer" | "account";
export interface Article {
  id: string;
  group: GroupId;
  title: string;
  /** Bài này giúp làm được gì. */
  intro: string;
  steps: Step[];
  /** Điều nên biết thêm. */
  notes?: string[];
  /** Từ khác mà người dùng có thể gõ khi tìm. */
  also?: string;
  /** Trang mà bài nói tới: để gợi ý đúng bài, và cho nút mở trang. */
  page: string;
  tour?: TourStep[];
  /** Tăng khi "Chỉ cho tôi" đổi nhiều đến mức nên xem lại từ đầu. */
  version?: number;
  /** false: bài không có ảnh chụp. */
  shot?: false;
}

export const GROUPS: { id: GroupId; label: string }[] = [
  { id: "start", label: "Bắt đầu" }, { id: "plan", label: "Kế hoạch" }, { id: "study", label: "Học tập" },
  { id: "hub", label: "Nhóm" }, { id: "timer", label: "Timer và Thống kê" }, { id: "account", label: "Tài khoản" },
];

export const INTRO = "lam-quen";
export const articleOf = (id: string) => ARTICLES.find((article) => article.id === id);
export const versionOf = (article: Pick<Article, "version">) => article.version ?? 1;

/** Mọi từ đã gõ phải có trong bài, có dấu hay không đều được. Khớp ở tên bài thì lên trước. */
export function search(typed: string, articles: Article[] = ARTICLES): Article[] {
  const words = plain(typed).split(" ").filter(Boolean);
  if (!words.length) return articles;
  const rank = (article: Article) => {
    const title = plain(article.title), all = plain([article.title, article.also, article.intro, ...article.steps.flatMap(({ title: name, how, see = "", stuck = "" }) => [name, how, see, stuck]), ...(article.notes ?? [])].join(" ").replaceAll("**", ""));
    if (!words.every((word) => all.includes(word))) return 0;
    return words.every((word) => title.includes(word)) ? 3 : words.every((word) => `${title} ${plain(article.also ?? "")}`.includes(word)) ? 2 : 1;
  };
  return articles.map((article) => ({ article, rank: rank(article) })).filter((found) => found.rank).sort((a, b) => b.rank - a.rank).map((found) => found.article);
}

/** Các bài về trang mà người dùng vừa đứng. */
export const articlesFor = (path: string) => ARTICLES.filter(({ page }) => path === page || path.startsWith(`${page}/`));

export type GuideStatus = "started" | "completed" | "skipped";
export interface ProgressDTO { guideId: string; version: number; step: number; status: GuideStatus }
