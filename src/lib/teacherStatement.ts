import { getContractFloor, inPeriod, satang } from './billing.ts';
import type { CustomerType } from '../types';

// Teacher rooms carry 0 rent on their own bills; the university is billed this default rent unless adjusted for the month.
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

export type StatementAmounts = Partial<Record<number, string>>;

export function claimAmount(value: string) {
  const input = value.trim();
  if (!/^(?:\d{1,4}|\d,\d{3})(?:\.\d{1,2})?$/.test(input)) return null;
  const amount = satang(input.replace(',', ''));
  return amount <= TEACHER_RENT_SATANG ? amount : null;
}

export function statementAmountKey(period: string, contractId: number, room: number) {
  return `cityhill:teacher-claim:${period}:${contractId}:${room}`;
}

// Same contracts the month's bills are created for: ACTIVE or NOTICE, covering the period.
export function teacherStatement(contracts: StatementContract[], period: string, floor: string, amounts: StatementAmounts = {}) {
  const rows = contracts
    .filter(c => c.customer?.customerType === 'TEACHER' && ['ACTIVE', 'NOTICE'].includes(c.contractStatus)
      && inPeriod(c, period) && (floor === 'all' || getContractFloor(c) === Number(floor)))
    .map(c => {
      const value = amounts[c.id];
      const amount = value === undefined ? TEACHER_RENT_SATANG : claimAmount(value);
      return { id: c.id, room: c.roomId, name: c.customer!.fullName, amount };
    })
    .sort((a, b) => a.room - b.room || a.id - b.id);
  const total = rows.some(row => row.amount === null) ? null : rows.reduce((sum, row) => sum + row.amount, 0);
  return { rows, total };
}
