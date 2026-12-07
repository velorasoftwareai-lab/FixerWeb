import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../../services/appSettingsService';

export const COMPANY_PROFILE_STORAGE_KEY = 'fixer-company-profile';
export const DEFAULT_COMPANY_PROFILE = {
  name: '',
  legalName: '',
  nip: '',
  regon: '',
  krs: '',
  street: '',
  buildingNumber: '',
  apartmentNumber: '',
  postalCode: '',
  city: '',
  documentCity: '',
  country: 'Polska',
  phone: '',
  email: '',
  website: '',
  bankAccount: '',
  documentFooter: '',
  documentHeader: '',
  showLogoOnDocuments: true,
  logoDataUrl: ''
};

export function isEmptyCompanyProfile(profile = {}) {
  const next = { ...DEFAULT_COMPANY_PROFILE, ...profile };
  return !String(next.name ?? '').trim()
    && !String(next.legalName ?? '').trim()
    && !String(next.nip ?? '').trim()
    && !String(next.email ?? '').trim()
    && !String(next.phone ?? '').trim()
    && !String(next.logoDataUrl ?? '').trim();
}

export function getCompanyProfile() {
  const stored = getAppSetting(APP_SETTING_KEYS.companyProfile);
  return { ...DEFAULT_COMPANY_PROFILE, ...(stored && typeof stored === 'object' ? stored : {}) };
}

export function saveCompanyProfile(profile) {
  const nextProfile = { ...DEFAULT_COMPANY_PROFILE, ...profile };
  setAppSettingCache(APP_SETTING_KEYS.companyProfile, nextProfile);
  return nextProfile;
}

export async function persistCompanyProfile(profile) {
  const nextProfile = saveCompanyProfile(profile);
  if (isEmptyCompanyProfile(nextProfile)) {
    throw new Error('EMPTY_COMPANY_PROFILE');
  }
  return persistAppSetting(APP_SETTING_KEYS.companyProfile, nextProfile);
}
