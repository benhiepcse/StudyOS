"use client";

import { Archive, Copy, Ellipsis, ListFilter, Pencil, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { IconButton } from "@/shared/ui/IconButton";
import { Checkbox } from "@/shared/ui/Checkbox";
import { Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuSeparator } from "@/shared/ui/Menu";
import type { ModalProps } from "@/shared/ui/ModalPanel";
import { Popover } from "@/shared/ui/Popover";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { Sheet } from "@/shared/ui/Sheet";
import { SidePanel } from "@/shared/ui/SidePanel";
import { Switch } from "@/shared/ui/Switch";
import { toast } from "@/shared/ui/Toast";
import { Tooltip } from "@/shared/ui/Tooltip";
import { COURSES } from "./FormsDemo";
import { Row, Section } from "./Section";

export function OverlaysDemo() {
  const [adding, setAdding] = useState(false);
  const [sheet, setSheet] = useState(false), [side, setSide] = useState(false), sideButton = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const card = useRef<HTMLElement>(null);
  const [showDone, setShowDone] = useState(true);

  return (
    <Section title="Lớp nổi" note="Hộp thoại, sheet, menu và thông báo. Nhấn Esc để đóng; con trỏ bàn phím trở về nút vừa mở.">
      <Card ref={card} className="grid gap-6">
        <Row title="Hộp thoại và sheet">
          <Button variant="primary" onClick={() => setAdding(true)}>Thêm task</Button>
          <Button onClick={() => setSheet(true)}>Thêm môn học</Button>
          <Button ref={sideButton} onClick={() => setSide(true)}>Mở khung bên phải</Button>
          <Button variant="danger" onClick={() => setDeleting(true)}>Xóa task</Button>
        </Row>
        <Row title="Menu, popover và chú thích">
          <Menu trigger={<IconButton label="Tùy chọn task"><Ellipsis aria-hidden /></IconButton>}>
            <MenuLabel>Báo cáo thí nghiệm</MenuLabel>
            <MenuItem icon={<Pencil aria-hidden />} shortcut="E" onSelect={() => setAdding(true)}>Sửa</MenuItem>
            <MenuItem icon={<Copy aria-hidden />} shortcut="Ctrl+D">Nhân bản</MenuItem>
            <MenuCheckboxItem checked={showDone} onCheckedChange={setShowDone}>Hiện task đã xong</MenuCheckboxItem>
            <MenuItem icon={<Archive aria-hidden />} disabled>Lưu trữ</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setDeleting(true)}>Xóa</MenuItem>
          </Menu>
          <Popover trigger={<Button><ListFilter aria-hidden />Bộ lọc</Button>} title="Lọc task" description="Áp dụng cho danh sách và lịch." doneLabel="Xong">
            <Select label="Môn học" options={COURSES} defaultValue="calc" />
            <Switch label="Chỉ task sắp đến hạn" defaultChecked />
            <Switch label="Hiện task của nhóm" />
          </Popover>
          <Tooltip label="Thêm nhanh vào Inbox" shortcut="Q"><Button>Rê chuột vào đây</Button></Tooltip>
        </Row>
        <Row title="Thông báo">
          <Button onClick={() => toast({ title: "Đã lưu task", description: "Hạn nộp: 23:59 hôm nay", tone: "success" })}>Đã lưu</Button>
          <Button onClick={() => toast({ title: "Đã xóa task", action: { label: "Hoàn tác", onClick: () => toast({ title: "Đã khôi phục task" }) } })}>
            Có nút hoàn tác
          </Button>
          <Button onClick={() => toast({ title: "Chưa lưu được", description: "Mất mạng. Bản nháp vẫn còn trên máy.", tone: "error" })}>Báo lỗi</Button>
        </Row>
      </Card>

      <AddTask open={adding} onOpenChange={setAdding} />
      <AddCourse open={sheet} onOpenChange={setSheet} returnFocus={card} />
      <SidePanel open={side} onClose={() => setSide(false)} label="Báo cáo thí nghiệm" about="demo" onClosed={() => sideButton.current?.focus()}>
        <div className="grid gap-3 p-6">
          <h3 className="text-[22px] font-bold">Báo cáo thí nghiệm</h3>
          <p className="text-sm">Trang bên cạnh vẫn dùng được. Trên điện thoại, khung che cả trang.</p>
          <div><Button onClick={() => setSide(false)}>Đóng</Button></div>
        </div>
      </SidePanel>
      <Dialog open={deleting} onOpenChange={setDeleting} title="Xóa task này?"
        description="“Báo cáo thí nghiệm con lắc” sẽ vào thùng rác. Bạn khôi phục được trong 30 ngày."
        footer={<>
          <Button onClick={() => setDeleting(false)}>Hủy</Button>
          <Button variant="danger" onClick={() => { setDeleting(false); toast({ title: "Đã xóa task" }); }}>Xóa</Button>
        </>} />
    </Section>
  );
}

type OpenState = Pick<ModalProps, "open" | "onOpenChange" | "returnFocus">;

function AddTask({ open, onOpenChange }: OpenState) {
  const [error, setError] = useState<string>();
  const change = (next: boolean) => { setError(undefined); onOpenChange(next); };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!new FormData(event.currentTarget).get("name")) return setError("Nhập tên task để lưu.");
    change(false);
    toast({ title: "Đã lưu task", tone: "success" });
  };
  return (
    <Dialog open={open} onOpenChange={change} title="Thêm task" description="Chỉ cần tên. Phần còn lại điền sau cũng được."
      footer={<><Button onClick={() => change(false)}>Hủy</Button><Button variant="primary" type="submit" form="add-task">Lưu task</Button></>}>
      <form id="add-task" onSubmit={save} noValidate className="grid gap-4">
        <Field label="Tên task" name="name" placeholder="Ví dụ: Làm bài tập chương 5" error={error} autoComplete="off" />
        <Select label="Môn học" name="course" options={COURSES} placeholder="Chọn môn" />
        <Field label="Hạn nộp" name="due" type="date" defaultValue="2026-12-28" />
        <Checkbox label="Nhắc tôi trước 1 ngày" defaultChecked />
      </form>
    </Dialog>
  );
}

function AddCourse({ open, onOpenChange, returnFocus }: OpenState) {
  const [kind, setKind] = useState("theory");
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} returnFocus={returnFocus} title="Thêm môn học"
      footer={<>
        <Button onClick={close}>Hủy</Button>
        <Button variant="primary" onClick={() => { close(); toast({ title: "Đã thêm môn học", tone: "success" }); }}>Thêm môn</Button>
      </>}>
      <Field label="Tên môn" defaultValue="Xác suất thống kê" />
      <Field label="Giảng đường" placeholder="Ví dụ: B4-302" />
      <Segmented label="Loại lớp" value={kind} onValueChange={setKind}
        options={[{ value: "theory", label: "Lý thuyết" }, { value: "lab", label: "Thực hành" }]} />
      <Switch label="Thêm vào lịch hằng tuần" defaultChecked />
    </Sheet>
  );
}
