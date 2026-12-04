'use client';

import { useState, type FormEvent } from 'react';
import { api, type CustomerAdminDto } from './admin-api';
import { Drawer } from './admin-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function CustomerEditor({ customer, cityOptions, close, saved }: {
  customer: CustomerAdminDto | null;
  cityOptions: string[];
  close: () => void;
  saved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // [REALTIME-SYNC]: Lưu hồ sơ khách thành viên rồi tải dữ liệu mới từ DB.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api(customer ? `customers/${customer.id}` : 'customers', customer ? 'PUT' : 'POST', Object.fromEntries(data));
      await saved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được khách thành viên');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer title={customer ? 'Chỉnh sửa khách thành viên' : 'Thêm khách thành viên'} onClose={close} locked={busy}>
      <form className="admin-monochrome" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="form-grid">
            <label className="field">Họ và tên<Input name="name" defaultValue={customer?.name} required maxLength={100} /></label>
            <label className="field">Số điện thoại<Input name="phone" type="tel" defaultValue={customer?.phone} required maxLength={20} /></label>
            <label className="field">Tỉnh/Thành phố<Input name="city" defaultValue={customer?.city} list="customer-cities" maxLength={100} /></label>
            <datalist id="customer-cities">{cityOptions.map((city) => <option key={city} value={city} />)}</datalist>
            <label className="field">Địa chỉ<Input name="address" defaultValue={customer?.address} maxLength={250} /></label>
            <label className="field">Trạng thái
              <Select name="status" disabled={busy} defaultValue={customer?.status ?? 'ACTIVE'}>
                <SelectTrigger className="tw:w-full" aria-label="Trạng thái"><SelectValue /></SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="ACTIVE">Hoạt động</SelectItem>
                  <SelectItem value="LOCKED">Đã khóa</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="field">{customer ? 'Mật khẩu mới (tùy chọn)' : 'Mật khẩu đăng nhập (tùy chọn)'}
              <Input name="password" type="password" autoComplete="new-password" minLength={6} maxLength={128} />
            </label>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <Button variant="outline" type="button" onClick={close}>Hủy</Button>
            <Button type="submit" className="tw:bg-neutral-950 tw:text-white tw:hover:bg-neutral-800 tw:rounded-md">{busy ? 'Đang lưu…' : 'Lưu'}</Button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
