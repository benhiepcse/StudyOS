import { ModalPanel, type ModalProps } from "./ModalPanel";

/** A decision or a short form that blocks the page. Escape, the dimmed page and the close button all close it. */
export function Dialog(props: ModalProps) {
  return <ModalPanel {...props} />;
}
