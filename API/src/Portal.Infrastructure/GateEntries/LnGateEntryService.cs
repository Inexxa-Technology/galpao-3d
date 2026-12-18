using System.Text.Json;
using Microsoft.Extensions.Options;
using Portal.Domain.GateEntries;
using Portal.Infrastructure.Ln;

namespace Portal.Infrastructure.GateEntries;

/// <summary>Chama as funções da API txnxx.PortariaNfe do LN (ver ln/txnxxdll0010 e ln/API-TIPOS.md).</summary>
public sealed class LnGateEntryService(LnApiClient ln, IOptions<LnGateEntryOptions> options) : IGateEntryService
{
    private readonly LnGateEntryOptions _o = options.Value;

    public async Task<IReadOnlyList<GateEntry>> ListForGateAsync(DateTime approvedSinceUtc, CancellationToken ct)
    {
        var list = await CallAsync<List<GateEntryDto>>("listarRegistros", new
        {
            SomentePendentes = "0",
            AprovadosDesde = LnTime.ToLn(approvedSinceUtc),
        }, ct);
        return list.Select(d => d.ToDomain()).ToList();
    }

    public async Task<GateEntry?> GetAsync(DateTime checkInUtc, CancellationToken ct)
    {
        var dto = await CallAsync<GateEntryDto>("obterRegistro", new { Id = LnTime.ToLn(checkInUtc) }, ct);
        return dto.Encontrado == true ? dto.ToDomain() : null;
    }

    public async Task<DateTime> CheckInAsync(NewGateEntry entry, string checkedInBy, CancellationToken ct)
    {
        // chdt é gerado no LN; o retorno traz o Id do registro criado.
        var dto = await CallAsync<GateEntryDto>("criarRegistro", new
        {
            Motorista = entry.DriverName,
            Placa = entry.LicensePlate,
            RegistradoPor = checkedInBy,
            Notas = entry.Invoices.Select(i => new { Chave = i.AccessKey }),
        }, ct);
        return LnTime.FromId(dto.Id);
    }

    public Task DeleteAsync(DateTime checkInUtc, CancellationToken ct) =>
        CallAsync<JsonElement>("removerRegistro", new { Id = LnTime.ToLn(checkInUtc) }, ct);

    public async Task<PageOf<SystemInvoice>> ListSystemInvoicesAsync(int page, int pageSize, CancellationToken ct)
    {
        if (page < 1) page = 1;
        // Pede uma nota a mais só para saber se existe próxima página.
        var list = await CallAsync<List<SystemInvoiceDto>>("listarNotas", new
        {
            Pular = (page - 1) * pageSize,
            Quantidade = pageSize + 1,
        }, ct);
        return new PageOf<SystemInvoice>(
            list.Take(pageSize).Select(d => d.ToDomain()).ToList(), page, list.Count > pageSize);
    }

    public Task ReleaseAsync(DateTime checkInUtc, string releasedBy, CancellationToken ct) =>
        CallAsync<GateEntryDto>("liberarSaida", new { Id = LnTime.ToLn(checkInUtc), LiberadoPor = releasedBy }, ct);

    private async Task<T> CallAsync<T>(string function, object input, CancellationToken ct)
    {
        var path = _o.FunctionPath.Replace("{function}", function);
        JsonElement json;

        if (_o.GetFunctions.Contains(function, StringComparer.OrdinalIgnoreCase))
        {
            path += ODataArguments(function, input);
            json = await ln.GetAsync<JsonElement>(path, ct);
        }
        else
        {
            object body = string.IsNullOrEmpty(_o.InputParameterName)
                ? input
                : new Dictionary<string, object> { [_o.InputParameterName] = input };
            json = await ln.PostAsync<JsonElement>(path, body, ct);
        }

        // Resposta de função OData costuma vir em { "value": ... }; aceita também o JSON direto.
        if (json.ValueKind == JsonValueKind.Object && json.TryGetProperty("value", out var value))
            json = value;

        return json.Deserialize<T>(LnApiClient.Json)
               ?? throw new LnApiException(System.Net.HttpStatusCode.OK, path, "Resposta vazia do LN.");
    }

    /// <summary>
    /// Parâmetros de função GET por alias OData: obterRegistro(Id=@Id)?%40Id=valor.
    /// Cada propriedade do objeto vira um parâmetro; o valor vai sem aspas, escapado para URL.
    /// </summary>
    private string ODataArguments(string function, object input)
    {
        // O parâmetro é um tipo complexo: vai como JSON no alias, ex.:
        // listarRegistros(Data=@Data)?%40Data={"SomentePendentes":"0"}
        // Na API publicada, o parâmetro de obterRegistro se chama "Id".
        var name = function == "obterRegistro" ? "Id" : _o.InputParameterName;
        if (string.IsNullOrEmpty(name)) name = "Data";
        // Valores como texto: o script lê tudo com getString + lval.
        var props = input.GetType().GetProperties()
            .Where(p => p.GetValue(input) is not null)
            .ToDictionary(p => p.Name, p => p.GetValue(input)!.ToString());
        var json = JsonSerializer.Serialize(props);
        return $"({name}=@{name})?%40{name}={Uri.EscapeDataString(json)}";
    }
}
