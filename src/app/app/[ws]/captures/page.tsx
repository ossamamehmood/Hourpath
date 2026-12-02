import { redirect } from "next/navigation";

/** Captures now live on the Timeline, next to the time and activity they belong to. */
export default async function CapturesPage({ params, searchParams }: PageProps<"/app/[ws]/captures">) {
  const { ws } = await params;
  const sp = await searchParams;
  const member = typeof sp.member === "string" && /^[0-9a-f-]{36}$/i.test(sp.member) ? `&member=${sp.member}` : "";
  redirect(`/app/${ws}/timeline?${member.slice(1)}`);
}
