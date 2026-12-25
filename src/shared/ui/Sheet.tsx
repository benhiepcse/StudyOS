"use client";

import { ModalPanel, type ModalProps } from "./ModalPanel";
import { useWide } from "./useWide";

/** Longer forms: a sheet from the bottom on a phone, which can be pulled down to close, and a dialog from 768 px. */
export function Sheet(props: ModalProps) {
  return <ModalPanel {...props} sheet={!useWide()} />;
}
