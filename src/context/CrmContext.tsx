import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isAdminEmail, OperationType } from '../lib/firebase';
import type {
  AttendanceRecord,
  DentalClaim,
  DentalPractice,
  Employee,
  EmployeePrivate,
  InsuranceVerification,
  LeaveRequest,
  OfficeSetting,
  OfficeTask,
  PaymentPosting,
  PayrollRun,
} from '../types/crm';

interface ToastState {
  type: 'success' | 'error';
  text: string;
}

interface CrmContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  loadingData: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  signOutUser: () => Promise<void>;
  toast: ToastState | null;
  showToast: (text: string, type?: 'success' | 'error') => void;
  clearToast: () => void;

  // Collections
  settings: OfficeSetting | null;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  practices: DentalPractice[];
  verifications: InsuranceVerification[];
  claims: DentalClaim[];
  payments: PaymentPosting[];
  payroll: PayrollRun[];
  tasks: OfficeTask[];

  fetchEmployeePrivate: (employeeId: string) => Promise<EmployeePrivate | null>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('dentops_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [settingsList, setSettingsList] = useState<OfficeSetting[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [practices, setPractices] = useState<DentalPractice[]>([]);
  const [verifications, setVerifications] = useState<InsuranceVerification[]>([]);
  const [claims, setClaims] = useState<DentalClaim[]>([]);
  const [payments, setPayments] = useState<PaymentPosting[]>([]);
  const [payroll, setPayroll] = useState<PayrollRun[]>([]);
  const [tasks, setTasks] = useState<OfficeTask[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('dentops_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, text });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        if (isAdminEmail(nextUser.email, nextUser.emailVerified)) {
          setIsAdminDoc(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
            setIsAdminDoc(adminSnap.exists());
          } catch {
            setIsAdminDoc(false);
          }
        }
      } else {
        setIsAdminDoc(false);
        setSettingsList([]);
        setEmployees([]);
        setAttendance([]);
        setLeaves([]);
        setPractices([]);
        setVerifications([]);
        setClaims([]);
        setPayments([]);
        setPayroll([]);
        setTasks([]);
        setLoadingData(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAdmin = useMemo(
    () => Boolean(user && (isAdminEmail(user.email, user.emailVerified) || isAdminDoc)),
    [user, isAdminDoc]
  );

  // Live bounded subscriptions gated on auth readiness
  useEffect(() => {
    if (!authReady || !user) return;
    setLoadingData(true);
    const uid = user.uid;
    let settledCount = 0;
    const totalStreams = 10;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= totalStreams) {
        setLoadingData(false);
      }
    };

    const buildQuery = (path: string, maxDocs: number) => {
      const colRef = collection(db, path);
      return isAdmin
        ? query(colRef, limit(maxDocs))
        : query(colRef, where('ownerId', '==', uid), limit(maxDocs));
    };

    const subscribe = <T extends { id: string }>(
      path: string,
      maxDocs: number,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      return onSnapshot(
        buildQuery(path, maxDocs),
        (snapshot) => {
          const items = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<T, 'id'>),
          })) as T[];
          setter(items);
          markSettled();
        },
        (error) => {
          markSettled();
          handleFirestoreError(error, OperationType.LIST, path);
        }
      );
    };

    const unsubs = [
      subscribe<OfficeSetting>('officeSettings', 10, setSettingsList),
      subscribe<Employee>('employees', 200, setEmployees),
      subscribe<AttendanceRecord>('attendance', 350, setAttendance),
      subscribe<LeaveRequest>('leaveRequests', 200, setLeaves),
      subscribe<DentalPractice>('practices', 150, setPractices),
      subscribe<InsuranceVerification>('verifications', 250, setVerifications),
      subscribe<DentalClaim>('claims', 300, setClaims),
      subscribe<PaymentPosting>('payments', 250, setPayments),
      subscribe<PayrollRun>('payroll', 250, setPayroll),
      subscribe<OfficeTask>('officeTasks', 250, setTasks),
    ];

    const fallbackTimer = setTimeout(() => setLoadingData(false), 3500);

    return () => {
      clearTimeout(fallbackTimer);
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, isAdmin]);

  const fetchEmployeePrivate = useCallback(async (employeeId: string): Promise<EmployeePrivate | null> => {
    const path = `employees/${employeeId}/private/hr`;
    try {
      const snap = await getDoc(doc(db, 'employees', employeeId, 'private', 'hr'));
      if (!snap.exists()) return null;
      return { id: snap.id, ...(snap.data() as Omit<EmployeePrivate, 'id'>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const settings = settingsList[0] ?? null;

  const value: CrmContextValue = {
    user,
    authReady,
    isAdmin,
    loadingData,
    theme,
    toggleTheme,
    signOutUser,
    toast,
    showToast,
    clearToast,
    settings,
    employees,
    attendance,
    leaves,
    practices,
    verifications,
    claims,
    payments,
    payroll,
    tasks,
    fetchEmployeePrivate,
  };

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const ctx = useContext(CrmContext);
  if (!ctx) throw new Error('useCrm must be used inside CrmProvider');
  return ctx;
}
