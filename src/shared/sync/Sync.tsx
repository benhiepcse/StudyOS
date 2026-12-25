"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { leaveForOther } from "@/shared/http/client";
import { startSync } from "./client";

/** Tải lại dữ liệu đang xem khi nó đổi ở máy khác. `rev` là số server đọc lúc dựng trang. */
export function Sync({ userId, rev: current }: { userId: string; rev: number }) {
  const [rev] = useState(current); // router.refresh() đưa số mới xuống, nhưng kênh đang mở không cần mở lại
  const queries = useQueryClient(), router = useRouter();
  useEffect(() => startSync({
    userId,
    rev,
    onChange: () => {
      void queries.invalidateQueries();
      router.refresh(); // tên, múi giờ và ngày đầu tuần nằm trong layout do server dựng
    },
    // Trang này là của người trước. Lưu tiếp ở đây sẽ ghi vào tài khoản của người mới đăng nhập.
    onOtherPerson: leaveForOther,
  }), [queries, router, userId, rev]);
  return null;
}
