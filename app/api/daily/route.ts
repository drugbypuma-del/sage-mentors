import { NextResponse } from "next/server";
import { getTeamUser } from "@/lib/supabase/server";
import { isChiefEmail, nameForEmail } from "@/lib/team";

export const dynamic = "force-dynamic";

const ROOM_NAME = "sage-mentors-team";
const DAILY = "https://api.daily.co/v1";

/** Gets (or creates) the private team room and returns a personal join token. */
export async function POST() {
  const { user } = await getTeamUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const key = process.env.DAILY_API_KEY;
  if (!key) return NextResponse.json({ error: "The video key is missing (DAILY_API_KEY)." }, { status: 500 });

  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  try {
    let roomRes = await fetch(`${DAILY}/rooms/${ROOM_NAME}`, { headers, cache: "no-store" });
    if (roomRes.status === 404) {
      roomRes = await fetch(`${DAILY}/rooms`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: ROOM_NAME,
          privacy: "private",
          properties: { enable_chat: true, enable_screenshare: true },
        }),
      });
    }
    if (!roomRes.ok) {
      console.error("Daily room error", roomRes.status, (await roomRes.text().catch(() => "")).slice(0, 300));
      return NextResponse.json(
        { error: roomRes.status === 401 ? "The video key was not accepted. Check DAILY_API_KEY." : "Could not open the video room." },
        { status: 502 },
      );
    }
    const room = (await roomRes.json()) as { url: string };

    const tokenRes = await fetch(`${DAILY}/meeting-tokens`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        properties: {
          room_name: ROOM_NAME,
          user_name: nameForEmail(user.email),
          is_owner: isChiefEmail(user.email),
          exp: Math.floor(Date.now() / 1000) + 4 * 60 * 60,
        },
      }),
    });
    if (!tokenRes.ok) {
      console.error("Daily token error", tokenRes.status, (await tokenRes.text().catch(() => "")).slice(0, 300));
      return NextResponse.json({ error: "Could not get you into the room. Please try again." }, { status: 502 });
    }
    const { token } = (await tokenRes.json()) as { token: string };

    return NextResponse.json({ url: room.url, token });
  } catch {
    return NextResponse.json({ error: "Could not reach the video service. Please try again." }, { status: 502 });
  }
}
