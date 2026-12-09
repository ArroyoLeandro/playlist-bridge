import type { ConnectionState } from '../../adapters/storage/tokenStore';

const LABEL: Record<ConnectionState, string> = {
  connected: 'Conectado',
  expired: 'Sesión vencida',
  disconnected: 'Sin conectar',
};

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  return <span className={`badge badge-${state}`}>{LABEL[state]}</span>;
}
