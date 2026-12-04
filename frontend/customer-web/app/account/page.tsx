import Link from "next/link";
import { AccountView } from "@/components/account-view";

export default function AccountPage() {
  return <AccountView browseLink={<Link className="account-browse" href="/">Khám phá thực đơn <span aria-hidden>›</span></Link>} />;
}
