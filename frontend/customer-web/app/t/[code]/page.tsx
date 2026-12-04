import { redirect } from "next/navigation";

/**
 * Hỗ trợ đường dẫn QR rút gọn dạng `/t/BBQ-A01` -> tự động chuyển về `/?table=BBQ-A01`
 */
export default async function ShortTableQrRedirectPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleaned = decodeURIComponent(code || "").trim();
  if (!cleaned) {
    redirect("/");
  }
  redirect(`/?table=${encodeURIComponent(cleaned)}`);
}
