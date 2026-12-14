// Prosta baza w pamięci, udająca klienta Supabase (tylko metody używane przez serwer MCP Fixera).

function likeToRegex(pattern) {
  const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${escaped}$`, 'i');
}

function parseList(value) {
  return value.replace(/^\(|\)$/g, '').split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
}

function splitTopLevel(text) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(current);
      current = '';
    } else current += ch;
  }
  if (current) out.push(current);
  return out;
}

function orCondition(text) {
  const [col, op, ...rest] = text.split('.');
  const value = rest.join('.');
  if (op === 'ilike') return (row) => likeToRegex(value).test(String(row[col] ?? ''));
  if (op === 'eq') return (row) => String(row[col]) === value;
  if (op === 'in') {
    const list = parseList(value);
    return (row) => list.includes(String(row[col]));
  }
  throw new Error(`fake: nieobsługiwany warunek or ${text}`);
}

class Builder {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.op = 'select';
    this.filters = [];
    this.orders = [];
    this.lim = null;
    this.mode = 'many';
    this.returning = false;
  }

  rows() {
    if (!this.db.tables[this.table]) this.db.tables[this.table] = [];
    return this.db.tables[this.table];
  }

  select() {
    if (this.op !== 'select') this.returning = true;
    return this;
  }

  eq(col, value) { this.filters.push((r) => r[col] === value); return this; }
  lt(col, value) { this.filters.push((r) => r[col] != null && r[col] < value); return this; }
  lte(col, value) { this.filters.push((r) => r[col] != null && r[col] <= value); return this; }
  gt(col, value) { this.filters.push((r) => r[col] != null && r[col] > value); return this; }
  gte(col, value) { this.filters.push((r) => r[col] != null && r[col] >= value); return this; }
  is(col, value) { this.filters.push((r) => (r[col] ?? null) === value); return this; }
  in(col, values) { this.filters.push((r) => values.includes(r[col])); return this; }
  ilike(col, pattern) { this.filters.push((r) => likeToRegex(pattern).test(String(r[col] ?? ''))); return this; }
  not(col, op, value) {
    if (op !== 'in') throw new Error('fake: not obsługuje tylko in');
    const list = parseList(value);
    this.filters.push((r) => !list.includes(String(r[col])));
    return this;
  }
  or(text) {
    const conds = splitTopLevel(text).map(orCondition);
    this.filters.push((r) => conds.some((c) => c(r)));
    return this;
  }
  order(col, { ascending = true, nullsFirst = false } = {}) { this.orders.push({ col, ascending, nullsFirst }); return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  single() { this.mode = 'single'; return this; }

  insert(payload) { this.op = 'insert'; this.payload = payload; return this; }
  update(patch) { this.op = 'update'; this.payload = patch; return this; }
  upsert(payload) { this.op = 'upsert'; this.payload = payload; return this; }
  delete() { throw new Error('fake: delete nie powinien być używany przez serwer MCP'); }

  match() { return this.rows().filter((r) => this.filters.every((f) => f(r))); }

  execute() {
    const table = this.rows();
    let result;
    if (this.op === 'insert') {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((row) => {
        const now = new Date().toISOString();
        const created = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row };
        table.push(created);
        return created;
      });
      result = list;
    } else if (this.op === 'update') {
      result = this.match();
      result.forEach((row) => Object.assign(row, this.payload));
    } else if (this.op === 'upsert') {
      const row = this.payload;
      const keyCol = 'key' in row ? 'key' : 'id';
      const existing = table.find((r) => r[keyCol] === row[keyCol]);
      if (existing) Object.assign(existing, row);
      else table.push({ ...row });
      result = [existing ?? row];
    } else {
      result = this.match();
      for (const { col, ascending, nullsFirst } of [...this.orders].reverse()) {
        result = [...result].sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          if (av == null && bv == null) return 0;
          if (av == null) return nullsFirst ? -1 : 1;
          if (bv == null) return nullsFirst ? 1 : -1;
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return ascending ? cmp : -cmp;
        });
      }
      if (this.lim != null) result = result.slice(0, this.lim);
    }
    const copy = result.map((r) => ({ ...r }));
    if (this.mode === 'single') {
      if (copy.length !== 1) return { data: null, error: { message: `fake: oczekiwano 1 wiersza, jest ${copy.length}` } };
      return { data: copy[0], error: null };
    }
    if (this.mode === 'maybe') return { data: copy[0] ?? null, error: null };
    return { data: copy, error: null };
  }

  then(resolve, reject) {
    try {
      resolve(this.execute());
    } catch (err) {
      reject(err);
    }
  }
}

export function createFakeDb(tables = {}) {
  const db = { tables: JSON.parse(JSON.stringify(tables)) };
  db.from = (table) => new Builder(db, table);
  // Funkcje bazy (RPC) używane przez serwer MCP — uproszczone odpowiedniki funkcji z Supabase.
  db.rpc = async (name, params) => {
    if (name === 'create_rental_with_items') {
      const now = new Date().toISOString();
      const rental = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...params.p_rental };
      (db.tables.rentals ??= []).push(rental);
      for (const item of params.p_items ?? []) (db.tables.rental_items ??= []).push({ id: crypto.randomUUID(), rental_id: rental.id, ...item });
      const ids = new Set((params.p_items ?? []).map((i) => i.equipment_id).filter(Boolean));
      (db.tables.equipment ?? []).forEach((e) => { if (ids.has(e.id)) e.status = 'Wypożyczony'; });
      return { data: rental.id, error: null };
    }
    return { data: null, error: { message: `fake: brak funkcji ${name}` } };
  };
  return db;
}
