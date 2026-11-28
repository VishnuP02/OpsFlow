import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { api } from "../api";

const isLocked = (user) => user.locked_until && new Date(user.locked_until) > new Date();

function AdminPanel({ currentUserId }) {
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [userList, auditList] = await Promise.all([api.listUsers(), api.listAudit(100)]);
      setUsers(userList);
      setEvents(auditList);
    } catch (error) {
      toast.error(error.message || "Unable to load admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (action, success) => {
    try {
      await action();
      toast.success(success);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  if (loading) return <div className="loading-screen">Loading admin data...</div>;

  return (
    <div className="admin-grid">
      <section className="request-panel">
        <div className="panel-header">
          <h2>User management</h2>
          <button className="small-btn" type="button" onClick={load}>
            Refresh
          </button>
        </div>

        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const locked = isLocked(user);

              return (
                <tr key={user.id}>
                  <td>
                    <strong>{user.email}</strong>
                    {isSelf && <span>You</span>}
                  </td>
                  <td>
                    <select
                      className="role-select"
                      value={user.role}
                      disabled={isSelf}
                      aria-label={`Role for ${user.email}`}
                      onChange={(e) =>
                        change(
                          () => api.updateUser(user.id, { role: e.target.value }),
                          "Role updated."
                        )
                      }
                    >
                      <option value="operator">Operator</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>
                    {!user.is_active ? (
                      <span className="status-pill disabled">Disabled</span>
                    ) : locked ? (
                      <span className="status-pill locked">Locked</span>
                    ) : (
                      <span className="status-pill active">Active</span>
                    )}
                  </td>
                  <td>{new Date(user.created_at).toLocaleDateString()}</td>
                  <td>
                    <div className="action-row">
                      {locked && (
                        <button
                          className="small-btn"
                          type="button"
                          onClick={() =>
                            change(() => api.unlockUser(user.id), "Account unlocked.")
                          }
                        >
                          Unlock
                        </button>
                      )}
                      <button
                        className={`small-btn ${user.is_active ? "danger" : ""}`}
                        type="button"
                        disabled={isSelf}
                        onClick={() =>
                          change(
                            () => api.updateUser(user.id, { is_active: !user.is_active }),
                            user.is_active ? "Account disabled." : "Account enabled."
                          )
                        }
                      >
                        {user.is_active ? "Disable" : "Enable"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="request-panel">
        <div className="panel-header">
          <h2>Audit log</h2>
        </div>

        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Account</th>
              <th>Event</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan="4" className="empty-state">
                  No events recorded yet.
                </td>
              </tr>
            ) : (
              events.map((event) => (
                <tr key={event.id}>
                  <td>{new Date(event.created_at).toLocaleString()}</td>
                  <td>{event.email || "unknown"}</td>
                  <td>
                    <span className="audit-action">{event.action}</span>
                  </td>
                  <td>{event.detail || ""}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default AdminPanel;
