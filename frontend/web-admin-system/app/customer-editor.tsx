'use client';
/**
 * FILE: customer-editor.tsx
 * VAI TRÒ: Sub-Form bên phải (1/3 màn hình) để xem thống kê chi tiêu, thêm mới hoặc cập nhật hồ sơ Khách hàng thành viên.
 * LUỒNG NGHIỆP VỤ: Phân hệ Khách thành viên -> được nhúng trong `customers-manager.tsx`, gọi `POST/PUT /api/admin/customers` và dùng `lookup-picker-modal.tsx` để chọn nhanh Tỉnh/TP.
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Plus } from 'lucide-react';
import { api, type CustomerAdminDto } from './admin-api';
import { formatVnd } from './admin-excel';
import { Icon } from './admin-ui';
import LookupPickerModal, {
  AutocompleteLookupField,
  type LookupOption,
} from './lookup-picker-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Danh sách các tỉnh/thành phố chuẩn gợi ý sẵn cho ô chọn địa bàn khách hàng
const STANDARD_CITIES = [
  { name: 'TP.HCM', region: 'Miền Nam · Thành phố trực thuộc TW' },
  { name: 'Hà Nội', region: 'Miền Bắc · Thủ đô' },
  { name: 'Đà Nẵng', region: 'Miền Trung · Thành phố trực thuộc TW' },
  { name: 'Cần Thơ', region: 'Miền Tây · Thành phố trực thuộc TW' },
  { name: 'Hải Phòng', region: 'Miền Bắc · Thành phố cảng' },
  { name: 'Bình Dương', region: 'Đông Nam Bộ' },
  { name: 'Đồng Nai', region: 'Đông Nam Bộ' },
  { name: 'Khánh Hòa', region: 'Nam Trung Bộ' },
  { name: 'Lâm Đồng', region: 'Tây Nguyên' },
];

/**
 * Component Sub-Form chi tiết & cập nhật Khách hàng thành viên (`CustomerEditor`).
 * Chuyển đổi linh hoạt giữa chế độ tạo mới (`isCreating = true`) và chế độ sửa hồ sơ đang chọn ở bảng bên trái.
 */
