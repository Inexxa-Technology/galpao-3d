# Portal da Portaria

Portal web multitenant para controlar a chegada de caminhões que entregam material de fornecedores. A recepcionista registra motorista, placa e as NF-e escaneadas; o **Fiscal** libera ou rejeita cada nota **dentro do Infor LN**; quando todas as notas estão verificadas, a tela da portaria mostra que o caminhão pode sair (e quais notas devolver), e a recepcionista libera a saída quando ele vai embora.

Toda a persistência de negócio fica no **Infor LN**, acessado pelo **ION API Gateway**. O portal mantém só um banco próprio com clientes, ambientes, usuários, chaves do Data Protection e o registro de erros de integração.

## Stack

- .NET 10 / ASP.NET Core MVC (Razor, server-side rendering)
- SQL Server (Azure SQL via `.env`, ou LocalDB) + Entity Framework Core
- Infor LN pelo ION API Gateway (OAuth2 com refresh token), API `txnxx.PortariaNfe` sobre o script `txnxxdll0010`
- Portal só em português (pt-BR); sem recursos multilíngue

## Estrutura

```
Portal.slnx
├── src/
│   ├── Portal.Domain/           entidades e interfaces (sem dependências externas)
│   ├── Portal.Infrastructure/   EF Core, cliente ION/LN, tokens, criptografia
│   └── Portal.Web/              MVC, Razor, Program.cs
└── ln/
    ├── txnxxdll0010.bc          script LN com as funções chamadas pelo portal (API)
    ├── txnxxdll0003.bc          DLL do Fiscal: libera/rejeita/reabre nota e atualiza o registro de portaria
    └── API-TIPOS.md             Complex Types, parâmetros e formato das chamadas
```

## Pré-requisitos

- .NET SDK 10
- SQL Server (Azure SQL ou LocalDB)
- Para cada ambiente de cliente: um arquivo `.ionapi` de uma *backend service account* e a API `txnxx.PortariaNfe` publicada no LN (ver [ln/API-TIPOS.md](ln/API-TIPOS.md))

## Variáveis de ambiente (.env)

Copie `.env.example` para `.env` na raiz do repositório. O arquivo é lido por [`DotEnv.Load()`](src/Portal.Web/DotEnv.cs) no início do `Program.cs`; uma variável de ambiente real sempre tem prioridade sobre ele. `.env` está no `.gitignore`: **nunca o versione**.

```
DB_SERVER=...
DB_NAME=...
DB_USER=...
DB_PASSWORD=...
DB_ENCRIPT=true|false
DB_TRUST_SERVER_CERTIFICATE=true|false

# Primeiro superadmin (ver "Superadmin" abaixo)
Bootstrap__AdminEmail=...
Bootstrap__AdminPassword=...
```

As variáveis `DB_*` montam a connection string `ConnectionStrings:Portal`. Se `DB_SERVER` não estiver definido, vale a do `appsettings.json` (LocalDB). Em produção, prefira definir tudo no ambiente do servidor ou orquestrador em vez de um arquivo `.env`.

## Como rodar em desenvolvimento

```bash
dotnet run --project src/Portal.Web
```

O portal sobe em http://localhost:5050. Em `Development`, o `DevSeeder` aplica as migrations e, se o banco estiver vazio, cria:

- o cliente **"Cliente Demo"**, com um ambiente de Desenvolvimento montado a partir do arquivo em `Seed:IonApiFile` (companhia `Seed:LnCompany`);
- dois usuários com a senha `Seed:Password` (`Portal@123`): `portaria@demo.local` (Portaria) e `admin@demo.local` (Administrador).

O superadmin de desenvolvimento é `super@portal.local` / `Portal@123` (`Bootstrap` em `appsettings.Development.json`).

Para testar as telas sem LN, defina `LnGateEntries:UseFake = true`: o portal passa a usar um serviço em memória, que imita o LN:
- 60 notas simuladas, com números 1001 a 1060 e chave de 44 dígitos `3526121234567800019555001` + número com 9 dígitos + `1123456789`. Todo número múltiplo de 13 está aberto e todo múltiplo de 11 está rejeitado pelo Fiscal; as demais estão liberadas.
- Aceita qualquer nota da lista, aberta, liberada ou rejeitada. Se nenhuma está aberta, o registro já nasce **PODE SAIR**; senão, 20 segundos depois o "Fiscal" simulado libera as abertas.

## Acesso: um link por ambiente

