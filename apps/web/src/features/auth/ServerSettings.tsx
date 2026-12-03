import { useState } from 'react';
import { getServerUrl, request, setServerUrl } from '../../lib/api';
import { Button, ErrorNote } from '../../components/ui';

/** Dirección del servidor de ModaNet. Necesaria en la app Android; en la web se usa el mismo dominio. */
export function ServerSettings({ onSaved }: { onSaved?: () => void }) {
  const [value, setValue] = useState(getServerUrl());
  const [status, setStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [error, setError] = useState('');

  const save = async () => {
    const url = value.trim();
    if (url && !/^https?:\/\/.+/.test(url)) {
      setStatus('error');
      setError('Escribe la dirección completa, con http:// o https://');
      return;
    }
    setStatus('checking');
    const previous = getServerUrl();
    await setServerUrl(url);
    try {
      await request('/api/health', { auth: false });
      setStatus('ok');
      onSaved?.();
    } catch {
      await setServerUrl(previous);
      setStatus('error');
      setError(`No hay ningún servidor de ModaNet en ${url || 'esta dirección'}.`);
    }
  };

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Dirección del servidor</span>
        <input
          className="field"
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="http://192.168.1.50:3000"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setStatus('idle');
          }}
        />
      </label>
      {status === 'error' && <ErrorNote>{error}</ErrorNote>}
      {status === 'ok' && <p className="text-sm text-denim">Conectado.</p>}
      <Button type="button" variant="solid" size="sm" onClick={save} loading={status === 'checking'}>
        Conectar
      </Button>
    </div>
  );
}
