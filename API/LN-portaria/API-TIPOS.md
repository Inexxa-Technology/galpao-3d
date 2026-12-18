# Tipos e payloads da API `txnxx.PortariaNfe`

Referência da API do LN Studio que expõe as funções de
[`txnxxdll0010`](txnxxdll0010.bc) pelo ION API Gateway. Cada função recebe
`domain ttjson iData` e devolve `ref domain ttjson oResult`, então no cadastro da
API cada payload é um **Complex Type** (LN Studio → *APIs* → *Complex Types*).

## Configuração da API no LN Studio

- **Namespace:** `txnxx.PortariaNfe`.
- **Unicode:** ligue o flag *Unicode* em **todas** as propriedades `Edm.String`,
  tanto nos tipos de entrada quanto nos de saída. Sem ele, acentos (ex.:
  "João da Conceição") chegam ou saem corrompidos. No script, as variáveis de
  texto livre (motorista) são `string ... mb`.
- **Parâmetros:** cada função tem **um** parâmetro, do tipo Complex Type de
  entrada. O nome dele importa, porque o portal o usa na chamada:

| Função | Verbo | Nome do parâmetro | Tipo de entrada | Retorno |
|---|---|---|---|---|
| `criarRegistro` | POST (action) | `Data` | `NxxCriarRegistroInput` | `NxxRegistro` |
| `liberarSaida` | POST (action) | `Data` | `NxxLiberarSaidaInput` | `NxxRegistro` |
| `removerRegistro` | POST (action) | `Data` | `NxxRemoverRegistroInput` | `NxxRemoverResultado` |
| `listarNotas` | GET (function) | `Data` | `NxxListarNotasInput` | Collection(`NxxNotaSistema`) |
| `obterRegistro` | GET (function) | `Id` | `NxxObterRegistroInput` | `NxxRegistro` |
| `listarRegistros` | GET (function) | `Data` | `NxxListarRegistrosInput` | Collection(`NxxRegistro`) |

Não existe função de aprovação na API: quem aprova é o **Fiscal**, no LN. A
situação de cada nota do registro acompanha o Fiscal e, quando nenhuma nota está
em verificação, a capa vira Aprovada sozinha (ver "Fiscal x Portaria" abaixo).

Como o parâmetro é um Complex Type, o LN entrega em `iData` o objeto **com o
nome do parâmetro em volta** (`{ "Data": {...} }` ou `{ "Id": {...} }`). O script
desembrulha isso com `OData.ComplexValue.getComplexValue(iData, "Data", ...)`
(ou `"Id"`), voltando para `iData` se a chave não existir. Atenção:
`getComplexValue` **gera erro** (não um código de retorno) quando a chave não
existe, e por isso cada função desembrulha o nome certo.

Convenção de tipos: todo campo lido com `OData.ComplexValue.getString` é
**Edm.String** (mesmo quando representa um número ou uma data; o script faz
`lval()` por dentro). Os campos escritos com `setLong`/`setBoolean`/`setUtc` saem
como `Edm.Int64`, `Edm.Boolean` e `Edm.DateTimeOffset`.

O formato da chave da NF-e não é validado (nem tamanho, nem dígito verificador,
nem modelo), mas `criarRegistro` confere **cada chave em `btnfe100`** antes de
gravar qualquer coisa (ver seção 1). Uma chave também não pode se repetir entre
registros: índice único em `txnxa007.cnfe`.

**Pré-requisitos no LN para estas funções**
- `txnxa007.stat`, com o **mesmo enum `txgate.stat`** da capa: `at.gate` (em
  verificação), `approved` (Aprovada) e `rejected` (Rejeitada). **Acompanha o
  Fiscal** (`btnfe100.cdf_frel`): nota aberta = `at.gate`, liberada = `approved`,
  rejeitada = `rejected`.
- `txgate.stat` precisa dos valores `departed` (Saiu) e `rejected` (Rejeitado,
  usado só nas linhas das notas).
