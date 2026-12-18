import type { ComponentType } from 'react';
import GalpaoProduto from './GalpaoProduto';
import RegistroPortariaProduto from './RegistroPortariaProduto';
import MonitorDocumentoFiscalProduto from './MonitorDocumentoFiscalProduto';
import CertificadosProduto from './CertificadosProduto';
import ClientesProduto from './ClientesProduto';
import UsuariosProduto from './UsuariosProduto';

// Registro dos produtos integrados ao Infor LN.
// Para adicionar um produto: crie o componente, registre aqui e
// aponte um item do menu (menuConfig.ts) para o mesmo id.
export const PRODUTOS: Record<string, ComponentType> = {
  'galpao-3d': GalpaoProduto,
  'registro-portaria': RegistroPortariaProduto,
  'monitor-documento-fiscal': MonitorDocumentoFiscalProduto,
  certificados: CertificadosProduto,
  clientes: ClientesProduto,
  usuarios: UsuariosProduto,
};
