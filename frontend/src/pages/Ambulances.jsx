import { useCallback, useEffect, useState } from 'react';
import { api as axios } from '../api';
import { useAuth } from '../context/AuthContext';

const STATUS_STYLES = {
  available:   { bg: '#F0FFF4', color: '#276749', border: '#9AE6B4' },
  dispatched:  { bg: '#EBF8FF', color: '#2B6CB0', border: '#90CDF4' },
  maintenance: { bg: '#FFFAF0', color: '#C05621', border: '#FBD38D' },
};

export default function Ambulances() {
  const { token, user } = useAuth();
  const [ambulances, setAmbulances] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [filter, setFilter]         = useState('all');
  const [updating, setUpdating]     = useState(null);

  const fetchAmbulances = useCallback(async () => {
    try {
      const { data } = await axios.get(
        `${process.env.REACT_APP_API_URL}/api/ambulances`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setAmbulances(data.ambulances);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load ambulances');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchAmbulances(); }, [fetchAmbulances]);

  const handleStatusChange = async (id, newStatus) => {
    setUpdating(id);
    try {
      await axios.patch(
        `${process.env.REACT_APP_API_URL}/api/ambulances/${id}/status`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setAmbulances(prev =>
        prev.map(a => a.id === id ? { ...a, status: newStatus } : a)
      );
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed');
    } finally {
      setUpdating(null);
    }
  };

  const filtered = filter === 'all'
    ? ambulances
    : ambulances.filter(a => a.status === filter);

  const counts = {
    all:         ambulances.length,
    available:   ambulances.filter(a => a.status === 'available').length,
    dispatched:  ambulances.filter(a => a.status === 'dispatched').length,
    maintenance: ambulances.filter(a => a.status === 'maintenance').length,
  };

  const styles = {
    page:    { padding: '2rem', maxWidth: '800px', margin: '0 auto' },
    header:  { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' },
    title:   { fontSize: '18px', fontWeight: '500' },
    filters: { display: 'flex', gap: '8px', marginBottom: '1.25rem', flexWrap: 'wrap' },
    chip: (active) => ({
      padding: '5px 14px', borderRadius: '20px', fontSize: '12px',
      cursor: 'pointer', border: '0.5px solid',
      fontWeight: active ? '500' : '400',
      background: active ? '#1A202C' : 'transparent',
      color: active ? '#fff' : 'var(--color-text-secondary)',
      borderColor: active ? '#1A202C' : '#ddd',
      transition: 'all 0.15s',
    }),
    grid:  { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '12px' },
    card:  { background: '#fff', border: '0.5px solid #eee', borderRadius: '12px', padding: '1rem 1.25rem' },
    row:   { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' },
    vnum:  { fontSize: '14px', fontWeight: '500' },
    badge: (status) => ({
      fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '500',
      background: STATUS_STYLES[status]?.bg,
      color: STATUS_STYLES[status]?.color,
      border: `0.5px solid ${STATUS_STYLES[status]?.border}`,
    }),
    meta:  { fontSize: '12px', color: '#888', marginBottom: '4px' },
    select: {
      width: '100%', height: '34px', padding: '0 10px',
      border: '0.5px solid #ddd', borderRadius: '8px',
      fontSize: '12px', marginTop: '10px', cursor: 'pointer',
      background: '#fff',
    },
    refreshBtn: {
      padding: '6px 14px', border: '0.5px solid #ddd',
      borderRadius: '8px', background: 'none',
      fontSize: '13px', cursor: 'pointer',
    },
    statRow: { display: 'flex', gap: '10px', marginBottom: '1.25rem' },
    stat: { flex: 1, background: '#f7f7f5', borderRadius: '8px', padding: '0.75rem', textAlign: 'center' },
    statNum: { fontSize: '22px', fontWeight: '500' },
    statLbl: { fontSize: '11px', color: '#888', marginTop: '2px' },
  };

  if (loading) return <div style={{ padding: '2rem', color: '#888' }}>Loading ambulances...</div>;
  if (error)   return <div style={{ padding: '2rem', color: 'red' }}>{error}</div>;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}>Ambulances</h1>
        <button style={styles.refreshBtn} onClick={fetchAmbulances}>Refresh</button>
      </div>

      <div style={styles.statRow}>
        {['available', 'dispatched', 'maintenance'].map(s => (
          <div key={s} style={styles.stat}>
            <div style={{ ...styles.statNum, color: STATUS_STYLES[s].color }}>{counts[s]}</div>
            <div style={styles.statLbl}>{s.charAt(0).toUpperCase() + s.slice(1)}</div>
          </div>
        ))}
      </div>

      <div style={styles.filters}>
        {['all', 'available', 'dispatched', 'maintenance'].map(f => (
          <span key={f} style={styles.chip(filter === f)} onClick={() => setFilter(f)}>
            {f === 'all' ? `All (${counts.all})` : `${f.charAt(0).toUpperCase() + f.slice(1)} (${counts[f]})`}
          </span>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p style={{ color: '#aaa', fontSize: '14px' }}>No ambulances in this category.</p>
      ) : (
        <div style={styles.grid}>
          {filtered.map(a => (
            <div key={a.id} style={styles.card}>
              <div style={styles.row}>
                <div style={styles.vnum}>{a.vehicle_number}</div>
                <span style={styles.badge(a.status)}>{a.status}</span>
              </div>
              <div style={styles.meta}>
                Driver: {a.driver_name || <em>Unassigned</em>}
              </div>
              <div style={styles.meta}>
                Location: {a.latitude && a.longitude
                  ? `${parseFloat(a.latitude).toFixed(4)}, ${parseFloat(a.longitude).toFixed(4)}`
                  : 'Unknown'}
              </div>
              <div style={styles.meta}>
                Last updated: {new Date(a.last_updated).toLocaleTimeString()}
              </div>
              {user?.role !== 'hospital_staff' && <select
                style={styles.select}
                value={a.status}
                disabled={updating === a.id}
                onChange={e => handleStatusChange(a.id, e.target.value)}
              >
                <option value="available">Set available</option>
                <option value="dispatched">Set dispatched</option>
                <option value="maintenance">Set maintenance</option>
              </select>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
