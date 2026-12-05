/**
 * FILE: permissions.ts
 * VAI TRÒ: Danh mục hằng số toàn bộ các mã quyền (RBAC permissions) mà hệ thống hỗ trợ, chia theo nhóm chức năng.
 * LUỒNG NGHIỆP VỤ: Được dùng bởi AdminService và RoleTemplateService để kiểm tra và hiển thị danh sách quyền khi phân quyền vai trò.
 */
// Danh sách quyền ứng dụng hỗ trợ; không tạo dữ liệu DB khi đọc danh sách.
export const PERMISSIONS = [
  { code: '*', name: 'Toàn quyền hệ thống', group: 'Hệ thống' },
  { code: 'account:manage', name: 'Quản lý tài khoản và vai trò', group: 'Hệ thống' },
  { code: 'employee:manage', name: 'Quản lý thông tin người sử dụng', group: 'Hệ thống' },
  { code: 'catalog:manage', name: 'Quản lý danh mục kho và nhà cung cấp', group: 'Kho' },
  { code: 'inventory:view', name: 'Xem tồn kho', group: 'Kho' },
  { code: 'receipt:create', name: 'Lập phiếu nhập kho', group: 'Kho' },
  { code: 'receipt:post', name: 'Xác nhận nhập kho', group: 'Kho' },
  { code: 'material:view', name: 'Xem phiếu cấp/hoàn NVL để giao nhận', group: 'Kho' },
  { code: 'material:request', name: 'Đề nghị cấp / hoàn NVL', group: 'Kho' },
  { code: 'material:approve', name: 'Duyệt cấp / hoàn NVL', group: 'Kho' },
  { code: 'bom:manage', name: 'Quản lý công thức chế biến', group: 'Sản xuất' },
  { code: 'production:manage', name: 'Giao và quản lý lệnh chế biến theo kế hoạch', group: 'Sản xuất' },
  { code: 'production:perform', name: 'Nhận lệnh và ghi nhận chế biến', group: 'Sản xuất' },
  { code: 'production:inspect', name: 'Nghiệm thu thành phẩm, gồm sản lượng tự làm', group: 'Sản xuất' },
  { code: 'waste:request', name: 'Báo hao hụt', group: 'Kho' },
  { code: 'waste:approve', name: 'Duyệt hao hụt', group: 'Kho' },
  { code: 'product:manage', name: 'Quản lý danh mục thành phẩm', group: 'Bán hàng' },
  { code: 'product:price', name: 'Quản lý giá bán tại Thiết lập bán hàng', group: 'Bán hàng' },
  { code: 'dining:manage', name: 'Quản lý khu vực và sơ đồ bàn', group: 'Bán hàng' },
  { code: 'sale:view', name: 'Xem đơn bán', group: 'Bán hàng' },
  { code: 'sale:create', name: 'Lập đơn bán', group: 'Bán hàng' },
  { code: 'export:request', name: 'Lập phiếu đề nghị xuất TP sang cửa hàng', group: 'Kho' },
  { code: 'export:approve', name: 'Duyệt chuyển, hoàn và hao hụt thành phẩm', group: 'Kho' },
  { code: 'store:manage', name: 'Quản lý tồn cửa hàng, đề nghị hoàn / hao hụt', group: 'Bán hàng' },
  { code: 'payment:create', name: 'Ghi nhận thanh toán', group: 'Bán hàng' },
  { code: 'report:stock', name: 'Xem báo cáo kho', group: 'Báo cáo' },
  { code: 'report:sales', name: 'Xem báo cáo bán hàng', group: 'Báo cáo' },
  { code: 'promotion:manage', name: 'Quản lý chương trình khuyến mãi và voucher', group: 'Bán hàng' },
  { code: 'payroll:manage', name: 'Quản lý bảng lương và in bảng lương', group: 'Hệ thống' },
  { code: 'customer:manage', name: 'Quản lý khách hàng thành viên', group: 'Hệ thống' },
];