- A DLL [`txnxxdll0003`](txnxxdll0003.bc), usada com `#pragma used dll otxnxxdll0003`.
  A `txnxxdll0003` **não** usa a `txnxxdll0010` (sem dependência circular).

**Fiscal x Portaria (`txnxxdll0003`)**

| Função | O que faz com o registro de portaria |
|---|---|
| `release.nfe.on.gate` | Leitura da nota na portaria: aceita nota aberta, liberada ou rejeitada e marca `cdf_erel`. Só envia a confirmação 210200 à SEFAZ se a nota já está liberada |
| `release.fiscal.entry` | Fiscal libera a nota: se ela já foi lida na portaria, envia agora a confirmação 210200; a linha vira Aprovada |
| `reject.fiscal.entry` | Fiscal rejeita a nota: a linha vira Rejeitada (material a devolver) |
| `reopen.fiscal.entry` | Fiscal reabre a nota: a linha volta a "em verificação" |
| `undo.release.nfe.on.gate` | Desfaz a leitura (`cdf_erel`) ao remover um registro |
| `close.gate.cover` | Reavalia a capa; chamada por `criarRegistro` ao final |

Regra da capa (`update.gate.cover`): sem nenhuma nota em verificação (`at.gate`), a capa vira
Aprovada (e o caminhão pode sair); se uma nota volta a `at.gate` e o caminhão
ainda não saiu, a capa volta a Na Portaria. Rejeitada conta como verificada: o
caminhão sai, com o aviso de devolver a nota.

## Como o portal chama

URL base de cada função ([`LnGateEntryOptions`](../src/Portal.Infrastructure/GateEntries/LnGateEntryOptions.cs)):

```
{iu}/{ti}/LN/lnapi/odata/txnxx.PortariaNfe/{function}
```

Cabeçalhos: `Authorization: Bearer {token}` e `X-Infor-LnCompany: {companhia}`
(ex.: `1110`), a companhia cadastrada no ambiente do portal.

**POST (actions):** o corpo embrulha a entrada no nome do parâmetro:

```http
POST .../txnxx.PortariaNfe/criarRegistro
Content-Type: application/json

{ "Data": { "Motorista": "João da Silva", "Placa": "ABC1D23", ... } }
```

**GET (functions):** o Complex Type vai como JSON num *parameter alias* do
OData, codificado na querystring:

```
GET .../txnxx.PortariaNfe/listarRegistros(Data=@Data)?%40Data=%7B%22SomentePendentes%22%3A%220%22%7D
GET .../txnxx.PortariaNfe/obterRegistro(Id=@Id)?%40Id=%7B%22Id%22%3A%221796745600%22%7D
```