export default function CustomerEditor({
  customer,
  isCreating,
  cityOptions,
  onStartCreate,
  onCancelCreate,
  saved,
}: {
  customer: CustomerAdminDto | null;
  isCreating: boolean;
  cityOptions: string[];
  onStartCreate: () => void;
  onCancelCreate: () => void;
  saved: (savedCustomer?: CustomerAdminDto) => Promise<void>;
}) {
  // Nếu đang ở chế độ tạo mới (`isCreating = true`) thì `editingCustomer` là null để form trống hoàn toàn
  const editingCustomer = isCreating ? null : customer;
  // Nhóm state các trường thông tin khách hàng trên Sub-Form (tên, SĐT, tỉnh/TP, địa chỉ, trạng thái, mật khẩu mới)
  const [name, setName] = useState(editingCustomer?.name ?? '');
  const [phone, setPhone] = useState(editingCustomer?.phone ?? '');
  const [city, setCity] = useState(editingCustomer?.city ?? '');
  const [address, setAddress] = useState(editingCustomer?.address ?? '');
  const [status, setStatus] = useState<string>(editingCustomer?.status ?? 'ACTIVE');
  const [password, setPassword] = useState('');
  // State bật/tắt modal chọn Tỉnh/Thành phố (`LookupPickerModal` từ `lookup-picker-modal.tsx`)
  const [cityPickerOpen, setCityPickerOpen] = useState(false);

  // State khóa nút khi đang lưu (`busy`), thông báo lỗi (`error`) và thông báo đã lưu (`savedNotice`)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Hợp nhất danh sách tỉnh/TP chuẩn (`STANDARD_CITIES`) với `cityOptions` hiện có trong DB để đưa vào `AutocompleteLookupField`
  const cityLookupOptions = useMemo<LookupOption[]>(() => {
    const merged = new Map<string, string>();
    for (const item of STANDARD_CITIES) {
      merged.set(item.name, item.region);
    }
    for (const c of cityOptions) {
      if (c && !merged.has(c)) {
        merged.set(c, 'Tỉnh/Thành phố đã lưu trong hệ thống');
      }
    }
    return Array.from(merged.entries()).map(([cityName, subtitle]) => ({
      id: cityName,
      title: cityName,
      subtitle,
    }));
  }, [cityOptions]);

  // [REALTIME-SYNC]: Lưu hồ sơ khách thành viên rồi đồng bộ ngay dữ liệu mới từ DB.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSavedNotice('');
    try {
      // Bước 1: Chuẩn hóa dữ liệu form (chỉ gửi mật khẩu khi người dùng nhập mới)
      const payload: Record<string, string> = {
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address: address.trim(),
        status,
      };
      if (password.trim()) {
        payload.password = password.trim();
      }
      // Bước 2: Gọi `api()` (từ `admin-api.ts`) tạo mới (POST) hoặc cập nhật (PUT) rồi gọi prop `saved(res)` để tải lại bảng chính
      const res = await api<CustomerAdminDto>(
        editingCustomer ? `customers/${editingCustomer.id}` : 'customers',
        editingCustomer ? 'PUT' : 'POST',
        payload,
      );
      setPassword('');
      await saved(res);
      setSavedNotice(
        editingCustomer
          ? 'Đã lưu cập nhật hồ sơ khách hàng.'
          : 'Đã thêm khách hàng thành viên mới.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được khách thành viên');
    } finally {
      setBusy(false);
    }
  }

  // Nhánh rỗng: chưa chọn dòng nào và cũng chưa bấm "Tạo mới" -> hiện thẻ hướng dẫn + nút "Thêm khách hàng mới"
  if (!isCreating && !editingCustomer) {
    return (
      <Card className="tw:min-w-0 tw:gap-3 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:p-6 tw:text-center tw:xl:sticky tw:xl:top-20">
        <div className="tw:mx-auto tw:flex tw:size-10 tw:items-center tw:justify-center tw:rounded-full tw:bg-[#f2f2f2] tw:text-[#4d4d4d]">
          <Icon name="customers" />
        </div>
        <div>
          <strong className="tw:block tw:text-sm tw:font-semibold tw:text-[#171717]">
            Chưa chọn khách thành viên
          </strong>
          <span className="tw:mt-1 tw:block tw:text-xs tw:text-[#6a6a6a]">
            Click vào một dòng khách hàng ở bảng bên trái để xem chi tiết hoặc bấm nút bên dưới để thêm mới.
          </span>
        </div>
        <Button
          type="button"
          className="tw:mx-auto tw:mt-1 tw:rounded-lg tw:bg-[#171717] tw:text-white tw:hover:bg-neutral-800"
          onClick={onStartCreate}
        >
          <Icon name="plus" /> Thêm khách hàng mới
        </Button>
      </Card>
    );
  }

  return (
    <>
      <Card className="tw:min-w-0 tw:gap-0 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-white tw:py-0 tw:xl:sticky tw:xl:top-20">
        {/* Header Subform */}
        <div className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:rounded-t-xl tw:border-0 tw:border-b tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-5 tw:py-4">
          <div className="tw:min-w-0">
            <span className="tw:block tw:font-mono tw:text-[11px] tw:font-medium tw:tracking-wider tw:text-[#8f8f8f] tw:uppercase">
              {isCreating ? 'THÊM MỚI HỒ SƠ' : 'CHI TIẾT & CẬP NHẬT (SUB-FORM)'}
            </span>
            <h3 className="tw:mt-0.5 tw:truncate tw:text-base tw:font-semibold tw:tracking-[-0.02em] tw:text-[#171717]">
              {isCreating ? 'Thêm khách thành viên' : editingCustomer?.name}
            </h3>
          </div>

          {editingCustomer ? (
            <Badge
              variant="outline"
              className={
                editingCustomer.status === 'ACTIVE'
                  ? 'tw:border-[#dddddd] tw:bg-white tw:text-[#171717]'
                  : 'tw:border-[#f0dcd4] tw:bg-[#fff3f0] tw:text-[#c13515]'
              }
            >
              {editingCustomer.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}
            </Badge>
          ) : (
            <Badge variant="outline" className="tw:border-[#dddddd] tw:bg-white tw:text-[#4d4d4d]">
              Tạo mới
            </Badge>
          )}
        </div>

        <div className="tw:p-5">
          {/* Thống kê giao dịch của khách hàng đang chọn */}
          {editingCustomer && (
            <div className="tw:mb-4 tw:grid tw:grid-cols-2 tw:gap-2.5 tw:rounded-xl tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:p-3">
              <div>
                <span className="tw:block tw:text-[11px] tw:font-medium tw:text-[#6a6a6a]">
                  Tổng chi tiêu tích lũy
                </span>
                <strong className="tw:mt-0.5 tw:block tw:text-base tw:font-semibold tw:tabular-nums tw:text-[#171717]">
                  {formatVnd(editingCustomer.totalSpent)}
                </strong>
              </div>
              <div>
                <span className="tw:block tw:text-[11px] tw:font-medium tw:text-[#6a6a6a]">
                  Lịch sử giao dịch
                </span>
                <strong className="tw:mt-0.5 tw:block tw:text-sm tw:font-semibold tw:tabular-nums tw:text-[#171717]">
                  {editingCustomer._count.sales} hóa đơn · {editingCustomer._count.orders} đơn đặt
                </strong>
              </div>
            </div>
          )}

          <form onSubmit={submit} className="tw:space-y-3.5">
            <fieldset disabled={busy} className="tw:space-y-3.5">
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <label htmlFor="sub-cust-name" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                  Họ và tên <span className="tw:text-[#c13515]">*</span>
                </label>
                <Input
                  id="sub-cust-name"
                  required
                  maxLength={100}
                  placeholder="Nhập họ và tên khách hàng…"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                />
              </div>

              <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <label htmlFor="sub-cust-phone" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                    Số điện thoại <span className="tw:text-[#c13515]">*</span>
                  </label>
                  <Input
                    id="sub-cust-phone"
                    type="tel"
                    required
                    maxLength={20}
                    placeholder="VD: 0901234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                  />
                </div>

                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <label htmlFor="sub-cust-status" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                    Trạng thái
                  </label>
                  <Select value={status} onValueChange={setStatus} disabled={busy}>
                    <SelectTrigger
                      id="sub-cust-status"
                      aria-label="Trạng thái khách hàng"
                      className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717]"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectItem value="ACTIVE">Hoạt động</SelectItem>
                      <SelectItem value="LOCKED">Đã khóa</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <AutocompleteLookupField
                id="sub-cust-city"
                label="Tỉnh / Thành phố"
                allowFreeText
                placeholder="Gõ tên tỉnh/TP (VD: TP.HCM, Hà Nội) hoặc bấm ..."
                options={cityLookupOptions}
                selectedId={city}
                inputValue={city}
                onInputChange={setCity}
                onSelectOption={(chosen) => setCity(chosen ? chosen.title : '')}
                onOpenModal={() => setCityPickerOpen(true)}
                modalAriaLabel="Mở bảng chọn nhanh Tỉnh/Thành phố (...)"
              />

              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <label htmlFor="sub-cust-address" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                  Địa chỉ liên hệ
                </label>
                <Input
                  id="sub-cust-address"
                  maxLength={250}
                  placeholder="Số nhà, tên đường, quận/huyện…"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                />
              </div>

              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <label htmlFor="sub-cust-password" className="tw:text-xs tw:font-semibold tw:text-[#3f3f3f]">
                  {editingCustomer
                    ? 'Mật khẩu mới (để trống nếu giữ nguyên)'
                    : 'Mật khẩu đăng nhập (tùy chọn)'}
                </label>
                <Input
                  id="sub-cust-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={128}
                  placeholder="Tối thiểu 6 ký tự…"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="tw:h-9 tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:text-[#171717]"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="tw:rounded-md tw:border tw:border-solid tw:border-[#f0dcd4] tw:bg-[#fff3f0] tw:px-3 tw:py-2 tw:text-xs tw:font-medium tw:text-[#c13515]"
                >
                  {error}
                </p>
              )}
              {savedNotice && (
                <p
                  role="status"
                  className="tw:rounded-md tw:border tw:border-solid tw:border-[#ebebeb] tw:bg-[#fafafa] tw:px-3 tw:py-2 tw:text-xs tw:font-medium tw:text-[#171717]"
                >
                  ✓ {savedNotice}
                </p>
              )}

              <Separator className="tw:my-4 tw:bg-[#ebebeb]" />

              <div className="tw:grid tw:grid-cols-2 tw:gap-2.5">
                {isCreating ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onCancelCreate}
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:bg-[#f5f5f5]"
                  >
                    Hủy tạo mới
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onStartCreate}
                    className="tw:h-9 tw:w-full tw:rounded-md tw:border-[#dddddd] tw:bg-white tw:px-3 tw:text-sm tw:font-medium tw:text-[#171717] tw:hover:bg-[#f5f5f5]"
                  >
                    <Plus className="tw:size-4" />
                    <span>Tạo mới</span>
                  </Button>
                )}

                <Button
                  type="submit"
                  className="tw:h-9 tw:w-full tw:rounded-md tw:bg-[#171717] tw:px-3 tw:text-sm tw:font-medium tw:text-white tw:hover:bg-neutral-800"
                >
                  {isCreating ? <Plus className="tw:size-4" /> : <Check className="tw:size-4" />}
                  <span>
                    {busy
                      ? 'Đang lưu…'
                      : isCreating
                        ? 'Thêm khách'
                        : 'Lưu cập nhật'}
                  </span>
                </Button>
              </div>
            </fieldset>
          </form>
        </div>
      </Card>

      {cityPickerOpen && (
        <LookupPickerModal
          title="Chọn Tỉnh / Thành phố"
          eyebrow="ĐỊA BÀN KHÁCH THÀNH VIÊN"
          placeholder="Gõ tên tỉnh/thành phố (có dấu hoặc không dấu)…"
          options={cityLookupOptions}
          selectedId={city}
          allowClear
          clearLabel="Xóa trống Tỉnh / Thành phố"
          onChoose={(chosen) => {
            setCity(chosen ? chosen.title : '');
            setCityPickerOpen(false);
          }}
          onClose={() => setCityPickerOpen(false)}
        />
      )}
    </>
  );
}
