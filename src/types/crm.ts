import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'overview'
  | 'employees'
  | 'attendance'
  | 'leaves'
  | 'payroll'
  | 'practices'
  | 'verifications'
  | 'claims'
  | 'payments'
  | 'tasks'
  | 'reports'
  | 'settings';

export type Department =
  | 'Billing & Claims'
  | 'Insurance Verification'
  | 'AR Follow-up'
  | 'Payment Posting'
  | 'Dental Coding'
  | 'Team Lead'
  | 'HR & Admin'
  | 'IT & Support';

export const DEPARTMENTS: Department[] = [
  'Billing & Claims',
  'Insurance Verification',
  'AR Follow-up',
  'Payment Posting',
  'Dental Coding',
  'Team Lead',
  'HR & Admin',
  'IT & Support',
];

export type ShiftType = 'Morning' | 'Evening' | 'Night' | 'Remote';
export const SHIFTS: ShiftType[] = ['Morning', 'Evening', 'Night', 'Remote'];

export type EmployeeStatus = 'active' | 'on_leave' | 'inactive';
export type AttendanceStatus = 'present' | 'late' | 'half_day' | 'wfh' | 'absent' | 'leave';
export type LeaveType = 'annual' | 'sick' | 'casual' | 'unpaid';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export type PMSSoftware = 'OpenDental' | 'Dentrix' | 'Eaglesoft' | 'Curve' | 'Carestream' | 'Other';
export const PMS_LIST: PMSSoftware[] = ['OpenDental', 'Dentrix', 'Eaglesoft', 'Curve', 'Carestream', 'Other'];

export type PracticeStatus = 'active' | 'onboarding' | 'paused';
export type PlanType = 'PPO' | 'HMO' | 'Medicaid' | 'Indemnity' | 'Medicare';
export const PLAN_TYPES: PlanType[] = ['PPO', 'HMO', 'Medicaid', 'Indemnity', 'Medicare'];

export type VerificationStatus = 'pending' | 'in_progress' | 'verified' | 'inactive' | 'issue';
export type ClaimStatus = 'draft' | 'submitted' | 'pending_info' | 'denied' | 'appealed' | 'partial_paid' | 'paid';
export type PaymentMethod = 'EFT' | 'Check' | 'Virtual Card' | 'Patient Card';
export const PAYMENT_METHODS: PaymentMethod[] = ['EFT', 'Check', 'Virtual Card', 'Patient Card'];
export type PaymentStatus = 'posted' | 'reconciled' | 'unapplied';
export type PayrollStatus = 'draft' | 'approved' | 'paid';
export type TaskCategory = 'ar_followup' | 'eligibility' | 'denial_appeal' | 'payment_posting' | 'hr_admin';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type CurrencyCode = 'USD' | 'PKR';

export interface BaseDocMeta {
  id: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OfficeSetting extends BaseDocMeta {
  officeName: string;
  officeLocation?: string;
  defaultCurrency: CurrencyCode;
  payrollCurrency: CurrencyCode;
  shiftStart: string;
  shiftEnd: string;
  lateGraceMinutes: number;
  workingDaysPerMonth: number;
}

export interface Employee extends BaseDocMeta {
  empCode: string;
  fullName: string;
  department: Department;
  roleTitle: string;
  shift: ShiftType;
  joinDate: string;
  status: EmployeeStatus;
  monthlyTarget: number;
}

export interface EmployeePrivate extends BaseDocMeta {
  email: string;
  phone: string;
  address?: string;
  emergencyContact?: string;
  baseSalary: number;
  salaryCurrency: CurrencyCode;
  bankLast4?: string;
}

export interface AttendanceRecord extends BaseDocMeta {
  employeeId: string;
  employeeName: string;
  empCode: string;
  date: string;
  shift: ShiftType;
  checkInTime?: string;
  checkOutTime?: string;
  totalHours: number;
  status: AttendanceStatus;
  notes?: string;
}

export interface LeaveRequest extends BaseDocMeta {
  employeeId: string;
  employeeName: string;
  empCode: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  reviewedBy?: string;
}

export interface DentalPractice extends BaseDocMeta {
  practiceCode: string;
  practiceName: string;
  doctorName: string;
  npi: string;
  taxId?: string;
  pmsSoftware: PMSSoftware;
  state: string;
  phone?: string;
  feePercent: number;
  monthlyGoal: number;
  assignedBillerId?: string;
  assignedBillerName?: string;
  status: PracticeStatus;
}

export interface InsuranceVerification extends BaseDocMeta {
  practiceId: string;
  practiceName: string;
  patientName: string;
  patientDob?: string;
  appointmentDate: string;
  insurancePayer: string;
  subscriberId?: string;
  groupNumber?: string;
  planType: PlanType;
  annualMax: number;
  remainingBenefit: number;
  deductible: number;
  deductibleMet: number;
  preventivePct: number;
  basicPct: number;
  majorPct: number;
  waitingPeriod?: string;
  verifiedByName?: string;
  status: VerificationStatus;
  notes?: string;
}

export interface DentalClaim extends BaseDocMeta {
  claimNumber: string;
  practiceId: string;
  practiceName: string;
  patientName: string;
  dateOfService: string;
  submittedDate: string;
  insurancePayer: string;
  cdtCodes: string;
  procedureSummary?: string;
  billedAmount: number;
  expectedAmount: number;
  paidAmount: number;
  writeOffAmount: number;
  patientPortion: number;
  status: ClaimStatus;
  denialReason?: string;
  followUpDate?: string;
  assignedToName?: string;
  notes?: string;
}

export interface PaymentPosting extends BaseDocMeta {
  paymentRef: string;
  practiceId: string;
  practiceName: string;
  claimId?: string;
  claimNumber?: string;
  payerName: string;
  paymentMethod: PaymentMethod;
  checkDate: string;
  postedDate: string;
  amount: number;
  adjustmentAmount: number;
  postedByName?: string;
  status: PaymentStatus;
  notes?: string;
}

export interface PayrollRun extends BaseDocMeta {
  employeeId: string;
  employeeName: string;
  empCode: string;
  month: string;
  baseSalary: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  deductions: number;
  bonus: number;
  netSalary: number;
  currency: CurrencyCode;
  status: PayrollStatus;
}

export interface OfficeTask extends BaseDocMeta {
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDate: string;
  assignedToName?: string;
  practiceName?: string;
  status: TaskStatus;
  notes?: string;
}