Não há tela para escolher cliente ou ambiente. Cada ambiente tem seu próprio link, formado pelo tenant ION do `.ionapi`:

| Link | Quem entra |
|---|---|
| `/Entrar/COPLATEX_TST` | usuários do cliente dono desse ambiente |
| `/Entrar` (sem tenant) | só superadmins |

O link de cada ambiente aparece na tela **Clientes** (botões *Copiar link* e *Abrir*). Quando a sessão expira, o usuário volta para o link do seu ambiente (o portal guarda o tenant no cookie `portal.tenant`).

## Perfis

| Perfil | O que faz |
|---|---|
| Portaria | Registra chegadas e acompanha a lista da portaria |
| Administrador | Tudo da Portaria + cadastro de usuários do próprio cliente |
| SuperAdmin | Cadastro de clientes e ambientes, teste de conexão, erros de integração |

### Superadmin

Na inicialização, [`AdminBootstrap`](src/Portal.Web/AdminBootstrap.cs) cria um superadmin com `Bootstrap:AdminEmail` / `Bootstrap:AdminPassword` **se ainda não existir nenhum**. Ele fica num cliente interno "Plataforma", que não aparece na lista de clientes. Depois que o primeiro existe, essas variáveis são ignoradas; pode removê-las do ambiente.

## Telas

- **Portaria** (`/Portaria`): a recepcionista informa motorista e placa, lê as NF-e (leitor USB de código de barras, que funciona como teclado) e registra a chegada. A lista mostra uma linha por caminhão e cada nota pelo **número**, com a situação no Fiscal: amarela **"em verificação"** (nota ainda aberta), verde (liberada) ou vermelha **"devolver"** (rejeitada: o material volta ao fornecedor). O caminhão fica **Na Portaria** (amarelo) enquanto houver nota em verificação e passa a **PODE SAIR** (linha verde) quando todas foram verificadas, o que pode acontecer já no registro. Se houver nota rejeitada, a linha mostra "Devolver a(s) nota(s) nº …" e o diálogo de saída repete o aviso. Quando o caminhão sai, a recepcionista clica em **Liberar saída** (com confirmação): o LN grava data, hora e usuário da saída (`liberarSaida`) e o registro sai da lista. A lista se atualiza sozinha a cada `Portaria:SegundosAtualizacao` segundos.
- **Registro criado errado:** até o caminhão sair, o botão **Remover** apaga o registro e desfaz a leitura das notas no LN, para registrar de novo. A confirmação da NF-e já enviada à SEFAZ não é desfeita.
- **Conferência das notas:** ao registrar, o LN recusa o registro inteiro se alguma chave não existir (digitada errada ou ainda não importada). Nesse caso o formulário volta com motorista, placa e notas preservados, a mensagem no topo e a nota com problema em vermelho. Essas recusas não entram em *Erros de integração*.
- **Notas do sistema:** em *Novo Registro*, o botão **Escolher entre as notas do sistema** lista, paginada, as notas liberadas e ainda não lidas; *Adicionar* inclui a chave no registro.
- **Usuários** (Administrador): cadastro e edição dos usuários do cliente.
- **Clientes** e **Ambientes** (SuperAdmin): cadastro de clientes, e de ambientes a partir do `.ionapi` + companhia LN; *Testar conexão* obtém um token e chama `listarRegistros`.
- **Erros de integração** (SuperAdmin): toda falha técnica numa chamada ao LN (autenticação no ION, rede, erro do servidor) é gravada na tabela `IntegrationErrors` (data, cliente, ambiente, usuário, origem LN/ION/Rede, função, status HTTP, mensagem e detalhe técnico). O usuário vê um código de referência (`#123`) que leva ao detalhe nessa tela. Recusas de regra de negócio do LN (HTTP 422) mostram a mensagem do LN, sem código e sem gravar.

A aprovação não é feita no portal: o Fiscal libera ou rejeita as notas no LN e o registro de portaria acompanha (ver [ln/API-TIPOS.md](ln/API-TIPOS.md), "Fiscal x Portaria").

## Integração com o LN

- **Token:** [`IonTokenProvider`](src/Portal.Infrastructure/Ion/IonTokenProvider.cs) obtém o token com o *password grant* do `.ionapi` e depois o renova com o `refresh_token` (que gira a cada renovação), 60 s antes de expirar. Os tokens ficam só na memória do servidor, por ambiente, e nunca vão para o navegador. Se o refresh falhar, volta para o *password grant*.
- **Chamadas:** `criarRegistro` é POST com `{ "Data": {...} }`; `listarRegistros` e `obterRegistro` são GET com o JSON num *parameter alias* do OData. Detalhes e exemplos em [ln/API-TIPOS.md](ln/API-TIPOS.md).
- **Acentos:** nada é normalizado. Para funcionar, o flag *Unicode* precisa estar ligado nas propriedades string da API no LN Studio e as variáveis de texto do script devem ser `mb`.

