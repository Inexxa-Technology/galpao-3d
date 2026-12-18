export type Perfil = 'superadmin' | 'admin_cliente' | 'usuario';

export const ROTULO_PERFIL: Record<Perfil, string> = {
  superadmin: 'Superadmin',
  admin_cliente: 'Admin do cliente',
  usuario: 'Usuário',
};

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  perfil: Perfil;
  // Cliente (tenant) ao qual o usuário pertence; null = plataforma (superadmin).
  tenantId: number | null;
  ativo: boolean;
  // Ids das telas do menu (menuConfig.ts) que o usuário enxerga.
  // Só vale para o perfil "usuario"; os administradores veem todas.
  telas: string[];
}

// Superadmin e admin do cliente gerenciam usuários e permissões de tela.
export const ehAdmin = (perfil: Perfil) => perfil !== 'usuario';
