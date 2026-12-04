export const payrollPermission = 'payroll:manage';
export const customerPermission = 'customer:manage';

export function canUseAdminWorkspace(permissions: string[]): boolean {
  return permissions.some((code) =>
    code === '*' || code === payrollPermission || code === customerPermission,
  );
}