### Conectando um novo cliente/ambiente

1. Publique o script `ln/txnxxdll0010.bc` (e a `ln/txnxxdll0003.bc`) no LN do cliente (crie antes as tabelas `txnxa006`/`txnxa007` e os domínios citados no cabeçalho) e a API `txnxx.PortariaNfe` conforme [ln/API-TIPOS.md](ln/API-TIPOS.md).
2. Gere um `.ionapi` de uma *backend service account* para o ambiente.
3. Como superadmin, cadastre o cliente em **Clientes**, depois o ambiente com o conteúdo do `.ionapi` e a companhia LN, e use *Testar conexão*.
4. Crie o primeiro Administrador do cliente e envie a ele o link `/Entrar/{tenant}`.

## Configuração (appsettings)

| Seção | Chave | Descrição |
|---|---|---|
| `ConnectionStrings` | `Portal` | Banco do portal (sobreposto pelas `DB_*` do `.env`) |
| `Portaria` | `HorasAprovadosVisiveis` | Limite, em horas, para um aprovado sem saída liberada continuar na lista; `0` (padrão) = fica até clicarem em *Liberar saída* |
| `Portaria` | `SegundosAtualizacao` | Intervalo de atualização da lista da portaria (padrão 20) |
| `Portaria` | `FusoHorario` | Fuso para exibir datas (o LN grava em UTC) |
| `LnGateEntries` | `UseFake` | `true` usa o serviço em memória; `false` chama o LN |
| `LnGateEntries` | `FunctionPath` | Caminho das funções no Gateway (padrão `LN/lnapi/odata/txnxx.PortariaNfe/{function}`) |
| `LnGateEntries` | `GetFunctions` | Funções chamadas por GET (padrão `obterRegistro`, `listarRegistros`, `listarNotas`) |
| `LnGateEntries` | `InputParameterName` | Nome do parâmetro que embrulha a entrada (padrão `Data`) |
| `Bootstrap` | `AdminEmail` / `AdminPassword` | Primeiro superadmin, criado só se não existir nenhum |
| `Seed` | `IonApiFile` / `LnCompany` / `Password` | Só em Development, para o seed inicial |

## Segurança

Os segredos de cada ambiente (`cs` e `sask` do `.ionapi`) são criptografados com ASP.NET Core Data Protection (propósito `Portal.TenantSecrets.v1`), e as chaves do Data Protection também ficam no banco do portal. Senhas de usuário usam `PasswordHasher` (PBKDF2). **Antes de ir para produção**, proteja as chaves com certificado (`ProtectKeysWithCertificate`) ou um cofre como o Azure Key Vault: hoje quem tem acesso ao banco consegue descriptografar os segredos.

## Checklist de produção

### Antes do primeiro deploy

- [ ] **Banco do portal criado** (Azure SQL ou SQL Server), com um usuário só para o portal.
- [ ] **Migrations aplicadas.** Elas só rodam sozinhas em Development. Gere um script idempotente e rode no banco de produção (ou rode `database update` com as `DB_*` de produção no ambiente):
  ```bash
  dotnet ef migrations script --idempotent --project src/Portal.Infrastructure --startup-project src/Portal.Web -o migrations.sql
  # ou
  dotnet ef database update --project src/Portal.Infrastructure --startup-project src/Portal.Web
  ```
  Repita a cada versão que trouxer migration nova.
- [ ] **Chaves do Data Protection protegidas.** Em [DependencyInjection.cs](src/Portal.Infrastructure/DependencyInjection.cs), acrescente à configuração existente uma destas opções:
  ```csharp
  services.AddDataProtection()
      .SetApplicationName("Portal.Portaria")
      .PersistKeysToDbContext<PortalDbContext>()
      .ProtectKeysWithCertificate(certificado);          // certificado X.509 instalado no servidor
      // ou .ProtectKeysWithAzureKeyVault(new Uri(keyId), credencial);  // pacote Azure.Extensions.AspNetCore.DataProtection.Keys
  ```
  Sem isso, quem lê a tabela `DataProtectionKeys` consegue decifrar os segredos dos ambientes. Faça **antes** de cadastrar os ambientes de produção: chaves criadas sem proteção continuam sem proteção. O certificado ou a chave do Key Vault não podem se perder, senão os segredos gravados ficam ilegíveis e os ambientes precisam ser recadastrados.
