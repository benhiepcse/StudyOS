import { Glass } from "@/shared/glass/Glass";
import type { Material, Module } from "@/shared/glass/materials";
import { Section } from "./Section";

const MATERIALS: { material: Material; name: string; use: string; line: string }[] = [
  { material: "clear", name: "Trong", use: "Nút phụ, nút icon", line: "Giải tích 2, thứ Hai 7:30" },
  { material: "frosted", name: "Mờ", use: "Form, danh sách dài", line: "Báo cáo thí nghiệm con lắc" },
  { material: "tinted", name: "Nhuộm màu", use: "Thẻ theo module", line: "Còn 3 bài tập tuần này" },
  { material: "elevated", name: "Nổi", use: "Hộp thoại, menu, thông báo", line: "Nộp báo cáo lúc 23:59" },
  { material: "interactive", name: "Tương tác", use: "Viên chọn, núm gạt", line: "Nhấn giữ để thấy kính dày lên" },
  { material: "dense", name: "Đặc", use: "Lịch, bảng nhiều chữ", line: "Tuần 12, từ 21 đến 27 tháng 12" },
];

export function MaterialsDemo({ module }: { module: Module }) {
  return (
    <Section title="Vật liệu" note="Sáu loại kính. Nền sau kính cong lại ở mép, còn giữa kính thì yên.">
      <div className="grid gap-5 sm:grid-cols-2">
        {MATERIALS.map(({ material, name, use, line }) => (
          <Glass key={material} data-testid={material} material={material} radius={24} module={module} className="min-h-36 p-5 select-none">
            <h3 className="text-base font-semibold">{name}</h3>
            <p className="text-sm">{line}</p>
            <p className="mt-3 text-[13px] text-(--text-2)">{use}</p>
          </Glass>
        ))}
      </div>
    </Section>
  );
}
