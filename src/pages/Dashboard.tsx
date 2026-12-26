import { Button } from '../component/ui/button';
import { Loading } from '../component/Loading';
import { useEffect, useState } from 'react';
import { Home, Users, FileText, Clock, Receipt } from 'lucide-react';
import api from '../lib/axios';

const sources = [
  ['/rooms', 'ห้องพัก'], ['/monthly-contracts', 'สัญญา'], ['/invoices', 'ใบแจ้งหนี้'],
  ['/customers', 'ลูกค้า'], ['/daily-bookings', 'การเช่ารายวัน'],
];

async function fetchStats() {
  const failed: string[] = [];
  const [rooms, contracts, invoices, customers, bookings] = await Promise.all(sources.map(async ([path, label]) => {
    try {
      const { data } = await api.get(path);
      if (Array.isArray(data)) return data;
    } catch {
      // Other cards can still show their own results.
    }
    failed.push(label);
    return null;
  }));
  return {
    failed,
    totalRooms: rooms?.length,
    availableRooms: rooms?.filter(r => r.currentStatus === 'AVAILABLE').length,
    occupiedRooms: rooms?.filter(r => r.currentStatus === 'OCCUPIED_M' || r.currentStatus === 'OCCUPIED_D').length,
    activeContracts: contracts?.filter(c => c.contractStatus === 'ACTIVE' || c.contractStatus === 'NOTICE').length,
    pendingInvoices: invoices?.filter(i => i.paymentStatus === 'PENDING').length,
    totalCustomers: customers?.length,
    dailyBookings: bookings?.filter(b => b.bookingStatus === 'PENDING' || b.bookingStatus === 'STAYED').length,
  };
}

const Dashboard = () => {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof fetchStats>>>();
  useEffect(() => { fetchStats().then(setStats); }, []);

  if (!stats) return <Loading />;

  const cards = [
    { label: 'ห้องทั้งหมด', value: stats.totalRooms, icon: Home, color: 'bg-blue-500', bg: 'bg-blue-50' },
    { label: 'ห้องว่าง', value: stats.availableRooms, icon: Home, color: 'bg-green-500', bg: 'bg-green-50' },
    { label: 'ห้องมีผู้เช่า', value: stats.occupiedRooms, icon: Home, color: 'bg-orange-500', bg: 'bg-orange-50' },
    { label: 'สัญญาที่ใช้งาน', value: stats.activeContracts, icon: FileText, color: 'bg-indigo-500', bg: 'bg-indigo-50' },
    { label: 'ใบแจ้งหนี้รอชำระ', value: stats.pendingInvoices, icon: Receipt, color: 'bg-amber-500', bg: 'bg-amber-50' },
    { label: 'ลูกค้าทั้งหมด', value: stats.totalCustomers, icon: Users, color: 'bg-purple-500', bg: 'bg-purple-50' },
    { label: 'การเช่ารายวัน', value: stats.dailyBookings, icon: Clock, color: 'bg-teal-500', bg: 'bg-teal-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-sky-50 via-white to-emerald-50 border border-sky-100 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <Home size={20} className="text-indigo-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">แผงควบคุม</h1>
              <p className="text-sm text-gray-500">สรุปภาพรวมการใช้งานหอพักและสถานะสำคัญประจำวัน</p>
            </div>
          </div>
        </div>
      </div>
      {stats.failed.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        <span>โหลดข้อมูล{stats.failed.join(' · ')}ไม่สำเร็จ</span>
        <Button variant="outline" onClick={async () => setStats(await fetchStats())}>ลองอีกครั้ง</Button>
      </div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={`${card.bg} rounded-xl p-5 flex items-center gap-4`}>
              <div className={`w-12 h-12 ${card.color} rounded-full flex items-center justify-center`}>
                <Icon size={22} className="text-white" />
              </div>
              <div>
                <p className="text-sm text-gray-600">{card.label}</p>
                <p className="text-2xl font-bold text-gray-800">{card.value ?? '—'}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Dashboard;
