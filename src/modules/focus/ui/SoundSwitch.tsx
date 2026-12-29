"use client";

import { Volume2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Switch } from "@/shared/ui/Switch";
import { allowSound, setSoundOn, soundOn, tryRing } from "../device";

/** The sound at the end of a session, on this device, and a button to hear it. */
export function SoundSwitch() {
  const [on, setOn] = useState(soundOn);
  return (
    <div data-guide-id="timer-sound" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <Switch label="Âm báo khi hết giờ" checked={on} onCheckedChange={(next) => { setSoundOn(next); setOn(next); if (next) allowSound(); }} />
      <Button onClick={tryRing}><Volume2 aria-hidden />Nghe thử</Button>
    </div>
  );
}
