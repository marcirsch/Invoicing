import { useMemo, useState } from 'react';
import type { Customer } from '../../shared/domain/customer';
interface Props {
  customers: Customer[];
  csvPath: string | null;
  loading: boolean;
  onAdd(): void;
  onEdit(customer: Customer): void;
  onDelete(customer: Customer): void;
  onSelectCsv(): void;
  onCreateCsv(): void;
  canInitializeEmptyCsv: boolean;
  onInitializeEmptyCsv(): void;
  onReload(): void;
  requiresDefaultRateMigration: boolean;
  onMigrateDefaultRate(): void;
  saving: boolean;
}
export function CustomerList({
  customers,
  csvPath,
  loading,
  onAdd,
  onEdit,
  onDelete,
  onSelectCsv,
  onCreateCsv,
  canInitializeEmptyCsv,
  onInitializeEmptyCsv,
  onReload,
  requiresDefaultRateMigration,
  onMigrateDefaultRate,
  saving,
}: Props): JSX.Element {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const q = query.toLocaleLowerCase();
    return customers.filter((customer) =>
      [
        customer.name,
        customer.email,
        customer.phone,
        customer.address.city,
      ].some((value) => value.toLocaleLowerCase().includes(q)),
    );
  }, [customers, query]);
  return (
    <section className="panel">
      <div className="section-heading customer-section-heading">
        <div className="customer-heading-copy">
          <h2>Customers</h2>
          <p className="customer-csv-path">
            {csvPath ?? 'Choose a CSV file to manage customers.'}
          </p>
        </div>
        <div className="customer-header-actions">
          <div className="button-row customer-file-actions">
            <button type="button" className="secondary" onClick={onCreateCsv}>
              Create customer CSV…
            </button>
            <button type="button" className="secondary" onClick={onSelectCsv}>
              Choose CSV…
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!csvPath || loading}
              onClick={onReload}
            >
              Reload
            </button>
          </div>
          <div className="customer-primary-actions">
            <button
              type="button"
              disabled={!csvPath || requiresDefaultRateMigration}
              onClick={onAdd}
            >
              Add customer
            </button>
          </div>
        </div>
      </div>
      {canInitializeEmptyCsv && (
        <div className="empty-state" role="status">
          <p>
            The selected customer CSV is empty. Initialize it with the standard
            customer columns to start adding customers.
          </p>
          <button type="button" onClick={onInitializeEmptyCsv}>
            Initialize empty CSV
          </button>
        </div>
      )}
      {requiresDefaultRateMigration && (
        <div className="empty-state" role="status">
          <p>
            This customer CSV does not have a defaultRate column. Customers
            remain available for invoices, but customer changes are disabled
            until the column is added. A fresh backup will be created first.
          </p>
          <button
            type="button"
            onClick={onMigrateDefaultRate}
            disabled={saving || loading}
          >
            Add defaultRate column
          </button>
        </div>
      )}
      {csvPath && (
        <label className="search-field" htmlFor="customer-search">
          Search customers
          <input
            id="customer-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, email, phone, or city"
          />
        </label>
      )}
      {loading ? (
        <p role="status">Loading customers…</p>
      ) : !csvPath ? (
        <div className="empty-state">
          <p>No customer CSV selected yet.</p>
          <button type="button" onClick={onSelectCsv}>
            Choose customer CSV
          </button>
        </div>
      ) : customers.length === 0 ? (
        <div className="empty-state">
          <p>This CSV has no customers yet.</p>
          <button
            type="button"
            disabled={requiresDefaultRateMigration}
            onClick={onAdd}
          >
            Add the first customer
          </button>
        </div>
      ) : visible.length === 0 ? (
        <p>No customers match “{query}”.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Phone</th>
                <th scope="col">City</th>
                <th scope="col">Default rate</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((customer) => (
                <tr key={customer.id}>
                  <td>{customer.name}</td>
                  <td>{customer.email}</td>
                  <td>{customer.phone}</td>
                  <td>{customer.address.city}</td>
                  <td>
                    {customer.defaultRate
                      ? `${customer.defaultRate} / hour`
                      : '—'}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => onEdit(customer)}
                        disabled={requiresDefaultRateMigration}
                        aria-label={`Edit ${customer.name}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => onDelete(customer)}
                        disabled={requiresDefaultRateMigration}
                        aria-label={`Delete ${customer.name}`}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
