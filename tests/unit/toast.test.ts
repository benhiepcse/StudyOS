import { expect, test, vi } from "vitest";
import { closeToast, removeToast, subscribeToasts, toast, toastItems } from "@/shared/ui/toastStore";

test("toasts are listed in order, at most three, and leave in two steps", () => {
  const changed = vi.fn();
  const stop = subscribeToasts(changed);
  for (const title of ["một", "hai", "ba", "bốn"]) toast({ title });
  expect(toastItems().map((t) => t.title)).toEqual(["hai", "ba", "bốn"]);
  expect(changed).toHaveBeenCalledTimes(4);

  const { id } = toastItems()[0]!;
  closeToast(id);
  expect(toastItems()[0]).toMatchObject({ title: "hai", open: false }); // still there for its exit animation
  removeToast(id);
  expect(toastItems().map((t) => t.title)).toEqual(["ba", "bốn"]);

  stop();
  toast({ title: "năm" });
  expect(changed).toHaveBeenCalledTimes(6);
});

test("a full stack drops plain toasts first, then errors, and one with an action last", () => {
  toastItems().forEach((t) => removeToast(t.id));
  const action = { label: "Hoàn tác", onClick: () => {} };
  const titles = () => toastItems().map((t) => t.title);
  toast({ title: "xóa", action });
  toast({ title: "lỗi", tone: "error" });
  toast({ title: "lưu 1", tone: "success" });
  toast({ title: "lưu 2" });
  expect(titles()).toEqual(["xóa", "lỗi", "lưu 2"]);
  toast({ title: "xóa 2", action });
  expect(titles()).toEqual(["xóa", "lỗi", "xóa 2"]);
  toast({ title: "lưu 3" }); // the newest is always shown
  expect(titles()).toEqual(["xóa", "xóa 2", "lưu 3"]);
  toast({ title: "xóa 3", action });
  toast({ title: "xóa 4", action });
  expect(titles()).toEqual(["xóa 2", "xóa 3", "xóa 4"]);
  closeToast(toastItems()[2]!.id); // one that is already leaving goes before all others
  toast({ title: "lưu 4" });
  expect(titles()).toEqual(["xóa 2", "xóa 3", "lưu 4"]);
});
