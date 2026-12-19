import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api as axios } from '../api';
import { useAuth } from '../context/AuthContext';

const SEVERITY = {
  critical: { bg: '#FFF5F5', color: '#C53030', border: '#FEB2B2', dot: '#E53E3E' },
  medium:   { bg: '#FFFAF0', color: '#C05621', border: '#FBD38D', dot: '#ED8936' },
  low:      { bg: '#F0FFF4', color: '#276749', border: '#9AE6B4', dot: '#48BB78' },
};

const STATUS = {
  pending:    { bg: '#EBF8FF', color: '#2B6CB0' },
  dispatched: { bg: '#FAF5FF', color: '#553C9A' },
  resolved:   { bg: '#F0FFF4', color: '#276749' },
};

export default function Emergencies() {
  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [emergencies, setEmergencies] = useState([]);
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState('');
  const [filter, setFilter]           = useState('all');
  const [updating, setUpdating]       = useState(null);

  const fetchEmergencies = useCallback(async () => {
    try {
      const { data } = await axios.get(
        `${process.env.REACT_APP_API_URL}/api/emergencies`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setEmergencies(data.emergencies);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load emergencies');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchEmergencies();
    const interval = setInterval(fetchEmergencies, 15000);
    return () => clearInterval(interval);
  }, [fetchEmergencies]);

  const handleStatusChange = async (id, status) => {
    setUpdating(id);
    try {
      await axios.patch(
        `${process.env.REACT_APP_API_URL}/api/emergencies/${id}/status`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setEmergencies(prev =>
        prev.map(e => e.id === id ? { ...e, status } : e)
      );
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed');
    } finally {
      setUpdating(null);
    }
  };

  const canDispatch = ['dispatcher', 'admin'].includes(user?.role);

  const filtered = filter === 'all'
    ? emergencies
    : emergencies.filter(e => e.severity === filter);

  const counts = {
    all:      emergencies.length,
    critical: emergencies.filter(e => e.severity === 'critical').length,
    medium:   emergencies.filter(e => e.severity === 'medium').length,
    low:      emergencies.filter(e => e.severity === 'low').length,
  };

  const styles = {
    page:    { padding: '2rem', maxWidth: '860px', margin: '0 auto' },
    header:  { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' },
    title:   { fontSize: '18px', fontWeight: '500' },
    newBtn:  { padding: '8px 16px', background: '#E53E3E', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: '500', cursor: 'pointer' },
    statRow: { display: 'flex', gap: '10px', marginBottom: '1.25rem' },
    stat:    (sev) => ({ flex: 1, background: sev ? SEVERITY[sev].bg : '#f7f7f5', border: `0.5px solid ${sev ? SEVERITY[sev].border : '#eee'}`, borderRadius: '8px', padding: '0.75rem', textAlign: 'center' }),
    statNum: (sev) => ({ fontSize: '22px', fontWeight: '500', color: sev ? SEVERITY[sev].color : '#333' }),
    statLbl: { fontSize: '11px', color: '#888', marginTop: '2px' },
    filters: { display: 'flex', gap: '8px', marginBottom: '1.25rem' },
    chip:    (active) => ({ padding: '5px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', border: '0.5px solid', background: active ? '#1A202C' : 'transparent', color: active ? '#fff' : '#666', borderColor: active ? '#1A202C' : '#ddd', transition: 'all 0.15s' }),
    table:   { width: '100%', borderCollapse: 'collapse' },
    th:      { fontSize: '11px', fontWeight: '500', color: '#888', textAlign: 'left', padding: '8px 12px', borderBottom: '0.5px solid #eee', textTransform: 'uppercase', letterSpacing: '0.04em' },
    td:      { padding: '12px', borderBottom: '0.5px solid #f5f5f5', fontSize: '13px', verticalAlign: 'middle' },
    sevBadge:(sev) => ({ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '500', background: SEVERITY[sev].bg, color: SEVERITY[sev].color, border: `0.5px solid ${SEVERITY[sev].border}` }),
    dot:     (sev) => ({ width: '6px', height: '6px', borderRadius: '50%', background: SEVERITY[sev].dot, flexShrink: 0 }),
    stBadge: (st) => ({ fontSize: '11px', padding: '3px 10px', borderRadius: '20px', background: STATUS[st]?.bg || '#f5f5f5', color: STATUS[st]?.color || '#666' }),
    select:  { height: '30px', padding: '0 8px', border: '0.5px solid #ddd', borderRadius: '6px', fontSize: '12px', background: '#fff', cursor: 'pointer' },
    empty:   { textAlign: 'center', padding: '3rem', color: '#aaa', fontSize: '14px' },
    refresh: { padding: '6px 14px', border: '0.5px solid #ddd', borderRadius: '8px', background: 'none', fontSize: '13px', cursor: 'pointer' },
    autoTag: { fontSize: '11px', color: '#aaa', marginLeft: '8px' },
  };

  if (loading) return <div style={{ padding: '2rem', color: '#888' }}>Loading emergencies...</div>;
  if (error)   return <div style={{ padding: '2rem', color: 'red' }}>{error}</div>;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Active emergencies</h1>
          <span style={styles.autoTag}>Auto-refreshes every 15s</span>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button style={styles.refresh} onClick={fetchEmergencies}>Refresh</button>
          {canDispatch && (
            <button style={styles.newBtn} onClick={() => navigate('/emergencies/new')}>
              + New emergency
            </button>
          )}
        </div>
      </div>

      <div style={styles.statRow}>
        <div style={styles.stat(null)}>
          <div style={styles.statNum(null)}>{counts.all}</div>
          <div style={styles.statLbl}>Total active</div>
        </div>
        {['critical', 'medium', 'low'].map(s => (
          <div key={s} style={styles.stat(s)}>
            <div style={styles.statNum(s)}>{counts[s]}</div>
            <div style={styles.statLbl}>{s.charAt(0).toUpperCase() + s.slice(1)}</div>
          </div>
        ))}
      </div>

      <div style={styles.filters}>
        {['all', 'critical', 'medium', 'low'].map(f => (
          <span key={f} style={styles.chip(filter === f)} onClick={() => setFilter(f)}>
            {f === 'all' ? `All (${counts.all})` : `${f.charAt(0).toUpperCase() + f.slice(1)} (${counts[f]})`}
          </span>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div style={styles.empty}>No emergencies in this category.</div>
      ) : (
        <div style={{ background: '#fff', border: '0.5px solid #eee', borderRadius: '12px', overflow: 'hidden' }}>
          <table style={styles.table}>
            <thead>
              <tr>
                {['#', 'Patient', 'Location', 'Severity', 'Status', 'Created by', 'Time', canDispatch ? 'Action' : ''].filter(Boolean).map(h => (
                  <th key={h} style={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(e => (
                <tr key={e.id} style={{ background: e.severity === 'critical' ? '#fffafa' : '#fff' }}>
                  <td style={styles.td}>
                    <span style={{ fontWeight: '500', color: '#333' }}>#{e.id}</span>
                  </td>
                  <td style={styles.td}>
                    {e.patient_name || <span style={{ color: '#aaa' }}>Unknown</span>}
                  </td>
                  <td style={{ ...styles.td, maxWidth: '180px' }}>
                    <span style={{ fontSize: '12px', color: '#666' }}>
                      {e.location_address || `${parseFloat(e.latitude).toFixed(3)}, ${parseFloat(e.longitude).toFixed(3)}`}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.sevBadge(e.severity)}>
                      <span style={styles.dot(e.severity)}></span>
                      {e.severity}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.stBadge(e.status)}>{e.status}</span>
                  </td>
                  <td style={styles.td}>
                    <span style={{ fontSize: '12px', color: '#888' }}>{e.created_by_name || '—'}</span>
                  </td>
                  <td style={styles.td}>
                    <span style={{ fontSize: '12px', color: '#aaa' }}>
                      {new Date(e.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </td>
                  {canDispatch && (
                    <td style={styles.td}>
                      <select
                        style={styles.select}
                        value={e.status}
                        disabled={updating === e.id}
                        onChange={ev => handleStatusChange(e.id, ev.target.value)}
                      >
                        <option value="pending">Pending</option>
                        <option value="dispatched">Dispatched</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
