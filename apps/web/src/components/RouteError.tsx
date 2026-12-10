export function RouteError() {
  return (
    <div className="page-state" role="alert">
      <p>This page stopped working. Reload to try again.</p>
      <button type="button" className="primary" onClick={() => window.location.reload()}>Reload</button>
    </div>
  );
}
