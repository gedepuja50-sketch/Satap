// State kosong sebagai placeholder sebelum data dimuat dari server (tanpa data sekolah apa pun)
import type {EducationPeriod, SchoolDatabaseState} from '../types/school';
import {DEFAULT_SCHOOL_LOGO} from './defaultLogo';

export function createEmptyState(activePeriod?: EducationPeriod | null): SchoolDatabaseState {
  const periods = activePeriod
    ? [activePeriod]
    : [{id: 'none', tahunAjaran: '-', semester: 'Ganjil' as const, label: '-', aktif: true, createdAt: ''}];
  return {
    version: 8,
    periods,
    activePeriodId: periods[0].id,
    schoolProfile: {
      nama: 'Sistem Manajemen Sekolah',
      npsn: '',
      alamat: '',
      kabupaten: '',
      provinsi: '',
      telepon: '',
      email: '',
      tahunAjaranAktif: '',
      logoDataUrl: DEFAULT_SCHOOL_LOGO,
      profilSingkat: '',
      visi: '',
      misi: [],
    },
    loginConfig: {
      bannerTagline: '',
      bannerHeadline: '',
      bannerSubtext: '',
      guruSectionTitle: '',
      guruSectionSubtitle: '',
      formTitle: 'Masuk',
      formSubtitle: '',
      footerNote: '',
      showDemoCredentials: false,
      notes: [],
    },
    subjects: [],
    accounts: [],
    announcements: [],
    gurus: [],
    kepalaSekolah: {
      foto: '',
      nama: '',
      nip: '',
      pangkatGolongan: '',
      periodeJabatan: '',
      email: '',
      noHp: '',
      sambutan: '',
      riwayatPendidikan: [],
      riwayatJabatan: [],
    },
    stafs: [],
    siswas: [],
    nilaiRecords: [],
    studentRaporExtras: [],
    gradeSettings: {bobotTugas: 20, bobotKeseharian: 20, bobotUts: 30, bobotUas: 30, kkmPerMapel: {}},
    adminGuruEntries: [],
    customAdminCategories: [],
    buildings: [],
    assets: [],
    prestasis: [],
    guruCertificates: [],
    financePeriods: [],
    activeFinancePeriodId: '',
    financeWorksheets: [],
    readNotificationsByUser: {},
    activityLogs: [],
  };
}
