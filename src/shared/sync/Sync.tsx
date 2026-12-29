"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { leaveForOther } from "@/shared/http/client";
import { startSync } from "./client";

/** Tải lại dữ liệu đang xem khi nó đổi ở máy khác. `rev` và `profile` là số server đọc lúc dựng trang. */
export function Sync({ userId, rev: current, profile }: { userId: string; rev: number; profile: number }) {
  const [rev] = useState(current); // router.refresh() đưa số mới xuống, nhưng kênh đang mở không cần mở lại
  const queries = useQueryClient(), router = useRouter();
  const shown = useRef(profile);
  useEffect(() => { shown.current = profile; }, [profile]);
  useEffect(() => startSync({
    userId,
    rev,
    onChange: (state) => {
      void queries.invalidateQueries();
      // Tên, múi giờ và ngày đầu tuần nằm trong layout do server dựng. Dựng lại cả trang tốn hơn mọi thứ khác, nên chỉ khi chúng đổi.
      if (state.profile !== shown.current) {
        shown.current = state.profile;
        router.refresh();
      }
    },
    // Trang này là của người trước. Lưu tiếp ở đây sẽ ghi vào tài khoản của người mới đăng nhập.
    onOtherPerson: leaveForOther,
  }), [queries, router, userId, rev]);
  return null;
}
