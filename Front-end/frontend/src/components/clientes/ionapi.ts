// Leitura do arquivo .ionapi (credenciais de Backend Service do ION API
// Gateway), no navegador. Mesmas regras do IonApiFile.Parse do portaria-nfe.
// Client secret (cs) e secret key (sask) são validados mas descartados.
export interface CredenciaisIon {
  ionTenantId: string;
  clientId: string;
  serviceAccessKey: string;
  apiBaseUrl: string;
}

export function lerIonApi(texto: string): CredenciaisIon {
  let f: Record<string, unknown>;
  try {
    const bruto = JSON.parse(texto);
    if (!bruto || typeof bruto !== 'object') throw new Error();
    f = bruto as Record<string, unknown>;
  } catch {
    throw new Error('o arquivo não é um JSON válido.');
  }

  const t = (k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '');

  if (!t('saak') || !t('sask'))
    throw new Error(
      "o .ionapi não tem saak/sask. Gere as credenciais como 'Backend Service' com service account."
    );
  if (!t('ci') || !t('pu') || !t('iu') || !t('ti'))
    throw new Error('o .ionapi está incompleto (faltam ti, ci, pu ou iu).');

  return {
    ionTenantId: t('ti'),
    clientId: t('ci'),
    serviceAccessKey: t('saak'),
    apiBaseUrl: t('iu'),
  };
}
