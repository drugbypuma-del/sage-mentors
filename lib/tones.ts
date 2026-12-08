// Semantic colors. Full class strings so Tailwind can find them.
export const TONES = {
  chat: { soft: "bg-chat-soft", ink: "text-chat", solid: "bg-chat", border: "border-chat", hover: "hover:border-chat" },
  files: { soft: "bg-files-soft", ink: "text-files", solid: "bg-files", border: "border-files", hover: "hover:border-files" },
  tasks: { soft: "bg-tasks-soft", ink: "text-tasks", solid: "bg-tasks", border: "border-tasks", hover: "hover:border-tasks" },
  video: { soft: "bg-video-soft", ink: "text-video", solid: "bg-video", border: "border-video", hover: "hover:border-video" },
  cal: { soft: "bg-cal-soft", ink: "text-cal", solid: "bg-cal", border: "border-cal", hover: "hover:border-cal" },
  ai: { soft: "bg-ai-soft", ink: "text-ai", solid: "bg-ai", border: "border-ai", hover: "hover:border-ai" },
} as const;

export type Tone = keyof typeof TONES;
