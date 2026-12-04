import { useState } from 'react';
import { getServerUrl, request, setServerUrl } from '../../lib/api';
import { Button, ErrorNote } from '../../components/ui';
import { useI18n } from '../../i18n';

/** Dirección del servidor de ModaNet. Necesaria en la app Android; en la web se usa el mismo dominio. */
export function ServerSettings({ onSaved }: { onSaved?: () => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState(getServerUrl());
  const [status, setStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [error, setError] = useState('');

  const save = async () => {
    const url = value.trim();
    if (url && !/^https?:\/\/.+/.test(url)) {
      setStatus('error');
      setError(t('server.full_url'));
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
      setError(t('server.not_found', { url: url || t('server.this_address') }));
    }
  };

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">{t('server.address')}</span>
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
      {status === 'ok' && <p className="text-sm text-denim">{t('server.connected')}</p>}
      <Button type="button" variant="solid" size="sm" onClick={save} loading={status === 'checking'}>
        {t('server.connect')}
      </Button>
    </div>
  );
}
