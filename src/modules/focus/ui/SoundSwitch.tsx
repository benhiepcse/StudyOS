"use client";

import { useState } from "react";
import { Switch } from "@/shared/ui/Switch";
import { allowSound, ring, setSoundOn, soundOn } from "../device";

/** The sound at the end of a session, on this device. Turning it on lets it be heard. */
export function SoundSwitch() {
  const [on, setOn] = useState(soundOn);
  return <Switch label="Âm báo khi hết giờ" checked={on} onCheckedChange={(next) => { setSoundOn(next); setOn(next); if (next) { allowSound(); setTimeout(() => ring(), 60); } }} />;
}
