"use client";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, CaseSensitive, Italic, List, ListChecks, ListOrdered, ListPlus, Strikethrough } from "lucide-react";
import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuCheckboxItem, MenuSeparator } from "@/shared/ui/Menu";
import { EMPTY_BODY, type NoteNode } from "../domain";
import "./notes.css";

// The only file that loads the editor, so that it comes with the first note that is opened and not with the page.

const EXTENSIONS = [
  StarterKit.configure({ heading: { levels: [1, 2] }, blockquote: false, code: false, codeBlock: false, horizontalRule: false, link: false, underline: false, trailingNode: false }),
  TaskList,
  TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => `Xong: ${node.firstChild?.textContent || "việc chưa có tên"}` } }),
  Placeholder.configure({ placeholder: "Tên ghi chú" }),
];

export interface NoteTextProps {
  /** Read once. A newer copy goes in through `editor`. */
  first: NoteNode | null;
  editable: boolean;
  autoFocus: boolean;
  onChange: (body: NoteNode) => void;
  onBlur: () => void;
  onTask: (line: string) => void;
  /** Lets the note put another text in. */
  editorRef: Ref<{ show: (body: NoteNode) => void }>;
  /** At the end of the row of buttons. */
  children?: ReactNode;
}

export function NoteText({ first, editable, autoFocus, onChange, onBlur, onTask, editorRef, children }: NoteTextProps) {
  const editor = useEditor({
    extensions: EXTENSIONS, content: first ?? EMPTY_BODY, editable, injectCSS: false, immediatelyRender: false, shouldRerenderOnTransaction: false,
    autofocus: autoFocus && "end",
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": "Nội dung ghi chú" } },
    onUpdate: ({ editor }) => onChange(editor.getJSON() as NoteNode),
    onBlur,
  });
  useEffect(() => { editor?.setEditable(editable, false); }, [editor, editable]);
  useEffect(() => {
    const target = editorRef as { current: unknown };
    target.current = editor && {
      show(body: NoteNode) {
        const { from, to } = editor.state.selection;
        editor.chain().setContent(body, { emitUpdate: false }).setTextSelection({ from: Math.min(from, editor.state.doc.content.size), to: Math.min(to, editor.state.doc.content.size) }).run();
      },
    };
    return () => { target.current = null; };
  }, [editor, editorRef]);
  return (
    <>
      <div className="flex shrink-0 items-center gap-1.5 border-b border-(--separator) px-3 py-2">
        {editor && editable && <Tools editor={editor} onTask={onTask} />}
        <div className="ml-auto flex items-center gap-1.5">{children}</div>
      </div>
      {/* A press under the last line goes on there, as on paper. */}
      <div className="note-text min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 md:px-8 lg:px-10" onMouseDown={(e) => { if (e.target === e.currentTarget && editable) { e.preventDefault(); editor?.commands.focus("end"); } }}>
        <EditorContent editor={editor} className="mx-auto h-full max-w-[680px]" />
      </div>
    </>
  );
}

function Tools({ editor, onTask }: { editor: Editor; onTask: (line: string) => void }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h1: e.isActive("heading", { level: 1 }), h2: e.isActive("heading", { level: 2 }), bold: e.isActive("bold"), italic: e.isActive("italic"), strike: e.isActive("strike"),
      bullets: e.isActive("bulletList"), numbers: e.isActive("orderedList"), checks: e.isActive("taskList"), line: e.state.selection.$from.parent.textContent.trim(),
    }),
  });
  const run = () => editor.chain().focus();
  // A command from the menu waits until the menu has closed: a style for what is typed next is lost when the focus moves.
  const picked = useRef<(() => void) | null>(null), pick = (command: () => void) => { picked.current = command; };
  // Pressing a button must not take the cursor out of the text: a phone would close its keyboard.
  const stay = { onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  return (
    <div role="toolbar" aria-label="Định dạng" className="flex items-center gap-1.5">
      <Menu trigger={<IconButton label="Kiểu chữ"><CaseSensitive aria-hidden /></IconButton>} onClosed={(e) => { if (!picked.current) return; e.preventDefault(); editor.view.focus(); picked.current(); picked.current = null; }}>
        <MenuCheckboxItem checked={on.h1} onCheckedChange={() => pick(() => run().toggleHeading({ level: 1 }).run())}><span className="text-lg font-bold">Tiêu đề</span></MenuCheckboxItem>
        <MenuCheckboxItem checked={on.h2} onCheckedChange={() => pick(() => run().toggleHeading({ level: 2 }).run())}><span className="font-bold">Đề mục</span></MenuCheckboxItem>
        <MenuCheckboxItem checked={!on.h1 && !on.h2} onCheckedChange={() => pick(() => run().setParagraph().run())}>Nội dung</MenuCheckboxItem>
        <MenuSeparator />
        <MenuCheckboxItem checked={on.bold} onCheckedChange={() => pick(() => run().toggleBold().run())}><b>Đậm</b></MenuCheckboxItem>
        <MenuCheckboxItem checked={on.italic} onCheckedChange={() => pick(() => run().toggleItalic().run())}><i>Nghiêng</i></MenuCheckboxItem>
        <MenuCheckboxItem checked={on.strike} onCheckedChange={() => pick(() => run().toggleStrike().run())}><s>Gạch ngang</s></MenuCheckboxItem>
      </Menu>
      <span className="hidden gap-1.5 xl:flex">
        <IconButton label="Đậm" active={on.bold} {...stay} onClick={() => run().toggleBold().run()}><Bold aria-hidden /></IconButton>
        <IconButton label="Nghiêng" active={on.italic} {...stay} onClick={() => run().toggleItalic().run()}><Italic aria-hidden /></IconButton>
        <IconButton label="Gạch ngang" active={on.strike} {...stay} onClick={() => run().toggleStrike().run()}><Strikethrough aria-hidden /></IconButton>
      </span>
      <IconButton label="Danh sách việc" active={on.checks} {...stay} onClick={() => run().toggleTaskList().run()}><ListChecks aria-hidden /></IconButton>
      <IconButton label="Danh sách" active={on.bullets} {...stay} onClick={() => run().toggleBulletList().run()}><List aria-hidden /></IconButton>
      <IconButton label="Danh sách số" active={on.numbers} {...stay} onClick={() => run().toggleOrderedList().run()} className="max-sm:hidden"><ListOrdered aria-hidden /></IconButton>
      <IconButton label="Tạo task từ dòng này" disabled={!on.line} {...stay} onClick={() => onTask(on.line)}><ListPlus aria-hidden /></IconButton>
    </div>
  );
}
