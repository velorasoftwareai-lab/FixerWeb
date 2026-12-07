// Wspólne zasady statusów serwisu — używane przez moduł Serwis i Pulpit,
// żeby oba miejsca liczyły „po terminie” tak samo.

export const CLOSED_SERVICE_STATUSES = ['Wydane', 'Anulowane'];
export const READY_FOR_PICKUP_STATUS = 'Gotowe do odbioru';

export const isClosedServiceOrder = (order) => CLOSED_SERVICE_STATUSES.includes(order?.status);

export function daysOverdue(plannedDate, todayIso) {
  if (!plannedDate) return 0;
  const diff = Math.round((new Date(`${todayIso}T00:00:00`) - new Date(`${String(plannedDate).slice(0, 10)}T00:00:00`)) / 86400000);
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

/** Dni po terminie; 0 dla zamkniętych i gotowych do odbioru (praca zrobiona, czeka klient). */
export function getServiceOverdueDays(order, todayIso) {
  if (isClosedServiceOrder(order) || order?.status === READY_FOR_PICKUP_STATUS) return 0;
  return daysOverdue(order?.planned_date, todayIso);
}
