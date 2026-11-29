import type { Metadata } from "next";
import { VideoRoom } from "./VideoRoom";

export const metadata: Metadata = { title: "Video Room" };

export default function VideoPage() {
  return <VideoRoom />;
}
