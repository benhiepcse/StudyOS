import { redirect } from "next/navigation";

/** What was in the Inbox are tasks without a subject and a due date. The old address leads to them. */
export default function InboxPage() {
  redirect("/tasks?status=inbox");
}
