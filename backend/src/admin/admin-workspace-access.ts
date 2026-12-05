/**
 * FILE: admin-workspace-access.ts
 * VAI TRÒ: Định nghĩa quy tắc kiểm tra xem một danh sách quyền có được phép đăng nhập vào cổng Quản trị (Admin Workspace) hay không.
 * LUỒNG NGHIỆP VỤ: Được dùng bởi AdminAuthGuard và AdminAuthService.
 */
export const payrollPermission = 'payroll:manage';
export const customerPermission = 'customer:manage';

// Kiểm tra tài khoản có toàn quyền (*), quyền bảng lương hoặc quyền quản lý khách hàng hay không
export function canUseAdminWorkspace(permissions: string[]): boolean {
  return permissions.some((code) =>
    code === '*' || code === payrollPermission || code === customerPermission,
  );
}
