'use client';

import { useEffect, useState } from 'react';
import localFont from 'next/font/local';
import Galpao3D from '../components/Galpao3D';
import estilos from '../components/Galpao3D.module.css';
import PainelAnalitico from '../components/PainelAnalitico';
import { apiFetch } from '../services/api';
import {
  Armazem,
  buscarArmazens,
  buscarUnidades,
  Unidade,
} from '../services/unidadesService';

// Hanken Grotesk servida pelo próprio projeto: não depende de internet.
const fonte = localFont({
  src: '../components/fontes/HankenGrotesk.woff2',
  weight: '100 900',
  display: 'swap',
});

type Visao = '3d' | 'analitico';

const VISOES: [Visao, string][] = [
  ['3d', 'Galpão 3D'],
  ['analitico', 'Analítico'],
];

export default function Home() {
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [armazens, setArmazens] = useState<Armazem[]>([]);
  const [armazemAtual, setArmazemAtual] = useState<string | null>(null);
  // Visão atual: 3D (padrão) ou tela analítica (tabela).
  const [visao, setVisao] = useState<Visao>('3d');
  const [isAdmin, setIsAdmin] = useState(false);

  // Pergunta ao backend se quem está logado é admin, para mostrar
  // (ou não) o atalho para a tela de cadastro de usuários.
  useEffect(() => {
    let ativo = true;

    (async () => {
      try {
        const resposta = await apiFetch('/admin/me');
        const dados = await resposta.json();
        if (ativo) setIsAdmin(Boolean(dados.isAdmin));
      } catch {
        if (ativo) setIsAdmin(false);
      }
    })();

    return () => {
      ativo = false;
    };
  }, []);

  // Lista de armazéns (botões de navegação), atualizada a cada 30 s.
  useEffect(() => {
    let ativo = true;

    async function carregarArmazens() {
      try {
        const lista = await buscarArmazens();

        if (!ativo) return;

        setArmazens(lista);

        // Primeira carga: seleciona o primeiro armazém da lista.
        // Se o selecionado deixar de existir, volta para o primeiro.
        setArmazemAtual((atual) =>
          atual && lista.some((a) => a.codigo === atual)
            ? atual
            : lista[0]?.codigo ?? null
        );
      } catch (error) {
        console.error('Erro ao atualizar armazéns:', error);
      }
    }

    carregarArmazens();

    const intervalo = window.setInterval(carregarArmazens, 30_000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);
    };
  }, []);

  // Unidades do armazém selecionado: recarrega ao trocar de armazém
  // e a cada 30 s.
  useEffect(() => {
    if (!armazemAtual) return;

    let ativo = true;

    // Limpa as caixas do armazém anterior enquanto o novo carrega.
    setUnidades([]);

    async function carregarUnidades() {
      try {
        const dados = await buscarUnidades(armazemAtual);

        if (ativo) {
          setUnidades(dados);
        }
      } catch (error) {
        console.error('Erro ao atualizar unidades:', error);
      }
    }

    carregarUnidades();

    const intervalo = window.setInterval(carregarUnidades, 30_000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);
    };
  }, [armazemAtual]);

  const alternador = (
    <div className={estilos.segmentos}>
      {VISOES.map(([codigo, rotulo]) => (
        <button
          key={codigo}
          type="button"
          onClick={() => setVisao(codigo)}
          aria-pressed={visao === codigo}
        >
          {rotulo}
        </button>
      ))}
    </div>
  );

  if (visao === 'analitico') {
    // O fundo escuro fica até o PainelAnalitico também ser redesenhado.
    return (
      <main className="relative h-screen w-screen overflow-hidden bg-[#0a0f1a]">
        <PainelAnalitico unidades={unidades} />
        <div className={`${fonte.className} ${estilos.flutuante}`}>
          {alternador}
        </div>
      </main>
    );
  }

  return (
    <div className={fonte.className}>
      <Galpao3D
        unidades={unidades}
        armazens={armazens}
        armazemAtual={armazemAtual}
        onSelecionarArmazem={setArmazemAtual}
        navegacao={alternador}
      />
    </div>
  );
}
