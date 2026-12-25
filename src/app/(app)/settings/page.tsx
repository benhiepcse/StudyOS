import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BandsForm } from "@/modules/grades/ui/BandsForm";
import { getProfile } from "@/modules/identity/service";
import { ChangePasswordForm } from "@/modules/identity/ui/ChangePasswordForm";
import { MotionSetting } from "@/modules/identity/ui/settings/MotionSetting";
import { ProfileForm } from "@/modules/identity/ui/settings/ProfileForm";
import { ThemeSetting } from "@/modules/identity/ui/settings/ThemeSetting";
import { HoursForm } from "@/modules/scheduling/ui/HoursForm";
import { SignOutButton } from "@/modules/identity/ui/SignOutButton";
import { requireUser } from "@/shared/auth/session";
import { withActor } from "@/shared/db/client";
import { Card } from "@/shared/ui/Card";
import { PageHeader } from "@/shared/ui/shell/PageHeader";

export const metadata: Metadata = { title: "Cài đặt · StudyOS" };

export default async function SettingsPage() {
  const { id, email } = await requireUser();
  const profile = await withActor(id, getProfile);
  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Part id="gio-hoc" title="Giờ học của tôi" note="App chỉ đề xuất lịch trong những giờ này."><HoursForm /></Part>
        <div className="grid gap-4">
          <Part title="Hồ sơ"><ProfileForm userId={id} initial={profile} /></Part>
          <Part title="Giao diện" note="Chỉ áp dụng trên thiết bị này."><div className="grid gap-5"><ThemeSetting /><MotionSetting /></div></Part>
          <Part title="Tài khoản" note={`Bạn đang đăng nhập bằng ${email}.`}><SignOutButton /></Part>
        </div>
        <div className="grid gap-4">
          <Part id="muc-diem" title="Mức điểm" note="Để dự đoán điểm và xếp mức ở trang Điểm."><BandsForm /></Part>
          <Part title="Đổi mật khẩu"><ChangePasswordForm email={email} /></Part>
        </div>
      </div>
    </>
  );
}

function Part({ id, title, note, children }: { id?: string; title: string; note?: string; children: ReactNode }) {
  return (
    <Card id={id} className="p-6">
      <h2 className="text-lg leading-7 font-bold">{title}</h2>
      {note && <p className="mt-0.5 text-sm wrap-anywhere text-(--text-2)">{note}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}
