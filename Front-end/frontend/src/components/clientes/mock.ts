import type { Cliente } from './tipos';

// Dados mockados (sem backend por enquanto). Valores fictícios.
export const CLIENTES_MOCK: Cliente[] = [
  {
    id: 1,
    nome: 'Protecta Indústria',
    cnpj: '12345678000190',
    ativo: true,
    ambientes: [
      {
        id: 1, tipo: 'Production', companhiaLn: '100', ativo: true,
        ionTenantId: 'PROTECTA_PRD', clientId: 'PROTECTA_PRD~demo-client-prd',
        serviceAccessKey: 'PROTECTA_PRD#demo-access-key',
        apiBaseUrl: 'https://mingle-ionapi.inforcloudsuite.com/PROTECTA_PRD',
      },
      {
        id: 2, tipo: 'Development', companhiaLn: '900', ativo: true,
        ionTenantId: 'PROTECTA_DEV', clientId: 'PROTECTA_DEV~demo-client-dev',
        serviceAccessKey: 'PROTECTA_DEV#demo-access-key',
        apiBaseUrl: 'https://mingle-ionapi.inforcloudsuite.com/PROTECTA_DEV',
      },
    ],
  },
  { id: 2, nome: 'Metalúrgica Minas', cnpj: '98765432000155', ativo: true, ambientes: [] },
];
