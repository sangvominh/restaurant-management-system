/**
 * FILE: account-view.tsx
 * VAI TRÒ: Giao diện tổng thể trang Tài khoản khách hàng (khu vực thành viên, liên kết khám phá thực đơn, các nhóm tùy chọn cá nhân và hỗ trợ).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng tài khoản thành viên; được gọi bởi app/account/page.tsx và nhúng MemberAccount (components/member-account.tsx).
 */

import { ChevronRight, ClipboardList, MapPin, MessageCircle, ShieldCheck, UserRound } from './reference-icons'
import Link from 'next/link'
import { MemberAccount } from './member-account'
import type { ReactNode } from 'react'

const accountOptions = [
  { icon: UserRound, label: 'Thông tin cá nhân', description: 'Quản lý thông tin của bạn' },
  { icon: ClipboardList, label: 'Lịch sử đơn hàng', description: 'Xem lại những món bạn đã chọn' },
  { icon: MapPin, label: 'Địa chỉ đã lưu', description: 'Quản lý địa chỉ nhận món' },
]

const supportOptions = [
  { icon: MessageCircle, label: 'Liên hệ và góp ý', description: 'Chia sẻ trải nghiệm của bạn' },
  { icon: ShieldCheck, label: 'Chính sách bảo mật', description: 'Thông tin và quyền riêng tư' },
]

/**
 * Component hiển thị một nhóm tùy chọn tài khoản/hỗ trợ kèm icon, mô tả và đường dẫn tương ứng.
 */
function OptionGroup({ title, options }: { title: string; options: typeof accountOptions }) {
  return <section className="account-section" aria-label={title}>
    <h2>{title}</h2>
    <div className="account-options">{options.map(({ icon: Icon, label, description }) => <div className="account-option" key={label}>
      <span className="account-option-icon"><Icon size={19} aria-hidden={true} /></span>
      <span className="account-option-copy"><strong>{label}</strong><span>{description}</span></span>
      {label === 'Lịch sử đơn hàng'
        ? <Link className="account-coming" href="/orders" aria-label="Xem lịch sử đơn hàng"><ChevronRight size={16} /></Link>
        : ['Thông tin cá nhân', 'Địa chỉ đã lưu'].includes(label) ? <a href="#member-profile">Chỉnh sửa</a> : <span className="account-coming">Sắp có</span>}
    </div>)}</div>
  </section>
}

/**
 * Component bố cục trang Tài khoản khách hàng: tích hợp thẻ thành viên MemberAccount và danh sách tiện ích.
 */
export function AccountView({ onBrowseMenu, browseLink }: { onBrowseMenu?: () => void; browseLink?: ReactNode }) {
  return <div className="account-page">
    <header className="account-header"><p>KHÔNG GIAN CỦA BẠN</p><h1>Tài khoản</h1></header>
    <MemberAccount />
    <section className="account-welcome" hidden>
      <span className="account-avatar"><UserRound size={28} aria-hidden={true} /></span>
      <div><h2>Xin chào bạn!</h2><p>Bạn đang trải nghiệm với tư cách khách.</p></div>
    </section>
    {browseLink ?? <button className="account-browse" onClick={onBrowseMenu}>Khám phá thực đơn <ChevronRight size={17} aria-hidden={true} /></button>}
    <OptionGroup title="Tài khoản của bạn" options={accountOptions} />
    <OptionGroup title="Hỗ trợ" options={supportOptions} />
  </div>
}
