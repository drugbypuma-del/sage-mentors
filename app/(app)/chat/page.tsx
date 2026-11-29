import type { Metadata } from "next";
import { ChatRoom } from "./ChatRoom";

export const metadata: Metadata = { title: "Team Chat" };

export default function ChatPage() {
  return <ChatRoom />;
}
