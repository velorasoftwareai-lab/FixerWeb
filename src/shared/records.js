
export function upsertRecordById(currentRows, incomingRow) {
  const incomingId = String(incomingRow?.id ?? incomingRow?.localId ?? '').trim();
  if (!incomingId) return currentRows;
  const exists = currentRows.some((row) => String(row.id ?? row.localId) === incomingId);
  return exists
    ? currentRows.map((row) => String(row.id ?? row.localId) === incomingId ? { ...row, ...incomingRow } : row)
    : [...currentRows, incomingRow];
}

export function removeRecordById(currentRows, removedRow) {
  const removedId = String(removedRow?.id ?? removedRow?.localId ?? '').trim();
  if (!removedId) return currentRows;
  return currentRows.filter((row) => String(row.id ?? row.localId) !== removedId);
}

export function createEmptyUserAccess(user = null) {
  return {
    profile: user?.id
      ? {
        id: user.id,
        email: user.email ?? '',
        full_name: '',
        role: 'user',
        is_active: true,
        created_at: null,
        updated_at: null
      }
      : null,
    permissions: [],
    hasPermission: () => false,
    errors: [],
    fallback: true
  };
}
