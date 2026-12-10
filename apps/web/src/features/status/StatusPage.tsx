import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { ApiError, toApiError } from '../../lib/errors';

async function fetchHealth() {
  const res = await api.health.$get();
  if (!res.ok) throw await toApiError(res);
  return res.json();
}

export function StatusPage() {
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['health'], queryFn: fetchHealth });

  if (isPending) return <p role="status">Checking API status…</p>;
  if (error) {
    const message = error instanceof ApiError ? error.message : 'Could not reach the server.';
    return (
      <div role="alert">
        <p>{message}</p>
        <button type="button" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    );
  }
  return <p role="status">API status: {data.status}</p>;
}
