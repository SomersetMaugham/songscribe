import { deleteExpiredScores } from "@/lib/server/flat";
import { NextResponse } from "next/server";

/** 수명이 지난 Flat 악보를 지운다. vercel.json의 일정이 부른다. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("Authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json({
      ok: true,
      deleted: await deleteExpiredScores(),
    });
  } catch (error) {
    console.error("Failed to delete expired scores:", error);
    return NextResponse.json(
      { error: "Failed to delete expired scores" },
      { status: 500 },
    );
  }
}
