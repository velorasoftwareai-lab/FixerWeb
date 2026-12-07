import { compactLines, formatDocumentAddress } from '../features/rentals/rentalAgreement.js';

export function addDaysToIsoDate(isoDate, days) {
  if (!isoDate || !Number(days)) return '';
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + Number(days));
  return date.toISOString().slice(0, 10);
}

export function formatCompanyAddress(profile) {
  return formatDocumentAddress(profile);
}

export function formatCompanyTaxDataLines(profile = {}) {
  return compactLines([
    profile.nip ? `NIP: ${profile.nip}` : '',
    profile.regon ? `REGON: ${profile.regon}` : ''
  ]);
}

export function formatCompanyTaxData(profile) {
  return formatCompanyTaxDataLines(profile).join('\n');
}

export function formatCompanyContactLines(profile = {}) {
  return compactLines([
    profile.phone,
    profile.email,
    profile.website
  ]);
}

export function formatCompanyContact(profile) {
  return formatCompanyContactLines(profile).join('\n');
}
