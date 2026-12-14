import type { Attachment } from "./attachments";
import type { ChannelId } from "./channels";
import type { AssigneeChoice, MemberName, PartnerName } from "./team";

export type TaskStatus = "todo" | "doing" | "done";
export type FileKind = "doc" | "sheet" | "slides" | "folder" | "pdf" | "link";
export type CheckinStatus = "on_track" | "needs_help" | "waiting";

export interface Message {
  id: string;
  channel: ChannelId;
  parent_id: string | null;
  user_id: string;
  author_email: string;
  body: string;
  /** Files attached to the message. Older messages may not have this. */
  attachments?: Attachment[] | null;
  created_at: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  assignee: MemberName | null;
  status: TaskStatus;
  due_date: string | null;
  source: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface PinnedFile {
  id: string;
  label: string;
  url: string;
  kind: FileKind;
  approved: boolean;
  drive_file_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface MeetingNote {
  id: string;
  title: string;
  body: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CosPriority {
  id: string;
  user_id: string;
  day: string;
  slot: 1 | 2 | 3;
  title: string;
  done: boolean;
  updated_by_name: string | null;
  updated_at: string;
}

export interface CosNote {
  id: string;
  user_id: string;
  kind: "brain_dump" | "organized" | "checkin" | "pulse";
  partner: PartnerName | null;
  status: CheckinStatus | null;
  body: string;
  next_step: string | null;
  author_name: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface CosDecision {
  id: string;
  title: string;
  details: string | null;
  decided_by_name: string | null;
  created_by: string;
  created_at: string;
}

export interface DraftTask {
  title: string;
  assignee: AssigneeChoice | null;
  due_date: string | null;
}

export interface OrganizedDump {
  action_items: string[];
  partner_followups: { partner: PartnerName; item: string }[];
  parking_lot: string[];
}

export type AIThreadVisibility = "personal" | "team";

export interface AIThread {
  id: string;
  title: string;
  visibility: AIThreadVisibility;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface AIMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  model_label: string | null;
  sender_name: string | null;
  created_at: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  location_or_link: string | null;
  created_by: string;
  created_by_name: string | null;
  attendee_emails: string[];
  google_event_id: string | null;
  google_event_url: string | null;
  created_at: string;
}
