/**
 * FILE: account/page.tsx
 * VAI TRÒ: Trang tài khoản thành viên của khách hàng trên web.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng thành viên/tích điểm; render component AccountView (components/account-view.tsx) kèm nút quay về thực đơn.
 */

import Link from "next/link";
import { AccountView } from "@/components/account-view";

/**
 * Component trang Tài khoản (/account): hiển thị giao diện đăng nhập/hồ sơ thành viên và liên kết về trang chủ.
 */
export default function AccountPage() {
  return <AccountView browseLink={<Link className="account-browse" href="/">Khám phá thực đơn <span aria-hidden>›</span></Link>} />;
}
