/** Chữ để so khi tìm: không dấu, không hoa, chỉ còn chữ, số, + và -. Gõ "dai so" tìm được "Đại số". */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^\p{L}\p{N}+-]+/gu, " ").trim();
