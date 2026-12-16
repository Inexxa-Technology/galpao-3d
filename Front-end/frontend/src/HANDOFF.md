# Handoff: Galpão 3D, novo layout

## Instalar
1. Crie uma branch no Git.
2. Copie `app/` e `components/` por cima das pastas do projeto. São substituídos só `app/page.tsx` e `components/Galpao3D.tsx`; o resto é novo.
3. Rode `npm run dev`. Nenhuma dependência nova.

## Arquivos
| Arquivo | Responsabilidade |
|---|---|
| `components/Galpao3D.tsx` | Dados, indicadores e cards |
| `components/Galpao3D.module.css` | Todo o visual dos cards (variáveis no topo) |
| `components/galpao/tema.ts` | Cores usadas no 3D |
| `components/galpao/regras.ts` | Endereço do ERP, busca, medidas das caixas |
| `components/galpao/planta.ts` | Onde fica cada área no piso |
| `components/galpao/Cenario.tsx` | Piso, docas, esteiras, carretas, drones (só ambientação) |
| `components/galpao/Estoque.tsx` | Prateleiras e caixas |
| `components/galpao/Camera.tsx` | Ângulo, enquadramento de 70%, zoom e foco |
| `components/galpao/Etiquetas.tsx` | Nomes das prateleiras sobre o 3D |

## Medidas da referência
Câmera: giro de 45°, elevação de 32,7°, lente de 18° (quase isométrica). As linhas do piso caem cerca de 28° na imagem. São estimativas tiradas da imagem, com margem de 1° a 2°.

Piso: 975 × 1070 unidades, proporção 1 : 1,10. Posições em fração do piso, `u` no sentido das esteiras e `v` do fundo para as docas:

| Área na referência | u medido | v medido | No Galpão 3D | u usado | v usado |
|---|---|---|---|---|---|
| Storage A | 0,07–0,31 | 0,04–0,22 | Prateleiras, área A | 0,05–0,39 | 0,025–0,24 |
| Storage B | 0,41–0,61 | 0,07–0,22 | Prateleiras, área B | 0,41–0,72 | 0,025–0,24 |
| Picking A | 0,32–0,55 | 0,29–0,46 | Prateleiras, área C | 0,315–0,62 | 0,29–0,475 |
| Picking B | 0,74–0,96 | 0,48–0,65 | Prateleiras, área D | 0,725–0,97 | 0,49–0,675 |
| Receiving | 0,11–0,20 | 0,31–0,43 | Caixas sem endereço | 0,05–0,275 | 0,30–0,48 |
| Docas | 0–0,68 | a partir de 0,69 | Pátio das carretas | 0–1 | a partir de 0,69 |

As áreas foram alargadas até as esteiras para caber mais prateleiras. Elas são preenchidas em ordem de nome (A1, A2…). Se não couberem, o piso cresce de 2 em 2 m.

## Tokens
| Token | Valor | Uso |
|---|---|---|
| `--fundo` | `#eef1ee` | Fundo da página |
| `--vidro` | `rgba(236,238,235,.80)` + blur 18px | Cards |
| `--cartao` | `rgba(246,248,245,.86)` | Blocos dentro do card |
| `--azul` | `#3874fc` | Barras, caixas, foco |
| `azulEscuro` | `#0246b5` | Carretas, item selecionado |
| `--azul-claro` | `#88b9fb` | Início do degradê |
| `--painel-1` → `--painel-2` | `#486194` → `#183880` | Painel de detalhes |
| `--ok` / `--atencao` / `--critico` | `#1f7a55` / `#f08a3c` / `#f0384a` | Situação |
| Raio | 20px card, 14px bloco, 24px painel | |
| Espaço | 24px margem, 16px entre cards, 10px entre blocos | |

Fonte: Hanken Grotesk variável (licença OFL), servida pelo projeto. Título 36px/380, números 30px/350, texto 13px, rótulos 11 a 12px.

## Estados
| Elemento | Estado | Comportamento |
|---|---|---|
| Caixa | mouse em cima | Sobe 0,2 m, cresce 18% e abre o cartão |
| Caixa | clique | Fica azul, abre o painel à direita e o galpão se desloca para o espaço livre |
| Caixa | abaixo do mínimo | Vermelha, pulsando (pausa durante busca ou seleção) |
| Busca | ativa | O resto fica com 10% de opacidade |
| Item do mínimo, grupo, item do painel | clique | Preenche a busca; clicar de novo limpa |
| Prateleira (etiqueta ou barra) | clique | Câmera aproxima |
| Prateleiras | carregando, erro, vazio | Mensagem no centro |
| Ocupação | < 70%, 70–89%, ≥ 90% | Com espaço, Enchendo, Quase cheio |

## Telas
| Largura | Mudança |
|---|---|
| > 1320px | Layout completo |
| 1024–1320px | Título e números menores |
| < 1024px | Coluna esquerda some, cards de baixo deslizam na horizontal, painel abre embaixo |

Com o painel aberto, abaixo de 1560px o seletor de armazém do topo some; a troca continua no card "Unidades por armazém".

## Acessibilidade
- Cards, busca e painel funcionam pelo teclado, com foco visível. As caixas do 3D só abrem com mouse ou toque.
- Situação sempre tem texto além da cor.
- Com "reduzir movimento" ligado no sistema, esteiras e drones param; o pulso das caixas em alerta continua.
