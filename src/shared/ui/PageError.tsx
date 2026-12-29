"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "./Button";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";

/** What a screen shows when it broke. The bar around it stays, so that the other screens can still be opened. */
export function PageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="mx-auto grid w-full max-w-md py-10">
      <Card>
        <EmptyState heading icon={<TriangleAlert />} title="Trang này vừa gặp lỗi" description="Dữ liệu đã lưu vẫn còn. Tải lại trang để thử lần nữa."
          action={<Button variant="primary" onClick={() => location.reload()}><RotateCw aria-hidden />Tải lại trang</Button>} />
      </Card>
    </div>
  );
}
