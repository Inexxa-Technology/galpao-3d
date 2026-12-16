'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Galpao3D from '../components/Galpao3D';
import PainelAnalitico from '../components/PainelAnalitico';
import { apiFetch } from '../services/api';
import {
  Armazem,
  buscarArmazens,
  buscarUnidades,
  Unidade,
} from '../services/unidadesService';

type Visao = '3d' | 'analitico';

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

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0a0f1a]">
      {visao === '3d' ? (
        <Galpao3D
          unidades={unidades}
          armazens={armazens}
          armazemAtual={armazemAtual}
          onSelecionarArmazem={setArmazemAtual}
        />
      ) : (
        <PainelAnalitico unidades={unidades} />
      )}


      {/* Alternador flutuante entre a visão 3D e a analítica */}
      <div className="fixed bottom-6 right-6 z-50 flex overflow-hidden rounded-full border border-[#31415c] bg-[#0c1424]/95 shadow-2xl backdrop-blur-md">
        {(
          [
            ['3d', '🧊 3D'],
            ['analitico', ' Analítico'],
          ] as [Visao, string][]
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setVisao(v)}
            aria-pressed={visao === v}
            className={`px-8 py-4 text-base font-bold transition ${
              visao === v ? 'bg-blue-500/30 text-white' : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </main>
  );
}