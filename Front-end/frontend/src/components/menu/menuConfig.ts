// Estrutura do menu lateral, definida apenas aqui no código-fonte.
// Árvore de profundidade livre:
// - `produto`: id de um produto registrado em produtos/registro.tsx.
// - `icone`: nome de um ícone de icones.tsx (usado nos menus pais).
// - Item sem `produto` e com `filhos` funciona só como agrupador.
// - Item sem `produto` e sem `filhos` mostra a tela "em construção".
import type { NomeIcone } from './icones';
import { ehAdmin, type Usuario } from '../usuarios/tipos';

export interface ItemMenu {
  id: string;
  rotulo: string;
  produto?: string;
  icone?: NomeIcone;
  // Restringe por perfil, sem depender de permissão por usuário:
  // 'admin' = superadmin e admin do cliente; 'superadmin' = só superadmin.
  acesso?: 'admin' | 'superadmin';
  filhos?: ItemMenu[];
}

export const MENU: ItemMenu[] = [
  {
    id: 'logistica',
    rotulo: 'Logística',
    icone: 'caminhao',
    filhos: [{ id: 'galpao-3d', rotulo: 'Galpão 3D', produto: 'galpao-3d' }],
  },
  {
    id: 'nfe',
    rotulo: 'Notas Fiscais Eletrônicas',
    icone: 'nota',
    filhos: [
      { id: 'registro-portaria', rotulo: 'Registro de portaria', produto: 'registro-portaria' },
      {
        id: 'controle-documentos',
        rotulo: 'Controle de Documentos NF-e',
        filhos: [
          {
            id: 'monitor-documento-fiscal',
            rotulo: 'Monitor documento fiscal',
            produto: 'monitor-documento-fiscal',
          },
        ],
      },
    ],
  },
  // Menu pai dos fluxos de aprovação no portal; as telas filhas virão depois.
  { id: 'fluxos-aprovacao', rotulo: 'Fluxos de aprovação no portal', icone: 'aprovacao' },
  {
    id: 'administracao',
    rotulo: 'Administração',
    icone: 'engrenagem',
    filhos: [
      { id: 'clientes', rotulo: 'Clientes', produto: 'clientes', acesso: 'superadmin' },
      { id: 'usuarios', rotulo: 'Usuários', produto: 'usuarios', acesso: 'admin' },
      {
        id: 'certificados',
        rotulo: 'Certificados digitais',
        produto: 'certificados',
        acesso: 'admin',
      },
    ],
  },
];

export function acharItem(itens: ItemMenu[], id: string): ItemMenu | null {
  for (const item of itens) {
    if (item.id === id) return item;
    const filho = item.filhos && acharItem(item.filhos, id);
    if (filho) return filho;
  }
  return null;
}

export function primeiroProduto(itens: ItemMenu[]): ItemMenu | null {
  for (const item of itens) {
    if (item.produto) return item;
    const filho = item.filhos && primeiroProduto(item.filhos);
    if (filho) return filho;
  }
  return null;
}

// Cadeia de ids do topo até `id` (para abrir os pais do item ativo).
export function caminhoAte(itens: ItemMenu[], id: string): string[] | null {
  for (const item of itens) {
    if (item.id === id) return [item.id];
    const sub = item.filhos && caminhoAte(item.filhos, id);
    if (sub) return [item.id, ...sub];
  }
  return null;
}

// Telas (folhas do menu) que podem ser liberadas por usuário.
// As com `acesso` definido ficam de fora: não dependem de permissão.
export function listarTelas(
  itens: ItemMenu[],
  grupo = ''
): { id: string; rotulo: string; grupo: string }[] {
  return itens.flatMap((item) =>
    item.filhos?.length
      ? listarTelas(item.filhos, grupo ? `${grupo} › ${item.rotulo}` : item.rotulo)
      : item.acesso
        ? []
        : [{ id: item.id, rotulo: item.rotulo, grupo: grupo || 'Geral' }]
  );
}

// Menu que o usuário enxerga. Administradores veem tudo; o usuário
// normal só as telas liberadas. Pais sem filhos visíveis somem.
export function filtrarMenu(itens: ItemMenu[], usuario: Usuario): ItemMenu[] {
  return itens.flatMap((item) => {
    if (item.filhos?.length) {
      const filhos = filtrarMenu(item.filhos, usuario);
      return filhos.length ? [{ ...item, filhos }] : [];
    }
    const admin = ehAdmin(usuario.perfil);
    const permitido =
      item.acesso === 'superadmin'
        ? usuario.perfil === 'superadmin'
        : item.acesso === 'admin'
          ? admin
          : admin || usuario.telas.includes(item.id);
    return permitido ? [item] : [];
  });
}
