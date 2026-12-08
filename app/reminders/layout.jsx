export const metadata = {
  title: 'เตือนงานเอกสาร | Task Reminders',
  description: 'แอพจดบันทึกและแจ้งเตือนรายการงานเอกสารแยกตามโปรเจค',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0f172a',
};

export default function RemindersLayout({ children }) {
  return <>{children}</>;
}