Decodificado: `@Data={"SomentePendentes":"0"}` e `@Id={"Id":"1796745600"}`.
Passar os campos soltos no path (`listarRegistros(SomentePendentes='0')`) não
funciona: o LN responde 400 ("no function with parameters" ou "only allowed for
structural types").

Validado em 2026-12-09/10 no ambiente `COPLATEX_TST`, companhia 1110: criar,
listar e obter funcionam pelo Gateway, inclusive com acentos.

---

## 1. `criarRegistro`

**Entrada:** `NxxCriarRegistroInput`

| Campo | Tipo | Obrigatório |
|---|---|---|
| Motorista | Edm.String (Unicode) | sim |
| Placa | Edm.String (Unicode) | sim |
| RegistradoPor | Edm.String (Unicode) | sim |
| Notas | Collection(`NxxNotaInput`) | sim, ao menos 1 item |

**Complex Type** `NxxNotaInput`

| Campo | Tipo | Obrigatório |
|---|---|---|
| Chave | Edm.String (Unicode) | sim |

**Exemplo de corpo**

```json
{
  "Data": {
    "Motorista": "João da Silva",
    "Placa": "ABC1D23",
    "RegistradoPor": "portaria@cliente.com",
    "Notas": [
      { "Chave": "35261212345678000195550010000012341123456785" },
      { "Chave": "35261212345678000195550010000056781234567891" }
    ]
  }
}
```

**Ordem de execução**
1. **Confere todas as notas em `btnfe100._index4 = {chave}`** antes de gravar. Recusa o registro inteiro, com a chave na mensagem, se alguma não existir (digitada errada ou ainda não importada). Nota aberta, liberada ou rejeitada, todas entram.
2. Grava o registro (`stat` Na Portaria) e as notas, cada uma com o `stat` do Fiscal: aberta = em verificação, liberada (`released` / `release.problem`) = Aprovada, rejeitada = Rejeitada. Dá o commit.
3. Chama `txnxx.dll0003.release.nfe.on.gate` para cada nota (marca `cdf_erel`; só envia a confirmação 210200 se a nota já está liberada).
4. Se alguma falhar, desfaz as já lidas (`undo.release.nfe.on.gate`), apaga o registro e devolve a mensagem da função.
5. Chama `close.gate.cover`: se nenhuma nota está em verificação, a capa já nasce **Aprovada** (`apby` = "Sistema") e o caminhão aparece como PODE SAIR.

**Saída:** `NxxRegistro` (seção 5). Campo obrigatório vazio ou chave repetida
também voltam como erro (`dal.set.error.message`), que o portal mostra ao usuário.

---

## 2. `liberarSaida`

A portaria libera a saída de um caminhão **aprovado**: `stat` = Saiu (4),
`exdt` = agora, `exby` = usuário. Recusa com mensagem se o registro não existir,
ainda não estiver aprovado ou já tiver saído. Depois disso o registro não aparece
mais em `listarRegistros`.

**Pré-requisitos no LN:** valor de enum `txgate.stat.departed` (4, "Saiu") e os
campos `txnxa006.exdt` (UTC) e `txnxa006.exby` (str 100), além de publicar a
função na API.

**Entrada:** `NxxLiberarSaidaInput`

| Campo | Tipo | Obrigatório |
|---|---|---|
| Id | Edm.String (Unicode) | sim: o `chdt`, como texto |
| LiberadoPor | Edm.String (Unicode) | sim |

```json
{ "Data": { "Id": "1796745600", "LiberadoPor": "portaria@cliente.com" } }
```

**Saída:** `NxxRegistro` (seção 5), com `Status` 4, `Data_Hora_Saida` e `LiberadoPor`.

---

## 2a. `removerRegistro`

Apaga de verdade um registro criado errado, **enquanto o caminhão não saiu**
(Na Portaria ou Aprovado: se todas as notas já estavam verificadas, o registro
já nasce Aprovado). Antes,
desfaz a leitura de cada nota (`undo.release.nfe.on.gate`: volta `cdf_erel` para
não) e então apaga as linhas de `txnxa007` e o registro de `txnxa006`.
**A confirmação 210200 já enviada à SEFAZ não é desfeita.**

**Entrada:** `NxxRemoverRegistroInput`, parâmetro `Data`

| Campo | Tipo | Obrigatório |
|---|---|---|
| Id | Edm.String (Unicode) | sim: o `chdt` |

```json
{ "Data": { "Id": "1796745600" } }
```

**Saída:** `NxxRemoverResultado`

| Campo | Tipo |
|---|---|
| Removido | Edm.Boolean |

---

## 2b. `listarNotas`

Notas de `btnfe100` prontas para ler na portaria: `cdf_erel = não`, `frec = " "` e
`cdf_frel` liberada (`released` ou `release.problem`). É a lista da tela "Escolher
entre as notas do sistema", mais recentes primeiro (`oudt` decrescente), paginada
por deslocamento. O portal pede uma nota a mais que o tamanho da página para saber
se existe a próxima.

**Entrada:** `NxxListarNotasInput`, parâmetro `Data`

| Campo | Tipo | Obrigatório |
|---|---|---|
| Pular | Edm.String (Unicode) | não: quantas notas saltar (padrão 0) |
| Quantidade | Edm.String (Unicode) | não: quantas devolver (padrão 20, máximo 101) |

```
@Data={"Pular":"10","Quantidade":"11"}
```

**Saída:** `Collection(NxxNotaSistema)`

| Campo | Tipo |
|---|---|
| Chave | Edm.String (Unicode) |
| Cnpj | Edm.String (Unicode) |
| RazaoSocial | Edm.String (Unicode) |
| Numero | Edm.String (Unicode) |
| Data_Hora_Saida | Edm.DateTimeOffset |

---

## 3. `obterRegistro`

**Entrada:** `NxxObterRegistroInput`, no parâmetro **`Id`** (não `Data`)

| Campo | Tipo | Obrigatório |
|---|---|---|
| Id | Edm.String (Unicode) | sim |

```
@Id={"Id":"1796745600"}
```

**Saída:** `NxxRegistro` (seção 5) com o campo extra `Encontrado: true`. Se o
registro não existir, vem só:

```json
{ "Encontrado": false }
```

---

## 4. `listarRegistros`

**Entrada:** `NxxListarRegistrosInput`, no parâmetro `Data`

| Campo | Tipo | Obrigatório |
|---|---|---|
| SomentePendentes | Edm.String (Unicode) | sim: `"1"` = só Na Portaria; `"0"` = também os aprovados ainda sem saída. O portal sempre manda `"0"` |
| AprovadosDesde | Edm.String (Unicode) | não: epoch em segundos UTC; vazio ou ausente = agora − 12h. O portal manda `"1"` quando não há limite (padrão) |

```
@Data={"SomentePendentes":"0","AprovadosDesde":"1796700000"}
```

**Saída:** `Collection(NxxRegistro)`. No LN Studio, marque o retorno como
*Collection Of* `NxxRegistro`.

```json
{ "value": [ /* NxxRegistro, NxxRegistro, ... */ ] }
```

---

## 5. Complex Type de saída comum: `NxxRegistro`

Usado por todas as funções (em `listarRegistros`, dentro da coleção).

| Campo | Tipo | Sempre presente? |
|---|---|---|
| Id | Edm.Int64 | sim (`chdt`, a chave usada nas chamadas seguintes) |
| Data_Hora_Registro | Edm.DateTimeOffset | sim |
| Status | Edm.Int64 | sim: 1 Na Portaria, 2 Aprovado, 4 Saiu (o 3, antigo Cancelado, não é mais usado) |
| Motorista | Edm.String (Unicode) | sim |
| Placa | Edm.String (Unicode) | sim |
| RegistradoPor | Edm.String (Unicode) | sim |
| Data_Hora_Aprovacao | Edm.DateTimeOffset | só se já aprovado |
| AprovadoPor | Edm.String (Unicode) | só se já aprovado |
| Data_Hora_Saida | Edm.DateTimeOffset | só se a saída foi liberada |
| LiberadoPor | Edm.String (Unicode) | só se a saída foi liberada |
| Notas | Collection(`NxxNota`) | sim |
| Encontrado | Edm.Boolean | só em `obterRegistro` |

`Status` (da capa) é mapeado explicitamente em `monta.registro` (`approved` → 2,
`departed` → 4, demais → 1). Não use `etol()` do enum: ele devolve o ordinal
interno do LN, que não é 1/2/3 (chegou a vir 5).

**Complex Type** `NxxNota`

| Campo | Tipo |
|---|---|
| Chave | Edm.String (Unicode) |
| Numero | Edm.String (Unicode): número da nota (`btnfe100.docn`) |
| Status | Edm.Int64: 1 em verificação, 2 Aprovada, 3 Rejeitada (material a devolver) |

**Exemplo**

```json
{
  "Id": 1796745600,
  "Data_Hora_Registro": "2026-12-08T18:00:00Z",
  "Status": 2,
  "Motorista": "João da Silva",
  "Placa": "ABC1D23",
  "RegistradoPor": "portaria@cliente.com",
  "Data_Hora_Aprovacao": "2026-12-08T18:15:30Z",
  "AprovadoPor": "Sistema",
  "Notas": [
    { "Chave": "35261212345678000195550010000012341123456785", "Numero": "1234", "Status": 2 }
  ]
}
```
