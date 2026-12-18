import type { Usuario } from './tipos';

// Dados mockados (sem backend por enquanto).
export const USUARIOS_MOCK: Usuario[] = [
  { id: 1, nome: 'Marina Duarte', email: 'marina@inexxa.com.br', perfil: 'superadmin', tenantId: null, ativo: true, telas: [] },
  { id: 2, nome: 'Carlos Prado', email: 'carlos@protecta.com.br', perfil: 'admin_cliente', tenantId: 1, ativo: true, telas: [] },
  { id: 3, nome: 'Fernanda Lima', email: 'fernanda@protecta.com.br', perfil: 'usuario', tenantId: 1, ativo: true, telas: ['galpao-3d'] },
  { id: 4, nome: 'Rafael Souza', email: 'rafael@protecta.com.br', perfil: 'usuario', tenantId: 1, ativo: true, telas: [] },
  { id: 5, nome: 'Paula Mendes', email: 'paula@protecta.com.br', perfil: 'usuario', tenantId: 2, ativo: false, telas: ['galpao-3d'] },
];
