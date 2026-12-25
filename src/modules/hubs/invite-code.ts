/** Mã trong chữ người dùng dán vào: cả link, hoặc chỉ mã. Đủ 26 ký tự thì trả mã, không thì `null`. Server vẫn tự kiểm tra lại. */
export function codeFrom(text: string): string | null {
  const link = /\/join\/([a-z2-7]{26})(?![a-z2-7])/i.exec(text); // có thể còn chữ khác ở sau: dán cả tin nhắn mời
  if (link) return link[1]!.toLowerCase();
  const last = /\/join\/([^/?#]+)/.exec(text)?.[1] ?? text;
  const code = last.replace(/[\s-]/g, "").toLowerCase();
  return /^[a-z2-7]{26}$/.test(code) ? code : null;
}
