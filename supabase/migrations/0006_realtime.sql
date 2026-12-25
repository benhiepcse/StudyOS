-- Kênh đồng bộ: mỗi người chỉ nghe được kênh "user:{mã của mình}". Tín hiệu do app.bump_revision gửi.
-- Chỉ có quyền đọc: không có policy INSERT nên trình duyệt không phát được gì vào kênh nào.
create policy sync_own_channel on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'user:' || (select auth.uid()));
