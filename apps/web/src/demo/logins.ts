/** بيانات الدخول في النسخة التجريبية فقط (ليست حسابات حقيقية) */
export const DEMO_LOGINS = {
  customerPhone: '0500000001',
  supplierPhone: '0500000002',
  otp: '123456',
  adminEmail: 'admin@qitaa.demo',
  adminPassword: 'Qitaa-Demo-2026',
};

export const DEMO_STORE_KEY = 'qitaa.demo.v1';

/** يعيد بيانات العرض لحالتها الأولى */
export function resetDemo() {
  window.localStorage.removeItem(DEMO_STORE_KEY);
  window.localStorage.removeItem('qitaa.token');
}
