export type TipoAmbiente = 'Development' | 'Homologation' | 'Production';

export const ROTULO_AMBIENTE: Record<TipoAmbiente, string> = {
  Development: 'Desenvolvimento',
  Homologation: 'Homologação',
  Production: 'Produção',
};
export const ORDEM_AMBIENTE: TipoAmbiente[] = ['Development', 'Homologation', 'Production'];

// Ambiente (DEV/HML/PRD) de um cliente, criado a partir de um .ionapi.
// Client secret e secret key do .ionapi NUNCA são guardados nem exibidos
// (no backend ficarão criptografados).
export interface Ambiente {
  id: number;
  tipo: TipoAmbiente;
  companhiaLn: string;
  ativo: boolean;
  ionTenantId: string;
  clientId: string;
  serviceAccessKey: string;
  apiBaseUrl: string;
}

// Cliente = tenant da plataforma.
export interface Cliente {
  id: number;
  nome: string;
  cnpj: string; // só dígitos
  ativo: boolean;
  ambientes: Ambiente[];
}

export const soDigitos = (s: string) => s.replace(/\D/g, '');

export const formatarCnpj = (c: string) =>
  c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
