/** Chrome vẫn liệt kê vài múi giờ bằng tên cũ. Hồ sơ dùng tên hiện hành của IANA. */
const RENAMED: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

export interface ZoneOption {
  value: string;
  label: string;
  note: string;
  keywords: string;
}

const name = (zone: string, style: "shortOffset" | "longGeneric", now: Date) =>
  new Intl.DateTimeFormat("vi", { timeZone: zone, timeZoneName: style }).formatToParts(now).find((part) => part.type === "timeZoneName")!.value;

/** Mọi múi giờ mà trình duyệt biết, theo tên IANA, kèm độ lệch hiện tại. Luôn có `current`, kể cả khi trình duyệt không liệt kê nó. */
export function zoneOptions(current: string, now = new Date()): ZoneOption[] {
  const zones = new Set([...Intl.supportedValuesOf("timeZone").map((zone) => RENAMED[zone] ?? zone), "UTC", current]);
  return [...zones].sort().map((zone) => ({
    value: zone,
    label: zone,
    note: name(zone, "shortOffset", now),
    keywords: name(zone, "longGeneric", now) + (zone === "Asia/Ho_Chi_Minh" ? " Việt Nam Hà Nội Sài Gòn" : ""),
  }));
}
