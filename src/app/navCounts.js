import { useEffect, useRef, useState } from 'react';
import { fetchRentals } from '../services/rentalsService';
import { fetchServiceOrders } from '../services/serviceOrdersService';
import { fetchOrganizerTasks } from '../services/organizerService';
import { getLocalIsoDate, getRentalOverdueDays } from '../features/rentals/rentalHelpers.jsx';
import { getServiceOverdueDays } from '../features/service/serviceStatus.js';

// Liczniki „po terminie” w menu i w dolnym pasku telefonu. Liczone tak samo jak na Pulpicie.
const REFRESH_MS = 3 * 60 * 1000;
const DONE_TASK_STATUSES = new Set(['Zakończone', 'Anulowane', 'done', 'completed']);

export function countOverdue({ rentals = [], service = [], tasks = [] }, today = getLocalIsoDate()) {
  return {
    rentals: rentals.filter((rental) => rental.status !== 'returned' && getRentalOverdueDays(rental) > 0).length,
    service: service.filter((order) => getServiceOverdueDays(order, today) > 0).length,
    projects: tasks.filter((task) => !task.archived && !DONE_TASK_STATUSES.has(task.status) && task.due_date && String(task.due_date).slice(0, 10) < today).length
  };
}

export function useNavCounts({ enabled = true, allowedModuleIds, refreshKey = '' } = {}) {
  const [counts, setCounts] = useState({ rentals: 0, service: 0, projects: 0 });
  const canRentals = Boolean(allowedModuleIds?.has('rentals'));
  const canService = Boolean(allowedModuleIds?.has('service'));
  const canProjects = Boolean(allowedModuleIds?.has('projects'));
  const lastLoadRef = useRef(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const load = async (force = false) => {
      // Zmiana modułu odświeża liczniki, ale nie częściej niż co 20 s.
      if (!force && Date.now() - lastLoadRef.current < 20000) return;
      lastLoadRef.current = Date.now();
      const empty = Promise.resolve({ data: [] });
      const [rentals, service, tasks] = await Promise.all([
        canRentals ? fetchRentals().catch(() => ({ data: [] })) : empty,
        canService ? fetchServiceOrders().catch(() => ({ data: [] })) : empty,
        canProjects ? fetchOrganizerTasks().catch(() => ({ data: [] })) : empty
      ]);
      if (!active) return;
      setCounts(countOverdue({ rentals: rentals.data ?? [], service: service.data ?? [], tasks: tasks.data ?? [] }));
    };
    load();
    const timer = window.setInterval(() => load(true), REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, canRentals, canService, canProjects, refreshKey]);

  useEffect(() => { lastLoadRef.current = 0; }, [canRentals, canService, canProjects]);

  return counts;
}
