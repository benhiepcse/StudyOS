"use client";

import { ArrowRight, Bell, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { CountBadge } from "@/shared/ui/Badge";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { Tooltip } from "@/shared/ui/Tooltip";
import { Row, Section } from "./Section";

export function ButtonsDemo() {
  const [starred, setStarred] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <Section title="Nút" note="Mỗi nhóm chỉ có một nút tím đặc. Các nút còn lại là kính. Nút đang chờ hiện vòng xoay, nút bị khóa thì phẳng và mờ. Tán sắc chỉ có ở kính nhỏ như nút.">
      <div className="grid gap-6">
        <Row title="Kiểu nút, cao 36 px. Nút cuối là liên kết sang trang khác">
          <Button variant="primary"><Plus aria-hidden />Thêm task</Button>
          <Button><Pencil aria-hidden />Sửa</Button>
          <Button variant="danger"><Trash2 aria-hidden />Xóa môn</Button>
          <ButtonLink href="/sign-in" variant="primary">Mở trang đăng nhập<ArrowRight aria-hidden /></ButtonLink>
        </Row>
        <Row title="Cỡ cho cảm ứng, cao 44 px">
          <Button size="touch" variant="primary">Bắt đầu học</Button>
          <Button size="touch" disabled={sent} onClick={() => { setSent(true); setTimeout(() => setSent(false), 2000); }}>Gửi lại mã</Button>
        </Row>
        <Row title="Đang chờ và bị khóa">
          <Button variant="primary" loading={saving} onClick={() => { setSaving(true); setTimeout(() => setSaving(false), 2000); }}>
            Bấm để lưu
          </Button>
          <Button variant="primary" loading>Đang lưu</Button>
          <Button variant="primary" disabled>Nộp bài</Button>
          <Button disabled>Sửa</Button>
        </Row>
        <Row title="Nút icon: thường, có số đếm, đang bật, bị khóa, cỡ cảm ứng">
          <Tooltip label="Sửa task" shortcut="E"><IconButton label="Sửa task"><Pencil aria-hidden /></IconButton></Tooltip>
          <span className="relative">
            <IconButton label="Thông báo"><Bell aria-hidden /></IconButton>
            <CountBadge count={3} label="thông báo mới" />
          </span>
          <IconButton label="Đánh dấu quan trọng" active={starred} onClick={() => setStarred(!starred)}><Star aria-hidden /></IconButton>
          <IconButton label="Xóa task" disabled><Trash2 aria-hidden /></IconButton>
          <IconButton label="Thêm nhanh" size="touch"><Plus aria-hidden /></IconButton>
        </Row>
      </div>
    </Section>
  );
}
