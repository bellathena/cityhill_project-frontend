import { getContractFloor, inPeriod } from './billing.ts';
import type { CustomerType } from '../types';

// Teacher rooms carry 0 rent on their own bills; the university is billed this fixed rent instead.
export const TEACHER_RENT_SATANG = 400000;

export interface StatementContract {
  id: number;
  roomId: number;
  contractStatus: string;
  startDate: string;
  endDate?: string;
  room?: { roomNumber: number; floor?: number | string };
  customer?: { fullName: string; customerType?: CustomerType };
}

// Same contracts the month's bills are created for: ACTIVE or NOTICE, covering the period.
export function teacherStatement(contracts: StatementContract[], period: string, floor: string) {
  const rows = contracts
    .filter(c => c.customer?.customerType === 'TEACHER' && ['ACTIVE', 'NOTICE'].includes(c.contractStatus)
      && inPeriod(c, period) && (floor === 'all' || getContractFloor(c) === Number(floor)))
    .map(c => ({ id: c.id, room: c.roomId, name: c.customer!.fullName, amount: TEACHER_RENT_SATANG }))
    .sort((a, b) => a.room - b.room || a.id - b.id);
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}
