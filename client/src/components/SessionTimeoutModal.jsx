export default function SessionTimeoutModal({ secondsLeft, onStaySignedIn, onLogout }) {
  return (
    <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="timeout-title">
      <div className="modal-card">
        <h3 id="timeout-title">Session expiring</h3>
        <p>
          You will be signed out in <strong>{secondsLeft}s</strong> because of inactivity.
        </p>
        <div className="modal-actions">
          <button type="button" className="secondary-btn" onClick={onLogout}>
            Sign out
          </button>
          <button type="button" className="primary-btn" onClick={onStaySignedIn}>
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  );
}