- [ ] **Hospedagem com HTTPS** (Azure App Service, IIS ou container). O portal já usa `UseHttpsRedirection` e `UseHsts` fora de Development.
- [ ] **Proxy reverso / load balancer:** se o HTTPS terminar no proxy, configure `ForwardedHeaders` (`X-Forwarded-Proto` e `X-Forwarded-For`) no `Program.cs`. Hoje isso **não** está configurado; sem isso, o portal acha que a requisição é HTTP e os redirecionamentos e o cookie de login podem falhar. No Azure App Service, basta definir `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`.

### Variáveis de ambiente do servidor

Defina no servidor ou orquestrador (App Settings no Azure), **não** num arquivo `.env`:

| Variável | Valor |
|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` (desliga o `DevSeeder` e não carrega `appsettings.Development.json`, que tem o superadmin e a senha de teste) |
| `DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | banco de produção |
| `DB_ENCRIPT` | `true` |
| `DB_TRUST_SERVER_CERTIFICATE` | `false` |
| `Bootstrap__AdminEmail`, `Bootstrap__AdminPassword` | só no primeiro deploy (ver abaixo) |

`LnGateEntries:UseFake` já é `false` no `appsettings.json`; confirme que nada sobrescreve para `true`.

### Publicação

```bash
dotnet publish src/Portal.Web -c Release -o ./publish
```

Copie o conteúdo de `./publish` para o servidor (ou use o deploy do App Service / pipeline). Não copie `.env`, arquivos `.ionapi` nem `appsettings.Development.json`.

### Depois do primeiro deploy

- [ ] Entre em `/Entrar` com o superadmin do `Bootstrap` e confira o acesso. Ainda não há tela para trocar a senha do superadmin, então use uma senha forte já no `Bootstrap__AdminPassword`.
- [ ] **Remova** `Bootstrap__AdminEmail` e `Bootstrap__AdminPassword` do ambiente (são ignoradas depois que existe um superadmin, mas não devem ficar expostas).
- [ ] Para cada cliente, siga [Conectando um novo cliente/ambiente](#conectando-um-novo-clienteambiente):
  - no LN de **produção** do cliente: scripts `txnxxdll0010` e `txnxxdll0003` compilados (com o valor `departed` e o novo valor `rejected` em `txgate.stat`, os campos `exdt`/`exby` em `txnxa006` e o campo `stat` em `txnxa007`) e API `txnxx.PortariaNfe` publicada com `criarRegistro`, `listarRegistros`, `obterRegistro`, `liberarSaida`, `removerRegistro` e `listarNotas`, com o flag *Unicode* nas propriedades string;
  - no portal: ambiente de Produção cadastrado com o `.ionapi` de produção e a companhia certa; *Testar conexão* ok;
  - primeiro Administrador do cliente criado e link `/Entrar/{tenant}` enviado a ele.
- [ ] Faça um registro de teste com acento no nome do motorista e confira se aparece certo na lista e no LN.

### Operação

- [ ] **Erros de integração:** consulte a tela *Erros de integração* (superadmin). A tabela `IntegrationErrors` não é limpa automaticamente; apague registros antigos de tempos em tempos se ela crescer.
- [ ] **Outros erros** (fora das chamadas ao LN) só vão para o log padrão do ASP.NET Core. Ligue o Application Insights ou um log em arquivo para não perdê-los.
- [ ] **Backup** do banco do portal, incluindo a tabela `DataProtectionKeys`: sem ela, os segredos dos ambientes não podem ser lidos.
- [ ] **Tokens ION** ficam só na memória do servidor. Depois de um restart, o portal obtém tokens novos sozinho.

## Pendências conhecidas

- Proteção das chaves do Data Protection em produção (certificado ou Key Vault).
- Não há tela para gerenciar superadmins nem para recuperar a senha de um deles: hoje isso exige alterar o banco.
- Não há botão para excluir usuários.
- Não há tela de cancelamento de registro (o status existe no modelo, mas não é usado pelas telas).
- Se o Fiscal reabrir uma nota depois que o caminhão saiu, só a linha da nota muda; a capa continua Saiu.
- A remoção de registro não deixa rastro de quem removeu (decisão: não precisa de auditoria).
